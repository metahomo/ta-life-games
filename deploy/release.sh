#!/usr/bin/env bash
# release.sh — GitLab 러너 없이 k8s 에 올리기 위한 «릴리스 폴더» 를 만든다 (push 가 막혔을 때의 대체 경로)
#
#   deploy/release.sh            VERSION 판으로 ~/ta-life-games-releases/<VERSION>/ 을 만든다(시험·타입검사·빌드 먼저)
#   deploy/release.sh --no-test  시험을 건너뛴다(이미 돌렸을 때)
#
# 왜 폴더인가: 학생 계정은 docker 를 못 쓰고 레지스트리도 없다. 대신 공용 이미지(node:22-alpine · nginx-unprivileged)에
#   이 폴더를 hostPath(읽기 전용)로 붙인다. 판마다 폴더가 따로 있고 한번 만들면 고치지 않으므로(쓰기 권한 제거)
#   «같은 태그 재사용» 문제가 없고, 판 경로가 파드 템플릿에 들어가 `kubectl rollout undo` 로 코드까지 되돌아간다.
# 파드는 리눅스 aarch64·musl(alpine) 이다 → 의존성은 npm 의 --os/--cpu/--libc 로 그 플랫폼용을 받는다(esbuild 바이너리).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
REL_HOME="${REL_HOME:-$HOME/ta-life-games-releases}"
VERSION="$(tr -d '[:space:]' < "$ROOT/VERSION")"
DEST="$REL_HOME/$VERSION"
RUN_TEST=1; [ "${1:-}" = "--no-test" ] && RUN_TEST=0
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

[ -n "$VERSION" ] || { echo "VERSION 이 비어 있습니다"; exit 1; }
MODEL_FILE="$ROOT/models/ta-life-games.json"
[ -f "$MODEL_FILE" ] || { echo "✘ 모델 파일이 없습니다: make pipeline 을 먼저 (게이트 통과 → 승격)"; exit 1; }
if [ -e "$DEST" ]; then
  echo "✘ $DEST 가 이미 있습니다. 한 판은 한 번만 만든다 — VERSION 을 올리고 다시 하세요."; exit 1
fi

cd "$ROOT"
if [ "$RUN_TEST" = 1 ]; then
  echo "▶ 타입 검사·시험"; npm run typecheck --silent; npm test --silent
fi
echo "▶ 프런트 빌드"; npm run build --silent

STAGE="$(mktemp -d "$REL_HOME/.stage-$VERSION-XXXX")"
trap 'rm -rf "$STAGE"' EXIT
echo "▶ 파일 모으기 → $STAGE"
mkdir -p "$STAGE/backend" "$STAGE/frontend" "$STAGE/db" "$STAGE/specs/001-ddbm-practice-simulator/contracts"
cp package.json package-lock.json VERSION "$STAGE/"
cp backend/package.json backend/tsconfig.json "$STAGE/backend/"
cp frontend/package.json "$STAGE/frontend/"
cp -R backend/src "$STAGE/backend/src"
cp -R db/migrations "$STAGE/db/migrations"
cp -R content "$STAGE/content"
cp specs/001-ddbm-practice-simulator/contracts/judge-output.schema.json "$STAGE/specs/001-ddbm-practice-simulator/contracts/"
cp -R frontend/dist "$STAGE/frontend/dist"
cp frontend/nginx.conf "$STAGE/frontend/nginx.conf"
# 모델은 릴리스에 굽는다 — 다시 학습하지 않는다(코드만 바뀐 판은 같은 모델). 학습은 make pipeline 이 따로 한다
mkdir -p "$STAGE/models" && cp "$MODEL_FILE" "$STAGE/models/"
# 학습 데이터 스냅샷 → 파드의 /data (RoadMap 요건 2). 나눈 결과와 해시 기록만(원천 raw 는 넣지 않는다)
mkdir -p "$STAGE/data" && cp data/DATA.json data/train.csv data/val.csv data/test.csv data/recent.csv "$STAGE/data/"
MODEL_VER="$(python3 -I -c 'import json,sys;print(json.load(open(sys.argv[1])).get("model_version","?"))' "$MODEL_FILE")"

echo "▶ 리눅스(arm64·musl)용 운영 의존성"
(cd "$STAGE" && npm ci -w backend --omit=dev --os=linux --cpu=arm64 --libc=musl --no-audit --no-fund --loglevel=error)
[ -d "$STAGE/node_modules/@esbuild/linux-arm64" ] || { echo "✘ esbuild 리눅스 바이너리가 없습니다"; exit 1; }

SHA="$(git rev-parse --short HEAD 2>/dev/null || echo none)"
DIRTY="$(git status --porcelain 2>/dev/null | grep -qv '^??' && echo yes || echo no)"
HASH="$(cd "$STAGE" && find backend/src db content frontend/dist models data -type f | LC_ALL=C sort | xargs shasum -a 256 | shasum -a 256 | cut -c1-8)"
cat > "$STAGE/RELEASE.json" <<EOF
{ "version": "$VERSION", "git_sha": "$SHA", "dirty": "$DIRTY", "content_hash": "$HASH", "model_version": "$MODEL_VER", "built_at": "$(date -u +%Y-%m-%dT%H:%M:%SZ)" }
EOF

# 릴리스 manifest(설계 MD FR-08): 코드·데이터·모델·평가·승인을 한 장으로 — 판 폴더와 저장소 manifests/releases/ 에 같은 내용
python3 -I "$ROOT/deploy/manifest.py" "$STAGE" "$ROOT/manifests/releases/$VERSION.yaml"
cp "$ROOT/manifests/releases/$VERSION.yaml" "$STAGE/MANIFEST.yaml"

chmod -R a-w "$STAGE"; chmod u+w "$STAGE"   # 판 폴더는 읽기 전용(이름 바꾸기 위해 최상위만 잠깐 쓰기)
mv "$STAGE" "$DEST"; chmod a-w "$DEST"; trap - EXIT
echo "✔ 릴리스 $VERSION → $DEST  ($(du -sh "$DEST" | cut -f1), git $SHA, 내용 해시 $HASH, 모델 $MODEL_VER)"
