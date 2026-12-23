"""실제 사람이 쓴 문장 — 받기 → 연구자 라벨 → 시험용 분리 → 채점. 모두 이 서버 안에서만 한다.

  make real-intake FILE=<csv>   동의한 문장만 받아 연락처를 가리고 review.csv 에 더한다(라벨 칸은 비워 둔다)
  make real-status              라벨이 얼마나 찼는지
  make real-freeze              라벨이 다 차면 시험용/학습용으로 나누고 시험용을 얼린다(한 번만)
  make real-eval                운영 모델을 실제 문장으로 채점하고, 실제 문장을 학습에 더했을 때와 비교한다(등록·배포 없음)

입력 csv: writer(가명), consent(Y), text. 저장소가 공개라서 문장은 data/real/(gitignore, 이미지에도 없음)에만 둔다.
출력에는 건수와 점수만 쓴다 — 문장을 화면에 찍지 않는다.
나누기는 «사람» 단위다: 같은 사람의 말투가 학습과 시험에 함께 있으면 점수가 부풀려진다.
"""
from __future__ import annotations

import csv
import hashlib
import io
import json
import os
import re
import sys
from collections import Counter

from prepare import DATA, LABELS, ROOT, SEED, norm, read_csv, sha8

REAL = os.environ.get("REAL_DIR", os.path.join(DATA, "real"))
FIELDS = ["id", "writer", "text", "label", "note"]
TEST_SHARE = 0.5   # 문장 기준. 먼저 «얼마나 맞히는지» 를 알아야 하므로 시험용을 넉넉히 둔다
MASKS = [(re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+"), "[메일]"),
         (re.compile(r"(?<!\d)\d{6}[- ]?[1-8]\d{6}(?!\d)"), "[번호]"),
         (re.compile(r"(?<!\d)\d{2,4}[- .]?\d{3,4}[- .]?\d{4}(?!\d)"), "[번호]")]


def path(name: str) -> str:
    return os.path.join(REAL, name)


def save(name: str, rows: list[dict]) -> None:
    os.makedirs(REAL, exist_ok=True)
    os.chmod(REAL, 0o700)
    tmp = path(name + ".tmp")
    # utf-8-sig: 엑셀에서 한글이 깨지지 않게
    with open(os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=FIELDS, lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    os.replace(tmp, path(name))


def load(name: str) -> list[dict]:
    return parse(path(name)) if os.path.exists(path(name)) else []


def parse(p: str) -> list[dict]:
    with open(p, "rb") as f:
        raw = f.read()
    try:
        s = raw.decode("utf-8-sig")
    except UnicodeDecodeError:
        s = raw.decode("cp949")  # 한글 엑셀의 «CSV» 저장
    return [{(k or "").strip(): (v or "").strip() if not isinstance(v, list) else "" for k, v in r.items()}
            for r in csv.DictReader(io.StringIO(s))]


def mask(t: str) -> str:
    for rx, to in MASKS:
        t = rx.sub(to, t)
    return t


def h(s: str) -> str:
    return hashlib.sha256(f"{SEED}:{s}".encode()).hexdigest()


def intake(src: str) -> Counter:
    rows = parse(src)
    if not rows or not {"writer", "consent", "text"} <= set(rows[0]):
        sys.exit("✘ 첫 줄에 writer,consent,text 세 칸이 있어야 한다")
    if os.path.exists(path("test.csv")):
        sys.exit("✘ 시험용을 이미 얼렸다 — 새로 모은 문장은 REAL_DIR 을 새 폴더로 지정해 따로 모은다")
    kept = load("review.csv")
    seen = {r["text"] for r in kept}
    synth = {r["text"] for n in ("train.csv", "val.csv", "test.csv", "recent.csv") for r in read_csv(os.path.join(DATA, n))}
    c: Counter = Counter()
    new = []
    for r in rows:
        text = mask(norm(r["text"]))
        if r["consent"].upper() != "Y":
            c["동의 없음(버림)"] += 1
        elif not r["writer"] or not text:
            c["빈칸(버림)"] += 1
        elif text in seen or text in synth:
            c["이미 있는 문장(버림)"] += 1
        else:
            seen.add(text)
            c["받음"] += 1
            c["연락처 가림"] += text != norm(r["text"])
            new.append({"id": h(text)[:10], "writer": r["writer"], "text": text, "label": "", "note": ""})
    # 작성자끼리 뭉치지 않게 섞는다. 모델 예측은 보여 주지 않는다 — 보면 라벨이 그쪽으로 끌린다
    save("review.csv", kept + sorted(new, key=lambda r: r["id"]))
    return c


def check(rows: list[dict]) -> tuple[int, list[str]]:
    blank = sum(not r["label"] for r in rows)
    return blank, [r["id"] for r in rows if r["label"] and r["label"] not in LABELS + ["X"]]


def status() -> None:
    rows = load("review.csv")
    blank, bad = check(rows)
    n = Counter(r["label"] for r in rows if r["label"])
    print(f"실제 문장 {len(rows)} · 작성자 {len({r['writer'] for r in rows})}명 · 라벨 남음 {blank} · 잘못된 라벨 {len(bad)} {bad[:5]}")
    print("  " + " · ".join(f"{k} {n[k]}" for k in LABELS) + f" · 제외(X) {n['X']}")


def split(rows: list[dict]) -> tuple[list[dict], list[dict]]:
    size = Counter(r["writer"] for r in rows)
    test: set[str] = set()
    got = 0
    for w in sorted(size, key=h):
        if got >= len(rows) * TEST_SHARE or len(test) == len(size) - 1:
            break
        test.add(w)
        got += size[w]
    return [r for r in rows if r["writer"] in test], [r for r in rows if r["writer"] not in test]


def freeze() -> None:
    if os.path.exists(path("test.csv")):
        sys.exit("✘ 이미 얼렸다. 결과를 본 뒤 다시 나누면 시험이 아니다")
    rows = load("review.csv")
    blank, bad = check(rows)
    if not rows or blank or bad:
        sys.exit(f"✘ 아직 나눌 수 없다: 문장 {len(rows)} · 라벨 남음 {blank} · 잘못된 라벨 {bad[:5]}")
    rows = [r for r in rows if r["label"] != "X"]
    if len({r["writer"] for r in rows}) < 2:
        sys.exit("✘ 작성자가 2명 이상이어야 사람 단위로 나눌 수 있다")
    test, train = split(rows)
    save("train.csv", train)
    save("test.csv", test)
    with open(path("REAL.json"), "w", encoding="utf-8") as f:
        json.dump({"test_sha8": sha8(path("test.csv")), "n_test": len(test), "n_train": len(train)}, f)
    for name, part in (("시험용", test), ("학습용", train)):
        n = Counter(r["label"] for r in part)
        print(f"✔ {name} {len(part)}문장 · {len({r['writer'] for r in part})}명 — " + " · ".join(f"{k} {n[k]}" for k in LABELS))
    thin = [k for k in LABELS if sum(r["label"] == k for r in test) < 10]
    if thin:
        print(f"  주의: 시험용이 10문장 미만인 유형 {thin} — 이 유형의 점수는 믿기 어렵다")


def score(y: list[str], p: list[str]) -> dict:
    """macro-F1(시험용에 정답이 있는 유형만)과 부트스트랩 95% 구간."""
    import numpy as np
    from sklearn.metrics import f1_score

    labs = [k for k in LABELS if k in y]
    f1 = lambda a, b: float(f1_score(a, b, labels=labs, average="macro", zero_division=0))
    ya, pa, rng = np.array(y), np.array(p), np.random.default_rng(SEED)
    boot = [f1(ya[i], pa[i]) for i in (rng.integers(0, len(ya), len(ya)) for _ in range(1000))]
    lo, hi = np.percentile(boot, [2.5, 97.5])
    return {"f1": f1(y, p), "lo": float(lo), "hi": float(hi), "acc": float((ya == pa).mean()), "labels": labs}


def evaluate() -> None:
    from model import build, predict_json
    from settings import load_params

    if not os.path.exists(path("REAL.json")):
        sys.exit("✘ 먼저 make real-freeze")
    if sha8(path("test.csv")) != json.load(open(path("REAL.json"), encoding="utf-8"))["test_sha8"]:
        sys.exit("✘ 얼린 실제 시험용(test.csv)이 바뀌었다")
    test, extra = load("test.csv"), load("train.csv")
    X, y = [r["text"] for r in test], [r["label"] for r in test]
    m = json.load(open(os.path.join(ROOT, "models", "champion.json"), encoding="utf-8"))
    base = [r for n in ("train.csv", "val.csv") for r in read_csv(os.path.join(DATA, n))]
    algo = load_params()[0][m["candidate"]]  # 운영과 같은 알고리즘 — 달라지는 것은 데이터뿐
    fit = lambda rows: list(build(algo).fit([r["text"] for r in rows], [r["label"] for r in rows]).predict(X))
    runs = {
        f"운영 {m['model_version']}": [m["classes"][i] for i in predict_json(m, X).argmax(1)],
        f"합성 {len(base)} 만(대조)": fit(base),
        f"합성 {len(base)} + 실제 {len(extra)}": fit(base + extra),
    }
    print(f"실제 시험용 {len(X)}문장 (합성 시험셋에서 운영 모델 f1 {m['f1']:.3f})")
    for name, p in runs.items():
        s = score(y, p)
        print(f"  {name:<28} f1 {s['f1']:.3f} [95% {s['lo']:.3f}~{s['hi']:.3f}] · 정확도 {s['acc']:.3f}")
    print("  운영 모델이 유형별로 맞힌 수: " + " · ".join(
        f"{k} {sum(a == b == k for a, b in zip(y, next(iter(runs.values()))))}/{y.count(k)}" for k in LABELS if k in y))


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "intake" and len(sys.argv) == 3:
        print(" · ".join(f"{k} {v}" for k, v in intake(sys.argv[2]).items()))
        status()
    elif cmd in ("status", "freeze", "eval"):
        {"status": status, "freeze": freeze, "eval": evaluate}[cmd]()
    else:
        sys.exit(__doc__)
