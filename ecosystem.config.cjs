// pm2 앱 2개(호스트 모드) — p7-backend(127.0.0.1:9527, /api) · p7-frontend(vite preview 9507, host:true, /api 프록시)
// 이름은 camp 의 abc-route 규칙(pN-frontend·pN-backend)을 따른다: `abc-route k8s` 가 이 둘을 멈추고 k8s 로 보내고,
// `abc-route host` 가 다시 켠다. k8s 판은 k8s/ 와 .gitlab-ci.yml 을 본다.
const path = require('node:path');
const root = __dirname;
module.exports = {
  apps: [
    {
      name: 'p7-backend',
      cwd: path.join(root, 'backend'),
      script: 'src/server.ts',
      interpreter: 'node',
      interpreter_args: '--import tsx',
      env: { NODE_ENV: 'production' },
      out_file: path.join(root, 'logs/api.out.log'),
      error_file: path.join(root, 'logs/api.err.log'),
      max_restarts: 60,
      restart_delay: 5000,
    },
    {
      name: 'p7-frontend',
      cwd: path.join(root, 'frontend'),
      script: path.join(root, 'node_modules/vite/bin/vite.js'),
      args: 'preview --port 9507 --strictPort',
      env: { NODE_ENV: 'production' },
      out_file: path.join(root, 'logs/web.out.log'),
      error_file: path.join(root, 'logs/web.err.log'),
      max_restarts: 60,
      restart_delay: 5000,
    },
  ],
};
