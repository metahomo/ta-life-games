// 설정은 저장소 루트 .env 에서만 읽는다(plan Constitution ⑤). 비밀값은 로그에 내보내지 않는다.
import { config as load } from 'dotenv';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '../..');
load({ path: path.join(ROOT, '.env'), quiet: true });

// FR-110: 판정 모델은 «이 서버 안» 에서만 부른다. 루프백과, k8s 파드에서 같은 서버(camp-host)를 가리키는
// 이름(host.docker.internal·host.orb.internal)만 허용한다 — 바깥 서버·클라우드 모델은 여전히 막는다.
const SAME_HOST = ['127.0.0.1', 'localhost', '::1', '[::1]', 'host.docker.internal', 'host.orb.internal'];
function sameHostOnly(url: string): string {
  const host = new URL(url).hostname;
  if (!SAME_HOST.includes(host)) {
    throw new Error(`MODEL_BASE_URL 은 같은 서버 주소만 허용한다(FR-110): ${host}`);
  }
  return url;
}

// 이미지 판 — CI 가 APP_VERSION 을 넣는다. 없으면 저장소 VERSION 파일, 그것도 없으면 dev.
function readVersion(env: NodeJS.ProcessEnv): string {
  if (env.APP_VERSION) return env.APP_VERSION;
  try { return fs.readFileSync(path.join(ROOT, 'VERSION'), 'utf8').trim() || 'dev'; } catch { return 'dev'; }
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const test = env.NODE_ENV === 'test' || env.VITEST === 'true';
  return {
    test,
    appVersion: readVersion(env),
    apiHost: env.API_HOST || '127.0.0.1',
    apiPort: Number(env.API_PORT || 9527),
    // 운영 = 팀 DB(.env DB_*), 시험 = 로컬 시험 DB(.env TEST_DB_*) — 시험이 팀 DB 를 건드리지 않게 나눈다
    db: test ? {
      host: env.TEST_DB_HOST || '127.0.0.1',
      port: Number(env.TEST_DB_PORT || 13307),
      user: env.TEST_DB_USER || 'pioneer7',
      password: env.TEST_DB_PASSWORD || '',
      database: env.TEST_DB_NAME || 'ABC43pioneer7_test',
    } : {
      host: env.DB_HOST || '127.0.0.1',
      port: Number(env.DB_PORT || 3306),
      user: env.DB_USER || 'pioneer7',
      password: env.DB_PASSWORD || '',
      database: env.DB_NAME || 'ABC43pioneer7',
    },
    modelBaseUrl: sameHostOnly(env.MODEL_BASE_URL || 'http://127.0.0.1:11434'),
    modelName: env.MODEL_NAME || 'gemma3:4b',
    // 자아상태 분류기(재학습 모델) — make pipeline 의 promote 가 쓰는 파일. 릴리스 폴더·이미지에 함께 굽는다
    classifierFile: path.resolve(ROOT, env.CLASSIFIER_FILE || 'models/ta-life-games.json'),
    sessionSecret: env.SESSION_SECRET || (test ? 'test-secret-test-secret-test-secret!!' : ''),
    cookieSecure: env.COOKIE_SECURE === '1',
    contentDir: path.resolve(ROOT, env.CONTENT_DIR || 'content'),
    // 학습 데이터 스냅샷 폴더 — 운영 파드에서는 /data (RoadMap 요건 2), 개발에서는 저장소 data/
    dataDir: path.resolve(ROOT, env.DATA_DIR || 'data'),
    migrationsDir: path.join(ROOT, 'db/migrations'),
  };
}
export type Config = ReturnType<typeof loadConfig>;
