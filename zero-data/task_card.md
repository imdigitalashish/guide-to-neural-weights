# Task Card: 1-Year Diabetes Progression Risk

Write, by hand, every weight of a tiny neural network that predicts whether an adult diabetes patient will experience **high** (above-median) vs **low** (below-median) quantitative disease progression one year after a baseline clinical visit.

The model is never trained on data. Every weight and bias must come solely from your biomedical knowledge and quantitative reasoning.

## Goal
- Binary classification:
  - Label `1` (`high_progression`): 1-year disease progression above the cohort median.
  - Label `0` (`low_progression`): 1-year disease progression at or below the cohort median.
- The two classes are approximately balanced (~50% positive, ~50% negative).
- Evaluation metrics on a hidden held-out test set:
  - **AUROC** computed on the raw output `logit`.
  - **Accuracy** counting `logit > 0` as predicting class `1` (`high_progression`).

## Input Vector `x` (10 raw clinical features, no standardization)
Every patient is represented by a 10-element float vector `x` in raw clinical units (NOT z-scored or normalized):

| Index | Name | Clinical meaning and unit |
|------:|------|---------------------------|
| 0 | `age` | Age in years |
| 1 | `sex` | Binary demographic indicator coded as `1` or `2` (which code is male vs female is unspecified) |
| 2 | `bmi` | Body Mass Index in `kg/m^2` |
| 3 | `bp` | Average blood pressure: mean arterial pressure (MAP) in `mmHg` (`MAP = (SBP + 2*DBP) / 3`) |
| 4 | `tc` | Total serum cholesterol in `mg/dL` |
| 5 | `ldl` | Low-density lipoprotein (LDL) cholesterol in `mg/dL` |
| 6 | `hdl` | High-density lipoprotein (HDL) cholesterol in `mg/dL` |
| 7 | `tc_hdl_ratio` | Total cholesterol divided by HDL cholesterol (dimensionless ratio) |
| 8 | `log_tg` | Natural logarithm (`ln`) of serum triglycerides in `mg/dL` (for example, `150 mg/dL` is `ln(150) ≈ 5.01`) |
| 9 | `glucose` | Fasting blood sugar (plasma glucose) in `mg/dL` |

## Prescribed Network Architecture (97 parameters)
A fixed 2-layer ReLU MLP (`10 -> 8 -> 1`):

```text
h     = ReLU(W1 @ x + b1)      # W1: shape (8, 10), b1: shape (8,)
logit = W2 @ h + b2            # W2: shape (8,),    b2: scalar float
```

where `ReLU(z) = max(0, z)` elementwise, and prediction is `1` if `logit > 0` else `0`.

Parameter count: `8 * 10 + 8 + 8 + 1 = 97` floating-point parameters.

## Rules
- **Zero data, zero fitting**: you do not see any patient records, summary statistics, or validation scores. Do not run code, read files, search the web, or fit weights on synthetic samples.
- **Deterministic explicit weights**: write concrete finite numbers for `W1`, `b1`, `W2`, and `b2`.
- **Calibrate both ranking and threshold**: aim for strong AUROC (ranking higher-risk patients above lower-risk patients) AND calibrated `logit > 0` accuracy around the 50/50 median risk boundary for adult diabetes patients.
