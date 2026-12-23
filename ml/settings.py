"""gate.yaml·params.yaml 을 읽는 한 곳. 값이 빠졌거나 계약(.abc/deploy.yaml)과 다르면 멈춘다."""
from __future__ import annotations

import os
import sys

import yaml

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GATE_KEYS = {"metric", "f1_min", "vs_champion", "baseline", "p95_ms_max", "model_mb_max", "train_sec_max", "test_sha8"}


def _read(*path: str) -> dict:
    with open(os.path.join(ROOT, *path), encoding="utf-8") as f:
        return yaml.safe_load(f)


def check_gate(gate: dict, contract: dict) -> list[str]:
    """어긋난 점 목록(없으면 빈 목록)."""
    bad = [f"gate.yaml 의 항목이 다릅니다: {sorted(GATE_KEYS ^ set(gate))}"] if set(gate) != GATE_KEYS else []
    want = {"metric": contract["metric"], "f1_min": contract["min"], "vs_champion": contract["vs_champion"]}
    return bad + [f"{k}: gate.yaml {gate.get(k)} ≠ 계약 {v}" for k, v in want.items() if gate.get(k) != v]


def load_gate() -> dict:
    gate = _read("gate.yaml")
    bad = check_gate(gate, _read(".abc", "deploy.yaml")["ml"]["gate"])
    if bad:
        sys.exit("✘ 게이트 설정 오류 — " + " / ".join(bad))
    return gate


def load_params() -> tuple[dict, str]:
    p = _read("params.yaml")
    return p["candidates"], p["default"]
