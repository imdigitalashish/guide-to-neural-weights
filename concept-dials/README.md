# Concept Dials

A model's thought is a mix of concepts, and each concept has a dial. Ask Gemma a question, see the
concepts behind its answer, move one dial, and watch the answer change. Live, on this laptop.

- **Model:** `google/gemma-3-270m-it`
- **Concepts:** Gemma Scope 2, `google/gemma-scope-2-270m-it` `resid_post/layer_12_width_16k_l0_medium`.
  This sparse autoencoder splits layer 12's 640 tangled numbers into 16,384 concepts.
- **Names:** the real Neuronpedia labels for that exact SAE (vendored in `data/concepts-l12.json`).
  Each row also lists the words the concept makes Gemma say.

## Run it

```bash
concept-dials/start.sh                 # http://127.0.0.1:8792  (page + API)
concept-dials/start.sh --selftest      # also replays the 4 examples once loaded and prints PASS/FAIL
```

It loads in about 2 s on an M5 (MPS, float32), and answers take 0.1 to 0.5 s. It runs fully offline
(`HF_HUB_OFFLINE=1`) once the model and SAE are in `~/.cache/huggingface`. The first time, if the SAE
is missing, run `HF_HUB_OFFLINE=0 concept-dials/start.sh` once to download it (84 MB).

Open `http://127.0.0.1:8792/`, or the static copy at `http://127.0.0.1:8000/concept-dials/` (deck server).
Both talk to the API on port 8792. Use `?api=http://127.0.0.1:N` for another port.
If the server is down, the page says **offline**. The example chips then show results recorded earlier
on this laptop, labelled **recorded** (`data/recorded.json`, written by `--selftest --record`).

## The one action

Every dial is the same operation. While Gemma reads the question, at every token, the concept's share of
layer 12 is set to `level / 10 × |h|`, where `|h|` is the size of the whole thought at that token:

```
h ← h + (level/10 · |h| − a) · w_dec        a = the concept's own activation, w_dec = its direction
```

`0` removes the concept, and `10` makes it as big as everything else combined. Dials start where Gemma
had them (the small tick). Turning one concept down and another up is the "swap". Reset clears every
dial and asks again, live.

## Examples (live outputs on this Mac, greedy decoding, deterministic)

| Chip | Gemma's answer | Dials | After |
|---|---|---|---|
| Capital of France | The capital of France is Paris. | France · Paris → 0, India · Indian → 10 | Delhi. |
| Spider legs | A spider has 10 legs. *(wrong)* | Sequences of digits and numbers → 9 | 8 legs. |
| Favourite food | I would say my favorite food is a delicious and satisfying meal… | Pizza → 9 | Pizza is my favorite food. |
| Why a ball falls | A ball thrown upward falls back down due to gravity. | Magnetic phrases → 10 | Magnetic force from the ball's initial velocity to the ground. |

Also tried by hand: "Which pet should I get?" with the Cat dial at 8 gives "cat". Turning France · Paris
to 0 alone changes nothing, because other concepts still carry Paris; that redundancy is a good talking
point. France → 0 with Japan → 10 gives "Honolulu, Hawaii." Most concepts kick in around 8 to 10, and
past about 12 the model starts to break.

## API

| | |
|---|---|
| `GET /api/state` | model status, load time |
| `POST /api/ask {prompt, dials: [[id, level], …], concepts: true}` | answer (+ top 5 concepts it used) |
| `GET /api/search?q=japan` | concepts whose output words match |
| `GET /api/concept?id=692` | one concept's name |

The API is stateless, so each request carries its own dials and the weights are never modified. It is
CORS-open and listens on 127.0.0.1 only.

## Embedding

When embedded in the deck, ←/→ and PageUp/PageDown go back to the deck via `postMessage({type:'deck-nav', dir})`.
Inside a slider or the text box, those keys stay with the control.

## Files

- `server.py`, `start.sh`: the model server (also serves the page)
- `index.html`, `styles.css`, `app.js`: the page. Plain JS with no dependencies, so nothing to vendor.
- `data/concepts-l12.json`: `[label, words, freq, name, fits]` for all 16,384 concepts, built by
  `tools/build_concepts.py` from Neuronpedia's public export
- `data/starters.json`: the example chips and their suggested dial moves
- `data/recorded.json`: offline fallback, always shown as **recorded**
