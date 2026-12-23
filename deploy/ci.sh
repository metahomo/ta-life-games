#!/bin/sh
# ci.sh — GitLab deploy·smoke 작업이 부른다. 실패하면 «배포 직전 판» 으로 스스로 되돌린 뒤 exit 1(작업은 빨간 ✘ 로 남는다).
#   deploy/ci.sh deploy   직전 판 기록 → 적용 → 준비될 때까지 대기 → 교체 중 끊김 수 보고
#   deploy/ci.sh smoke    판·DB·예측 확인
# 되돌리는 곳은 «하나 앞» 이 아니라 배포 직전에 적어 둔 revision 이다 — 같은 판을 다시 배포했을 때 더 옛 판으로 가지 않는다.
# DB 스키마·Secret 은 되돌아가지 않는다. 훈련: 파이프라인 변수 DRILL=smoke-fail 이면 smoke 를 일부러 실패시킨다.
set -u
: "${NS:?}" "${VERSION:?}"
API="${API:-ta-life-games-api}"; WEB="${WEB:-ta-life-games-web}"; DIR="${K8S_DIR:-k8s}"
URL="${PUBLIC_URL:-https://p7.axcamp.com}"; PREV="${PREV_FILE:-deploy-prev.env}"
T_API="${T_API:-180s}"; T_WEB="${T_WEB:-120s}"; TRIES="${TRIES:-10}"
k() { kubectl -n "$NS" "$@"; }
rev() { k get deploy "$1" -o jsonpath='{.metadata.annotations.deployment\.kubernetes\.io/revision}' 2>/dev/null; }
img() { k get deploy "$1" -o jsonpath='{.spec.template.spec.containers[0].image}' 2>/dev/null; }

restore() { # 이름 · 직전 revision · 직전 이미지 · 제한 시간
  if [ -z "$2" ]; then echo "  $1: 첫 배포라 되돌릴 판이 없다"; return 1; fi
  if [ "$(rev "$1")" = "$2" ]; then echo "  $1: 이번 배포로 바뀐 것이 없다($3 그대로)"; return 0; fi
  k rollout undo "deploy/$1" --to-revision="$2" && k rollout status "deploy/$1" --timeout="$4" && echo "  $1 → $(img "$1")"
}
rollback() {
  echo "✘ $1"
  if [ "${NO_ROLLBACK:-}" = 1 ]; then echo "  (NO_ROLLBACK=1 — 확인만 하고 되돌리지 않는다)"; exit 1; fi
  [ -f "$PREV" ] || { echo "✘ 직전 판 기록($PREV)이 없어 되돌리지 못했다 — camp-host 에서 make rollback"; exit 1; }
  . "./$PREV"
  # 그 사이 다른 배포가 올라갔으면 남의 판을 건드리지 않는다
  case "$(img "$API")" in *":$VERSION") ;; *) echo "  지금 운영은 $(img "$API") — 이 작업의 $VERSION 이 아니라서 되돌리지 않는다"; exit 1;; esac
  echo "↩ 배포 직전 판으로 되돌린다"; ok=0
  restore "$API" "$PREV_API_REV" "$PREV_API_IMG" "$T_API" || ok=1
  restore "$WEB" "$PREV_WEB_REV" "$PREV_WEB_IMG" "$T_WEB" || ok=1
  [ "$ok" = 0 ] && echo "✔ 되돌리기 끝 — 서비스는 직전 판으로 계속된다" || echo "✘ 되돌리기 실패 — camp-host 에서 make rollback"
  exit 1
}

deploy() {
  { echo "PREV_API_REV='$(rev "$API")'"; echo "PREV_API_IMG='$(img "$API")'"
    echo "PREV_WEB_REV='$(rev "$WEB")'"; echo "PREV_WEB_IMG='$(img "$WEB")'"; } > "$PREV"
  echo "직전 판:"; sed 's/^/  /' "$PREV"
  code() { curl -s -m 5 -o /dev/null -w '%{http_code}' "$URL/api/health" 2>/dev/null || true; }
  LOG=$(mktemp); PID=
  if [ "$(code)" = 200 ]; then ( while :; do echo "$(code)" >> "$LOG"; sleep 0.3; done ) & PID=$!; fi
  report() { # 보고만 한다 — 바깥 통신망 흔들림으로 멀쩡한 판을 되돌리지 않으려고 판정에는 쓰지 않는다
    [ -n "$PID" ] || { echo "교체 중 끊김: 재지 못함(러너에서 $URL 에 닿지 않음)"; return; }
    sleep 3; kill "$PID" 2>/dev/null; wait "$PID" 2>/dev/null
    echo "교체 중 끊김: 요청 $(wc -l < "$LOG" | tr -d ' ') 번 중 200 아님 $(grep -vc '^200$' "$LOG") 번"; }
  why=
  k apply -f "$DIR/api.yaml" -f "$DIR/web.yaml" || why="적용 실패"
  if [ -z "$why" ]; then
    k annotate "deploy/$API" "deploy/$WEB" --overwrite kubernetes.io/change-cause="$VERSION ${CI_COMMIT_SHORT_SHA:-local}" || true
    k rollout status "deploy/$API" --timeout="$T_API" || why="$API 새 파드가 준비되지 않음"
  fi
  if [ -z "$why" ]; then k rollout status "deploy/$WEB" --timeout="$T_WEB" || why="$WEB 새 파드가 준비되지 않음"; fi
  report
  [ -z "$why" ] || rollback "$why"
  echo "✔ $VERSION 배포"
}

smoke() {
  [ "${DRILL:-}" = smoke-fail ] && rollback "훈련(DRILL=smoke-fail) — 일부러 실패시킴"
  k get deploy,svc,pods -l part-of=ta-life-games -o wide || true
  # 웹 파드 nginx → api Service. 실제 손님 경로와 같다. 종료 대기 중인 옛 파드가 답할 수 있어 되풀이해 본다
  i=0; h=
  while [ "$i" -lt "$TRIES" ]; do
    h=$(k exec "deploy/$WEB" -- wget -qO- http://127.0.0.1:8080/api/health 2>/dev/null || true)
    case "$h" in *'"status":"ok","version":"'"$VERSION"'"'*) break;; esac
    h="${h:-응답 없음}"; i=$((i+1)); sleep 3
  done
  [ "$i" -lt "$TRIES" ] || rollback "health 가 $VERSION · ok 가 아님: $h"
  p=$(k exec "deploy/$WEB" -- wget -qO- --header 'content-type: application/json' --post-data '{"text":"몇 시에 출발하면 될까요?"}' http://127.0.0.1:8080/api/predict 2>/dev/null || true)
  case "$p" in *'"ego_state":"'*) ;; *) rollback "예측이 되지 않음: ${p:-응답 없음}";; esac
  echo "✔ $h"; echo "✔ 예측 $p"
}

case "${1:-}" in deploy) deploy;; smoke) smoke;; *) echo "사용법: ci.sh deploy|smoke"; exit 2;; esac
