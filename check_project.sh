#!/usr/bin/env bash
# Life Games People Play — 서비스 시작·중지·재시작·상태
#   ./check_project.sh start|stop|restart|status|logs|build|seed
# 도메인 p7.axcamp.com → (camp nginx) → 프런트 9507(vite preview, /api 프록시) → 백엔드 9527(/api) → 팀 DB ABC43pioneer7
set -uo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
DOMAIN="p7.axcamp.com"; WEB_PORT=9507; API_PORT=9527
APPS=(p7-backend p7-frontend)
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
cd "$ROOT"

c_ok=$'\e[32m'; c_no=$'\e[31m'; c_dim=$'\e[2m'; c_0=$'\e[0m'
ok(){ printf "  %s✔%s %s\n" "$c_ok" "$c_0" "$*"; }
no(){ printf "  %s✘%s %s\n" "$c_no" "$c_0" "$*"; }
listening(){ lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }
code(){ local c; c=$(curl -s -o /dev/null -m "${2:-8}" -w '%{http_code}' "$1" 2>/dev/null); echo "${c:-000}"; }

need(){
  command -v pm2 >/dev/null || { echo "pm2 가 없습니다: npm i -g pm2"; exit 1; }
  [ -f "$ROOT/.env" ] || { echo ".env 가 없습니다(.env.example 참고)"; exit 1; }
  [ -d "$ROOT/node_modules" ] || (cd "$ROOT" && npm install)
}
build(){ echo "▶ 프런트 빌드"; (cd "$ROOT/frontend" && node "$ROOT/node_modules/vite/bin/vite.js" build --logLevel warn) || exit 1; }
wait_port(){ for _ in $(seq 1 30); do listening "$1" && return 0; sleep 1; done; return 1; }

start(){
  need
  for p in $WEB_PORT $API_PORT; do
    if listening "$p" && ! pm2 jlist 2>/dev/null | grep -q '"name":"p7-'; then echo "포트 $p 를 다른 프로세스가 쓰고 있습니다:"; lsof -nP -iTCP:$p -sTCP:LISTEN; exit 1; fi
  done
  [ -f "$ROOT/frontend/dist/index.html" ] || build
  echo "▶ 시작 (DB 마이그레이션은 백엔드가 기동하며 확인)"
  pm2 start "$ROOT/ecosystem.config.cjs" --update-env >/dev/null
  wait_port $API_PORT && wait_port $WEB_PORT
  pm2 save >/dev/null 2>&1 || true
  status
}
stop(){
  echo "▶ 중지"
  for a in "${APPS[@]}"; do pm2 delete "$a" >/dev/null 2>&1 && ok "$a 중지" || printf "  %s- %s 실행 중 아님%s\n" "$c_dim" "$a" "$c_0"; done
  pm2 save >/dev/null 2>&1 || true
  sleep 1
  for p in $WEB_PORT $API_PORT; do listening $p && no "포트 $p 아직 열림" || ok "포트 $p 닫힘"; done
}
restart(){ need; build; echo "▶ 재시작"; if pm2 jlist 2>/dev/null | grep -q '"name":"p7-backend"'; then pm2 restart "$ROOT/ecosystem.config.cjs" --update-env >/dev/null; else pm2 start "$ROOT/ecosystem.config.cjs" >/dev/null; fi; wait_port $API_PORT; wait_port $WEB_PORT; pm2 save >/dev/null 2>&1 || true; status; }

status(){
  echo "▶ 상태  $(date '+%Y-%m-%d %H:%M:%S')"
  for a in "${APPS[@]}"; do
    s=$(pm2 jlist 2>/dev/null | python3 -c "import json,sys;d=[x for x in json.load(sys.stdin) if x['name']=='$a'];print(d[0]['pm2_env']['status']+' · 재시작 '+str(d[0]['pm2_env']['restart_time'])+'회 · pid '+str(d[0]['pid']) if d else 'stopped')" 2>/dev/null)
    [[ "$s" == online* ]] && ok "pm2 $a: $s" || no "pm2 $a: ${s:-stopped}"
  done
  listening $API_PORT && ok "백엔드 127.0.0.1:$API_PORT 열림" || no "백엔드 $API_PORT 닫힘"
  listening $WEB_PORT && ok "프런트 :$WEB_PORT 열림" || no "프런트 $WEB_PORT 닫힘"
  h=$(curl -s -m 8 "http://127.0.0.1:$API_PORT/api/health" 2>/dev/null)
  [[ "$h" == *'"db":"ok"'* ]] && ok "API 상태: $h" || no "API 상태: ${h:-응답 없음}"
  c=$(code "http://127.0.0.1:$WEB_PORT/api/health"); [ "$c" = 200 ] && ok "프런트 /api 프록시 → 백엔드: $c" || no "프런트 /api 프록시: $c"
  c=$(code "https://$DOMAIN/" 12); [ "$c" = 200 ] && ok "https://$DOMAIN/ : $c" || no "https://$DOMAIN/ : $c"
  c=$(code "https://$DOMAIN/api/health" 12); [ "$c" = 200 ] && ok "https://$DOMAIN/api/health : $c" || no "https://$DOMAIN/api/health : $c"
}
logs(){ pm2 logs p7-backend p7-frontend --lines "${1:-40}" --nostream; }
seed(){ need; (cd "$ROOT/backend" && set -a && . "$ROOT/.env" && set +a && npx tsx "$ROOT/db/seed/seed.ts" "$@"); }

case "${1:-status}" in
  start) start ;; stop) stop ;; restart) restart ;; status) status ;; logs) logs "${2:-40}" ;; build) build ;; seed) shift; seed "$@" ;;
  *) echo "사용법: $0 {start|stop|restart|status|logs [줄수]|build|seed [--reset]}"; exit 2 ;;
esac
