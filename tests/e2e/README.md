# 브라우저 확인(T071)

도메인 https://p7.axcamp.com 에서 역할별 화면과 학습자 회차 흐름을 헤드리스 브라우저로 확인한다.

```bash
cd tests/e2e && npm i playwright-core axe-core   # 처음 한 번
CHROME=<headless_shell 또는 chromium 경로> PW=<SEED_DEMO_PASSWORD> node shots.mjs   # 역할별 화면 11개 + 콘솔 오류 수
CHROME=... PW=... node flow.mjs        # 학습자: 고지 → 힌트·포착·삼각형 → 키보드 선택 → 탈출 → 돌아보기 → 잠금
CHROME=... PW=... VW=390 node axe.mjs   # 접근성(axe-core, WCAG 2 A·AA) 화면 11개, VW=1360(기본)·390 두 번
```
