// p7.axcamp.com 을 k8s 로 보내는 공용 중계(abc-relay.mjs)를 띄운다 — `abc-route k8s` 와 같은 이름·같은 값.
// 왜 따로 두나: camp 의 abc-route 가 쓰는 `pm2 start --min-uptime` 옵션을 이 서버의 pm2 7.1.0 이 모른다(«중계 기동 실패»).
// 쓰는 법: deploy/route-k8s.sh (되돌림은 그대로 `abc-route host`)
module.exports = {
  apps: [{
    name: 'p7-k8s-relay',
    script: '/Users/Shared/camp/bin/abc-relay.mjs',
    env: { RELAY_PORT: '9507', TUNNEL_PORT: '39007' },
    max_restarts: 20,
    min_uptime: '10s',
    exp_backoff_restart_delay: 200,
  }],
};
