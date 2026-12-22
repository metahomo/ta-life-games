import fs from 'node:fs';
import path from 'node:path';
import AjvMod from 'ajv';
const Ajv: any = (AjvMod as any).default ?? AjvMod;

// 로컬 모델 어댑터(R3·R4). 루프백 주소만(config 에서 검사), 제한 시간, 한 번에 하나씩(직렬 큐).
export interface Llm {
  chatJson(model: string, prompt: string, schema: object, timeoutMs: number): Promise<unknown>;
  chatText(model: string, prompt: string, timeoutMs: number): Promise<string>;
  ping(): Promise<{ ok: boolean; models: string[] }>;
}

let chain: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const p = chain.then(fn, fn);
  chain = p.catch(() => undefined);
  return p;
}

export function ollama(baseUrl: string): Llm {
  async function call(body: object, timeoutMs: number) {
    const r = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ stream: false, options: { temperature: 0.2 }, ...body }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!r.ok) throw new Error(`model http ${r.status}`);
    const j: any = await r.json();
    return String(j?.message?.content ?? '');
  }
  return {
    chatJson: (model, prompt, schema, t) => serial(async () => {
      const txt = await call({ model, format: schema, messages: [{ role: 'user', content: prompt }] }, t);
      return JSON.parse(txt);
    }),
    chatText: (model, prompt, t) => serial(() => call({ model, messages: [{ role: 'user', content: prompt }] }, t)),
    async ping() {
      try {
        const r = await fetch(`${baseUrl}/api/tags`, { signal: AbortSignal.timeout(2000) });
        const j: any = await r.json();
        return { ok: true, models: (j.models ?? []).map((m: any) => m.name) };
      } catch { return { ok: false, models: [] }; }
    },
  };
}

// 시험용 가짜 어댑터 — 고정 응답을 차례로 돌려준다(Constitution ②: 시험에서 실제 모델 호출 금지)
export function fakeLlm(script: { json?: unknown[]; text?: string[] } = {}): Llm & { calls: string[] } {
  const calls: string[] = [];
  let ji = 0, ti = 0;
  return {
    calls,
    async chatJson(_m, prompt) {
      calls.push(prompt);
      const v = script.json?.[ji++ % Math.max(1, script.json.length)];
      if (v instanceof Error) throw v;
      return v ?? { crisis: false };
    },
    async chatText(_m, prompt) { calls.push(prompt); const v = script.text?.[ti++ % Math.max(1, script.text.length)]; return v ?? '기본'; },
    async ping() { return { ok: true, models: ['fake'] }; },
  };
}

const ajv = new Ajv({ allErrors: true });
export function loadJudgeSchema(root: string) {
  const p = path.join(root, 'specs/001-ddbm-practice-simulator/contracts/judge-output.schema.json');
  const schema = JSON.parse(fs.readFileSync(p, 'utf8'));
  delete schema.$schema; delete schema.$id;
  return { schema, validate: ajv.compile(schema) };
}

export function fill(tpl: string, vars: Record<string, string>) {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_, k) => vars[k] ?? '');
}
