#!/usr/bin/env python3
"""Build data/concepts-l12.json: one entry per Gemma Scope 2 concept (layer 12, 16k, l0_medium).

Source: Neuronpedia's public export for gemma-3-270m-it / 12-gemmascope-2-res-16k. That is exactly
google/gemma-scope-2-270m-it resid_post/layer_12_width_16k_l0_medium (its top output tokens match our
local w_dec x unembedding 400/400). Each entry is [label, words, freq]:
  label  Neuronpedia auto-interp explanation ("" if none)
  words  up to 5 clean top output words (what pushing this concept makes the model say)
  freq   fraction of tokens it fires on (used to hide always-on concepts)
  name   2-3 display words picked from `words` (dictionary words first, near-duplicates merged)
  fits   1 if the Neuronpedia label agrees with the output words (then it is shown as a subtitle)

  python3 tools/build_concepts.py              # downloads ~30 MB once, writes data/concepts-l12.json
  python3 tools/build_concepts.py --cache DIR  # reuse/keep the raw export in DIR
"""

import argparse
import ast
import gzip
import json
import os
import re
import tempfile
import urllib.request

BASE = "https://neuronpedia-datasets.s3.us-east-1.amazonaws.com/v1/gemma-3-270m-it/12-gemmascope-2-res-16k"
N = 16384
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# Hand-picked display names where the automatic pick reads badly (labels and words stay untouched)
NAME_OVERRIDES = {2361: ["France", "Paris"], 3265: ["Cricket", "Batsman"], 2392: ["Dog", "Canine"]}
WORD = re.compile(r"^(?:[A-Za-z][A-Za-z'\-]*[A-Za-z]|[A-Za-z]|\d+)$")


def fetch_all(kind, cache):
    os.makedirs(os.path.join(cache, kind), exist_ok=True)
    i, out = 0, []
    while True:
        path = os.path.join(cache, kind, f"batch-{i}.jsonl.gz")
        if not os.path.exists(path):
            try:
                urllib.request.urlretrieve(f"{BASE}/{kind}/batch-{i}.jsonl.gz", path)
            except Exception:
                break
        try:
            with gzip.open(path, "rt") as fh:
                out.extend(json.loads(line) for line in fh)
        except OSError:  # S3 returns an XML error page past the last batch
            os.remove(path)
            break
        i += 1
    print(f"{kind}: {i} batches, {len(out)} rows")
    return out


def clean_words(tokens):
    seen, words = set(), []
    for t in tokens:
        w = t.strip()
        if not WORD.match(w) or (len(w) < 2 and not w.isdigit()):
            continue
        if w.lower() in seen:
            continue
        seen.add(w.lower())
        words.append(w)
    return words[:5]


def load_dict():
    try:
        with open("/usr/share/dict/words") as fh:
            return {w.strip().lower() for w in fh}
    except OSError:
        return set()


def display_name(words, english):
    def real(w):
        return w.isdigit() or w.lower() in english

    groups = {}
    for w in words:  # Paris / Parisi / Parisian -> Paris (first dictionary word of each group)
        key = w.lower()[:4]
        if key not in groups or (real(w) and not real(groups[key])):
            groups[key] = w
    picked = list(dict.fromkeys(groups[w.lower()[:4]] for w in words))
    known = [w for w in picked if real(w)]
    name = known[:3] if known else picked[:2]
    return [w[:1].upper() + w[1:] for w in name]


def fits(label, words):
    low = label.lower()
    return int(any((w.isdigit() and w in low) or (len(w) >= 3 and w.lower()[:4] in low) for w in words))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default=None)
    args = ap.parse_args()
    cache = args.cache or tempfile.mkdtemp(prefix="np-l12-")
    labels = {int(r["index"]): r["description"].strip() for r in fetch_all("explanations", cache)}
    english = load_dict()
    concepts = [["", [], 0.0, [], 0] for _ in range(N)]
    for r in fetch_all("features", cache):
        i = int(r["index"])
        pos = r["pos_str"]
        pos = ast.literal_eval(pos) if isinstance(pos, str) else pos
        label, words = labels.get(i, ""), clean_words(pos[:10])
        if any(w.isdigit() for w in words[:2]) and re.search(r"\b(numbers?|digits?|numeric|numerals?)\b", label.lower()):
            ok = 1
        else:
            ok = fits(label, words)
        name = NAME_OVERRIDES.get(i) or display_name(words, english)
        concepts[i] = [label, words, round(float(r["frac_nonzero"]), 6), name, ok]
    out = dict(
        model="google/gemma-3-270m-it",
        sae="google/gemma-scope-2-270m-it resid_post/layer_12_width_16k_l0_medium",
        layer=12,
        source="Neuronpedia export 12-gemmascope-2-res-16k (labels by gemini-2.5-flash-lite)",
        fields=["label", "words", "freq", "name", "fits"],
        concepts=concepts,
    )
    path = os.path.join(HERE, "data", "concepts-l12.json")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"wrote {path} ({os.path.getsize(path) / 1e6:.1f} MB), {sum(1 for c in concepts if c[0])} labelled")


if __name__ == "__main__":
    main()
