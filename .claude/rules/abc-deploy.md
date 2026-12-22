<!-- abc-ddbm:managed · DDBM(abc.sumzip.com) Deploy 화면에서 배포 설정을 저장할 때마다 다시 쓴다. 직접 고치려면 이 줄을 지우세요 — 그 뒤로 DDBM 은 이 파일을 덮지 않고 abc-deploy.ddbm.md 로 따로 씁니다. -->
# 배포 환경 계약 — `.abc/deploy.yaml` (계약 v1 · 0c338167)

이 프로젝트가 «무엇을·어디에» 배포되는지는 `.abc/deploy.yaml` 이 정본이다. 팀이 DDBM Deploy 화면에서 저장한 값이다.
`.gitlab-ci.yml`(어떻게·언제)은 팀이 쓰는 파일이고, 계약 값은 yq 로 읽는다.

speckit(/speckit.specify · /speckit.plan · /speckit.tasks · /speckit.implement)으로 기능을 설계·구현할 때:

1. plan.md 의 Technical Context 에 `.abc/deploy.yaml` 의 값을 그대로 옮겨 적는다 — project.type, project.app, apps 의 port(컨테이너 포트)·host_port·image, target(서버·namespace), deploy.mode, (ML 팀이면) ml.data·ml.gate.
2. 앱 이름·포트·이미지 이름·namespace 를 새로 지어내지 않는다. 계약과 다른 값이 필요하면 코드가 아니라 DDBM 에서 설정을 바꾸고 다시 저장한다.
3. 컨테이너 안의 서버는 apps[].port 에서 0.0.0.0 으로 듣는다. host_port 는 외부 주소가 쓰는 호스트 포트다.
4. DB 접속 값은 계약에 없다(Secret 에만 있다). 코드에 비밀번호를 적지 않는다.
5. deploy.mode 가 manual 이면 배포 작업은 승인(수동 실행) 뒤에만 돈다 — tasks.md 에 자동 배포를 넣지 않는다.
6. 이 파일과 `.abc/deploy.yaml` 은 커밋해도 된다. 계약을 바꿀 때는 DDBM 에서 저장한다.

## 저장 시점의 계약 전문

```yaml
# .abc/deploy.yaml — DDBM 이 만든 초안이다. 무엇을·어디에(값)만 적고, 어떻게·언제(절차)는 내 .gitlab-ci.yml 이 맡는다.
# apps 의 deployment·container·image·port(컨테이너 포트)는 `kubectl get deploy` 로 확인해 실제 값으로 맞춘다 (팀배포 실습가이드 3절).
version: 1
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
resources: { request_memory: 1Gi, limit_memory: 2Gi, cpu: 1 }
db: { secret: abc-db }          # 값은 Secret 에만 있다
deploy: { mode: manual }
```
