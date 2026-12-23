#!/bin/sh
# watch.sh — 운영이 살아 있는지 손님 경로로 본다. 잠깐 흔들린 것은 넘기고, 연달아 TRIES 번 실패할 때만 exit 1(→ GitLab 이 메일을 보낸다)
# 운영을 바꾸지 않는다(읽기와 예측 한 번뿐). DRILL=fail 이면 알림 시험용으로 일부러 실패한다.
set -u
URL="${PUBLIC_URL:-https://p7.axcamp.com}"; TRIES="${TRIES:-3}"; GAP="${GAP:-15}"
if [ "${DRILL:-}" = fail ]; then echo "✘ 알림 시험(DRILL=fail) — 사이트는 정상이고 일부러 실패시켰다"; exit 1; fi
once() {
  why=
  c=$(curl -s -m 10 -o /dev/null -w '%{http_code}' "$URL/") || true
  [ "$c" = 200 ] || { why="첫 화면 응답 $c"; return 1; }
  h=$(curl -s -m 10 "$URL/api/health") || true
  case "$h" in *'"status":"ok"'*) ;; *) why="health 가 ok 가 아님: $(echo "${h:-응답 없음}" | head -c 200)"; return 1;; esac
  p=$(curl -s -m 10 -H 'content-type: application/json' -d '{"text":"몇 시에 출발하면 될까요?"}' "$URL/api/predict") || true
  case "$p" in *'"ego_state":"'*) ;; *) why="예측이 되지 않음: $(echo "${p:-응답 없음}" | head -c 200)"; return 1;; esac
}
i=1
while :; do
  if once; then echo "✔ $(date '+%F %T %Z') 정상 — $(echo "$h" | head -c 120)"; exit 0; fi
  echo "✘ $i/$TRIES $why"
  [ "$i" -lt "$TRIES" ] || break
  i=$((i+1)); sleep "$GAP"
done
echo "✘ $URL 이 멈춘 것으로 보인다. 확인: camp-host ~/Project2612 에서 make verify · kubectl -n pioneer7 get pods"
exit 1
