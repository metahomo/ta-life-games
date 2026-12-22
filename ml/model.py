"""모델 정의와 내보내기 — 학습(train.py)·평가(evaluate.py)가 같이 쓴다.

모델 = char n-gram TF-IDF + 로지스틱 회귀(파이프라인 하나). API(Node)는 이 모델을 JSON 한 파일로 읽어
같은 계산(backend/src/ml/egoClassifier.ts)을 한다 — 학습은 여기서, API 는 읽기만.
내보낸 JSON 에는 같은 계산이 맞는지 확인할 «대조 문장»(fixtures)과 기대 확률을 함께 넣는다.
"""
from __future__ import annotations

import json
import re
import time

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import Pipeline

FIXTURES = ["싫어. 내가 왜 해야 돼?", "괜찮아, 내가 도와줄게.", "회의는 몇 시에 시작하나요?", "와 신난다!", "죄송해요… 제가 잘못했어요."]


def build(params: dict) -> Pipeline:
    return Pipeline([
        ("tfidf", TfidfVectorizer(analyzer=params.get("analyzer", "char_wb"), ngram_range=(params["ngram_min"], params["ngram_max"]),
                                  min_df=params["min_df"], sublinear_tf=params["sublinear_tf"], lowercase=True)),
        ("clf", MultinomialNB(alpha=params["alpha"]) if params.get("algo") == "nb"
                else LogisticRegression(C=params["C"], max_iter=2000, class_weight="balanced")),
    ])


def export(pipe: Pipeline, meta: dict) -> dict:
    tf: TfidfVectorizer = pipe.named_steps["tfidf"]
    clf = pipe.named_steps["clf"]
    # 둘 다 «선형 점수 → softmax» 다: LR = coef_·intercept_, 나이브 베이즈 = feature_log_prob_·class_log_prior_
    W, b = (clf.feature_log_prob_, clf.class_log_prior_) if isinstance(clf, MultinomialNB) else (clf.coef_, clf.intercept_)
    vocab = {k: int(v) for k, v in tf.vocabulary_.items()}
    probs = pipe.predict_proba(FIXTURES)
    return {
        "format": "ta-life-games/tfidf-lr/v1",
        **meta,
        "classes": [str(c) for c in clf.classes_],
        "vectorizer": {"analyzer": tf.analyzer, "ngram_range": list(tf.ngram_range), "lowercase": True,
                       "sublinear_tf": bool(tf.sublinear_tf), "norm": "l2"},
        "vocabulary": vocab,
        "idf": [round(float(x), 9) for x in tf.idf_],
        "algo": "nb" if isinstance(clf, MultinomialNB) else "lr",
        "coef": [[round(float(x), 9) for x in row] for row in W],
        "intercept": [round(float(x), 9) for x in b],
        "fixtures": [{"text": t, "probs": [round(float(p), 6) for p in row]} for t, row in zip(FIXTURES, probs)],
    }


# ── 내보낸 JSON 만으로 예측(평가·챔피언 비교용) — API 의 TS 계산과 같은 식 ─────────────────
def _char_wb(text: str, lo: int, hi: int) -> list[str]:
    out: list[str] = []
    for w in text.split():  # sklearn _char_wb_ngrams 와 같다(빈 문장은 n-gram 0개)
        w = f" {w} "
        for n in range(lo, hi + 1):
            off = 0
            out.append(w[off:off + n])
            while off + n < len(w):
                off += 1
                out.append(w[off:off + n])
            if off == 0:
                break
    return out


_TOKEN = re.compile(r"(?u)\b\w\w+\b")  # sklearn 기본 token_pattern(두 글자 이상 단어)


def _word(text: str, lo: int, hi: int) -> list[str]:
    toks = _TOKEN.findall(text)
    return [" ".join(toks[i:i + n]) for n in range(lo, hi + 1) for i in range(len(toks) - n + 1)]


def predict_json(m: dict, texts: list[str]) -> np.ndarray:
    v, idf, coef, b = m["vocabulary"], np.array(m["idf"]), np.array(m["coef"]), np.array(m["intercept"])
    lo, hi = m["vectorizer"]["ngram_range"]
    grams = _word if m["vectorizer"].get("analyzer", "char_wb") == "word" else _char_wb
    res = []
    for t in texts:
        x = np.zeros(len(idf))
        for g in grams(t.lower(), lo, hi):
            i = v.get(g)
            if i is not None:
                x[i] += 1
        if m["vectorizer"]["sublinear_tf"]:
            x[x > 0] = 1 + np.log(x[x > 0])
        x *= idf
        n = np.linalg.norm(x)
        if n > 0:
            x /= n
        z = coef @ x + b
        z = np.exp(z - z.max())
        res.append(z / z.sum())
    return np.array(res)


def latency_p95_ms(m: dict, texts: list[str], rounds: int = 3) -> float:
    ts = []
    for _ in range(rounds):
        for t in texts:
            s = time.perf_counter()
            predict_json(m, [t])
            ts.append((time.perf_counter() - s) * 1000)
    return float(np.percentile(ts, 95))


def dumps(m: dict) -> str:
    return json.dumps(m, ensure_ascii=False, separators=(",", ":"))
