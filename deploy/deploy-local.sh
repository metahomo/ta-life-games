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
echo "✔ $VERSION 배포 끝. 도메인 전환은: abc-route k8s (되돌림: abc-route host)"
