"""운영 승인 — 사람이 명령으로 한다. 등록된 판을 champion 으로 올리고, API 가 읽을 models/ta-life-games.json 을 그 판으로 바꾸고,
승인 기록 manifests/approvals/ta-life-games-v<판>.json 을 남긴다(누가·언제·무엇을 근거로·이전 champion).

  python approve.py <판> <승인자> [근거]        승인 (Makefile: make approve V=5 BY=pioneer7 NOTE='...')
  python approve.py --rollback <판> <승인자>    champion 을 옛 판으로 되돌림(기록 남김)
  python approve.py --fetch-champion            지금 champion 의 모델 파일만 models/ 에 받는다(코드만 바뀐 판·CI 빌드용)

승인 조건: 그 판의 학습 run 에 gate=pass 태그가 있어야 한다(게이트 탈락 판은 승인할 수 없다).
"""
from __future__ import annotations

import datetime as dt
import json
import os
import shutil
import sys
import tempfile

import mlflow
from mlflow import MlflowClient

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODEL = os.environ.get("MLFLOW_MODEL", "ta-life-games")
DEST = os.path.join(ROOT, "models", "ta-life-games.json")
APPROVALS = os.path.join(ROOT, "manifests", "approvals")


def write_model_file(c: MlflowClient, version: str) -> dict:
    mv = c.get_model_version(MODEL, version)
    p = mlflow.artifacts.download_artifacts(run_id=mv.run_id, artifact_path="export/candidate.json", dst_path=tempfile.mkdtemp())
    m = json.load(open(p, encoding="utf-8"))
    m["model_version"] = f"{MODEL}@v{version}"
    m["f1"] = round(float(c.get_run(mv.run_id).data.metrics["f1"]), 4)
    os.makedirs(os.path.dirname(DEST), exist_ok=True)
    with open(DEST + ".tmp", "w", encoding="utf-8") as f:
        json.dump(m, f, ensure_ascii=False, separators=(",", ":"))
    shutil.move(DEST + ".tmp", DEST)
    # 저장소에 커밋하는 champion 사본 — CI 게이트가 이것과 비교한다(CI 의 MLflow 는 일회용이라 champion 이 없다)
    if not os.environ.get("CI"):
        shutil.copyfile(DEST, os.path.join(ROOT, "models", "champion.json"))
    return m


def champion_version(c: MlflowClient) -> str | None:
    try:
        return c.get_model_version_by_alias(MODEL, "champion").version
    except Exception:
        return None


def main() -> None:
    c = MlflowClient()
    a = sys.argv[1:]
    if a[:1] == ["--fetch-champion"]:
        v = champion_version(c)
        if not v:
            sys.exit("✘ champion 이 없습니다")
        write_model_file(c, v)
        print(f"✔ champion {MODEL}@v{v} → {os.path.relpath(DEST, ROOT)}")
        return
    rollback = a[:1] == ["--rollback"]
    if rollback:
        a = a[1:]
    if len(a) < 2 or not a[1].strip():
        sys.exit("사용법: approve.py [--rollback] <판> <승인자> [근거] — 승인자는 사람 이름(빈칸 불가)")
    version, by, note = a[0], a[1].strip(), (a[2] if len(a) > 2 else "")
    mv = c.get_model_version(MODEL, version)
    run = c.get_run(mv.run_id)
    if run.data.tags.get("gate") != "pass":
        sys.exit(f"✘ v{version} 의 학습 run 은 게이트 통과 기록이 없습니다(gate={run.data.tags.get('gate')}) — 승인할 수 없다")
    prev = champion_version(c)
    c.set_registered_model_alias(MODEL, "champion", version)
    now = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    c.set_model_version_tag(MODEL, version, "status", "champion")
    c.set_model_version_tag(MODEL, version, "approved_by", by)
    c.set_model_version_tag(MODEL, version, "approved_at", now)
    write_model_file(c, version)
    rec = {
        "model_version": f"{MODEL}@v{version}", "action": "rollback" if rollback else "approve",
        "approved_by": by, "approved_at": now, "note": note,
        "previous_champion": f"{MODEL}@v{prev}" if prev else None,
        "run_id": mv.run_id, "data_hash": run.data.tags.get("data_hash"), "training_commit": run.data.tags.get("git_sha"),
        "evaluation": {"gate": "pass", "f1": run.data.metrics.get("f1"), "val_f1": run.data.metrics.get("val_f1"),
                       "recent_f1": run.data.metrics.get("recent_f1"), "champion_f1_at_gate": run.data.metrics.get("champion_f1"),
                       "p95_ms": run.data.metrics.get("p95_ms"), "report": f"runs:/{mv.run_id}"},
    }
    os.makedirs(APPROVALS, exist_ok=True)
    path = os.path.join(APPROVALS, f"{MODEL}-v{version}.json")
    if os.path.exists(path):  # 같은 판을 다시 승인(되돌리기 뒤 재승인 등)하면 기록을 덮지 않고 뒤에 붙인다
        old = json.load(open(path, encoding="utf-8"))
        rec = {"history": (old.get("history") or [{k: v for k, v in old.items() if k != "history"}]) + [rec], **rec}
    with open(path, "w", encoding="utf-8") as f:
        json.dump(rec, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"✔ {'되돌림' if rollback else '승인'} {MODEL}@v{version} → champion (이전 {prev and 'v' + prev}) · 승인자 {by} · 기록 {os.path.relpath(path, ROOT)}")
    print(f"  모델 파일 갱신: {os.path.relpath(DEST, ROOT)} → 다음 릴리스(VERSION 올리고 deploy/release.sh)에 실린다")


if __name__ == "__main__":
    main()
