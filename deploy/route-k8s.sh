#!/usr/bin/env bash
# route-k8s.sh — `abc-route k8s` 의 대체(pm2 7 호환). 호스트 앱을 멈추고(지우지 않음) 중계를 띄운다. 실패하면 바로 호스트로 되돌린다.
# 되돌림: abc-route host  (중계를 지우고 ~/.abc-route.state 의 앱을 다시 켠다)
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
is_relay(){ curl -s -m 5 -o /dev/null -D - http://127.0.0.1:9507/ 2>/dev/null | grep -qi '^x-abc-route: *k8s'; }
if is_relay; then echo "이미 k8s 모드입니다"; /Users/Shared/camp/bin/abc-route status; exit 0; fi
curl -sf -m 5 http://127.0.0.1:39007/api/health >/dev/null || { echo "✘ 통로(39007)에서 k8s 앱이 응답하지 않습니다 — 옮기지 않습니다"; exit 1; }
pm2 stop p7-frontend p7-backend >/dev/null && echo "p7-frontend p7-backend" > "$HOME/.abc-route.state"
sleep 1
pm2 start "$ROOT/deploy/relay.config.cjs" >/dev/null
for i in 1 2 3 4 5 6 7 8; do is_relay && break; sleep 1; done
if is_relay; then pm2 save >/dev/null 2>&1; echo "✔ k8s 모드로 바꿨습니다"; /Users/Shared/camp/bin/abc-route status
else echo "✘ 중계가 응답하지 않아 호스트로 되돌립니다"; /Users/Shared/camp/bin/abc-route host; exit 1; fi
