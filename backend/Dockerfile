# ta-life-games-api — 두 단계 빌드. 빌드 문맥은 저장소 루트다(.gitlab-ci.yml: docker build -f backend/Dockerfile .)
#   train : 빌드 안에서 make pipeline(데이터 → 고르기 → 학습 → 게이트 → 등록). 게이트 미달이면 여기서 멈추고 이미지가 생기지 않는다
#   서빙  : Fastify API. 학습 단계에서 나온 모델과 데이터 기록만 가져온다(파이썬은 들어가지 않는다)
# 계약(.abc/deploy.yaml): 컨테이너 포트 8000, 0.0.0.0, health /health. DB 접속값은 Secret abc-db 가 env 로 넣는다.
FROM python:3.12-slim AS train
WORKDIR /w
RUN apt-get update && apt-get install -y --no-install-recommends make && rm -rf /var/lib/apt/lists/*
COPY ml/requirements.txt ml/
RUN pip install --no-cache-dir -r ml/requirements.txt
# 학습에 쓰는 것만 복사한다 — VERSION 이나 API 코드만 바뀌면 이 층은 캐시에서 나와 다시 학습하지 않는다
COPY Makefile params.yaml gate.yaml ./
COPY .abc/deploy.yaml .abc/
COPY ml ml
COPY models/champion.json models/
COPY data data
COPY content/scenarios content/scenarios
# 빌드 안에서만 사는 MLflow. 정본 레지스트리(camp-host 5207)와 섞이지 않게 이름도 따로 둔다
ENV MLFLOW_TRACKING_URI=sqlite:////w/mlflow-build.db MLFLOW_MODEL=ta-life-games-build CI=1
RUN make test-ml pipeline image-model PY=python

FROM node:22-alpine
WORKDIR /app
# 의존성 먼저(캐시를 살린다) — 백엔드 작업공간만, 운영 의존성만
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci -w backend --omit=dev --no-audit --no-fund && npm cache clean --force
# 실행에 필요한 것만: 코드·마이그레이션·장면/용어/지시문·판정 출력 스키마
COPY backend/src backend/src
COPY backend/tsconfig.json backend/
COPY db/migrations db/migrations
COPY content content
COPY specs/001-ddbm-practice-simulator/contracts/judge-output.schema.json specs/001-ddbm-practice-simulator/contracts/
COPY VERSION ./
# 게이트를 통과하고 승인된 판과 같은 것이 확인된 모델만 온다
COPY --from=train /w/models/ta-life-games.json models/
# 학습 데이터 스냅샷 → /data (RoadMap 요건 2). 이 모델이 어떤 데이터에서 왔는지 파드 안에서 대조한다(/health 의 data_hash)
COPY --from=train /w/data/DATA.json /w/data/train.csv /w/data/val.csv /w/data/test.csv /w/data/recent.csv /data/
ARG APP_VERSION=dev
ENV NODE_ENV=production API_HOST=0.0.0.0 API_PORT=8000 APP_VERSION=$APP_VERSION DATA_DIR=/data
USER 1000
WORKDIR /app/backend
EXPOSE 8000
CMD ["node", "--import", "tsx", "src/server.ts"]
