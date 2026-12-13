# AI is like GF: Guide to neural weights editing.

A 22-minute interactive talk by Ashish Kumar Verma (`@imdigitalashish`) for DevFest Nagpur 2026 (13 Dec 2026).

Seven interactive demos are embedded directly inside the reveal.js slide deck and run 100% statically — both hosted on GitHub Pages for the live audience and offline on stage via `./serve.sh`.

## Live Deck & Embedded Interactive Apps

- **Slides (`deck/`)**: Reveal.js 1920×1080 deck with 7 apps embedded as interactive slides
- **Brain Lab (`brain-lab/`)**: A 3D brain sculpted from real Qwen3.5-0.8B weights with a live local chat; lift layer 14's `down_proj` block, apply ×−3 and Paris becomes Marseille. Runs separately, not embedded: `./brain-lab/start.sh`, then open http://127.0.0.1:8790
- **Chat API ↔ Context Visualizer (`chat-context/`)**: Split-screen Chat UI + live `POST /v1/chat/completions` token window
- **Dumb Zone Context Meter (`dumb-zone/`)**: 193 measured Codex CLI sessions + NoLiMa accuracy drop + Compact / Fresh chat
- **Zamana Embedding Atlas (`embedding-atlas/`)**: 1,712,847 real Zamana product-image embeddings in 3D t-SNE across 51 categories (Three.js + DuckDB-Wasm); a static build of [zamana-embedding-atlas](https://github.com/imdigitalashish/zamana-embedding-atlas)
- **Clustering / Prompt-Footprint (`clustering/`)**: Real browser embeddings showing focused vs scattered prompts
- **U-Shaped Attention (`u-shape/`)**: Tub → Tip → Needle → Ask twice, on measured Qwen2.5-0.5B attention and Qwen2.5-3B recall
- **Concept Dials (`concept-dials/`)**: Live Gemma 3 270M + Gemma Scope 2 (layer 12, 16k): the top concepts behind each answer, one slider each (0 = off, 10 = takes over). Run `./concept-dials/start.sh` (http://127.0.0.1:8792)
- **Gemma Scope 2 Lens (`gemma-lens/`)** (standalone, not in the deck): Real measured Gemma 3 270M + Gemma Scope 2 SAE/Transcoder 3D activation terrain & Steer / Ablate / Swap interventions
- **Weights Editing Lab (`weights-lab/`)** (standalone, not in the deck): Measured Qwen3.5-0.8B (`Manipulate`, `Paris → Marseille`, `MIT WSP`, gated `Super Weight Hunt`, `5,000-Weight Control`) + `Qwen3-0.6B` 5-number super-weight collapse
- **Zero-Data Weight Compiler (`zero-data/`)** (standalone, not in the deck): BioWSP-style 97-weight medical MLP written by LLMs with zero training data
- **Experiment Tree & Pareto Lab (`pareto-lab/`)**: Interactive git-branch experiment tree + Pareto frontier on verified public receipts

## Run Offline

```sh
./serve.sh
# Open http://127.0.0.1:8000/deck/
```
