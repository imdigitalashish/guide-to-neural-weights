# Zero-Data Weight Compiler — Offline Live Demo

Offline, live-runnable BioWSP-style demo ([arXiv:2612.10537](https://arxiv.org/abs/2612.10537)) for **DevFest Nagpur (13 Dec 2026)**.
Two frontier LLMs (`claude-opus-5.5` and `gemini-4-neon`, `reasoning_effort=high`, 5 fresh isolated runs each) receive only a plain-text clinical task card and a `10 -> 8 -> 1` ReLU MLP spec (97 parameters total) — **zero training rows, zero labels, zero summary statistics** — and write every weight from scratch in JSON. All 10 runs are scored offline on a hidden test set.

## Stage Page & Terminal Fallback

- **1920×1080 offline stage page**: open `demo/index.html` directly in Chrome (zero network calls, works over `file://` or `http://localhost:8000/demo/`). Built in the visual language of `neuron-explorer/weights.html`: dark black ground, monospace data labels, side-by-side zoomable weight heatmaps down to single exact numbers (LLM sparse vs trained dense, exact zeros visibly empty), an interactive layered glowing-edge `10 -> 8 -> 1` network graph with hover value + plain-English reading, clicker-revealed (`→`) scoreboard readouts (no bar charts), on-screen contamination audit, and `C`-toggled `CITED` BioWSP/Turing context.
- **Terminal fallback (< 3.5s wall, offline)**:
  ```bash
  python demo/run.py
  ```
  Pass `--json` for machine-readable output.
- **Slide static backup**: `demo/results_backup.png` (`1920×1080` capture of `demo/index.html` with all 5 branches revealed).

## Task & Split

- **Dataset**: `sklearn.datasets.load_diabetes(scaled=False)` (442 patients, 10 raw clinical measurements in physical units: `age`, `sex`, `bmi`, `bp` MAP, `tc`, `ldl`, `hdl`, `tc_hdl_ratio`, `log_tg`, `glucose`).
- **Target**: Binary 1-year diabetes progression above the training-split median (`y > 141.0`).
- **Hidden test set**: Unstratified 60/40 split (`random_state=42`): `n_train = 265` (used only to train the MLP baseline and set the `141.0` cutoff), `n_test = 177` (`86` high / `91` low, `48.6%` positive).

## Results on Hidden Test Set (`n = 177`) [MEASURED]

| Method | Accuracy (mean & spread) | AUROC (mean & spread) | `W1` Nonzero |
|---|---:|---:|---:|
| **1. Shuffled LLM weights** (10 runs × 200 within-layer shuffles) | **49.1%** (`48.7–50.1%`) | **0.617** (`0.554–0.662`) | `8–31 / 80` |
| **2. Expert clinical rule** (5-pt NCEP ATP III / AHA checklist, `>=2 pts`) | **75.7%** | **0.833** | — |
| **3. LLM-written: Claude Opus 5.5** (5 runs, 0 data) | **79.0%** (`78.5–79.7%`) | **0.892** (`0.889–0.895`) | `8–9 / 80` (`89–90%` empty) |
| **4. LLM-written: Gemini 4 Neon** (5 runs, 0 data) | **80.2%** (`80.2–80.2%`, 142/177 all 5) | **0.885** (`0.884–0.887`) | `12–31 / 80` (`61–85%` empty) |
| **5. Trained same MLP** (`10->8->1`, 5 seeds, `n_train=265`, `alpha=0.3`) | **78.1%** (`76.8–78.5%`) | **0.882** (`0.860–0.895`) | `80 / 80` (`0%` empty) |

**Plain-English reading**: The trained MLP fills all `80/80` weights in `W1` densely; Claude leaves `71–72/80` weights at exact `0.0` and Gemini leaves `49–68/80` at exact `0.0`. Claude Attempt 3 (`9/80` nonzero, `0.895` AUROC) maps 7 single-feature ReLU ramps + 1 `bmi + log_tg` synergy gate (`40.7%` active); Gemini Attempt 1 (`12/80` nonzero, `80.2%` acc, `0.885` AUROC) maps 7 single-feature axes + 1 5-biomarker metabolic-syndrome cluster (`35.6%` active) while leaving `sex` strictly `0.0`. Full equations live in [`demo/weight_reading.md`](weight_reading.md).

## Honest Contamination Audit [MEASURED]

1. **Dataset-signature recall on the 10-feature card**: All 10 main runs recognized Efron et al. (2004) / scikit-learn's diabetes cohort from the 10-column signature (`log_tg` + `tc_hdl_ratio` + `bp` MAP + `sex`). Claude used recalled `sex == 2` sign; Gemini left `sex = 0.0` across all 5 runs but still calibrated `b2` to Efron's cohort means (`glucose ~ 91`, `log_tg ~ 4.63`).
2. **Zeroed-`sex` check**: Setting `W1[:, 1] = 0` drops Claude from **`0.892 -> 0.886`** (`0.883–0.888`) and leaves Gemini at **`0.885`** (`0.884–0.887`) — the two models are within `0.001` AUROC without `sex`.
3. **Contamination-resistant 7-feature SI-unit check (`7->8->1`, 73 weights, `demo/prompts/clean_writer_prompt.txt`)**: Stripped `sex`, `log_tg`, `tc`, and `tc_hdl_ratio`; exponentiated triglycerides to SI `mmol/L`; converted HDL, LDL, and glucose to `mmol/L`; reordered columns as `x0..x6`; removed the word "diabetes". Scored on the same `n = 177` test split:
   - **Claude ZERO-RECALL (2/3 runs: `#1`, `#3`)**: **Acc `74.9%` (`74.6–75.1%`), AUROC `0.849` (`0.847–0.850`)** — genuinely assumed generic outpatient medians (`glucose 5.5–5.6 mmol/L`, not Efron's `5.1`), still beat the `0.833` ATP III expert rule purely from physiology, and collapsed to `0.561–0.636` AUROC when shuffled.
   - **Claude EFRON-RECALL (1/3 run: `#2`)**: **Acc `78.0%`, AUROC `0.874`** (spotted the units-converted cohort).
   - **Gemini EFRON-RECALL (3/3 runs)**: **Acc `79.8%` (`79.1–80.2%`), AUROC `0.881` (`0.880–0.882`)** (all 3 calibrated around Efron's converted `glucose ~5.05–5.10 mmol/L` and approximated `ln(TG)` via piecewise hinges).
   - **Trained `7->8->1` MLP (5 seeds, `n_train=265`, `alpha=3.0`)**: **Acc `77.9%` (`75.7–78.5%`), AUROC `0.867` (`0.864–0.871`)**.

Takeaway: benchmark recall adds ~`+0.025–0.035` AUROC on classic tabular tasks, so auditing for it is essential — yet even with zero cohort recognition (`0.849` AUROC), compiling clinical knowledge directly into weights with zero data beats the textbook checklist (`0.833`) and approaches the trained network (`0.867`).

## Files

| Path | Role |
|---|---|
| `demo/index.html` | Self-contained 1920×1080 offline `neuron-explorer`-style stage page |
| `demo/build_page.py` | Generates `demo/index.html` directly from saved JSON weights & `run.py` metrics |
| `demo/verify_page.py` | Headless Chrome check (0 errors, 0 external requests, 1920×1080 capture -> `results_backup.png`) |
| `demo/run.py` | Offline terminal fallback (`python demo/run.py`, `--json`) |
| `demo/results_backup.png` | `1920×1080` static backup screenshot of `demo/index.html` for slides |
| `demo/model.py` | Deterministic split, raw/SI transforms, NumPy MLP, shuffle control, ATP III rule, neuron inspector |
| `demo/prepare.py` | Parses/validates all 16 raw LLM outputs and trains reference MLPs offline |
| `demo/prompts/{writer_prompt,clean_writer_prompt}.txt` | Verbatim zero-data prompts for the 10-feature and 7-feature SI tasks |
| `demo/raw_outputs/*_raw.txt` | Unedited raw LLM responses (5 Claude + 5 Gemini main; 3 Claude + 3 Gemini SI clean) |
| `demo/weights/*.json` | Validated JSON weights for all LLM runs and trained MLP baselines |
| `demo/weight_reading.md` | Detailed neuron-by-neuron reading for Claude & Gemini + contamination analysis |

