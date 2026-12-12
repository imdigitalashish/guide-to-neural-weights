/* Verified public research receipts only (RECEIPTS.md R14 & R12).
   Zero external requests, 100% self-contained & portable. */

window.PARETO_LAB_DATA = {
  tracks: {
    trackA: {
      id: 'trackA',
      shortLabel: 'Track A · Prompt & Verify',
      title: 'Prompt & Verification Experiment Tree',
      subtitle: '12 trials / variant · score / 100 · fixed eval harness',
      command: 'exp run --trials 12 --eval fixed-verify-v1',
      metricLabel: 'Score',
      metricUnit: '/100',
      better: 'higher',
      baselineId: 'e1',
      defaultNodeId: 'e10',
      frontierModes: [
        {
          id: 'latency',
          label: 'Score vs Latency',
          xTitle: 'Compute Tier / Measured Latency (s)',
          yTitle: 'Eval Score (out of 100)',
          yDomain: [25, 92],
          note: 'Measured latency: e7 = 19.5s, e8 = 39.3s. Other single-pass prompt variants sit on the 1-pass compute band (~19.5s); e1 (Bare) and e2 (+Search) sit in lower compute tiers.'
        },
        {
          id: 'cost',
          label: 'Score vs Cost',
          xTitle: 'Compute Tier / Measured Cost (USD)',
          yTitle: 'Eval Score (out of 100)',
          yDomain: [25, 92],
          note: 'Measured cost: e7 = $1.24, e8 = $2.37. Single-pass prompt variants share the 1-pass compute budget (~$1.24); pure prompt wins move straight UP without paying 2× cost.'
        },
        {
          id: 'round',
          label: 'Score vs Branch Order',
          xTitle: 'Experiment Progression (e1 → e10)',
          yTitle: 'Eval Score (out of 100)',
          yDomain: [25, 92],
          note: 'Step line tracks running frontier across all 10 branches. Red vertical stem on e9 shows the −30.0 regression caught by the fixed harness before shipping.'
        }
      ],
      steps: [
        {
          step: 1,
          short: 'Baseline',
          label: '1. Baseline & Eval Audit',
          visibleIds: ['e1'],
          focusId: 'e1',
          cmd: '$ exp init && exp run e1   →   33.5 / 100   [!] caught wrong answer key on 2/3 questions first',
          verdict: 'Fixed eval contract established after auditing the answer key.'
        },
        {
          step: 2,
          short: 'Branch',
          label: '2. Branch Tools & Context',
          visibleIds: ['e1', 'e2', 'e3', 'e4', 'e5'],
          focusId: 'e5',
          cmd: '$ exp run e2 e3 e4 e5   →   44.8 → 47.9 → 55.3 → 57.4   (+23.9 vs baseline)',
          verdict: 'One idea per git branch — tools, thinking budget, framing, and date context stack cleanly.'
        },
        {
          step: 3,
          short: 'Verify',
          label: '3. Verification Breakthrough',
          visibleIds: ['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7'],
          focusId: 'e7',
          cmd: '$ exp run e6 e7   →   65.6 → 74.7   (19.5s · $1.24 · ★ Pareto sweet spot)',
          verdict: 'Separating facts from guesses (+8.2) + 4 verification rules (+9.1) hits 74.7 at 1-pass budget.'
        },
        {
          step: 4,
          short: 'Regress',
          label: '4. Trade-off vs Killed Regression',
          visibleIds: ['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8', 'e9'],
          focusId: 'e9',
          cmd: '$ exp run e8 e9   →   e8: 80.4 (2× cost, p≈0.21)  |  e9: 44.7 (−30.0 ✕ KILLED)',
          verdict: 'Measurement catches what intuition misses: two well-meant rules in e9 stopped digging and crashed −30.0.'
        },
        {
          step: 5,
          short: 'Winner',
          label: '5. Promote Pareto Winner',
          visibleIds: ['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8', 'e9', 'e10'],
          focusId: 'e10',
          cmd: '$ exp run e10   →   82.4 / 100   (+37.7 vs e9 · +48.9 vs baseline · ★ Frontier Winner)',
          verdict: 'Removing the two blocking rules beats even the 2× cost second-pass audit (82.4 vs 80.4).'
        }
      ],
      nodes: [
        {
          id: 'e1',
          parent: null,
          title: 'Bare model',
          shortTitle: 'e1 Bare',
          branch: 'exp/baseline',
          round: 1,
          status: 'baseline',
          statusLabel: 'Baseline',
          score: 33.5,
          trials: 12,
          latencySec: null,
          costUsd: null,
          latencyDisplay: 'Bare tier',
          costDisplay: 'Bare tier',
          computeBand: 'bare',
          plotLatency: 4.5,
          plotCost: 0.28,
          measuredCost: false,
          hypothesis: 'Freeze the untouched model on a 12-trial verification benchmark as the root git branch before touching prompts or tools.',
          diff: [
            { type: 'meta', text: 'branch: exp/baseline (root commit)' },
            { type: 'add', text: '+ model: default (no tools, standard thinking)' },
            { type: 'add', text: '+ eval: 12 trials / variant, fixed rubric / 100' },
            { type: 'warn', text: '! audit: fixed broken answer key on 2 of 3 pilot items' }
          ],
          lesson: 'First run uncovered a broken answer key on 2 of 3 questions. Always audit the evaluation harness before trusting a single prompt delta.'
        },
        {
          id: 'e2',
          parent: 'e1',
          title: '+ Search tools',
          shortTitle: 'e2 +Search',
          branch: 'exp/search-tools',
          round: 2,
          status: 'promoted',
          statusLabel: 'Promoted',
          score: 44.8,
          trials: 12,
          latencySec: null,
          costUsd: null,
          latencyDisplay: '+Search tier',
          costDisplay: '+Search tier',
          computeBand: 'search',
          plotLatency: 10.5,
          plotCost: 0.68,
          measuredCost: false,
          hypothesis: 'Grant web/doc search tools so the model retrieves ground truth instead of guessing from parametric memory.',
          diff: [
            { type: 'meta', text: 'diff exp/baseline..exp/search-tools' },
            { type: 'del', text: '- tools: []' },
            { type: 'add', text: '+ tools: [search, fetch_primary_source]' }
          ],
          lesson: 'Immediate +11.3 gain — grounding beats memorization, but unguided tool use still misses more than half the score.'
        },
        {
          id: 'e3',
          parent: 'e2',
          title: '+ High thinking',
          shortTitle: 'e3 +Thinking',
          branch: 'exp/high-thinking',
          round: 3,
          status: 'promoted',
          statusLabel: 'Promoted',
          score: 47.9,
          trials: 12,
          latencySec: null,
          costUsd: null,
          latencyDisplay: '1-pass tier',
          costDisplay: '1-pass tier',
          computeBand: 'onepass',
          plotLatency: 19.5,
          plotCost: 1.24,
          measuredCost: false,
          hypothesis: 'Raise reasoning effort to high so the agent plans multi-step search queries and checks contradictions.',
          diff: [
            { type: 'meta', text: 'diff exp/search-tools..exp/high-thinking' },
            { type: 'del', text: '- reasoning_effort: default' },
            { type: 'add', text: '+ reasoning_effort: high' }
          ],
          lesson: 'Modest +3.1 lift (+14.4 over baseline). Extra test-time compute helps, yet structure in the prompt matters far more.'
        },
        {
          id: 'e4',
          parent: 'e3',
          title: '+ Hype prompt',
          shortTitle: 'e4 +Hype',
          branch: 'exp/hype-prompt',
          round: 4,
          status: 'promoted',
          statusLabel: 'Promoted',
          score: 55.3,
          trials: 12,
          latencySec: null,
          costUsd: null,
          latencyDisplay: '1-pass tier',
          costDisplay: '1-pass tier',
          computeBand: 'onepass',
          plotLatency: 19.5,
          plotCost: 1.24,
          measuredCost: false,
          hypothesis: 'Add high-stakes motivational framing to push deeper search persistence without changing compute tier.',
          diff: [
            { type: 'meta', text: 'diff exp/high-thinking..exp/hype-prompt' },
            { type: 'add', text: '+ "Treat every claim as high-stakes; do not settle' },
            { type: 'add', text: '+  for the first plausible hit."' }
          ],
          lesson: 'Surprisingly strong +7.4 jump (+21.8 vs baseline) at the same 1-pass compute tier — effort framing changes search persistence.'
        },
        {
          id: 'e5',
          parent: 'e4',
          title: '+ Date & user context',
          shortTitle: 'e5 +Context',
          branch: 'exp/date-user-context',
          round: 5,
          status: 'promoted',
          statusLabel: 'Promoted',
          score: 57.4,
          trials: 12,
          latencySec: null,
          costUsd: null,
          latencyDisplay: '1-pass tier',
          costDisplay: '1-pass tier',
          computeBand: 'onepass',
          plotLatency: 19.5,
          plotCost: 1.24,
          measuredCost: false,
          hypothesis: 'Inject explicit current date and user context so queries stop anchoring on stale training-cutoff years.',
          diff: [
            { type: 'meta', text: 'diff exp/hype-prompt..exp/date-user-context' },
            { type: 'add', text: '+ context.current_date = <today>' },
            { type: 'add', text: '+ context.user_profile = <task_context>' }
          ],
          lesson: 'Clean +2.1 lift (+23.9 vs baseline). Small, deterministic context fixes quietly eliminate whole classes of stale-date errors.'
        },
        {
          id: 'e6',
          parent: 'e5',
          title: '+ "Separate facts from guesses"',
          shortTitle: 'e6 +Facts/Guesses',
          branch: 'exp/separate-facts',
          round: 6,
          status: 'promoted',
          statusLabel: 'Promoted',
          score: 65.6,
          trials: 12,
          latencySec: null,
          costUsd: null,
          latencyDisplay: '1-pass tier',
          costDisplay: '1-pass tier',
          computeBand: 'onepass',
          plotLatency: 19.5,
          plotCost: 1.24,
          measuredCost: false,
          hypothesis: 'Force an explicit boundary between verified evidence and unverified guesses in every draft response.',
          diff: [
            { type: 'meta', text: 'diff exp/date-user-context..exp/separate-facts' },
            { type: 'add', text: '+ Rule: Explicitly separate verified facts from' },
            { type: 'add', text: '+ guesses. Never blend inference into evidence.' }
          ],
          lesson: 'Massive +8.2 jump (+32.1 vs baseline) from one crisp epistemological sentence — zero extra model calls.'
        },
        {
          id: 'e7',
          parent: 'e6',
          title: '+ 4 verification rules',
          shortTitle: 'e7 +4 Verify Rules',
          branch: 'exp/four-verify-rules',
          round: 7,
          status: 'pareto',
          statusLabel: '★ Pareto Sweet Spot',
          score: 74.7,
          trials: 12,
          latencySec: 19.5,
          costUsd: 1.24,
          latencyDisplay: '19.5s',
          costDisplay: '$1.24',
          computeBand: 'onepass',
          plotLatency: 19.5,
          plotCost: 1.24,
          measuredCost: true,
          hypothesis: 'Replace vague advice with 4 concrete verification checks: open primary source, match exact figures, check recency, flag gaps.',
          diff: [
            { type: 'meta', text: 'diff exp/separate-facts..exp/four-verify-rules' },
            { type: 'add', text: '+ 1. Verify against primary source before citing' },
            { type: 'add', text: '+ 2. Quote exact numbers/dates verbatim' },
            { type: 'add', text: '+ 3. Cross-check conflicting hits' },
            { type: 'add', text: '+ 4. Mark unresolved gaps explicitly' }
          ],
          lesson: 'Hits 74.7 (+9.1 over e6, +41.2 over baseline) in 19.5s at $1.24. Best single-pass Pareto anchor before branching.'
        },
        {
          id: 'e8',
          parent: 'e7',
          title: '+ Second-pass audit',
          shortTitle: 'e8 +2nd-Pass Audit',
          branch: 'exp/second-pass-audit',
          round: 8,
          status: 'tradeoff',
          statusLabel: 'Frontier Trade-off',
          score: 80.4,
          trials: 12,
          latencySec: 39.3,
          costUsd: 2.37,
          latencyDisplay: '39.3s',
          costDisplay: '$2.37',
          computeBand: 'twopass',
          plotLatency: 39.3,
          plotCost: 2.37,
          measuredCost: true,
          statNote: 'p ≈ 0.21 (not clearly separated across 12 trials)',
          hypothesis: 'Run a dedicated second-pass auditor model over e7’s output to catch residual errors before returning.',
          diff: [
            { type: 'meta', text: 'diff exp/four-verify-rules..exp/second-pass-audit' },
            { type: 'add', text: '+ pipeline: [draft_and_verify, second_pass_audit]' },
            { type: 'warn', text: '! latency: 19.5s → 39.3s (2.0×) · cost: $1.24 → $2.37 (1.9×)' }
          ],
          lesson: 'Reaches 80.4 (+5.7 over e7), but doubles latency (39.3s) and nearly doubles cost ($2.37) with p ≈ 0.21 — classic compute trade-off, later beaten by e10.'
        },
        {
          id: 'e9',
          parent: 'e7',
          title: 'Over-constrained prompt',
          shortTitle: 'e9 Over-constrained',
          branch: 'exp/over-constrained',
          round: 9,
          status: 'killed',
          statusLabel: '✕ Killed Regression',
          score: 44.7,
          trials: 12,
          latencySec: null,
          costUsd: null,
          latencyDisplay: '1-pass tier',
          costDisplay: '1-pass tier',
          computeBand: 'onepass',
          plotLatency: 19.5,
          plotCost: 1.24,
          measuredCost: false,
          hypothesis: 'Add two extra well-meant guardrails meant to keep responses tight and conservative during multi-step search.',
          diff: [
            { type: 'meta', text: 'diff exp/four-verify-rules..exp/over-constrained' },
            { type: 'del', text: '! [well-meant rule A] stop early once one source looks sufficient' },
            { type: 'del', text: '! [well-meant rule B] abstain rather than follow deeper leads' }
          ],
          lesson: 'Crashed from 74.7 → 44.7 (−30.0)! Two reasonable-sounding rules secretly made the agent stop digging. Never trust prompt intuition without running the tree.'
        },
        {
          id: 'e10',
          parent: 'e9',
          title: 'Fixed prompt (removed 2 blockers)',
          shortTitle: 'e10 Fixed Prompt',
          branch: 'exp/remove-blocking-rules',
          round: 10,
          status: 'winner',
          statusLabel: '★ Frontier Winner',
          score: 82.4,
          trials: 12,
          latencySec: null,
          costUsd: null,
          latencyDisplay: '1-pass tier',
          costDisplay: '1-pass tier',
          computeBand: 'onepass',
          plotLatency: 19.5,
          plotCost: 1.24,
          measuredCost: false,
          hypothesis: 'Inspect e9 failure traces, delete ONLY the two rules that choked search depth, and keep the tight verification frame.',
          diff: [
            { type: 'meta', text: 'diff exp/over-constrained..exp/remove-blocking-rules' },
            { type: 'del', text: '- [removed rule A] early-stop search throttle' },
            { type: 'del', text: '- [removed rule B] premature-abstention blocker' },
            { type: 'add', text: '+ retained: e7 verification discipline without choke points' }
          ],
          lesson: 'Jumps to 82.4 (+37.7 vs e9, +7.7 vs e7, +48.9 vs baseline) — beats even the 2× cost second-pass audit (80.4) by deleting bad constraints!'
        }
      ],
      layout: {
        width: 1428,
        height: 752,
        coords: {
          e1:  { x: 12,   y: 44,  w: 212, h: 158 },
          e2:  { x: 250,  y: 44,  w: 212, h: 158 },
          e3:  { x: 488,  y: 44,  w: 212, h: 158 },
          e4:  { x: 726,  y: 44,  w: 212, h: 158 },
          e5:  { x: 964,  y: 44,  w: 212, h: 158 },
          e6:  { x: 1202, y: 44,  w: 212, h: 158 },
          e7:  { x: 64,   y: 428, w: 278, h: 170 },
          e8:  { x: 484,  y: 324, w: 300, h: 164 },
          e9:  { x: 484,  y: 548, w: 300, h: 164 },
          e10: { x: 932,  y: 544, w: 320, h: 170 }
        },
        railY: 262,
        railLabel: 'round 2 · verification rules & frontier fork ↓'
      }
    },

    trackB: {
      id: 'trackB',
      shortLabel: 'Track B · Weights vs Training',
      title: 'Zero-Data Weight Compiler Frontier',
      subtitle: '177 held-out patients · 10→8→1 ReLU (97 weights) · 5 runs / seeds',
      command: 'exp run --net 10-8-1 --heldout 177 --runs 5',
      metricLabel: 'Accuracy',
      metricUnit: '%',
      better: 'higher',
      baselineId: 'w1',
      defaultNodeId: 'w5',
      frontierModes: [
        {
          id: 'sparsity',
          label: 'Accuracy vs Sparsity',
          xTitle: 'Active Layer-1 Weights (out of 80 — fewer is sparser & more readable)',
          yTitle: 'Held-out Accuracy (%)',
          yDomain: [42, 86],
          note: 'Zero-data compilers use 8–9/80 (Claude Opus 5.5) and 12–31/80 (Gemini 4 Neon) weights — far sparser and more accurate than the 80/80 dense trained MLP.'
        },
        {
          id: 'data',
          label: 'Accuracy vs Training Data',
          xTitle: 'Training Data Dependency (0 rows vs Supervised Train Split)',
          yTitle: 'Held-out Accuracy (%)',
          yDomain: [42, 86],
          note: 'Both zero-data weight compilers (79.0% and 80.2% with 0 training rows) Pareto-dominate the gradient-trained MLP (78.1%, requires labeled data).'
        },
        {
          id: 'auroc',
          label: 'AUROC vs Sparsity',
          xTitle: 'Active Layer-1 Weights (out of 80 — lower = sparser)',
          yTitle: 'Held-out AUROC',
          yDomain: [0.58, 0.93],
          note: 'On AUROC, Claude Opus 5.5 (0.892, 8–9/80 sparse) leads every model including Gemini 4 Neon (0.885) and the trained MLP (0.882).'
        }
      ],
      steps: [
        {
          step: 1,
          short: 'Controls',
          label: '1. Null Control & Expert Rule',
          visibleIds: ['w1', 'w2'],
          focusId: 'w2',
          cmd: '$ exp run w1 w2   →   shuffled 49.1% (0.617)  |  expert rule 75.7% (0.833)',
          verdict: 'Establishes coin-flip floor and domain-knowledge bar (0 training rows) on 177 held-out patients.'
        },
        {
          step: 2,
          short: 'Trained',
          label: '2. Supervised MLP Baseline',
          visibleIds: ['w1', 'w2', 'w3'],
          focusId: 'w3',
          cmd: '$ exp run w3   →   trained MLP 78.1% / 0.882 AUROC   (80/80 dense · needs data)',
          verdict: 'SGD beats the expert rule (+2.4%), but requires labeled patient data and smears signal across all 80/80 weights.'
        },
        {
          step: 3,
          short: 'Compile',
          label: '3. Zero-Data Weight Compilers',
          visibleIds: ['w1', 'w2', 'w3', 'w4', 'w5'],
          focusId: 'w5',
          cmd: '$ exp run w4 w5   →   Opus 5.5: 79.0% / 0.892 (8–9/80)  |  Gemini 4 Neon: 80.2% / 0.885',
          verdict: 'LLMs write all 97 weights from a task card alone (0 rows) — beating SGD on BOTH accuracy and sparsity!'
        },
        {
          step: 4,
          short: 'Audit',
          label: '4. Honest Contamination Audit',
          visibleIds: ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'],
          focusId: 'w6',
          cmd: '$ exp run w6   →   7-feature SI clean audit: 74.9% / 0.849 AUROC   (2/3 zero recall)',
          verdict: 'All 10 standard runs recognized Efron 2004. Renaming units & cutting to 7 features removes recall — yet 0.849 AUROC still beats the expert rule!'
        },
        {
          step: 5,
          short: 'Frontier',
          label: '5. Multi-Objective Pareto Frontier',
          visibleIds: ['w1', 'w2', 'w3', 'w4', 'w5', 'w6'],
          focusId: 'w4',
          cmd: '$ exp view --frontier   →   Opus 5.5 (AUROC + sparsity) & Gemini 4 Neon (Acc) lead frontier',
          verdict: 'No single scalar tells the whole story: Opus wins AUROC & sparsity, Gemini wins accuracy, w6 keeps the claim honest.'
        }
      ],
      nodes: [
        {
          id: 'w1',
          parent: null,
          title: 'Shuffled weights',
          shortTitle: 'w1 Shuffled',
          branch: 'exp/shuffled-control',
          round: 1,
          status: 'baseline',
          statusLabel: 'Null Control',
          score: 49.1,
          auroc: 0.617,
          trainData: '0 rows',
          needsData: false,
          sparsityLabel: '80/80 dense',
          sparsityMin: 80,
          sparsityMax: 80,
          sparsityMid: 80,
          hypothesis: 'Permute the exact compiled weight values randomly to prove architecture + magnitudes alone do not leak signal.',
          diff: [
            { type: 'meta', text: 'branch: exp/shuffled-control (97 weights)' },
            { type: 'add', text: '+ arch: 10 → 8 (ReLU) → 1  (80 L1 weights)' },
            { type: 'add', text: '+ weights: random permutation of magnitudes' }
          ],
          lesson: 'Collapses to 49.1% accuracy / 0.617 AUROC (coin flip). Confirms the held-out evaluation is clean and structure carries the signal.'
        },
        {
          id: 'w2',
          parent: 'w1',
          title: 'Expert rule',
          shortTitle: 'w2 Expert Rule',
          branch: 'exp/expert-rule',
          round: 2,
          status: 'promoted',
          statusLabel: 'Zero-Data Bar',
          score: 75.7,
          auroc: 0.833,
          trainData: '0 rows',
          needsData: false,
          sparsityLabel: 'Linear rule',
          sparsityMin: null,
          sparsityMax: null,
          sparsityMid: null,
          hypothesis: 'Score a hand-crafted clinical linear rule with zero training rows to set an honest domain-knowledge baseline.',
          diff: [
            { type: 'meta', text: 'diff exp/shuffled-control..exp/expert-rule' },
            { type: 'add', text: '+ rule: clinical domain-weighted risk score' },
            { type: 'add', text: '+ training_rows: 0  (pure prior knowledge)' }
          ],
          lesson: 'Hits 75.7% / 0.833 AUROC with zero data — any zero-data weight compiler must clear this real domain bar.'
        },
        {
          id: 'w3',
          parent: 'w2',
          title: 'Trained MLP (5 seeds)',
          shortTitle: 'w3 Trained MLP',
          branch: 'exp/trained-mlp-5seeds',
          round: 3,
          status: 'tradeoff',
          statusLabel: 'Needs Data · Dense',
          score: 78.1,
          auroc: 0.882,
          trainData: 'Needs data',
          needsData: true,
          sparsityLabel: '80/80 dense',
          sparsityMin: 80,
          sparsityMax: 80,
          sparsityMid: 80,
          hypothesis: 'Train the exact same 10→8→1 ReLU network (97 weights) with gradient descent across 5 random seeds.',
          diff: [
            { type: 'meta', text: 'diff exp/expert-rule..exp/trained-mlp-5seeds' },
            { type: 'add', text: '+ optimizer: supervised SGD (5 seeds)' },
            { type: 'warn', text: '! active L1 weights: 80/80 dense (opaque)' }
          ],
          lesson: 'Reaches 78.1% / 0.882 AUROC, but requires labeled training patients and produces an opaque 80/80 dense weight matrix.'
        },
        {
          id: 'w4',
          parent: 'w2',
          title: 'Claude Opus 5.5 (zero-data)',
          shortTitle: 'w4 Opus 5.5',
          branch: 'exp/opus-zero-data',
          round: 3,
          status: 'pareto',
          statusLabel: '★ Best AUROC & Sparsity',
          score: 79.0,
          auroc: 0.892,
          trainData: '0 rows',
          needsData: false,
          sparsityLabel: '8–9/80 sparse',
          sparsityMin: 8,
          sparsityMax: 9,
          sparsityMid: 8.5,
          hypothesis: 'Ask Claude Opus 5.5 to write all 97 weights of the 10→8→1 net from the plain-text task card alone (5 runs, 0 training rows).',
          diff: [
            { type: 'meta', text: 'diff exp/expert-rule..exp/opus-zero-data' },
            { type: 'add', text: '+ compiler: Claude Opus 5.5 (5 runs, 0 rows)' },
            { type: 'add', text: '+ active L1 weights: 8–9 / 80 (ultra-sparse)' }
          ],
          lesson: 'Hits 79.0% acc and highest AUROC (0.892) using only 8–9/80 active weights — readable, sparse, zero data, beats trained SGD!'
        },
        {
          id: 'w5',
          parent: 'w2',
          title: 'Gemini 4 Neon (zero-data)',
          shortTitle: 'w5 Gemini 4 Neon',
          branch: 'exp/gemini-zero-data',
          round: 3,
          status: 'winner',
          statusLabel: '★ Best Accuracy (0 Data)',
          score: 80.2,
          auroc: 0.885,
          trainData: '0 rows',
          needsData: false,
          sparsityLabel: '12–31/80 sparse',
          sparsityMin: 12,
          sparsityMax: 31,
          sparsityMid: 21.5,
          hypothesis: 'Ask Gemini 4 Neon to write all 97 weights from the task card alone (5 runs, 0 training rows) and evaluate on 177 held-out patients.',
          diff: [
            { type: 'meta', text: 'diff exp/expert-rule..exp/gemini-zero-data' },
            { type: 'add', text: '+ compiler: Gemini 4 Neon (5 runs, 0 rows)' },
            { type: 'add', text: '+ active L1 weights: 12–31 / 80 (sparse)' }
          ],
          lesson: 'Top accuracy on the frontier: 80.2% / 0.885 AUROC with 0 training rows and 12–31/80 sparse weights — +2.1% over the trained MLP.'
        },
        {
          id: 'w6',
          parent: 'w4',
          title: 'Clean Audit: 7-feature SI',
          shortTitle: 'w6 Clean SI Audit',
          branch: 'exp/contamination-audit-si',
          round: 4,
          status: 'audit',
          statusLabel: 'Honest Audit (0 Recall)',
          score: 74.9,
          auroc: 0.849,
          trainData: '0 rows',
          needsData: false,
          sparsityLabel: 'Zero-recall SI',
          sparsityMin: null,
          sparsityMax: null,
          sparsityMid: null,
          hypothesis: 'All 10 standard runs recognized Efron 2004! Strip 3 features and rename into SI units to test true zero-recall weight compilation.',
          diff: [
            { type: 'meta', text: 'diff exp/opus-zero-data..exp/contamination-audit-si' },
            { type: 'del', text: '- 10 standard Efron-2004 feature names' },
            { type: 'add', text: '+ 7 renamed SI clinical features' },
            { type: 'warn', text: '! 2 of 3 Claude runs showed zero dataset recall' }
          ],
          lesson: 'Honesty check: stripping dataset recall lowers score from 79.0% → 74.9%, yet 0.849 AUROC still beats the expert rule (0.833) with zero recall.'
        }
      ],
      layout: {
        width: 1360,
        height: 676,
        coords: {
          w1: { x: 20,   y: 256, w: 244, h: 160 },
          w2: { x: 332,  y: 256, w: 250, h: 160 },
          w3: { x: 694,  y: 32,  w: 288, h: 164 },
          w4: { x: 694,  y: 254, w: 288, h: 164 },
          w5: { x: 694,  y: 476, w: 288, h: 164 },
          w6: { x: 1058, y: 254, w: 282, h: 164 }
        },
        railY: null,
        railLabel: null
      }
    }
  }
};
