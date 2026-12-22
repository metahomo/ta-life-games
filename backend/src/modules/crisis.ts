import type { Llm } from '../llm/adapter.js';

// 위기 감지(R10): 키워드 규칙을 먼저(동기), 걸리지 않으면 모델 판단을 제한 시간 안에서. 실패하면 규칙 결과만.
export interface CrisisRules { rule_version: string; keywords: string[]; history?: { version: string; changed_at: string; note: string }[] }
const norm = (s: string) => s.replace(/\s+/g, '');

export function keywordHit(rules: CrisisRules, text: string): boolean {
  const t = norm(text);
  return rules.keywords.some((k) => t.includes(norm(k)));
}

export async function detectCrisis(rules: CrisisRules, text: string, llm: Llm | null, model: string, prompt: string, timeoutMs: number) {
  if (keywordHit(rules, text)) return { crisis: true, source: 'keyword' as const, path: 'keyword_first', llmOk: null };
  if (!llm) return { crisis: false, source: null, path: 'keyword_only', llmOk: null };
  try {
    const r: any = await llm.chatJson(model, prompt.replace('{{text}}', text),
      { type: 'object', properties: { crisis: { type: 'boolean' } }, required: ['crisis'] }, timeoutMs);
    return { crisis: r?.crisis === true, source: r?.crisis === true ? ('llm' as const) : null, path: 'keyword_then_llm', llmOk: true };
  } catch {
    return { crisis: false, source: null, path: 'llm_timeout_keyword_only', llmOk: false };
  }
}
