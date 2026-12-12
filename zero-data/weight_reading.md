# Plain-English Reading of the LLM-Written Weights

Every model in this demo uses the exact same `10 -> 8 -> 1` ReLU MLP (`97` parameters: `80` in `W1`, `8` in `b1`, `8` in `W2`, `1` in `b2`).

While the gradient-trained network spreads nonzero values across **all 80/80** weights of `W1` (`0%` sparse), the `claude-opus-5.5` networks use only **8 to 9 nonzero weights out of 80** (`88.8%–90.0%` exact zeros). Each hidden unit maps to one clinical signal (or one explicit two-feature interaction).

## Reading Attempt 3 (`Acc = 79.1%`, `AUROC = 0.895`, `9/80` nonzero in `W1`)

| Neuron | Exact equation from saved JSON | Output weight `W2` | Fires on test set | Plain-English meaning |
|---:|---|---:|---:|---|
| `h[0]` | `ReLU(bmi - 17.0)` | `+0.112` | 100.0% | Higher BMI increases risk (`+0.112` logit per `kg/m^2`). |
| `h[1]` | `ReLU(log_tg - 3.0)` | `+1.000` | 100.0% | Higher triglycerides increase risk (`+1.0` per `ln` unit, about `+0.69` per doubling). |
| `h[2]` | `ReLU(bp - 60.0)` | `+0.020` | 100.0% | Higher mean arterial blood pressure increases risk (`+0.20` per `+10 mmHg`). |
| `h[3]` | `ReLU(hdl - 20.0)` | `-0.012` | 100.0% | Higher HDL ("good" cholesterol) **lowers** risk (`-0.12` per `+10 mg/dL`). |
| `h[4]` | `ReLU(sex - 1.0)` | `-0.400` | 48.0% | Subtracts `0.40` when `sex == 2` (recalled from classic Efron 2004 coding; see caveat). |
| `h[5]` | `ReLU(glucose - 60.0)` | `+0.006` | 98.9% | Higher fasting glucose adds modest risk (`+0.06` per `+10 mg/dL`). |
| `h[6]` | `ReLU(0.25*bmi + 2.0*log_tg - 16.15)` | `+0.150` | 40.7% | **Nonlinear synergy gate:** fires only when BMI and triglycerides are jointly high. |
| `h[7]` | `ReLU(tc_hdl_ratio - 1.5)` | `+0.050` | 100.0% | Higher total-cholesterol/HDL ratio adds slight risk. |

Output bias: `b2 = -3.030` (centers the median patient near `logit = 0`, giving `50.3%` predicted high-risk on the hidden test set vs `48.6%` actual).

Features intentionally zeroed out (`0.0` across all 8 rows of `W1`): `age`, `tc`, and `ldl` (omitted to avoid double-counting lipids already captured by `hdl`, `tc_hdl_ratio`, and `log_tg`).

## Reading Gemini 4 Neon Attempt 1 (`Acc = 80.2%`, `AUROC = 0.885`, `12/80` nonzero in `W1`, `sex = 0.0`)

Across all 5 independent runs, `gemini-4-neon` respected the unspecified `sex` coding strictly (`W1[:, 1] == 0.0` in every run), hit `80.2%` (`142/177`) accuracy on every single run, and combined clean single-feature clinical axes with multi-feature nonlinear metabolic-syndrome clusters (`12–31/80` nonzero weights in `W1`).

| Neuron | Exact equation from saved JSON | Output weight `W2` | Fires on test set | Plain-English meaning |
|---:|---|---:|---:|---|
| `h[0]` | `ReLU(0.25*bmi - 3.50)` | `+1.000` | 100.0% | Adiposity & peripheral insulin resistance across full BMI range. |
| `h[1]` | `ReLU(2.0*log_tg - 6.00)` | `+1.000` | 100.0% | Hepatic lipotoxicity & hypertriglyceridemia. |
| `h[2]` | `ReLU(0.05*bp - 2.50)` | `+0.900` | 100.0% | Mean arterial blood pressure load. |
| `h[3]` | `ReLU(0.04*hdl - 0.50)` | `-0.900` | 100.0% | Protective HDL cholesterol reserve (**lowers** risk). |
| `h[4]` | `ReLU(0.04*glucose - 1.50)` | `+0.600` | 100.0% | Baseline fasting hyperglycemia. |
| `h[5]` | `ReLU(0.20*tc_hdl_ratio - 0.20)` | `+0.700` | 100.0% | Atherogenic total-to-HDL ratio. |
| `h[6]` | `ReLU(0.01*age - 0.10)` | `+0.450` | 100.0% | Mild age-related decline in beta-cell reserve. |
| `h[7]` | `ReLU(0.08*bmi + 0.02*bp - 0.02*hdl + 0.60*log_tg + 0.02*glucose - 8.02)` | `+0.450` | 35.6% | **5-lab metabolic syndrome cluster:** fires only when adiposity, BP, TG, glucose, and low HDL co-occur. |

Output bias: `b2 = -8.800` (`51.4%` predicted positive vs `48.6%` actual). Zeroed out completely: `sex`, `tc`, `ldl`.

## Patterns across all 10 main runs + 6 SI clean-variant runs

1. **Always-on linear channels + explicit interaction hinges:** Both Claude and Gemini turn 6–7 ReLU neurons into continuous shifted clinical axes and reserve 1–2 units for nonlinear multi-feature syndrome clusters firing on the top `26%–41%` highest-risk patients.
2. **Consistent clinical ranking:** Every single run puts **BMI** and **triglycerides** as the strongest drivers, **mean arterial pressure** and **low HDL** next, and **glucose** / **TC:HDL** smaller.
3. **Honest recall & contamination audit:**
   - On the 10-feature card, all 5 Claude runs and all 5 Gemini runs recognized Efron et al. (2004). Claude used the recalled `sex == 2` sign (zeroing `sex` shifts AUROC `0.892 -> 0.886`); Gemini strictly zeroed `sex` (`0.885` unchanged) while still calibrating `b2` using Efron's cohort means (`glucose ~91`, `log_tg ~4.63`).
   - On the contamination-resistant 7-feature SI-unit variant (`x0..x6`, `mmol/L`, no `sex`, no `log_tg`, no `tc`, no `tc_hdl_ratio`, no "diabetes" word), **2 of 3 Claude runs (`clean_claude_1`, `clean_claude_3`) showed zero recognition** (assuming generic outpatient `glucose 5.5–5.6 mmol/L`) and still scored **`0.849` AUROC (`0.847–0.850`) / `74.9%` acc** — beating the `0.833` ATP III checklist purely from clinical physiology and collapsing to `0.561–0.636` when shuffled. The remaining 1/3 Claude run (`0.874`) and 3/3 Gemini runs (`0.881`, `0.880–0.882`) still inferred the converted cohort means and approximated `ln(TG)` with concave piecewise hinges.
