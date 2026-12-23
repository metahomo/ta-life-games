#!/usr/bin/env bash
# data-release.sh — 데이터가 바뀌었을 때 학습부터 push 까지 한 번에. 운영 파드는 건드리지 않는다(배포는 GitLab deploy ▶).
#   make data-release BY=<승인자> [FILE=<새 문장 csv>] [NOTE='<근거>'] [PUSH=0]
#   FILE 은 text,label 두 칸 csv. data/raw/ 로 복사한다. 이미 data/raw 를 고쳤으면 FILE 없이 부른다.
# 실패하면 저장소를 시작 전으로 돌린다(FILE 원본과 손으로 고친 data/raw 는 남긴다) — 못 쓰는 데이터가 다음 배포를 막지 않게.
# BY 를 적고 실행한 사람이 «게이트를 통과하면 승인» 한 것으로 기록된다. 운영에 올릴지는 deploy ▶ 에서 한 번 더 사람이 정한다.
set -euo pipefail
cd "$(dirname "$0")/.."
BY="${BY:-}"; FILE="${FILE:-}"; NOTE="${NOTE:-}"; PUSH="${PUSH:-1}"
G=(git -c user.name=pioneer7 -c user.email=pioneer7@camp.local)
die() { echo "✘ $*"; exit 1; }
say() { echo; echo "▶ $*"; }

say "1/6 시작 조건"
[ -n "$BY" ] || die "승인자가 없다: make data-release BY=<이름>"
[ "$(git branch --show-current)" = main ] || die "main 이 아니다"
git diff --cached --quiet || die "커밋하려고 올려 둔(staged) 변경이 있다 — 먼저 커밋한다"
dirty=$(git diff --name-only -- . ':!data/raw' ':!data/review' ':!design' ':!deploy/RELEASES.md'); [ -z "$dirty" ] || die "커밋하지 않은 변경이 있다: $dirty"
git fetch -q camp; [ -z "$(git log --oneline HEAD..camp/main)" ] || die "GitLab 이 더 앞서 있다 — git pull 먼저"
AHEAD=$(git log --oneline camp/main..HEAD); [ -z "$AHEAD" ] || { echo "  아직 push 하지 않은 커밋도 새 판에 함께 실린다:"; echo "$AHEAD" | sed "s/^/    /"; }
BASE=$(git rev-parse HEAD); OLD_HASH=$(python3 -c "import json;print(json.load(open('data/DATA.json'))['data_hash'])")
STATE=train; NEW=
undo() { c=$?
  if [ "$c" != 0 ] && [ "$STATE" = train ]; then
    git reset -q "$BASE"; git checkout -q -- data/DATA.json data/train.csv data/val.csv data/recent.csv
    if [ -n "$NEW" ]; then rm -f -- "$NEW"; fi   # 방금 복사한 것만 치운다(원본 FILE 은 그대로)
    echo; echo "■ 멈춤 — 저장소를 시작 전으로 되돌렸다. 승인·push·배포는 하지 않았고 운영은 지금 판으로 계속된다."
    echo "  데이터 원본은 그대로다. 고친 뒤 다시 실행한다."
  elif [ "$c" != 0 ]; then echo; echo "■ 승인까지 끝났고 그 뒤에서 멈췄다 — 운영은 그대로다. 위 오류를 고친 뒤 이어서 한다."; fi; }
trap undo EXIT
echo "✔ main · 데이터 $OLD_HASH"

say "2/6 데이터 검사와 나누기"
if [ -n "$FILE" ]; then
  [ "$(head -1 "$FILE" | tr -d '\r\357\273\277')" = "text,label" ] || die "첫 줄이 text,label 이 아니다: $FILE"
  NEW="data/raw/ego_utterances_n$(date +%Y%m%d-%H%M%S).csv"; cp -n "$FILE" "$NEW"; echo "  $FILE → $NEW"
fi
make -s test-ml prepare
HASH=$(python3 -c "import json;print(json.load(open('data/DATA.json'))['data_hash'])")
if [ "$HASH" = "$OLD_HASH" ]; then STATE=none; git checkout -q -- data/DATA.json; echo "✔ 바뀐 데이터가 없다($HASH) — 할 일이 없다"; exit 0; fi
git add data/raw data/DATA.json data/train.csv data/val.csv data/recent.csv
"${G[@]}" commit -q -m "데이터 $OLD_HASH → $HASH"   # 학습 기록(git_sha)이 이 데이터를 가리키게 먼저 커밋한다

say "3/6 고르기 → 학습 → 게이트 → 등록"
make -s select train evaluate register
V=$(python3 -c "import json;print(json.load(open('data/out/registered.json'))['version'])")

say "4/6 새 모델로 API 시험"
T=$(mktemp -d)/model.json
python3 - "$V" "$T" <<'P'
import json,sys
m=json.load(open('data/out/candidate.json')); m['model_version']=f'ta-life-games@v{sys.argv[1]}'; json.dump(m,open(sys.argv[2],'w'),ensure_ascii=False)
P
if CLASSIFIER_FILE="$T" npm test > "$T.log" 2>&1; then grep -E 'Tests ' "$T.log"; else tail -30 "$T.log"; die "새 모델로 API 시험이 실패했다"; fi

say "5/6 승인 기록과 새 판"
STATE=approved
make -s approve V="$V" BY="$BY" NOTE="${NOTE:-데이터 $HASH 로 재학습, 게이트 통과를 조건으로 승인(make data-release)}"
make -s image-model   # 이미지 빌드가 할 대조를 미리 해 본다
N=v$(( $(tr -dc 0-9 < VERSION) + 1 )); echo "$N" > VERSION
git add VERSION models/champion.json manifests/approvals
"${G[@]}" commit -q -m "모델 @v$V 승인($BY) · 데이터 $HASH · VERSION $N"
echo "✔ $N 준비"

say "6/6 push"
if [ "$PUSH" = 0 ]; then echo "  PUSH=0 — 올리지 않았다. 올릴 때: git push camp main && git push origin main"; exit 0; fi
git push -q camp main; git push -q origin main || echo "  (GitHub push 실패 — 배포에는 영향 없음, 나중에 git push origin main)"
echo "✔ $N push — 이미지 안에서 다시 학습·검사한 뒤 deploy ▶ 를 기다린다"
echo "  https://gitlab.axcamp.com/pioneer7/ta-life-games/-/commit/$(git rev-parse HEAD)/pipelines"
echo "  배포 뒤 확인: make verify"
