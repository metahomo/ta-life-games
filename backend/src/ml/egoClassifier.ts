// 자아상태 분류기(최소 ML 심장) — 학습은 ml/train.py, API 는 내보낸 JSON 한 파일을 «읽기만» 한다.
// 계산식은 ml/model.py 의 predict_json 과 같다: char_wb n-gram → (sublinear) tf × idf → L2 → 선형 → softmax.
// 읽을 때 파일에 든 대조 문장(fixtures)의 확률을 다시 계산해 학습 때 값과 맞는지 확인한다 — 다르면 쓰지 않는다.
// LLM(판정 모델)이 꺼져도 이 분류기는 돈다: 서비스의 핵심은 여기, LLM 은 바깥 부가 기능.
import fs from 'node:fs';

interface ModelFile {
  format: string; model: string; model_version?: string; run_id: string; data_hash: string; git_sha: string; f1?: number;
  classes: string[];
  vectorizer: { analyzer: 'char_wb' | 'word'; ngram_range: [number, number]; lowercase: boolean; sublinear_tf: boolean; norm: 'l2' };
  vocabulary: Record<string, number>; idf: number[]; coef: number[][]; intercept: number[];
  fixtures: { text: string; probs: number[] }[];
}
export interface Prediction { ego_state: string; confidence: number; probs: Record<string, number>; model_version: string }
export interface EgoClassifier { version: string; info: { run_id: string; data_hash: string; git_sha: string; f1: number | null }; predict(text: string): Prediction }

function charWb(text: string, lo: number, hi: number): string[] {
  const out: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const w = Array.from(` ${word} `); // 코드 포인트 단위(파이썬 str 과 같게)
    for (let n = lo; n <= hi; n++) {
      let off = 0;
      out.push(w.slice(off, off + n).join(''));
      while (off + n < w.length) { off++; out.push(w.slice(off, off + n).join('')); }
      if (off === 0) break; // 짧은 단어는 한 번만(sklearn 과 같다)
    }
  }
  return out;
}

// sklearn analyzer='word' 기본값: 두 글자 이상 낱말(token_pattern (?u)\b\w\w+\b) → 낱말 n-gram 을 공백으로 잇는다
function words(text: string, lo: number, hi: number): string[] {
  const t = text.match(/[\p{L}\p{N}_]{2,}/gu) ?? [];
  const out: string[] = [];
  for (let n = lo; n <= hi; n++) for (let i = 0; i + n <= t.length; i++) out.push(t.slice(i, i + n).join(' '));
  return out;
}

function makePredict(m: ModelFile) {
  const [lo, hi] = m.vectorizer.ngram_range;
  const grams = m.vectorizer.analyzer === 'word' ? words : charWb;
  return (text: string): number[] => {
    const tf = new Map<number, number>();
    for (const g of grams(m.vectorizer.lowercase ? text.toLowerCase() : text, lo, hi)) {
      const i = m.vocabulary[g];
      if (i !== undefined) tf.set(i, (tf.get(i) ?? 0) + 1);
    }
    let norm = 0;
    for (const [i, c] of tf) { const v = (m.vectorizer.sublinear_tf ? 1 + Math.log(c) : c) * m.idf[i]; tf.set(i, v); norm += v * v; }
    norm = Math.sqrt(norm) || 1;
    const z = m.coef.map((row, k) => { let s = m.intercept[k]; for (const [i, v] of tf) s += row[i] * (v / norm); return s; });
    const mx = Math.max(...z); const e = z.map((x) => Math.exp(x - mx)); const sum = e.reduce((a, b) => a + b, 0);
    return e.map((x) => x / sum);
  };
}

export function loadEgoClassifier(file: string): EgoClassifier {
  const m = JSON.parse(fs.readFileSync(file, 'utf8')) as ModelFile;
  if (m.format !== 'ta-life-games/tfidf-lr/v1') throw new Error(`모르는 모델 형식: ${m.format}`);
  const prob = makePredict(m);
  for (const f of m.fixtures) {
    const p = prob(f.text);
    const diff = Math.max(...p.map((x, i) => Math.abs(x - f.probs[i])));
    if (!(diff < 1e-4)) throw new Error(`모델 대조 실패(${f.text}): 오차 ${diff}`);
  }
  const version = m.model_version ?? `${m.model}@run-${m.run_id.slice(0, 8)}`;
  return {
    version,
    info: { run_id: m.run_id, data_hash: m.data_hash, git_sha: m.git_sha, f1: m.f1 ?? null },
    predict(text: string): Prediction {
      const p = prob(text);
      let best = 0; p.forEach((x, i) => { if (x > p[best]) best = i; });
      return { ego_state: m.classes[best], confidence: Math.round(p[best] * 1e4) / 1e4,
        probs: Object.fromEntries(m.classes.map((c, i) => [c, Math.round(p[i] * 1e4) / 1e4])), model_version: version };
    },
  };
}
