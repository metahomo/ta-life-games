<!-- abc-ddbm:managed · DDBM(abc.sumzip.com) Deploy 화면에서 배포 설정을 저장할 때마다 다시 쓴다. 직접 고치려면 이 줄을 지우세요 — 그 뒤로 DDBM 은 이 파일을 덮지 않고 abc-deploy.ddbm.md 로 따로 씁니다. -->
# 배포 환경 계약 — `.abc/deploy.yaml` (계약 v2 · 38a45552)

이 프로젝트가 «무엇을·어디에» 배포되는지는 `.abc/deploy.yaml` 이 정본이다. 팀이 DDBM Deploy 화면에서 저장한 값이다.
`.gitlab-ci.yml`(어떻게·언제)은 팀이 쓰는 파일이고, 계약 값은 yq 로 읽는다.

speckit(/speckit.specify · /speckit.plan · /speckit.tasks · /speckit.implement)으로 기능을 설계·구현할 때:

1. plan.md 의 Technical Context 에 `.abc/deploy.yaml` 의 값을 그대로 옮겨 적는다 — project.type, project.app, apps 의 port(컨테이너 포트)·host_port·image, target(서버·namespace), deploy.mode, (ML 팀이면) ml.data·ml.gate.
2. 앱 이름·포트·이미지 이름·namespace 를 새로 지어내지 않는다. 계약과 다른 값이 필요하면 코드가 아니라 DDBM 에서 설정을 바꾸고 다시 저장한다.
3. 컨테이너 안의 서버는 apps[].port 에서 0.0.0.0 으로 듣는다. host_port 는 외부 주소가 쓰는 호스트 포트다.
4. DB 접속 값은 계약에 없다(Secret 에만 있다). 코드에 비밀번호를 적지 않는다.
5. deploy.mode 가 manual 이면 배포 작업은 승인(수동 실행) 뒤에만 돈다 — tasks.md 에 자동 배포를 넣지 않는다.
6. 이 파일과 `.abc/deploy.yaml` 은 커밋해도 된다. 계약을 바꿀 때는 DDBM 에서 저장한다.
7. 계약에 `images` 가 있으면 그대로 쓴다 — frontend/Dockerfile 의 FROM 은 images.web.base, backend/Dockerfile 의 FROM 은 images.api.base, DB 를 클러스터에 띄우면 images.db.image 를 쓰고 비밀번호(images.db.env)는 Secret(images.db.secret)에서 env 로 받는다. 이 이미지들은 camp-host 에 미리 있고 내려받지 않으므로 모든 컨테이너에 `imagePullPolicy: IfNotPresent`(images.pull_policy)를 적는다(빠뜨리면 ErrImagePull). 목록에 없는 이미지가 필요하면 DDBM 에서 고르거나 관리자에게 요청한다.
8. K8s 매니페스트는 `k8s/app.yaml` 에 둔다. Deployment·Service 의 metadata.name 은 apps[].deployment 와, 컨테이너 name 은 apps[].container 와 같게 쓰고 이미지 태그는 `:TAG` 로 둔다 — 첫 배포 때 CI deploy 작업이 그 이름의 객체만 골라 커밋 태그를 넣어 만든다(학생 계정은 docker 를 못 쓰므로 첫 이미지는 CI 가 만든다). 웹 Service 에는 `tunnel: "on"` 라벨을 단다.
9. 웹(nginx)이 다른 앱(api·모델)을 부를 때는 `proxy_pass http://<서비스>;` 처럼 이름을 바로 쓰지 않는다 — nginx 가 기동 때 이름을 풀다 `host not found in upstream` 으로 뜨지 못한다. `resolver kube-dns.kube-system.svc.cluster.local valid=10s;` + `set $up http://<서비스>.<namespace>.svc.cluster.local:<포트>;` + `proxy_pass $up;` 로 쓰고, 화면 코드는 상대 경로(`api/...`)로 부른다.

## 저장 시점의 계약 전문

```yaml
# .abc/deploy.yaml — DDBM 이 만든 초안이다. 무엇을·어디에(값)만 적고, 어떻게·언제(절차)는 내 .gitlab-ci.yml 이 맡는다.
# apps 의 deployment·container·image·port(컨테이너 포트)는 `kubectl get deploy` 로 확인해 실제 값으로 맞춘다 (팀배포 실습가이드 3절).
version: 2
team: { id: 260, class: 43, account: pioneer7 }
target: { kind: k8s, server: camp-host, namespace: pioneer7, domain: p7.axcamp.com }
project:
  type: ml
  app: ta-life-games
  gitlab: pioneer7/ta-life-games
  branch: main
apps:
  - { name: web, dir: frontend, deployment: ta-life-games-web, container: web, image: pioneer7/ta-life-games-web, port: 8080, host_port: 9507, health: / }
  - { name: api, dir: backend, deployment: ta-life-games-api, container: api, image: pioneer7/ta-life-games-api, port: 8000, host_port: 9527, health: /health }
ml:
  data: data/
  pipeline: "make pipeline"
  gate: { metric: f1, min: 0.8, vs_champion: true }
  mlflow: { uri_env: MLFLOW_TRACKING_URI, host_port: 5207, experiment: ta-life-games, model: ta-life-games }
images:          # camp-host 에 이미 있는 이미지만 쓴다 — 내려받지 않으니 imagePullPolicy 를 반드시 적는다
  pull_policy: IfNotPresent
  web: { base: nginxinc/nginx-unprivileged:1.27-alpine }          # frontend/Dockerfile 의 FROM
  api: { base: python:3.12-slim }          # backend/Dockerfile 의 FROM
  db: { image: postgres:16-alpine, port: 5432, env: [POSTGRES_PASSWORD], secret: abc-db }   # 비밀번호는 Secret 에서 env 로
resources: { request_memory: 1Gi, limit_memory: 2Gi, cpu: 1 }
db: { secret: abc-db }          # 값은 Secret 에만 있다
deploy: { mode: manual }
```
