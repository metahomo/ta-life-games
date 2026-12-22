# ta-life-games-web — React 정적 파일 + nginx. 빌드 문맥은 저장소 루트다(docker build -f frontend/Dockerfile .)
# 계약: 컨테이너 포트 8080, health /. /api 는 같은 namespace 의 Service ta-life-games-api:8000 으로 넘긴다.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci -w frontend --no-audit --no-fund
COPY frontend frontend
RUN npm run build -w frontend

# 비루트 nginx(uid 101), 기본 8080
FROM nginxinc/nginx-unprivileged:1.27-alpine
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/dist /usr/share/nginx/html
EXPOSE 8080
