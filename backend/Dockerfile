# ta-life-games-api — Fastify API. 빌드 문맥은 저장소 루트다(.gitlab-ci.yml: docker build -f backend/Dockerfile .)
# 계약(.abc/deploy.yaml): 컨테이너 포트 8000, 0.0.0.0, health /health. DB 접속값은 Secret abc-db 가 env 로 넣는다.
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
# 재학습 모델(챔피언) — CI 의 ct 작업이 make pipeline 으로 만든 파일. 이미지에 굽는다(파드 기동 때 받지 않는다)
COPY models models
# 학습 데이터 스냅샷 → /data (RoadMap 요건 2). 이 모델이 어떤 데이터에서 왔는지 파드 안에서 대조한다(/health 의 data_hash)
COPY data/DATA.json data/train.csv data/val.csv data/test.csv data/recent.csv /data/
ARG APP_VERSION=dev
ENV NODE_ENV=production API_HOST=0.0.0.0 API_PORT=8000 APP_VERSION=$APP_VERSION DATA_DIR=/data
USER 1000
WORKDIR /app/backend
EXPOSE 8000
CMD ["node", "--import", "tsx", "src/server.ts"]
