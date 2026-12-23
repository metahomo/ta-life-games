"""운영 확인 — 도메인의 /api/health 가 저장소와 같은 판·모델·데이터인지 본다(읽기만). 하나라도 다르면 exit 1.

  python3 deploy/verify.py <주소> [판]     판을 안 주면 VERSION 파일
"""
import json
import os
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
read = lambda *p: open(os.path.join(ROOT, *p), encoding="utf-8").read()
url = sys.argv[1].rstrip("/") + "/api/health"
want = {
    "version": sys.argv[2] if len(sys.argv) > 2 else read("VERSION").strip(),
    "model_version": json.loads(read("models", "champion.json"))["model_version"],
    "data_hash": json.loads(read("data", "DATA.json"))["data_hash"],
    "status": "ok", "db": "ok", "classifier": "ok",
}
h: dict = {}
for _ in range(10):  # 교체 직후에는 종료 대기 중인 옛 파드가 답할 수 있다 → 최대 30초쯤 기다린다
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "ta-life-games-verify"}), timeout=5) as r:
            h = json.load(r)
    except Exception as e:
        h = {"status": f"응답 없음({e})"}
    if all(h.get(k) == v for k, v in want.items()):
        break
    time.sleep(2)
bad = 0
for k, v in want.items():
    ok = h.get(k) == v
    bad += not ok
    print(f"  {'✔' if ok else '✘'} {k}: {h.get(k)}" + ("" if ok else f" (기대 {v})"))
print("✔ 운영이 저장소와 같다" if not bad else f"✘ {bad}개가 다르다 — 배포가 끝났는지 보고, 장애면 make rollback")
sys.exit(1 if bad else 0)
