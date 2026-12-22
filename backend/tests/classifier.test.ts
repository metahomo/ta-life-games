// 자아상태 분류기(재학습 모델) — 읽기·대조·예측·입력 검사. 모델 파일은 `make pipeline` 이 만든다(없으면 예측 시험은 건너뛴다).
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import { setup, call } from './helpers.js';
import { loadConfig } from '../src/config.js';
import { loadEgoClassifier } from '../src/ml/egoClassifier.js';

const file = loadConfig().classifierFile;
const has = fs.existsSync(file);

describe('분류기', () => {
  let t: Awaited<ReturnType<typeof setup>>;
  beforeAll(async () => { t = await setup(); });
  afterAll(async () => { await t.close(); });

  it.skipIf(!has)('파일을 읽으면 대조 문장이 학습 때 확률과 맞는다', () => {
    const c = loadEgoClassifier(file);
    expect(c.version).toMatch(/^ta-life-games/);
  });
  it.skipIf(!has)('뚜렷한 문장은 맞힌다', () => {
    const c = loadEgoClassifier(file);
    expect(c.predict('싫어. 내가 왜 해야 돼?').ego_state).toBe('RC');
    expect(c.predict('몇 시에 출발하면 될까요?').ego_state).toBe('A');
    expect(c.predict('괜찮아, 내가 도와줄게.').ego_state).toBe('NP');
  });
  it('대조가 어긋난 파일은 쓰지 않는다', () => {
    if (!has) return;
    const m = JSON.parse(fs.readFileSync(file, 'utf8'));
    m.coef[0][0] += 50; m.coef[0] = m.coef[0].map((x: number) => x + 3);
    const bad = file + '.broken-test.json';
    fs.writeFileSync(bad, JSON.stringify(m));
    try { expect(() => loadEgoClassifier(bad)).toThrow(/대조 실패/); } finally { fs.unlinkSync(bad); }
  });
  it('POST /api/predict 입력 검사(400·422)', async () => {
    expect((await call(t.app, null, 'POST', '/api/predict', {})).statusCode).toBe(400);
    expect((await call(t.app, null, 'POST', '/api/predict', { text: '   ' })).statusCode).toBe(422);
    expect((await call(t.app, null, 'POST', '/api/predict', { text: 'ㄱ'.repeat(501) })).statusCode).toBe(422);
  });
  it.skipIf(!has)('POST /api/predict 예측과 /health 의 model_version', async () => {
    const r = await call(t.app, null, 'POST', '/api/predict', { text: '흥 마음대로 해.' });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ ego_state: 'RC', label: '반항하는 어린이' });
    const h = (await call(t.app, null, 'GET', '/health')).json();
    expect(h.classifier).toBe('ok');
    expect(h.model_version).toMatch(/^ta-life-games@v\d+/);
  });
  it('POST /api/predict/batch 입력 검사', async () => {
    expect((await call(t.app, null, 'POST', '/api/predict/batch', { texts: 'x' })).statusCode).toBe(400);
    expect((await call(t.app, null, 'POST', '/api/predict/batch', { texts: [] })).statusCode).toBe(422);
    expect((await call(t.app, null, 'POST', '/api/predict/batch', { texts: Array(51).fill('안녕') })).statusCode).toBe(422);
    const r = await call(t.app, null, 'POST', '/api/predict/batch', { texts: ['좋아', ' '] });
    expect(r.statusCode).toBe(422);
    expect(r.json().index).toBe(1);
  });
  it.skipIf(!has)('POST /api/predict/batch 는 한 문장씩 부른 결과와 같다', async () => {
    const texts = ['흥 마음대로 해.', '몇 시에 출발하면 될까요?', '괜찮아, 내가 도와줄게.'];
    const r = await call(t.app, null, 'POST', '/api/predict/batch', { texts });
    expect(r.statusCode).toBe(200);
    const one = await Promise.all(texts.map(async (x) => (await call(t.app, null, 'POST', '/api/predict', { text: x })).json().ego_state));
    expect(r.json().results.map((x: any) => x.ego_state)).toEqual(one);
  });
});
