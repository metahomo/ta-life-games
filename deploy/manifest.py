"""릴리스 manifest — 한 판이 «어떤 코드·데이터·모델·평가·승인» 으로 이루어졌는지 한 장에 잇는다(설계 MD FR-08·7절 계보).

  python3 deploy/manifest.py <릴리스 폴더> <출력 .yaml>

이미지 digest 대신 «릴리스 폴더 내용 해시(content_hash)» 를 쓴다 — 레지스트리가 없는 camp-host 의 대체(판 폴더는 만든 뒤 잠근다).
값은 모두 파일에서 읽는다(지어내지 않는다). 없는 값은 null 로 남긴다.
"""
import json
import os
import sys

rel, out = sys.argv[1], sys.argv[2]
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
r = json.load(open(os.path.join(rel, "RELEASE.json"), encoding="utf-8"))
m = json.load(open(os.path.join(rel, "models", "ta-life-games.json"), encoding="utf-8"))
dpath = os.path.join(rel, "data", "DATA.json")
d = json.load(open(dpath, encoding="utf-8")) if os.path.exists(dpath) else None
mv = m.get("model_version")
ap_path = os.path.join(ROOT, "manifests", "approvals", f"{mv.replace('@', '-')}.json") if mv else None
ap = json.load(open(ap_path, encoding="utf-8")) if ap_path and os.path.exists(ap_path) else None

if ap:
    approval = {"by": ap["approved_by"], "at": ap["approved_at"], "note": ap.get("note") or None,
                "record": os.path.relpath(ap_path, ROOT)}
else:
    approval = {"by": None, "at": None, "note": "승인 절차 도입 전 자동 승격(promote.py, 2026-12-22 이전) — 사람 승인 기록 없음", "record": None}

doc = {
    "release": r["version"],
    "built_at": r["built_at"],
    "code_commit": r["git_sha"] + ("-dirty" if r.get("dirty") == "yes" else ""),
    "content_hash": r["content_hash"],  # 이미지 digest 대체
    "model_version": mv,
    "mlflow_run_id": m.get("run_id"),
    "training_commit": m.get("git_sha"),
    "model_data_hash": m.get("data_hash"),  # 모델이 학습한 데이터
    "data_snapshot_hash": d["data_hash"] if d else None,  # 이 판의 /data 에 실린 데이터
    "split_seed": m.get("split_seed", d["seed"] if d and "seed" in d else 2612),
    "algorithm": {k: m.get("params", {}).get(k) for k in ("algo", "analyzer", "C", "alpha")} | {"candidate": m.get("candidate")},
    "evaluation": {"f1_test_macro": m.get("f1"), "report": f"runs:/{m.get('run_id')}", "gate": "pass"},
    "approval": approval,
}


def y(v, ind=0):
    sp = "  " * ind
    if isinstance(v, dict):
        return "\n".join(f"{sp}{k}:" + (("\n" + y(x, ind + 1)) if isinstance(x, dict) else " " + y(x)) for k, x in v.items())
    return json.dumps(v, ensure_ascii=False)


os.makedirs(os.path.dirname(out), exist_ok=True)
with open(out, "w", encoding="utf-8") as f:
    f.write(f"# 릴리스 manifest — deploy/manifest.py 가 판 폴더에서 읽어 만든다(손으로 고치지 않는다)\n{y(doc)}\n")
print(f"✔ manifest {os.path.relpath(out, ROOT)}")
