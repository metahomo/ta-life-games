// T070 — 정적 검사: 저장소 경계·절대 URL·비밀값
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, loadConfig } from '../src/config.js';

const walk = (d: string): string[] => fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' || e.name === 'dist' ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]) : [];

describe('정적 검사', () => {
  it('mysql2 import 는 storage/ 안에서만', () => {
    for (const f of walk(path.join(ROOT, 'backend/src')).filter((f) => f.endsWith('.ts'))) {
      if (f.includes('/storage/')) continue;
      expect(fs.readFileSync(f, 'utf8'), f).not.toMatch(/from ['"]mysql2/);
    }
  });
  it('프런트는 상대경로 /api 만 부르고 절대 URL·포트를 박지 않는다', () => {
    for (const f of walk(path.join(ROOT, 'frontend/src')).filter((f) => /\.(ts|tsx)$/.test(f))) {
      const s = fs.readFileSync(f, 'utf8');
      expect(s, f).not.toMatch(/https?:\/\/(127\.0\.0\.1|localhost|p7\.axcamp)/);
      expect(s, f).not.toMatch(/:9527/);
    }
  });
  it('코드·문서에 DB 비밀번호가 없다', () => {
    const pw = process.env.DB_PASSWORD;
    if (!pw) return;
    const files = [...walk(path.join(ROOT, 'backend/src')), ...walk(path.join(ROOT, 'frontend/src')), ...walk(path.join(ROOT, 'k8s')), ...walk(path.join(ROOT, 'db')), ...walk(path.join(ROOT, 'specs')), ...walk(path.join(ROOT, 'content'))];
    for (const f of files) expect(fs.readFileSync(f, 'utf8').includes(pw), f).toBe(false);
  });
  it('모델 주소는 같은 서버만 허용(FR-110)', () => {
    expect(() => loadConfig({ ...process.env, MODEL_BASE_URL: 'https://ollama.example.com' })).toThrow(/같은 서버/);
    // k8s 파드에서 camp-host 를 가리키는 이름은 같은 서버다
    expect(loadConfig({ ...process.env, MODEL_BASE_URL: 'http://host.docker.internal:11434' }).modelBaseUrl).toBe('http://host.docker.internal:11434');
  });
});
