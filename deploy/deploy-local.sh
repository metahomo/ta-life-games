#!/usr/bin/env bash
# deploy-local.sh — 릴리스 폴더 판을 k8s(namespace pioneer7)에 올린다. 계약 deploy.mode=manual: 사람이 이 명령을 칠 때만 돈다.
#   deploy/deploy-local.sh            VERSION 판(~/ta-life-games-releases/<VERSION>)으로 배포
#   deploy/deploy-local.sh v1         지정한 판으로 배포
# 되돌리기: kubectl -n pioneer7 rollout undo deploy/ta-life-games-api deploy/ta-life-games-web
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
K "rollout status deploy/ta-life-games-api --timeout=180s"
K "rollout status deploy/ta-life-games-web --timeout=120s"
K "exec deploy/ta-life-games-web -- wget -qO- http://127.0.0.1:8080/api/health"; echo
# 교체 직후 몇 초는 옛 경로가 남을 수 있다 → 도메인에서 새 판이 보일 때까지 기다려 확인한다(k8s 모드일 때)
if curl -s -m 5 -o /dev/null -D - http://127.0.0.1:9507/ | grep -qi '^x-abc-route: *k8s'; then
  for i in $(seq 1 30); do
    V=$(curl -s -m 5 https://p7.axcamp.com/api/health | sed -n 's/.*"version":"\([^"]*\)".*/\1/p')
    [ "$V" = "$VERSION" ] && break; sleep 1
  done
  [ "$V" = "$VERSION" ] && echo "✔ 도메인에서 $VERSION 확인" || { echo "✘ 도메인 판이 $V 입니다(기대 $VERSION)"; exit 1; }
fi
echo "✔ $VERSION 배포 끝. 도메인 전환: deploy/route-k8s.sh (되돌림: abc-route host)"
