#!/usr/bin/env python3
"""Concept Dials server: Gemma 3 270M + one Gemma Scope 2 SAE, running on this laptop.

  ./start.sh                     # http://127.0.0.1:8792  (page + API; Ctrl+C to stop)
  ./start.sh --selftest          # also run the starter examples before/after once loaded
  ./start.sh --selftest --record # ...and save them to data/recorded.json (offline fallback)

The SAE splits layer 12's 640 numbers into 16,384 concepts. A dial sets one concept's strength while
Gemma reads the question: level L (0-15) -> at every question token, that concept's contribution becomes
L/10 x |h| (the size of the whole thought at that token). 0 = concept removed, 10 = as big as everything
else combined. The answer is then written normally from that edited understanding.
  h <- h + (L/10 * |h| - a) * w_dec        (a = the concept's own activation, w_dec = its unit direction)

API (CORS open, loopback only, stateless: every request carries its own dials):
  GET  /api/state
  POST /api/ask     {prompt, dials: [[id, level], ...], concepts: bool}
  GET  /api/search?q=japan
  GET  /api/concept?id=692
"""

import argparse
import glob
import json
import math
import os
import re
import sys
import threading
import time
import traceback
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

os.environ.setdefault("HF_HUB_OFFLINE", "1")
os.environ.setdefault("TOKENIZERS_PARALLELISM", "false")
os.environ.setdefault("PYTORCH_ENABLE_MPS_FALLBACK", "1")

HERE = os.path.dirname(os.path.abspath(__file__))
MODEL_ID = "google/gemma-3-270m-it"
SAE_REPO = "google/gemma-scope-2-270m-it"
SAE_PATH = "resid_post/layer_12_width_16k_l0_medium/params.safetensors"
LAYER = 12
MAX_LEVEL = 15
MAX_NEW_TOKENS = 48
SHOW_CONCEPTS = 5
NAME_OVERRIDES = {2361: "France · Paris", 104: "India · Indian"}  # short titles for the examples; real label stays in the tooltip
TEMPLATE_TOKENS = {"<bos>", "<start_of_turn>", "<end_of_turn>", "user", "model", "\n", "<eos>", "<pad>"}
STOP = set("a an and are as at be but by can could did do does for from had has have he her his how i if in into is it its "
           "may me might my no not of on or our she should so than that the their them then there these they this to "
           "too us was we were what when where which who why will with would you your".split())


def log(*parts):
    print(time.strftime("%H:%M:%S"), *parts, flush=True)


class Lab:
    def __init__(self, device, dtype):
        self.device_arg, self.dtype_arg = device, dtype
        self.state, self.error = "loading", None
        self.device = self.dtype = None
        self.load_seconds = None
        self.lock = threading.Lock()
        self.dials = None  # [(id, level)] while a request is generating
        self.capture = None
        with open(os.path.join(HERE, "data", "concepts-l12.json")) as fh:
            self.concepts = json.load(fh)["concepts"]

    # ---- loading -------------------------------------------------------------------------------
    def _sae_file(self):
        from huggingface_hub import hf_hub_download

        try:
            return hf_hub_download(SAE_REPO, SAE_PATH)
        except Exception:
            hits = glob.glob(os.path.expanduser(f"~/.cache/huggingface/hub/models--google--gemma-scope-2-270m-it/snapshots/*/{SAE_PATH}"))
            if hits:
                return hits[0]
            raise RuntimeError(f"SAE not cached. Run once online: HF_HUB_OFFLINE=0 ./start.sh  (downloads {SAE_REPO}/{SAE_PATH}, 84 MB)")

    def load(self):
        try:
            import torch
            from safetensors.torch import load_file
            from transformers import AutoModelForCausalLM, AutoTokenizer
            from transformers.utils import logging as hf_logging

            hf_logging.set_verbosity_error()
            self.torch = torch
            if self.device_arg == "auto":
                device = "mps" if torch.backends.mps.is_available() else "cuda" if torch.cuda.is_available() else "cpu"
            else:
                device = self.device_arg
            dtype = torch.float32 if self.dtype_arg == "auto" else getattr(torch, self.dtype_arg)
            t0 = time.time()
            log(f"loading {MODEL_ID} + Gemma Scope 2 layer {LAYER} on {device} ({dtype}) ...")
            self.tok = AutoTokenizer.from_pretrained(MODEL_ID)
            self.model = AutoModelForCausalLM.from_pretrained(MODEL_ID, dtype=dtype).to(device).eval()
            sae = load_file(self._sae_file())
            self.w_enc = sae["w_enc"].to(device, dtype)
            self.b_enc = sae["b_enc"].to(device, dtype)
            self.thr = sae["threshold"].to(device, dtype)
            self.w_dec = sae["w_dec"].to(device, dtype)
            self.device, self.dtype = device, dtype
            self.model.model.layers[LAYER].register_forward_hook(self._hook)
            self._generate("Hi", [], 4)
            self.load_seconds = round(time.time() - t0, 2)
            self.state = "ready"
            log(f"ready in {self.load_seconds}s")
        except Exception as exc:  # surfaced to the page via /api/state
            self.state, self.error = "error", f"{type(exc).__name__}: {exc}"
            traceback.print_exc()

    # ---- the one intervention ------------------------------------------------------------------
    def _encode(self, h):
        pre = h @ self.w_enc + self.b_enc
        return pre * (pre > self.thr)

    def _hook(self, module, inputs, output):
        h = output[0] if isinstance(output, tuple) else output
        if self.capture is not None:
            self.capture.append(h.detach())
        if not self.dials or h.shape[1] == 1:   # only while reading the question (prefill), not on each new token
            return output
        ids = [i for i, _ in self.dials]
        a = self._encode(h)[..., ids]                                  # [b, t, k] each concept's own activation
        target = h.norm(dim=-1, keepdim=True) * self.torch.tensor([lv / 10 for _, lv in self.dials], device=h.device, dtype=h.dtype)
        delta = (target - a) @ self.w_dec[ids]                          # [b, t, 640]
        delta[:, 0] = 0                                                 # leave <bos> alone (it is ~8x larger than any token)
        h = h + delta
        return (h,) + tuple(output[1:]) if isinstance(output, tuple) else h

    def _generate(self, prompt, dials, max_new):
        torch = self.torch
        text = self.tok.apply_chat_template([{"role": "user", "content": prompt}], tokenize=False, add_generation_prompt=True)
        ids = self.tok(text, return_tensors="pt").to(self.device)
        self.dials = dials
        try:
            with torch.inference_mode():
                out = self.model.generate(**ids, max_new_tokens=max_new, do_sample=False, pad_token_id=self.tok.pad_token_id)
        finally:
            self.dials = None
        return out[0], ids["input_ids"].shape[1]

    def ask(self, prompt, dials, want_concepts, max_new=MAX_NEW_TOKENS):
        with self.lock:
            t0 = time.time()
            full, plen = self._generate(prompt, dials, max_new)
            secs = time.time() - t0
            answer = self.tok.decode(full[plen:], skip_special_tokens=True).strip()
            res = dict(answer=answer, seconds=round(secs, 3), tokens=int(full.shape[0] - plen), dials=[[i, lv] for i, lv in dials])
            if want_concepts:
                res["concepts"] = self._active(full)
        log(f"ask {prompt[:50]!r} dials={dials} -> {answer[:70]!r} ({secs:.2f}s)")
        return res

    def _active(self, full):
        """Strongest concepts the model used while reading the question and writing its answer."""
        torch = self.torch
        self.capture = []
        try:
            with torch.inference_mode():
                self.model(full[None])
            h = self.capture[0][0]
        finally:
            self.capture = None
        toks = self.tok.convert_ids_to_tokens(full.tolist())
        keep = [i for i, t in enumerate(toks) if i > 0 and t.replace("▁", " ").strip() and t not in TEMPLATE_TOKENS and t != "\n"]
        h = h[keep]
        level = self._encode(h) / h.norm(dim=-1, keepdim=True) * 10     # same 0-15 scale as the dials
        peak = level.max(0).values
        vals, idx = peak.topk(80)
        out = []
        for v, i in zip(vals.tolist(), idx.tolist()):
            if v <= 0:
                break
            c = self.describe(i)
            if not c["shown"]:
                continue
            freq = max(self.concepts[i][2], 1e-5)
            out.append(dict(c, level=round(v, 2), score=v * -math.log10(freq)))
        out.sort(key=lambda c: -c["score"])
        for c in out:
            del c["score"], c["shown"]
        return out[:SHOW_CONCEPTS]

    # ---- names ---------------------------------------------------------------------------------
    def describe(self, i):
        label, words, freq, name, fits = self.concepts[i]
        content = [w for w in name if w.lower() not in STOP]
        if i in NAME_OVERRIDES:
            title = NAME_OVERRIDES[i]
        elif fits and len(label) <= 40:      # the real Neuronpedia label, when it agrees with what the concept makes Gemma say
            title = label[:1].upper() + label[1:]
        else:
            title = " · ".join(content) or label[:1].upper() + label[1:]
        shown = bool(fits) and bool(content) and freq <= 0.08
        return dict(id=i, name=title, label=label, says=words[:4], shown=shown)

    def search(self, q, k=6):
        q = q.strip().lower()
        if not q:
            return []
        hits = []
        for i, (label, words, freq, name, fits) in enumerate(self.concepts):
            lw = [w.lower() for w in words]
            exact = [j for j, w in enumerate(lw) if w == q or w.rstrip("s") == q.rstrip("s")]
            part = [j for j, w in enumerate(lw) if len(q) >= 3 and w.startswith(q) and j not in exact]
            in_label = bool(re.search(rf"\b{re.escape(q)}", label.lower()))
            if not (exact or (part and in_label)):
                continue
            first = min(exact + part)
            score = 4 * len(exact) + len(part) + (3 - min(first, 3)) + 2 * in_label + fits
            hits.append((-score, first, -freq, i))
        hits.sort()
        out = []
        for *_, i in hits[:k]:
            c = self.describe(i)
            del c["shown"]
            out.append(c)
        return out

    def status(self):
        return dict(state=self.state, error=self.error, model=MODEL_ID, sae=f"{SAE_REPO} {SAE_PATH.rsplit('/', 1)[0]}",
                    layer=LAYER, concepts=len(self.concepts), max_level=MAX_LEVEL, device=self.device,
                    dtype=str(self.dtype).replace("torch.", "") if self.dtype else None, load_seconds=self.load_seconds)


LAB = None


class Handler(SimpleHTTPRequestHandler):
    server_version = "ConceptDials/1.0"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=HERE, **kwargs)

    def log_message(self, fmt, *args):
        pass

    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Access-Control-Allow-Private-Network", "true")
        self.send_header("Access-Control-Max-Age", "600")
        if self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_OPTIONS(self):
        self.send_response(204)
        self.end_headers()

    def _json(self, obj, code=200):
        data = json.dumps(obj, ensure_ascii=False).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _ready(self):
        if LAB.state != "ready":
            self._json(dict(error=f"model {LAB.state}", **LAB.status()), 503)
            return False
        return True

    def do_GET(self):
        url = urlparse(self.path)
        q = parse_qs(url.query)
        if url.path == "/api/state":
            return self._json(LAB.status())
        if url.path == "/api/search":
            return self._json(dict(results=LAB.search(q.get("q", [""])[0][:40])))
        if url.path == "/api/concept":
            try:
                i = int(q.get("id", ["-1"])[0])
                assert 0 <= i < len(LAB.concepts)
            except (ValueError, AssertionError):
                return self._json(dict(error="bad id"), 400)
            c = LAB.describe(i)
            del c["shown"]
            return self._json(c)
        if url.path.startswith("/api/"):
            return self._json(dict(error="not found"), 404)
        return super().do_GET()

    def do_POST(self):
        url = urlparse(self.path)
        if url.path != "/api/ask":
            return self._json(dict(error="not found"), 404)
        if not self._ready():
            return
        try:
            n = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(n) or b"{}") if n else {}
            prompt = str(body.get("prompt", "")).strip()[:600]
            assert prompt
            dials = []
            for i, lv in body.get("dials") or []:
                i, lv = int(i), float(lv)
                assert 0 <= i < len(LAB.concepts) and math.isfinite(lv) and 0 <= lv <= MAX_LEVEL
                dials.append((i, lv))
            assert len(dials) <= 12
        except (ValueError, TypeError, AssertionError, json.JSONDecodeError):
            return self._json(dict(error=f"need a prompt and dials [[id 0-16383, level 0-{MAX_LEVEL}], ...]"), 400)
        try:
            return self._json(LAB.ask(prompt, dials, bool(body.get("concepts"))))
        except Exception as exc:
            traceback.print_exc()
            return self._json(dict(error=f"{type(exc).__name__}: {exc}"), 500)


def selftest(record):
    with open(os.path.join(HERE, "data", "starters.json")) as fh:
        starters = json.load(fh)
    ok, rec = True, {}
    for s in starters:
        base = LAB.ask(s["prompt"], [], True)
        moved = LAB.ask(s["prompt"], [tuple(d) for d in s["move"]], False)
        back = LAB.ask(s["prompt"], [], False)
        same = back["answer"] == base["answer"]
        changed = moved["answer"] != base["answer"]
        ok &= same and changed
        names = ", ".join(f"{LAB.describe(i)['name']}→{lv:g}" for i, lv in s["move"])
        log(f"selftest {s['id']:7s} before: {base['answer']!r}")
        log(f"selftest {s['id']:7s} {names}: {moved['answer']!r} ({moved['seconds']:.2f}s)")
        log(f"selftest {s['id']:7s} reset : {'same' if same else 'DIFFERENT'}; concepts: {[c['name'] for c in base['concepts']]}")
        rec[s["id"]] = dict(prompt=s["prompt"], before=base, after=moved,
                            move=[dict(LAB.describe(i), level=lv) for i, lv in s["move"]])
    log(f"selftest {'PASS' if ok else 'FAIL'}")
    if record:
        for r in rec.values():
            for m in r["move"]:
                m.pop("shown", None)
        path = os.path.join(HERE, "data", "recorded.json")
        with open(path, "w") as fh:
            json.dump(dict(recorded_at=time.strftime("%Y-%m-%d %H:%M %Z"), device=LAB.device, examples=rec), fh, ensure_ascii=False, indent=1)
        log(f"recorded -> {path}")
    return ok


def main():
    global LAB
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--host", default="127.0.0.1")
    ap.add_argument("--port", type=int, default=8792)
    ap.add_argument("--device", default="auto", help="auto | mps | cuda | cpu")
    ap.add_argument("--dtype", default="auto", help="auto (float32) | bfloat16 | float16")
    ap.add_argument("--selftest", action="store_true", help="run the starter examples once loaded")
    ap.add_argument("--record", action="store_true", help="with --selftest: save results to data/recorded.json")
    args = ap.parse_args()

    LAB = Lab(args.device, args.dtype)
    try:
        httpd = ThreadingHTTPServer((args.host, args.port), Handler)
    except OSError as exc:
        log(f"cannot listen on {args.host}:{args.port} ({exc.strerror}). Already running? "
            f"Check: lsof -nP -iTCP:{args.port} -sTCP:LISTEN   (or --port N and open the page with ?api=http://127.0.0.1:N)")
        return 1
    httpd.daemon_threads = True
    log(f"Concept Dials on http://{args.host}:{args.port}/  (page + API; Ctrl+C to stop)")

    def boot():
        LAB.load()
        if args.selftest and LAB.state == "ready":
            selftest(args.record)

    threading.Thread(target=boot, daemon=True).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
