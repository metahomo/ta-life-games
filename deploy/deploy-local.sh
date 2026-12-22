#!/usr/bin/env bash
# deploy-local.sh — 릴리스 폴더 판을 k8s(namespace pioneer7)에 올린다. 계약 deploy.mode=manual: 사람이 이 명령을 칠 때만 돈다.
#   deploy/deploy-local.sh            VERSION 판(~/ta-life-games-releases/<VERSION>)으로 배포
#   deploy/deploy-local.sh v1         지정한 판으로 배포
# 확인(설계 MD 도면 C·E verify): rollout status → /health 의 판·모델 판 → POST /api/predict 실제 예측.
#   하나라도 실패하면 두 Deployment 를 자동으로 rollout undo 하고, 되돌린 판으로 같은 확인을 다시 한 뒤 exit 1.
#   훈련: DRILL=smoke-fail 이면 예측 확인을 일부러 실패시켜 자동 되돌리기 경로를 시험한다.
# 수동 되돌리기: kubectl -n pioneer7 rollout undo deploy/ta-life-games-api deploy/ta-life-games-web
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NS=pioneer7
VERSION="${1:-$(tr -d '[:space:]' < "$ROOT/VERSION")}"
REL="${REL_HOME:-$HOME/ta-life-games-releases}/$VERSION"
[ -f "$REL/RELEASE.json" ] || { echo "✘ 릴리스 폴더가 없습니다: $REL (먼저 deploy/release.sh)"; exit 1; }
K() { zsh -lic "kubectl -n $NS $*"; }
render() { sed -e "s#__REL__#$REL#g" -e "s#__VERSION__#$VERSION#g" "$1"; }

echo "▶ 배포 $VERSION  ($(cat "$REL/RELEASE.json"))"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
render "$ROOT/deploy/k8s/api.yaml" > "$TMP/api.yaml"; render "$ROOT/deploy/k8s/web.yaml" > "$TMP/web.yaml"
K "apply -f $TMP/api.yaml -f $TMP/web.yaml"
K "annotate deploy/ta-life-games-api deploy/ta-life-games-web --overwrite kubernetes.io/change-cause='release $VERSION'"
MODEL_VER="$(python3 -I -c 'import json,sys;print(json.load(open(sys.argv[1])).get("model_version",""))' "$REL/RELEASE.json")"

# verify <기대 판|-> <기대 모델 판|-> : 파드 안(web → api 경로)에서 health 와 실제 예측을 본다
verify() {
  local H P
  H="$(K "exec deploy/ta-life-games-web -- wget -qO- -T 5 http://127.0.0.1:8080/api/health" 2>/dev/null)" || { echo "  ✘ /api/health 응답 없음"; return 1; }
  echo "  health: $H" | cut -c1-200
  echo "$H" | grep -q '"status":"ok"' || { echo "  ✘ status 가 ok 가 아님"; return 1; }
  [ "$1" = - ] || echo "$H" | grep -q "\"version\":\"$1\"" || { echo "  ✘ 판이 $1 이 아님"; return 1; }
  [ "$2" = - ] || echo "$H" | grep -q "\"model_version\":\"$2\"" || { echo "  ✘ 모델 판이 $2 가 아님"; return 1; }
  local TEXT='흥 마음대로 해.'; [ "${DRILL:-}" = smoke-fail ] && [ "$1" != - ] && TEXT=' '  # 훈련: 빈 문장 → 422
  P="$(K "exec deploy/ta-life-games-web -- wget -qO- -T 5 --header 'content-type: application/json' --post-data '{\"text\":\"$TEXT\"}' http://127.0.0.1:8080/api/predict" 2>/dev/null)" || { echo "  ✘ POST /api/predict 실패"; return 1; }
  echo "  predict: $P" | cut -c1-160
  echo "$P" | grep -q '"ego_state":"[A-Z]*"' || { echo "  ✘ 예측 응답 형식이 아님"; return 1; }
}

rollback() {
  echo "✘ $1 → 자동 되돌리기(rollout undo)"
  K "rollout undo deploy/ta-life-games-api"; K "rollout undo deploy/ta-life-games-web"
  K "rollout status deploy/ta-life-games-api --timeout=180s"; K "rollout status deploy/ta-life-games-web --timeout=120s"
  sleep 3
  if verify - -; then echo "✔ 되돌린 판 정상: $(K 'get deploy/ta-life-games-api -o jsonpath={.spec.template.metadata.labels.release}')"
  else echo "✘✘ 되돌린 판도 확인 실패 — 사람이 바로 볼 것(kubectl -n $NS get pods; logs)"; fi
  exit 1
}

K "rollout status deploy/ta-life-games-api --timeout=180s" || rollback "api rollout 시간 초과"
K "rollout status deploy/ta-life-games-web --timeout=120s" || rollback "web rollout 시간 초과"
# 옛 파드가 빠지는 동안(preStop 5초 + 경로 갱신)은 옛 판이 답할 수 있다 → 새 판이 보일 때까지 최대 30초 기다린 뒤 엄격하게 확인한다
for _ in $(seq 1 15); do
  K "exec deploy/ta-life-games-web -- wget -qO- -T 5 http://127.0.0.1:8080/api/health" 2>/dev/null | grep -q "\"version\":\"$VERSION\"" && break; sleep 2
done
sleep 3
verify "$VERSION" "${MODEL_VER:--}" || rollback "배포 뒤 확인 실패"
echo "✔ 파드 안 확인: 판 $VERSION · 모델 ${MODEL_VER:-?} · 예측 응답 정상"
# 교체 직후 몇 초는 옛 경로가 남을 수 있다 → 도메인에서 새 판이 보일 때까지 기다려 확인한다(k8s 모드일 때)
if curl -s -m 5 -o /dev/null -D - http://127.0.0.1:9507/ | grep -qi '^x-abc-route: *k8s'; then
  for i in $(seq 1 30); do
    V=$(curl -s -m 5 https://p7.axcamp.com/api/health | sed -n 's/.*"version":"\([^"]*\)".*/\1/p')
    [ "$V" = "$VERSION" ] && break; sleep 1
  done
  [ "$V" = "$VERSION" ] && echo "✔ 도메인에서 $VERSION 확인" || { echo "✘ 도메인 판이 $V 입니다(기대 $VERSION)"; exit 1; }
fi
echo "✔ $VERSION 배포 끝. 도메인 전환: deploy/route-k8s.sh (되돌림: abc-route host)"
