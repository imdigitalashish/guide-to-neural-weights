// Hosted Weights Editing Lab — 100% static, zero external network requests.
// All measurements, matrices, activation spikes, and completions come directly
// from ./data/presets.json exported from local Qwen3.5-0.8B and Qwen3-0.6B checkpoints.

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const nf = n => Number(n).toLocaleString("en-US");
const fmtW = v => {
  if (!Number.isFinite(v) || Math.abs(v) < 1e-7) return "0";
  const sign = v < 0 ? "−" : "+";
  const a = Math.abs(v);
  return sign + (a >= 0.01 ? a.toFixed(4).replace(/0+$/, "").replace(/\.$/, "") : a.toExponential(1));
};
const fmtAct = v => {
  const a = Math.abs(v);
  if (a === 0) return "0";
  if (a >= 1000) return Math.round(v).toLocaleString("en-US");
  if (a >= 100) return v.toFixed(0);
  if (a >= 10) return v.toFixed(1);
  return v.toFixed(2);
};
const fmtTick = v => {
  const a = Math.abs(v);
  if (a === 0) return "0";
  if (a >= 1000) return Math.round(v).toLocaleString("en-US");
  if (Math.abs(v - Math.round(v)) < 1e-6) return String(Math.round(v));
  return a >= 10 ? v.toFixed(1) : v.toFixed(2);
};
const fmtSign = v => (v >= 0 ? "+" : "−") + fmtAct(Math.abs(v));
const niceMax = v => {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const r = v / p;
  const m = r <= 1.1 ? 1.2 : r <= 2 ? 2 : r <= 4 ? 4 : r <= 5 ? 5 : r <= 8 ? 8 : 10;
  return m * p;
};

const URL_PARAMS = new URLSearchParams(location.search);

// Detect iframe embedding cleanly (including cross-origin parent frames)
function detectEmbed() {
  if (URL_PARAMS.get("embed") === "1") return true;
  if (URL_PARAMS.get("embed") === "0") return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}
document.body.classList.toggle("is-embed", detectEmbed());

// Per-preset narrative takeaways connecting the experiments to the talk arc
const TAKEAWAYS = {
  "original": {
    tag: "BASELINE",
    tone: "safe",
    text: "Unedited Qwen3.5-0.8B (873M params, baseline PPL 21.54). Standard prompts only steer the outer 50–60% of predictable behavior — every edit ahead compares directly against this baseline."
  },
  "manipulate": {
    tag: "1 COLUMN · 0.00012%",
    tone: "warn",
    text: "Editing 1,024 weights in one column (L10 N82 += −39 × N2783) flips assistant personality without changing the prompt — proving behavior lives directly inside localized weight directions."
  },
  "paris-marseille": {
    tag: "SUPERPOSITION TAX",
    tone: "warn",
    text: "Brute-force editing 1,024,000 weights (0.117%) flips Paris → Marseille, but doubles prose perplexity (2.03×) and degrades unrelated answers like gravity. Tap the 'Side Effect' prompt above to see superposition spill over."
  },
  "mit-wsp": {
    tag: "SURGICAL SPECIALIZATION",
    tone: "safe",
    text: "MIT Weight-Space Programming edits just 130,188 exact bf16 weights (0.0149%) across 128 columns in L15 & L19: stops infinite <think> loops (650+ → 185 tok) while keeping general PPL nearly flat (1.05×)."
  },
  "super-weight": {
    tag: "HONEST NEGATIVE",
    tone: "safe",
    text: "The Yu et al. detector finds a 2,117× input spike at L14[394, 46] — yet zeroing it leaves Qwen3.5 (0.8B / 2B / 4B) intact at 1.00× PPL because gated attention (NeurIPS 2025 Best Paper) prevents early attention-sink kill-switches. Press B to see non-gated Qwen3-0.6B shatter."
  },
  "super-weight-control": {
    tag: "REDUNDANCY CONTROL",
    tone: "safe",
    text: "Zeroing the 5,000 largest-magnitude weights across all 24 down_proj layers barely nudges PPL (1.33×) and preserves fluent English — proving raw weight magnitude alone does not equal causal fragility."
  },
  "super-weight-break": {
    tag: "5 / 596,049,920 WEIGHTS",
    tone: "collapse",
    text: "Non-gated Qwen3-0.6B erupts to 8,128 at Layer 2. Zeroing just 5 numbers in L2 row 35 (0.00000084% of weights) explodes perplexity 141.8× (38.46 → 5,454.39) into total gibberish. Press B to return to Qwen3.5."
  }
};

// Diverging heatmap LUT: coral (#ff6f61) negative <- obsidian (#121417) zero -> gold (#ffd45c) positive
const LUT = new Uint8ClampedArray(512 * 3);
{
  const mid = [18, 20, 24], neg = [255, 111, 97], pos = [255, 212, 92];
  for (let i = 0; i < 512; i++) {
    const t = i / 255.5 - 1;
    const g = Math.pow(Math.min(1, Math.abs(t)), 0.62);
    const end = t < 0 ? neg : pos;
    for (let k = 0; k < 3; k++) LUT[i * 3 + k] = Math.round(mid[k] + (end[k] - mid[k]) * g);
  }
}
const lutIdx = (v, vmax) => {
  const n = vmax > 1e-12 ? Math.max(-1, Math.min(1, v / vmax)) : 0;
  return Math.max(0, Math.min(511, Math.round((n + 1) * 255.5)));
};

// Decode cache for quantized base64 grids
const decodedCache = new Map();
function decodeGrid(enc, cacheKey) {
  if (!enc) return null;
  if (decodedCache.has(cacheKey)) return decodedCache.get(cacheKey);
  const total = enc.rows * enc.cols;
  const out = new Float32Array(total);
  if (enc.vmax > 0 && enc.i8) {
    const bin = atob(enc.i8);
    const scale = enc.vmax / 127;
    for (let i = 0; i < total; i++) {
      let b = bin.charCodeAt(i);
      if (b > 127) b -= 256;
      out[i] = b * scale;
    }
  } else if (enc.vmax > 0 && enc.i16) {
    const bin = atob(enc.i16);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const dv = new DataView(bytes.buffer);
    const scale = enc.vmax / 32767;
    for (let i = 0; i < total; i++) {
      out[i] = dv.getInt16(i * 2, true) * scale;
    }
  }
  const obj = { rows: enc.rows, cols: enc.cols, vmax: enc.vmax, vals: out };
  decodedCache.set(cacheKey, obj);
  return obj;
}

// Application state
const S = {
  data: null,
  presetId: "original",
  lastNonCollapseId: "super-weight",
  view: "matrix",       // "matrix" | "spikes"
  mode: "edited",       // "edited" | "diff" | "original"
  zoomLevel: "overview",// "overview" | "patch"
  matrixIdx: 0,
  promptIdx: 0,
  spikeModel: "qwen35-0.8b",
  // Canvas viewport in grid-cell coordinates
  camZ: 1,
  camX: 0,
  camY: 0,
  hover: null,          // { gr, gc } in active grid coords
  tileCanvas: null,
  tileKey: "",
  replayTimer: null,
  replayActive: false,
};

const canvas = $("#heatmap");
const ctx = canvas.getContext("2d");
let CW = 0, CH = 0, DPR = 1;
const GUTTER_L = 56, GUTTER_T = 24;

function activePreset() {
  return S.data.presets.find(p => p.id === S.presetId) || S.data.presets[0];
}

function activeMatrixView() {
  const p = activePreset();
  return p.matrices[S.matrixIdx] || p.matrices[0];
}

function activeBaseMatrix() {
  const mv = activeMatrixView();
  return S.data.base_matrices[mv.base_key];
}

function activeGridBundle() {
  const p = activePreset();
  const mv = activeMatrixView();
  const bm = activeBaseMatrix();
  const usePatch = S.zoomLevel === "patch" && Boolean(mv.zoom);

  if (usePatch) {
    const z = mv.zoom;
    const orig = decodeGrid(z.original, `${p.id}:${mv.id}:patch:orig`);
    const edit = z.edited ? decodeGrid(z.edited, `${p.id}:${mv.id}:patch:edit`) : orig;
    const diff = z.diff
      ? decodeGrid(z.diff, `${p.id}:${mv.id}:patch:diff`)
      : { rows: orig.rows, cols: orig.cols, vmax: 0, vals: new Float32Array(orig.rows * orig.cols) };
    return {
      isPatch: true,
      label: z.label,
      r0: z.r0, r1: z.r1, c0: z.c0, c1: z.c1,
      br: z.br, bc: z.bc,
      fullRows: bm.stats.rows, fullCols: bm.stats.cols,
      scale: bm.stats.scale,
      orig, edit, diff,
    };
  }

  const orig = decodeGrid(bm.original, `base:${mv.base_key}:orig`);
  const edit = mv.edited ? decodeGrid(mv.edited, `${p.id}:${mv.id}:ov:edit`) : orig;
  const diff = mv.diff
    ? decodeGrid(mv.diff, `${p.id}:${mv.id}:ov:diff`)
    : { rows: orig.rows, cols: orig.cols, vmax: 0, vals: new Float32Array(orig.rows * orig.cols) };
  return {
    isPatch: false,
    label: `${bm.title} · full layer`,
    r0: 0, r1: bm.stats.rows, c0: 0, c1: bm.stats.cols,
    br: bm.br, bc: bm.bc,
    fullRows: bm.stats.rows, fullCols: bm.stats.cols,
    scale: bm.stats.scale,
    orig, edit, diff,
  };
}

function activeDisplayGrid(bundle) {
  if (S.mode === "original") return { grid: bundle.orig, vmax: bundle.scale };
  if (S.mode === "diff") return { grid: bundle.diff, vmax: Math.max(bundle.diff.vmax, 1e-6) };
  return { grid: bundle.edit, vmax: Math.max(bundle.scale, bundle.edit.vmax * 0.45) };
}

// ---------- Rendering: Top Preset Strip, Brief, Thermometer ----------
function presetTone(p) {
  if (p.is_collapse) return "collapse";
  if (p.id === "original") return "orig";
  if (p.id === "mit-wsp" || p.id === "super-weight" || p.id === "super-weight-control") return "safe";
  return "warn";
}

function renderPresetBar() {
  const bar = $("#preset-bar");
  const prevBtn = `<button type="button" class="p-step" data-step="-1" title="Previous preset (←)" aria-label="Previous preset">‹</button>`;
  const nextBtn = `<button type="button" class="p-step" data-step="1" title="Next preset (→)" aria-label="Next preset">›</button>`;
  const btns = S.data.presets.map(p => {
    const on = p.id === S.presetId;
    const tone = presetTone(p);
    const cls = ["p-btn", on ? "on" : "", tone === "collapse" ? "is-collapse" : "", tone === "safe" ? "is-safe" : ""].filter(Boolean).join(" ");
    return `<button type="button" role="tab" aria-selected="${on}" class="${cls}" data-preset="${esc(p.id)}" title="${esc(p.title)} (${esc(p.key)})">` +
      `<span class="pk">${esc(p.key)}</span><span>${esc(p.short)}</span></button>`;
  }).join("");
  bar.innerHTML = prevBtn + btns + nextBtn;
}

function renderBrief() {
  const p = activePreset();
  const tone = presetTone(p);
  const strip = $("#brief-strip");
  strip.className = `brief-strip is-${tone}`;
  $("#brief-key").textContent = p.key;
  $("#brief-title").textContent = p.title;
  $("#brief-sub").textContent = p.subtitle;

  const pill = $("#model-pill");
  const narrow = window.innerWidth < 520;
  pill.textContent = p.is_collapse
    ? (narrow ? `${p.model_short} · 596M` : `${p.model_short} · 596M · non-gated`)
    : (narrow ? `${p.model_short} · 873M` : `${p.model_short} · 873M · gated`);
  pill.classList.toggle("is-collapse", Boolean(p.is_collapse));

  const badgesHtml = (p.badges || []).map(b => {
    let cls = "measured";
    if (b.kind === "CITED") cls = "cited";
    else if (/collapse|141\.8|5 \/ 596/i.test(b.text)) cls = "collapse";
    else if (/1\.00×|no kill-switch|22\.60|28\.61|Baseline/i.test(b.text)) cls = "safe";
    return `<span class="badge ${cls}"><span class="b-tag">${esc(b.kind)}</span><span>${esc(b.text)}</span></span>`;
  }).join("");
  $("#brief-badges").innerHTML = badgesHtml;
}

function renderThermometer() {
  const p = activePreset();
  const readout = $("#thermo-readout");
  const tone = presetTone(p);
  readout.className = `thermo-readout mono is-${tone}`;
  const fmtRatio = r => (r >= 10 ? `${r.toFixed(1)}×` : (r > 1.0005 && r < 1.01 ? `${r.toFixed(3)}×` : `${r.toFixed(2)}×`));
  const ratioTxt = fmtRatio(p.ppl_ratio);
  readout.innerHTML = `PPL ${p.baseline_ppl.toFixed(2)} → <span class="r-val">${p.ppl >= 100 ? nf(Math.round(p.ppl)) : p.ppl.toFixed(2)} (${ratioTxt})</span> · ${nf(p.weights_changed)} w (${esc(p.pct_total)})`;

  const shortThermo = {
    "original": "Original",
    "super-weight": "Super Wt",
    "mit-wsp": "MIT 0.015%",
    "super-weight-control": "Control 5k",
    "manipulate": "Manipulate",
    "paris-marseille": "Paris→Mars.",
    "super-weight-break": "5w Break",
  };

  const maxLog = Math.log10(160); // 141.8x sits cleanly near 97% of track
  const html = S.data.thermometer.map(st => {
    const on = st.id === S.presetId;
    const zone = st.ratio <= 1.15 ? "zone-safe" : st.ratio <= 3.0 ? "zone-warn" : "zone-hot";
    // Log-compressed gauge so 1.00x..2.03x and 141.8x are both readable
    const frac = st.ratio <= 1.001
      ? 0.08
      : Math.min(1, 0.1 + (Math.log10(st.ratio) / maxLog) * 0.9);
    const rLabel = fmtRatio(st.ratio);
    const lbl = shortThermo[st.id] || st.label;
    return `<button type="button" role="listitem" class="th-stop ${zone}${on ? " on" : ""}" data-preset="${esc(st.id)}" title="${esc(st.label)}: PPL ${st.ppl} (${rLabel}) · ${nf(st.weights)} weights">` +
      `<div class="th-stop-top"><span class="th-name">${esc(st.key)} · ${esc(lbl)}</span><span class="th-ratio">${rLabel}</span></div>` +
      `<div class="th-meter"><div class="th-fill" style="transform:scaleX(${frac.toFixed(3)})"></div></div>` +
    `</button>`;
  }).join("");
  $("#thermo-track").innerHTML = html;
}

// ---------- Rendering: Matrix Heatmap ----------
function drawRampLegend(vmax) {
  const rc = $("#ramp-canvas");
  const rctx = rc.getContext("2d");
  const img = rctx.createImageData(rc.width, 1);
  for (let x = 0; x < rc.width; x++) {
    const k = Math.round((x / (rc.width - 1)) * 511) * 3;
    img.data.set([LUT[k], LUT[k + 1], LUT[k + 2], 255], x * 4);
  }
  for (let y = 0; y < rc.height; y++) rctx.putImageData(img, 0, y);
  const s = vmax >= 0.01 ? vmax.toFixed(3).replace(/0+$/, "").replace(/\.$/, "") : vmax.toExponential(1);
  $("#ramp-neg").textContent = `−${s}`;
  $("#ramp-pos").textContent = `+${s}`;
}

function buildTile(bundle, grid, vmax) {
  const key = `${S.presetId}|${S.matrixIdx}|${S.zoomLevel}|${S.mode}|${vmax.toFixed(6)}`;
  if (S.tileKey === key && S.tileCanvas) return S.tileCanvas;
  const tc = S.tileCanvas || document.createElement("canvas");
  tc.width = grid.cols;
  tc.height = grid.rows;
  const tctx = tc.getContext("2d");
  const img = tctx.createImageData(grid.cols, grid.rows);
  const d = img.data;
  const vals = grid.vals;
  for (let i = 0; i < vals.length; i++) {
    const k = lutIdx(vals[i], vmax) * 3;
    d[i * 4] = LUT[k];
    d[i * 4 + 1] = LUT[k + 1];
    d[i * 4 + 2] = LUT[k + 2];
    d[i * 4 + 3] = 255;
  }
  tctx.putImageData(img, 0, 0);
  S.tileCanvas = tc;
  S.tileKey = key;
  return tc;
}

function plotMetrics(grid) {
  const pw = Math.max(10, CW - GUTTER_L - 8);
  const ph = Math.max(10, CH - GUTTER_T - 8);
  const fitX = pw / grid.cols;
  const fitY = ph / grid.rows;
  const sx = fitX * S.camZ;
  const sy = fitY * S.camZ;
  return { px: GUTTER_L, py: GUTTER_T, pw, ph, sx, sy };
}

function clampCam(grid) {
  const { pw, ph, sx, sy } = plotMetrics(grid);
  const visC = pw / sx;
  const visR = ph / sy;
  S.camX = grid.cols <= visC ? -(visC - grid.cols) / 2 : Math.max(0, Math.min(S.camX, grid.cols - visC));
  S.camY = grid.rows <= visR ? -(visR - grid.rows) / 2 : Math.max(0, Math.min(S.camY, grid.rows - visR));
}

function gridToScreen(bundle, m, rReal, cReal) {
  const gr = (rReal - bundle.r0) / bundle.br;
  const gc = (cReal - bundle.c0) / bundle.bc;
  return {
    x: m.px + (gc - S.camX) * m.sx,
    y: m.py + (gr - S.camY) * m.sy,
  };
}

function drawSparseReticles(bundle, m, cells, mx0, my0, mx1, my1) {
  const pts = cells
    .map(([r, c]) => {
      const tl = gridToScreen(bundle, m, r, c);
      const br = gridToScreen(bundle, m, r + 1, c + 1);
      return { r, c, cx: (tl.x + br.x) / 2, cy: (tl.y + br.y) / 2, w: br.x - tl.x, h: br.y - tl.y };
    })
    .filter(p => p.cx >= mx0 - 10 && p.cx <= mx1 + 10 && p.cy >= my0 - 10 && p.cy <= my1 + 10)
    .sort((a, b) => a.cx - b.cx || a.cy - b.cy);

  if (!pts.length) return;
  const rows = [...new Set(pts.map(p => p.r))];
  if (rows.length <= 2) {
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = "rgba(255, 111, 97, 0.45)";
    ctx.lineWidth = 1;
    for (const r of rows) {
      const y = gridToScreen(bundle, m, r + 0.5, bundle.c0).y;
      if (y >= my0 && y <= my1) {
        ctx.beginPath(); ctx.moveTo(mx0, y); ctx.lineTo(mx1, y); ctx.stroke();
        const tag = `row ${r}`;
        ctx.font = `600 11px ui-monospace, "SF Mono", Menlo, monospace`;
        const tw = ctx.measureText(tag).width + 12;
        ctx.setLineDash([]);
        ctx.fillStyle = "rgba(18, 12, 12, 0.92)";
        ctx.fillRect(mx1 - tw - 8, y - 10, tw, 20);
        ctx.strokeStyle = "rgba(255, 111, 97, 0.75)";
        ctx.strokeRect(mx1 - tw - 8 + 0.5, y - 10 + 0.5, tw - 1, 19);
        ctx.fillStyle = "#ffc5be";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(tag, mx1 - tw / 2 - 8, y + 0.5);
      }
    }
    ctx.restore();
  }

  for (const p of pts) {
    const rw = Math.max(12, p.w);
    const rh = Math.max(12, p.h);
    const rx = p.cx - rw / 2;
    const ry = p.cy - rh / 2;
    ctx.save();
    ctx.fillStyle = "rgba(255, 111, 97, 0.25)";
    ctx.fillRect(rx - 2, ry - 2, rw + 4, rh + 4);
    ctx.strokeStyle = "#ff6f61";
    ctx.lineWidth = 2;
    ctx.strokeRect(Math.round(rx) + 0.5, Math.round(ry) + 0.5, Math.round(rw) - 1, Math.round(rh) - 1);
    ctx.strokeStyle = "#f3efe7";
    ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(rx) + 2.5, Math.round(ry) + 2.5, Math.max(1, Math.round(rw) - 5), Math.max(1, Math.round(rh) - 5));
    ctx.restore();
  }

  // Non-crossing callout shelf for surgical <= 8 cell sets
  if (pts.length <= 8) {
    ctx.save();
    ctx.font = `600 11.5px ui-monospace, "SF Mono", Menlo, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const pillH = 22;
    const items = pts.map(p => {
      const label = `[${p.r}, ${p.c}]`;
      return { ...p, label, pw: Math.ceil(ctx.measureText(label).width) + 12 };
    });
    const avgCy = items.reduce((a, b) => a + b.cy, 0) / items.length;
    const below = avgCy + 54 + pillH < my1;
    const shelfY = below ? Math.min(my1 - pillH - 10, avgCy + 42) : Math.max(my0 + 10, avgCy - 42 - pillH);
    const gap = 8;
    let cursor = mx0 + 10;
    for (const it of items) {
      it.px = Math.max(cursor, it.cx - it.pw / 2);
      cursor = it.px + it.pw + gap;
    }
    const overflow = cursor - gap - (mx1 - 10);
    if (overflow > 0) {
      for (const it of items) it.px -= overflow;
      let floor = mx0 + 10;
      for (const it of items) { it.px = Math.max(floor, it.px); floor = it.px + it.pw + gap; }
    }
    for (const it of items) {
      const ax = it.px + it.pw / 2;
      const ay = below ? shelfY : shelfY + pillH;
      const sy = below ? it.cy + Math.max(8, it.h / 2) : it.cy - Math.max(8, it.h / 2);
      ctx.strokeStyle = "rgba(255, 145, 134, 0.85)";
      ctx.lineWidth = 1.25;
      ctx.beginPath(); ctx.moveTo(it.cx, sy); ctx.lineTo(ax, ay); ctx.stroke();
      ctx.fillStyle = "rgba(14, 12, 14, 0.94)";
      ctx.fillRect(Math.round(it.px), Math.round(shelfY), it.pw, pillH);
      ctx.strokeStyle = "#ff6f61";
      ctx.lineWidth = 1.2;
      ctx.strokeRect(Math.round(it.px) + 0.5, Math.round(shelfY) + 0.5, it.pw - 1, pillH - 1);
      ctx.fillStyle = "#f3efe7";
      ctx.fillText(it.label, ax, shelfY + pillH / 2 + 0.5);
    }
    ctx.restore();
  }
}

function drawHeatmap() {
  if (!S.data || S.view !== "matrix" || !CW || !CH) return;
  const bundle = activeGridBundle();
  const { grid, vmax } = activeDisplayGrid(bundle);
  clampCam(grid);
  const m = plotMetrics(grid);
  const tile = buildTile(bundle, grid, vmax);
  drawRampLegend(vmax);

  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.fillStyle = "#08090b";
  ctx.fillRect(0, 0, CW, CH);

  const imgX = m.px - S.camX * m.sx;
  const imgY = m.py - S.camY * m.sy;
  const imgW = grid.cols * m.sx;
  const imgH = grid.rows * m.sy;
  const mx0 = Math.max(m.px, imgX);
  const my0 = Math.max(m.py, imgY);
  const mx1 = Math.min(m.px + m.pw, imgX + imgW);
  const my1 = Math.min(m.py + m.ph, imgY + imgH);

  ctx.save();
  ctx.beginPath();
  ctx.rect(m.px, m.py, m.pw, m.ph);
  ctx.clip();

  ctx.fillStyle = "#121417";
  ctx.fillRect(mx0, my0, mx1 - mx0, my1 - my0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tile, imgX, imgY, imgW, imgH);

  // Subtle grid lines when zoomed into individual cells
  if (m.sx >= 10 && m.sy >= 10) {
    ctx.strokeStyle = "rgba(10, 10, 10, 0.55)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    const cStart = Math.max(0, Math.floor(S.camX));
    const cEnd = Math.min(grid.cols, Math.ceil(S.camX + m.pw / m.sx));
    const rStart = Math.max(0, Math.floor(S.camY));
    const rEnd = Math.min(grid.rows, Math.ceil(S.camY + m.ph / m.sy));
    for (let c = cStart; c <= cEnd; c++) {
      const x = Math.round(m.px + (c - S.camX) * m.sx) + 0.5;
      ctx.moveTo(x, my0); ctx.lineTo(x, my1);
    }
    for (let r = rStart; r <= rEnd; r++) {
      const y = Math.round(m.py + (r - S.camY) * m.sy) + 0.5;
      ctx.moveTo(mx0, y); ctx.lineTo(mx1, y);
    }
    ctx.stroke();
  }

  // Exact cell numeric values when cells are wide enough in 1:1 patch mode
  if (bundle.isPatch && bundle.br === 1 && bundle.bc === 1 && m.sx >= 42 && m.sy >= 15) {
    ctx.font = `10.5px ui-monospace, "SF Mono", Menlo, monospace`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const cStart = Math.max(0, Math.floor(S.camX));
    const cEnd = Math.min(grid.cols, Math.ceil(S.camX + m.pw / m.sx));
    const rStart = Math.max(0, Math.floor(S.camY));
    const rEnd = Math.min(grid.rows, Math.ceil(S.camY + m.ph / m.sy));
    for (let r = rStart; r < rEnd; r++) {
      for (let c = cStart; c < cEnd; c++) {
        const x = m.px + (c - S.camX) * m.sx;
        const y = m.py + (r - S.camY) * m.sy;
        if (x < m.px || y < m.py || x + m.sx > m.px + m.pw || y + m.sy > m.py + m.ph) continue;
        const v = grid.vals[r * grid.cols + c];
        ctx.fillStyle = Math.abs(v) / vmax > 0.55 ? "#0a0a0a" : "#f3efe7";
        const shortV = Math.abs(v) < 1e-6 ? "0" : (v < 0 ? "−" : "") + Math.abs(v).toFixed(2);
        ctx.fillText(shortV, x + m.sx / 2, y + m.sy / 2 + 0.5);
      }
    }
  }

  // Edit region highlights
  const mv = activeMatrixView();
  for (const hl of mv.highlights || []) {
    if (hl.kind === "box" || hl.kind === "source") {
      const tl = gridToScreen(bundle, m, hl.r0, hl.c0);
      const br = gridToScreen(bundle, m, hl.r1, hl.c1);
      const bx = Math.max(mx0 - 2, tl.x);
      const by = Math.max(my0 - 2, tl.y);
      const bw = Math.max(4, Math.min(mx1 + 2, br.x) - bx);
      const bh = Math.max(4, Math.min(my1 + 2, br.y) - by);
      if (bx > mx1 || bx + bw < mx0 || by > my1 || by + bh < my0) continue;
      ctx.save();
      ctx.setLineDash(hl.kind === "source" ? [3, 3] : [5, 3]);
      ctx.strokeStyle = hl.kind === "source" ? "rgba(100, 210, 255, 0.85)" : "rgba(243, 239, 231, 0.92)";
      ctx.lineWidth = hl.kind === "source" ? 1.4 : 1.8;
      ctx.strokeRect(Math.round(bx) + 0.5, Math.round(by) + 0.5, Math.round(bw) - 1, Math.round(bh) - 1);
      if (hl.label) {
        ctx.setLineDash([]);
        ctx.font = `600 11px ui-monospace, "SF Mono", Menlo, monospace`;
        const tw = ctx.measureText(hl.label).width + 12;
        const lx = Math.max(mx0 + 6, Math.min(mx1 - tw - 6, bx + bw / 2 - tw / 2));
        const ly = hl.kind === "source" ? my1 - 28 : my0 + 8;
        ctx.fillStyle = "rgba(12, 13, 16, 0.92)";
        ctx.fillRect(lx, ly, tw, 20);
        ctx.strokeStyle = hl.kind === "source" ? "rgba(100, 210, 255, 0.65)" : "rgba(255, 212, 92, 0.72)";
        ctx.lineWidth = 1;
        ctx.strokeRect(lx + 0.5, ly + 0.5, tw - 1, 19);
        ctx.fillStyle = hl.kind === "source" ? "#9be3ff" : "#ffd45c";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(hl.label, lx + tw / 2, ly + 10.5);
      }
      ctx.restore();
    } else if (hl.kind === "cols") {
      ctx.save();
      ctx.fillStyle = "rgba(111, 207, 151, 0.9)";
      for (const c of hl.cols) {
        if (c < bundle.c0 || c >= bundle.c1) continue;
        const p1 = gridToScreen(bundle, m, bundle.r0, c);
        const p2 = gridToScreen(bundle, m, bundle.r0, c + 1);
        const x = (p1.x + p2.x) / 2;
        if (x < mx0 || x > mx1) continue;
        ctx.fillRect(Math.round(x) - 1, my0, Math.max(2, Math.round(p2.x - p1.x)), 5);
        if (bundle.isPatch) {
          ctx.strokeStyle = "rgba(111, 207, 151, 0.35)";
          ctx.lineWidth = 1;
          ctx.strokeRect(Math.round(p1.x) + 0.5, my0, Math.max(2, Math.round(p2.x - p1.x)) - 1, my1 - my0);
        }
      }
      ctx.restore();
    } else if (hl.kind === "cells") {
      drawSparseReticles(bundle, m, hl.cells, mx0, my0, mx1, my1);
    } else if (hl.kind === "cells_sample") {
      ctx.save();
      ctx.strokeStyle = "rgba(243, 239, 231, 0.75)";
      ctx.lineWidth = 1;
      for (const [r, c] of hl.cells) {
        if (r < bundle.r0 || r >= bundle.r1 || c < bundle.c0 || c >= bundle.c1) continue;
        const pt = gridToScreen(bundle, m, r + 0.5, c + 0.5);
        if (pt.x < mx0 || pt.x > mx1 || pt.y < my0 || pt.y > my1) continue;
        ctx.strokeRect(Math.round(pt.x) - 3.5, Math.round(pt.y) - 3.5, 7, 7);
      }
      ctx.restore();
    }
  }

  // Hover highlight cell
  if (S.hover) {
    const hx = m.px + (S.hover.gc - S.camX) * m.sx;
    const hy = m.py + (S.hover.gr - S.camY) * m.sy;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(Math.round(hx) + 0.5, Math.round(hy) + 0.5, Math.max(3, Math.round(m.sx) - 1), Math.max(3, Math.round(m.sy) - 1));
  }

  ctx.restore();

  // Plot frame border
  ctx.strokeStyle = "#2b2f37";
  ctx.lineWidth = 1;
  ctx.strokeRect(Math.round(mx0) + 0.5, Math.round(my0) + 0.5, Math.round(mx1 - mx0) - 1, Math.round(my1 - my0) - 1);

  // Gutters: column neurons (top) and residual dims (left)
  ctx.fillStyle = "#08090b";
  ctx.fillRect(0, 0, CW, GUTTER_T);
  ctx.fillRect(0, 0, GUTTER_L, CH);

  ctx.font = `10.5px ui-monospace, "SF Mono", Menlo, monospace`;
  ctx.fillStyle = "#8e8a80";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(bundle.isPatch ? "1:1" : "dim\\N", GUTTER_L / 2, GUTTER_T / 2);

  // Top ticks (columns = MLP neurons)
  ctx.save();
  ctx.beginPath();
  ctx.rect(m.px, 0, m.pw, GUTTER_T);
  ctx.clip();
  const colsVis = bundle.c1 - bundle.c0;
  const colStep = chooseStep(colsVis, m.pw / 76);
  const firstC = Math.ceil(bundle.c0 / colStep) * colStep;
  ctx.textAlign = "left";
  for (let c = firstC; c < bundle.c1; c += colStep) {
    const x = gridToScreen(bundle, m, bundle.r0, c).x;
    const label = `N${c}`;
    const tw = ctx.measureText(label).width;
    if (x < m.px - 2 || x + tw + 6 > m.px + m.pw) continue;
    ctx.fillStyle = "#3f3f46";
    ctx.fillRect(Math.round(x), GUTTER_T - 5, 1, 5);
    ctx.fillStyle = "#a1a1aa";
    ctx.fillText(label, x + 3, GUTTER_T / 2);
  }
  ctx.restore();

  // Left ticks (rows = residual dims)
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, m.py, GUTTER_L, m.ph);
  ctx.clip();
  const rowsVis = bundle.r1 - bundle.r0;
  const rowStep = chooseStep(rowsVis, m.ph / 30);
  const firstR = Math.ceil(bundle.r0 / rowStep) * rowStep;
  ctx.textAlign = "right";
  for (let r = firstR; r < bundle.r1; r += rowStep) {
    const y = gridToScreen(bundle, m, r, bundle.c0).y;
    if (y < m.py + 4 || y > m.py + m.ph - 4) continue;
    ctx.fillStyle = "#3a3f4a";
    ctx.fillRect(GUTTER_L - 5, Math.round(y), 5, 1);
    ctx.fillStyle = "#9b968c";
    ctx.fillText(String(r), GUTTER_L - 8, y);
  }
  ctx.restore();
}

function chooseStep(span, targetTicks) {
  const raw = span / Math.max(2, targetTicks);
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(1, raw))));
  for (const k of [1, 2, 5, 10]) {
    if (k * p >= raw) return Math.max(1, k * p);
  }
  return Math.max(1, 10 * p);
}

function updateHoverReadout() {
  const el = $("#hover-readout");
  const bundle = activeGridBundle();
  const mv = activeMatrixView();
  if (!S.hover) {
    el.innerHTML = `<span class="k">${esc(bundle.label)} · hover or tap to inspect exact weight values · scroll/pinch zooms</span>`;
    return;
  }
  const { gr, gc } = S.hover;
  const idx = gr * bundle.orig.cols + gc;
  const vO = bundle.orig.vals[idx];
  const vE = bundle.edit.vals[idx];
  const vD = bundle.diff.vals[idx];
  const rA = bundle.r0 + gr * bundle.br;
  const rB = Math.min(bundle.r1 - 1, rA + bundle.br - 1);
  const cA = bundle.c0 + gc * bundle.bc;
  const cB = Math.min(bundle.c1 - 1, cA + bundle.bc - 1);
  const coord = (rA === rB && cA === cB)
    ? `L${mv.layer}[${rA}, ${cA}] (dim ${rA} · N${cA})`
    : `L${mv.layer} · dims ${rA}–${rB} · N${cA}–${cB} (block peak)`;
  const clsD = Math.abs(vD) < 1e-6 ? "k" : (vD > 0 ? "v-pos" : "v-neg");
  el.innerHTML = `${esc(coord)} <span class="k">·</span> orig ${fmtW(vO)} <span class="k">→</span> edited <span class="${Math.abs(vD) > 1e-6 ? "v-edit" : ""}">${fmtW(vE)}</span> <span class="k">· Δ</span> <span class="${clsD}">${fmtW(vD)}</span>`;
}

function renderMatrixChrome() {
  const p = activePreset();
  const mv = activeMatrixView();
  const bm = activeBaseMatrix();
  const st = bm.stats;

  $("#viz-title").textContent = mv.title;
  $("#viz-meta").textContent = `${nf(st.rows)} × ${nf(st.cols)} · σ ${st.std.toFixed(4)} · range [${st.min.toFixed(2)}, +${st.max.toFixed(2)}]`;

  // Secondary layer switcher (e.g., MIT WSP L15 | L19)
  const tabs = $("#mat-tabs");
  if (p.matrices.length > 1) {
    tabs.classList.remove("hide");
    tabs.innerHTML = p.matrices.map((m, i) =>
      `<button type="button" data-midx="${i}" class="${i === S.matrixIdx ? "on" : ""}" aria-pressed="${i === S.matrixIdx}">L${m.layer}</button>`
    ).join("");
  } else {
    tabs.classList.add("hide");
  }

  // Sync mode & zoom controls
  document.querySelectorAll("#mode-switch button").forEach(b => {
    const on = b.dataset.mode === S.mode;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
  });
  const hasZoom = Boolean(mv.zoom);
  const zPatchBtn = $('#zoom-switch button[data-zoom="patch"]');
  zPatchBtn.disabled = !hasZoom;
  zPatchBtn.style.opacity = hasZoom ? "1" : "0.4";
  document.querySelectorAll("#zoom-switch button").forEach(b => {
    const on = b.dataset.zoom === S.zoomLevel;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
  });

  // Extra matrix context strip (5 super-weight cells on B, or 24-layer bar on Control 5k)
  const extra = $("#layer-extra");
  if (p.is_collapse && p.five_cells?.length) {
    extra.classList.remove("hide");
    extra.innerHTML = `<span><strong>5 zeroed cells</strong> in L2 row 35:</span><div class="five-pills">${
      p.five_cells.map(c => `<span class="five-pill">[${c.r}, ${c.c}] ${fmtW(c.orig)} → 0</span>`).join("")
    }</div>`;
  } else if (mv.per_layer_counts?.length) {
    const maxC = Math.max(...mv.per_layer_counts.map(x => x.count));
    extra.classList.remove("hide");
    extra.innerHTML = `<span><strong>5,000 largest |W|</strong> zeroed across all 24 layers (L14 highlighted)</span>` +
      `<div class="layer-mini-bars" title="Zeroed cells per layer L0–L23">${
        mv.per_layer_counts.map(x => {
          const pct = Math.max(12, Math.round((x.count / maxC) * 100));
          return `<div class="layer-mini-bar${x.layer === 14 ? " is-l14" : ""}" style="height:${pct}%" title="L${x.layer}: ${x.count} cells"></div>`;
        }).join("")
      }</div>`;
  } else if (mv.changed_cols?.length) {
    extra.classList.remove("hide");
    extra.innerHTML = `<span><strong>64 rank-1 projected columns</strong> in L${mv.layer} (${mv.changed_cols.slice(0, 8).map(c => `N${c}`).join(", ")} …)</span>` +
      `<span class="mono">0 bf16 diff vs MIT checkpoint</span>`;
  } else {
    extra.classList.add("hide");
  }
}

function resizeCanvas() {
  const wrap = $("#canvas-wrap");
  if (!wrap || S.view !== "matrix") return;
  const r = wrap.getBoundingClientRect();
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  CW = Math.max(1, Math.floor(r.width));
  CH = Math.max(1, Math.floor(r.height));
  canvas.width = CW * DPR;
  canvas.height = CH * DPR;
  drawHeatmap();
}
new ResizeObserver(resizeCanvas).observe($("#canvas-wrap"));

// Canvas pointer pan / zoom / hover
let dragState = null;
function canvasLocal(e) {
  const r = canvas.getBoundingClientRect();
  return { x: e.clientX - r.left, y: e.clientY - r.top };
}
function cellFromPoint(x, y) {
  const bundle = activeGridBundle();
  const m = plotMetrics(bundle.orig);
  if (x < m.px || x > m.px + m.pw || y < m.py || y > m.py + m.ph) return null;
  const gc = Math.floor(S.camX + (x - m.px) / m.sx);
  const gr = Math.floor(S.camY + (y - m.py) / m.sy);
  if (gc < 0 || gc >= bundle.orig.cols || gr < 0 || gr >= bundle.orig.rows) return null;
  return { gr, gc };
}
function zoomCanvasAt(factor, cx, cy) {
  const bundle = activeGridBundle();
  const m0 = plotMetrics(bundle.orig);
  const gx = S.camX + (cx - m0.px) / m0.sx;
  const gy = S.camY + (cy - m0.py) / m0.sy;
  S.camZ = Math.max(1, Math.min(12, S.camZ * factor));
  const m1 = plotMetrics(bundle.orig);
  S.camX = gx - (cx - m1.px) / m1.sx;
  S.camY = gy - (cy - m1.py) / m1.sy;
  clampCam(bundle.orig);
  drawHeatmap();
}

const wrapEl = $("#canvas-wrap");
wrapEl.addEventListener("pointerdown", e => {
  if (S.view !== "matrix") return;
  const { x, y } = canvasLocal(e);
  if (S.camZ > 1.01) {
    dragState = { x, y, camX: S.camX, camY: S.camY, moved: false };
    wrapEl.classList.add("panning");
    wrapEl.setPointerCapture(e.pointerId);
  }
  const cell = cellFromPoint(x, y);
  if (cell) { S.hover = cell; updateHoverReadout(); drawHeatmap(); }
});
wrapEl.addEventListener("pointermove", e => {
  if (S.view !== "matrix") return;
  const { x, y } = canvasLocal(e);
  if (dragState) {
    const bundle = activeGridBundle();
    const m = plotMetrics(bundle.orig);
    if (Math.hypot(x - dragState.x, y - dragState.y) > 3) dragState.moved = true;
    S.camX = dragState.camX - (x - dragState.x) / m.sx;
    S.camY = dragState.camY - (y - dragState.y) / m.sy;
    clampCam(bundle.orig);
    drawHeatmap();
    return;
  }
  const cell = cellFromPoint(x, y);
  if (cell?.gr !== S.hover?.gr || cell?.gc !== S.hover?.gc) {
    S.hover = cell;
    updateHoverReadout();
    drawHeatmap();
  }
});
const stopDrag = e => {
  if (!dragState) return;
  dragState = null;
  wrapEl.classList.remove("panning");
  try { wrapEl.releasePointerCapture(e.pointerId); } catch {}
};
wrapEl.addEventListener("pointerup", stopDrag);
wrapEl.addEventListener("pointercancel", stopDrag);
wrapEl.addEventListener("pointerleave", () => {
  if (!dragState) { S.hover = null; updateHoverReadout(); drawHeatmap(); }
});
wrapEl.addEventListener("dblclick", e => {
  if (S.view !== "matrix") return;
  const { x, y } = canvasLocal(e);
  zoomCanvasAt(e.altKey ? 0.5 : 2, x, y);
});
wrapEl.addEventListener("wheel", e => {
  if (S.view !== "matrix") return;
  e.preventDefault();
  const { x, y } = canvasLocal(e);
  if (e.ctrlKey || e.metaKey || Math.abs(e.deltaY) >= Math.abs(e.deltaX)) {
    const factor = Math.exp(-e.deltaY * 0.0045);
    zoomCanvasAt(factor, x, y);
  } else if (S.camZ > 1.01) {
    const bundle = activeGridBundle();
    const m = plotMetrics(bundle.orig);
    S.camX += e.deltaX / m.sx;
    S.camY += e.deltaY / m.sy;
    clampCam(bundle.orig);
    drawHeatmap();
  }
}, { passive: false });

// ---------- Rendering: Super-Activation Spike Chart (View V) ----------
function renderLayerBarsSvg(m) {
  const W = 920, H = 194, padL = 54, padR = 14, padT = 22, padB = 26;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const n = m.layers.length;
  const rawMax = Math.max(...m.layers.map(x => Math.max(x.max_in, x.max_out)));
  const yMax = niceMax(rawMax * 1.12);
  const yOf = v => padT + plotH - (Math.max(0, v) / yMax) * plotH;
  const slotW = plotW / n;
  const barW = Math.max(4, Math.min(13, slotW * 0.37));
  const gap = Math.max(1.2, barW * 0.16);
  const isCtrl = Boolean(m.broke);
  const outColor = isCtrl ? "#ff6f61" : "#64d2ff";

  let svg = `<svg class="sp-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="Per-layer mlp.down_proj max input and output activations">`;
  const earlyN = Math.min(6, n);
  svg += `<rect x="${padL.toFixed(1)}" y="${padT}" width="${(earlyN * slotW).toFixed(1)}" height="${plotH}" fill="${isCtrl ? "rgba(255,111,97,0.11)" : "rgba(100,210,255,0.06)"}"/>`;
  const earlyX = isCtrl ? (padL + earlyN * slotW + 7) : (padL + (earlyN * slotW) / 2);
  svg += `<text x="${earlyX.toFixed(1)}" y="${padT + 14}" text-anchor="${isCtrl ? "start" : "middle"}" fill="${isCtrl ? "#ff9e95" : "#89b7cc"}" font-size="11">${isCtrl ? "← early L0–L5 spike zone" : "early L0–L5"}</text>`;

  for (let i = 0; i <= 4; i++) {
    const val = (yMax * i) / 4;
    const y = yOf(val);
    svg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="${i === 0 ? "#343942" : "#1c2026"}" stroke-width="1"/>`;
    svg += `<text x="${padL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#9c978d" font-size="11">${fmtTick(val)}</text>`;
  }

  const stepX = n <= 24 ? 2 : 4;
  for (let i = 0; i < n; i++) {
    const row = m.layers[i];
    const cx = padL + (i + 0.5) * slotW;
    const xIn = cx - gap / 2 - barW;
    const xOut = cx + gap / 2;
    const yIn = yOf(row.max_in), hIn = Math.max(1.5, padT + plotH - yIn);
    const yOut = yOf(row.max_out), hOut = Math.max(1.5, padT + plotH - yOut);
    const isPeak = row.l === m.spike_layer;
    const isTopOverall = Math.max(row.max_in, row.max_out) >= rawMax * 0.99;

    svg += `<rect x="${xIn.toFixed(1)}" y="${yIn.toFixed(1)}" width="${barW.toFixed(1)}" height="${hIn.toFixed(1)}" rx="1.5" fill="#ffd45c" opacity="${isPeak || isTopOverall ? 1 : 0.72}"/>`;
    svg += `<rect x="${xOut.toFixed(1)}" y="${yOut.toFixed(1)}" width="${barW.toFixed(1)}" height="${hOut.toFixed(1)}" rx="1.5" fill="${outColor}" opacity="${isPeak || isTopOverall ? 1 : 0.8}"/>`;

    if (isPeak || (isTopOverall && row.l !== m.spike_layer)) {
      const topVal = Math.max(row.max_in, row.max_out);
      const topY = Math.min(yIn, yOut);
      const labelTxt = isCtrl ? `L${row.l} · ${fmtAct(row.max_out)}` : `L${row.l} · ${fmtAct(topVal)}`;
      svg += `<text x="${Math.max(padL + 36, Math.min(W - padR - 36, cx)).toFixed(1)}" y="${Math.max(14, topY - 6).toFixed(1)}" text-anchor="middle" fill="${isCtrl ? "#ff9e95" : "#ffd45c"}" font-size="12" font-weight="700">${labelTxt}</text>`;
    }

    if (i % stepX === 0 || isPeak || i === n - 1) {
      svg += `<text x="${cx.toFixed(1)}" y="${H - 7}" text-anchor="middle" fill="${isPeak ? (isCtrl ? "#ff9e95" : "#ffd45c") : "#9c978d"}" font-size="11" font-weight="${isPeak ? "700" : "400"}">L${row.l}</text>`;
    }
    svg += `<rect class="sp-hit" data-layer="${row.l}" x="${(padL + i * slotW).toFixed(1)}" y="${padT}" width="${slotW.toFixed(1)}" height="${plotH + 18}"/>`;
  }
  svg += "</svg>";
  return svg;
}

function renderDimNeedleSvg(prof, { color, axisPrefix, peakLabel }) {
  const W = 440, H = 128, padL = 46, padR = 12, padT = 16, padB = 24;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  const bins = prof.bins;
  const nDims = prof.n_dims;
  const yMax = niceMax(prof.max_val * 1.12);
  const yOf = v => padT + plotH - (Math.max(0, v) / yMax) * plotH;
  const bw = plotW / bins.length;
  const peakBin = Math.min(bins.length - 1, Math.floor((prof.max_idx / nDims) * bins.length));

  let svg = `<svg class="sp-svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(peakLabel)}">`;
  for (let i = 0; i <= 2; i++) {
    const val = (yMax * i) / 2;
    const y = yOf(val);
    svg += `<line x1="${padL}" y1="${y.toFixed(1)}" x2="${W - padR}" y2="${y.toFixed(1)}" stroke="${i === 0 ? "#343942" : "#1c2026"}" stroke-width="1"/>`;
    svg += `<text x="${padL - 6}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#9c978d" font-size="11">${fmtTick(val)}</text>`;
  }
  for (let i = 0; i < bins.length; i++) {
    const bval = Array.isArray(bins[i]) ? bins[i][0] : bins[i];
    const x = padL + i * bw;
    const y = yOf(bval);
    const h = Math.max(1.2, padT + plotH - y);
    const isPeak = i === peakBin;
    svg += `<rect x="${(x + 0.5).toFixed(1)}" y="${y.toFixed(1)}" width="${Math.max(2.5, bw - 1.2).toFixed(1)}" height="${h.toFixed(1)}" rx="1" fill="${isPeak ? color : "#454a54"}" opacity="${isPeak ? 1 : 0.72}"/>`;
  }
  const peakX = padL + (peakBin + 0.5) * bw;
  const labelRight = peakX < padL + plotW * 0.55;
  const tx = labelRight ? peakX + 9 : peakX - 9;
  svg += `<text x="${tx.toFixed(1)}" y="${Math.max(14, yOf(prof.max_val) + 12).toFixed(1)}" text-anchor="${labelRight ? "start" : "end"}" fill="${color}" font-size="12.5" font-weight="700">${esc(peakLabel)}</text>`;
  svg += `<text x="${padL}" y="${H - 6}" text-anchor="start" fill="#9c978d" font-size="11">${axisPrefix}0</text>`;
  svg += `<text x="${(padL + plotW / 2).toFixed(1)}" y="${H - 6}" text-anchor="middle" fill="#88847c" font-size="11">${nf(nDims)} ${axisPrefix === "N" ? "MLP neurons" : "hidden dims"}</text>`;
  svg += `<text x="${W - padR}" y="${H - 6}" text-anchor="end" fill="#9c978d" font-size="11">${axisPrefix}${nf(nDims - 1)}</text>`;
  svg += "</svg>";
  return svg;
}

function renderSpikesView() {
  const stage = $("#spikes-stage");
  const st = S.data.spike_study;
  const m = st.models.find(x => x.id === S.spikeModel) || st.models[0];
  S.spikeModel = m.id;
  const isCtrl = Boolean(m.broke);
  const isStage = m.id === "qwen35-0.8b";
  const spikeRow = m.layers[m.spike_layer];
  const ip = m.input_profile, op = m.output_profile;

  $("#viz-title").textContent = `Super-Activation Spikes · ${m.label}`;
  $("#viz-meta").textContent = `${m.n_layers}L · ${nf(m.hidden)}×${nf(m.inter)} · PPL ${m.baseline_ppl.toFixed(2)} → ${m.ablated_ppl >= 100 ? nf(Math.round(m.ablated_ppl)) : m.ablated_ppl.toFixed(2)}`;

  const layerReadout = row =>
    `<b>L${row.l}</b> · max|in| <b>${fmtAct(row.max_in)}</b> (N${row.in_col}) · max|out| <b>${fmtAct(row.max_out)}</b> (dim ${row.out_row}) · ${row.pct.toFixed(0)}% from 1w`;

  const cardsHtml = st.models.map(x => {
    const ctrl = Boolean(x.broke);
    const sr = x.layers[x.spike_layer];
    const tag = x.id === "qwen35-0.8b" ? "STAGE" : ctrl ? "CONTROL" : "SCALE";
    const ratioStr = x.ppl_ratio >= 10 ? `${x.ppl_ratio.toFixed(1)}×` : `${x.ppl_ratio.toFixed(3)}×`;
    return `<button type="button" class="sp-mcard${x.id === m.id ? " on" : ""}${ctrl ? " is-ctrl" : ""}" data-mid="${esc(x.id)}">` +
      `<div class="sp-mtop"><span class="sp-mname">${esc(x.label.replace(" (non-gated)", ""))}</span><span class="sp-mtag">${tag}</span></div>` +
      `<div class="sp-mstat">L${x.spike_layer}: ${fmtAct(sr.max_in)} → ${fmtAct(sr.max_out)}</div>` +
      `<div class="sp-mverdict ${ctrl ? "broke" : "safe"}">${ratioStr} · ${ctrl ? "COLLAPSED" : "NO BREAK"}</div>` +
    `</button>`;
  }).join("");

  const outAccent = isCtrl ? "#ff6f61" : "#64d2ff";
  const inRatio2 = ip.second_val > 0 && ip.max_val / ip.second_val >= 2 ? ` · ${Math.round(ip.max_val / ip.second_val)}× #2` : "";
  const eqHtml = isCtrl
    ? `<b>L${m.spike_layer}[${m.focus_r}, ${m.focus_c}]</b> = ${fmtW(m.focus_w)} × x[${m.focus_c}] (${fmtSign(m.focus_x)}) = <span class="sp-broke">${fmtSign(m.focus_contrib)}</span> (${m.focus_pct.toFixed(1)}% of y[${m.focus_r}] = ${fmtSign(m.focus_y)}) · <span class="sp-broke">${esc(m.ablate_desc)} → PPL ${m.baseline_ppl.toFixed(2)} → ${nf(Math.round(m.ablated_ppl))} (${m.ppl_ratio.toFixed(1)}×)</span>`
    : `<b>L${m.spike_layer}[${m.focus_r}, ${m.focus_c}]</b> = ${fmtW(m.focus_w)} × x[${m.focus_c}] (${fmtSign(m.focus_x)}) = <span class="sp-out">${fmtSign(m.focus_contrib)}</span> (<b>${m.focus_pct.toFixed(1)}%</b> of y[${m.focus_r}] = ${fmtSign(m.focus_y)}) · zeroing it: PPL ${m.baseline_ppl.toFixed(2)} → ${m.ablated_ppl.toFixed(2)} (${m.ppl_ratio.toFixed(3)}×)`;

  const ctaBtn = isCtrl
    ? `<button type="button" class="sp-cta is-collapse" id="sp-action-btn">Open 5w Live Collapse (B) →</button>`
    : isStage
      ? `<button type="button" class="sp-cta" id="sp-action-btn">Inspect L14[394, 46] in 1:1 Matrix →</button>`
      : "";

  stage.innerHTML =
    `<div class="sp-models" role="tablist" aria-label="Measured models">${cardsHtml}</div>` +
    `<div class="sp-panel sp-main">` +
      `<div class="sp-head">` +
        `<div class="sp-title"><span>Per-layer mlp.down_proj max |activation|</span>` +
          `<span class="sp-leg"><span class="sp-sw"><i class="sp-dot in"></i>max |input|</span><span class="sp-sw"><i class="sp-dot ${isCtrl ? "ctrl" : "out"}"></i>max |output|</span></span>` +
        `</div>` +
        `<div class="sp-actions"><span class="sp-hover" id="sp-layer-readout">${layerReadout(spikeRow)}</span>${ctaBtn}</div>` +
      `</div>` +
      `<div class="sp-svg-wrap">${renderLayerBarsSvg(m)}</div>` +
    `</div>` +
    `<div class="sp-pair">` +
      `<div class="sp-panel">` +
        `<div class="sp-head">` +
          `<div class="sp-title">L${m.spike_layer} input |x| across ${nf(ip.n_dims)} neurons</div>` +
          `<span class="sp-pill"><b>N${ip.max_idx} = ${fmtAct(ip.max_val)}</b> · ${nf(Math.round(ip.ratio_median))}× med${inRatio2}</span>` +
        `</div>` +
        `<div class="sp-svg-wrap">${renderDimNeedleSvg(ip, { color: "#ffd45c", axisPrefix: "N", peakLabel: `N${ip.max_idx} (${fmtAct(ip.max_val)})` })}</div>` +
      `</div>` +
      `<div class="sp-panel">` +
        `<div class="sp-head">` +
          `<div class="sp-title">L${m.spike_layer} output |y| across ${nf(op.n_dims)} hidden dims</div>` +
          `<span class="sp-pill ${isCtrl ? "broke" : "out"}"><b>dim ${op.max_idx} = ${fmtAct(op.max_val)}</b> · ${m.focus_pct.toFixed(1)}% from 1w</span>` +
        `</div>` +
        `<div class="sp-svg-wrap">${renderDimNeedleSvg(op, { color: outAccent, axisPrefix: "dim ", peakLabel: `dim ${op.max_idx} (${fmtAct(op.max_val)})` })}</div>` +
      `</div>` +
    `</div>` +
    `<div class="sp-foot">` +
      `<div class="sp-eq">${eqHtml}</div>` +
      `<div class="sp-cite"><span class="b-tag">CITED</span>Qwen3.5 uses <code>attn_output_gate=True</code> (Qiu et al., NeurIPS 2025 Best Paper) + 3:1 Gated DeltaNet, eliminating &gt;1,000 early-layer attention-sink super activations (Yu et al. 2024, arXiv 2411.07191).</div>` +
    `</div>`;

  stage.querySelectorAll(".sp-mcard").forEach(btn => {
    btn.onclick = () => { S.spikeModel = btn.dataset.mid; renderSpikesView(); };
  });

  const actBtn = $("#sp-action-btn");
  if (actBtn) {
    actBtn.onclick = () => {
      if (isCtrl) {
        selectPreset("super-weight-break", { forceView: "matrix" });
      } else {
        selectPreset("super-weight", { forceView: "matrix", forceZoom: "patch" });
      }
    };
  }

  const readout = $("#sp-layer-readout");
  stage.querySelectorAll(".sp-hit").forEach(rect => {
    const l = +rect.dataset.layer;
    const row = m.layers[l];
    rect.addEventListener("mouseenter", () => {
      rect.classList.add("is-hover");
      readout.innerHTML = layerReadout(row);
    });
    rect.addEventListener("mouseleave", () => {
      rect.classList.remove("is-hover");
      readout.innerHTML = layerReadout(spikeRow);
    });
    rect.addEventListener("click", () => {
      readout.innerHTML = layerReadout(row);
    });
  });
}

// ---------- Rendering: Dual Chat Spotlight ----------
function appendRichText(parent, str) {
  // Lightweight safe bold (**...**) + repetition folding
  const foldAndAppend = (target, s) => {
    let last = 0;
    for (const m of s.matchAll(/([\s\S]{5,240}?)\1{2,}/g)) {
      if (!/[\p{L}\p{N}]/u.test(m[1])) continue;
      appendBoldNodes(target, s.slice(last, m.index) + m[1]);
      const chip = document.createElement("span");
      chip.className = "rep-chip";
      chip.textContent = `↻ repeats ×${Math.round(m[0].length / m[1].length)}`;
      target.append(chip);
      last = m.index + m[0].length;
    }
    appendBoldNodes(target, s.slice(last));
  };
  foldAndAppend(parent, str);
}

function appendBoldNodes(target, s) {
  let idx = 0;
  for (const m of s.matchAll(/\*\*([^*]+)\*\*/g)) {
    if (m.index > idx) target.append(document.createTextNode(s.slice(idx, m.index)));
    const b = document.createElement("strong");
    b.textContent = m[1];
    target.append(b);
    idx = m.index + m[0].length;
  }
  if (idx < s.length) target.append(document.createTextNode(s.slice(idx)));
}

function renderReplyInto(el, text, { thinking, tokens, done = true }) {
  el.textContent = "";
  if (!thinking) {
    appendRichText(el, text);
    return;
  }
  const closeIdx = text.indexOf("</think>");
  if (closeIdx >= 0) {
    const thinkTxt = text.slice(0, closeIdx).replace(/^<think>\s*/, "").trim();
    const ansTxt = text.slice(closeIdx + 8).trim();
    const det = document.createElement("details");
    det.className = "think-box";
    const sum = document.createElement("summary");
    const words = thinkTxt ? thinkTxt.split(/\s+/).length : 0;
    sum.textContent = `▸ thinking trace (${words} words) — tap to expand`;
    const body = document.createElement("div");
    body.className = "think-body";
    appendRichText(body, thinkTxt);
    det.append(sum, body);

    const ans = document.createElement("div");
    ans.className = "final-ans";
    appendRichText(ans, ansTxt || "(empty answer)");
    el.append(det, ans);

    if (done) {
      const pill = document.createElement("span");
      pill.className = "status-pill done";
      pill.textContent = `✓ finished cleanly in ${nf(tokens)} tok`;
      el.append(pill);
    }
  } else {
    const box = document.createElement("div");
    box.className = "think-box is-stuck";
    const body = document.createElement("div");
    body.className = "think-body";
    appendRichText(body, text.replace(/^<think>\s*/, ""));
    box.append(body);
    el.append(box);
    if (done && text.trim()) {
      const pill = document.createElement("span");
      pill.className = "status-pill stuck";
      pill.textContent = `↻ stuck looping in <think> · hit ${nf(tokens)} tok cap`;
      el.append(pill);
    }
    requestAnimationFrame(() => { body.scrollTop = body.scrollHeight; });
  }
}

function stopReplay() {
  if (S.replayTimer) {
    clearInterval(S.replayTimer);
    S.replayTimer = null;
  }
  S.replayActive = false;
  const btn = $("#replay-btn");
  btn.classList.remove("is-playing");
  btn.innerHTML = `<span aria-hidden="true">▶</span><span>Replay</span><kbd>P</kbd>`;
}

function renderChat({ animate = false } = {}) {
  stopReplay();
  const p = activePreset();
  const tr = p.transcripts[S.promptIdx] || p.transcripts[0];
  const isSingle = p.id === "original";
  const tone = presetTone(p);

  // Prompt selector tabs
  $("#prompt-bar").innerHTML = p.transcripts.map((t, i) =>
    `<button type="button" role="tab" aria-selected="${i === S.promptIdx}" class="pr-btn${i === S.promptIdx ? " on" : ""}" data-pidx="${i}">` +
    `<span>${esc(t.prompt)}</span>${t.is_extra ? `<span class="pr-tag">SIDE EFFECT</span>` : ""}</button>`
  ).join("");

  $("#chat-mode-tag").textContent = tr.thinking
    ? `greedy · <think> ON · cap ${tr.max_new} tok`
    : `greedy · deterministic · cap ${tr.max_new} tok`;
  $("#active-prompt-text").textContent = tr.prompt;

  const cols = $("#dual-cols");
  cols.classList.toggle("is-single", isSingle);
  const editCol = $("#reply-edit-col");
  editCol.classList.toggle("hide", isSingle);
  editCol.className = `reply-col reply-edit${isSingle ? " hide" : ""} tone-${tone}`;

  $("#orig-stats").textContent = `${nf(tr.original.tokens)} tok · ${tr.original.elapsed_s}s`;
  $("#edit-label").textContent = `${p.short} · ${nf(p.weights_changed)} w`;
  $("#edit-stats").textContent = `${nf(tr.edited.tokens)} tok · ${tr.edited.elapsed_s}s`;

  const origEl = $("#orig-content");
  const editEl = $("#edit-content");

  // Compute honest comparison note
  const noteEl = $("#diff-note");
  const finishNote = () => {
    if (isSingle) {
      noteEl.textContent = "0 weights edited · baseline Qwen3.5-0.8B output (MEASURED)";
    } else if (tr.original.text === tr.edited.text) {
      noteEl.textContent = "Identical token-for-token output despite the edit (MEASURED)";
    } else if (tr.thinking) {
      noteEl.textContent = `MIT finishes in ${nf(tr.edited.tokens)} tok · Original loops to ${nf(tr.original.tokens)} tok cap`;
    } else {
      const a = tr.original.text.trim().split(/\s+/);
      const b = tr.edited.text.trim().split(/\s+/);
      let k = 0;
      while (k < a.length && k < b.length && a[k] === b[k]) k++;
      noteEl.textContent = k === 0
        ? "Replies diverge from the very first word (greedy decoding, identical prompt)"
        : `Replies diverge at word ${k + 1} (greedy decoding, identical prompt)`;
    }
  };

  // Takeaway footer
  const tk = TAKEAWAYS[p.id] || TAKEAWAYS.original;
  const bar = $("#takeaway-bar");
  bar.className = `takeaway-bar tone-${tk.tone}`;
  $("#takeaway-tag").textContent = tk.tag;
  $("#takeaway-text").textContent = tk.text;

  if (!animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    renderReplyInto(origEl, tr.original.text, { thinking: tr.thinking, tokens: tr.original.tokens, done: true });
    if (!isSingle) {
      renderReplyInto(editEl, tr.edited.text, { thinking: tr.thinking, tokens: tr.edited.tokens, done: true });
    }
    finishNote();
    return;
  }

  // Deterministic side-by-side live replay (for pressing P on stage)
  S.replayActive = true;
  const btn = $("#replay-btn");
  btn.classList.add("is-playing");
  btn.innerHTML = `<span aria-hidden="true">■</span><span>Show all</span><kbd>P</kbd>`;
  noteEl.textContent = "Replaying measured greedy completions side-by-side…";

  const ogStr = tr.original.text;
  const edStr = tr.edited.text;
  let posO = 0, posE = 0;
  const stepO = Math.max(4, Math.ceil(ogStr.length / 45));
  const stepE = Math.max(4, Math.ceil(edStr.length / 45));

  origEl.textContent = "";
  editEl.textContent = "";

  S.replayTimer = setInterval(() => {
    posO = Math.min(ogStr.length, posO + stepO);
    posE = Math.min(edStr.length, posE + stepE);
    const doneO = posO >= ogStr.length;
    const doneE = isSingle || posE >= edStr.length;
    renderReplyInto(origEl, ogStr.slice(0, posO), { thinking: tr.thinking, tokens: tr.original.tokens, done: doneO });
    if (!isSingle) {
      renderReplyInto(editEl, edStr.slice(0, posE), { thinking: tr.thinking, tokens: tr.edited.tokens, done: doneE });
    }
    if (doneO && doneE) {
      stopReplay();
      finishNote();
    }
  }, 32);
}

// ---------- View & Preset Transitions ----------
function setView(view) {
  S.view = view === "spikes" ? "spikes" : "matrix";
  document.querySelectorAll("#view-switch button").forEach(b => {
    const on = b.dataset.view === S.view;
    b.classList.toggle("on", on);
    b.setAttribute("aria-pressed", String(on));
  });
  $("#matrix-controls").classList.toggle("hide", S.view !== "matrix");
  $("#matrix-stage").classList.toggle("hide", S.view !== "matrix");
  $("#spikes-stage").classList.toggle("hide", S.view !== "spikes");

  if (S.view === "spikes") {
    renderSpikesView();
  } else {
    renderMatrixChrome();
    resizeCanvas();
    updateHoverReadout();
  }
}

function setMode(mode) {
  S.mode = mode;
  S.tileKey = "";
  renderMatrixChrome();
  drawHeatmap();
  updateHoverReadout();
}

function setZoomLevel(level) {
  const mv = activeMatrixView();
  S.zoomLevel = level === "patch" && mv.zoom ? "patch" : "overview";
  S.camZ = 1;
  S.camX = 0;
  S.camY = 0;
  S.hover = null;
  S.tileKey = "";
  renderMatrixChrome();
  drawHeatmap();
  updateHoverReadout();
}

function selectPreset(idOrKey, { forceView = null, forceZoom = null } = {}) {
  const p = S.data.presets.find(x => x.id === idOrKey || x.key.toLowerCase() === String(idOrKey).toLowerCase());
  if (!p) return;
  if (!p.is_collapse) S.lastNonCollapseId = p.id;
  S.presetId = p.id;
  S.matrixIdx = 0;
  S.promptIdx = 0;
  S.camZ = 1;
  S.camX = 0;
  S.camY = 0;
  S.hover = null;
  S.tileKey = "";

  const mv = p.matrices[0];
  S.mode = mv.default_mode || "edited";
  S.zoomLevel = forceZoom && mv.zoom ? forceZoom : "overview";
  if (p.is_collapse) S.spikeModel = "qwen3-0.6b";
  else if (p.id === "super-weight") S.spikeModel = "qwen35-0.8b";

  renderPresetBar();
  renderBrief();
  renderThermometer();
  renderChat({ animate: false });

  const targetView = forceView || p.default_view || "matrix";
  setView(targetView);

  // Scroll active preset button into view on narrow phones
  const activeBtn = $("#preset-bar .p-btn.on");
  activeBtn?.scrollIntoView({ behavior: "smooth", inline: "nearest", block: "nearest" });
}

function stepPreset(delta) {
  const list = S.data.presets;
  const idx = list.findIndex(p => p.id === S.presetId);
  const next = (idx + delta + list.length) % list.length;
  selectPreset(list[next].id);
}

function toggleCollapse() {
  if (S.presetId === "super-weight-break") {
    selectPreset(S.lastNonCollapseId || "super-weight", { forceView: "spikes" });
  } else {
    selectPreset("super-weight-break", { forceView: "matrix" });
  }
}

// ---------- Event Wiring ----------
$("#preset-bar").addEventListener("click", e => {
  const step = e.target.closest(".p-step");
  if (step) return stepPreset(+step.dataset.step);
  const btn = e.target.closest(".p-btn");
  if (btn) selectPreset(btn.dataset.preset);
});

$("#thermo-track").addEventListener("click", e => {
  const btn = e.target.closest(".th-stop");
  if (btn) selectPreset(btn.dataset.preset);
});

$("#view-switch").addEventListener("click", e => {
  const btn = e.target.closest("button[data-view]");
  if (btn) setView(btn.dataset.view);
});

$("#mat-tabs").addEventListener("click", e => {
  const btn = e.target.closest("button[data-midx]");
  if (!btn) return;
  S.matrixIdx = +btn.dataset.midx;
  S.camZ = 1; S.camX = 0; S.camY = 0; S.hover = null; S.tileKey = "";
  renderMatrixChrome();
  drawHeatmap();
  updateHoverReadout();
});

$("#mode-switch").addEventListener("click", e => {
  const btn = e.target.closest("button[data-mode]");
  if (btn) setMode(btn.dataset.mode);
});

$("#zoom-switch").addEventListener("click", e => {
  const btn = e.target.closest("button[data-zoom]");
  if (btn && !btn.disabled) setZoomLevel(btn.dataset.zoom);
});

$("#zoom-in").addEventListener("click", () => zoomCanvasAt(1.8, CW / 2, CH / 2));
$("#zoom-out").addEventListener("click", () => zoomCanvasAt(1 / 1.8, CW / 2, CH / 2));
$("#zoom-fit").addEventListener("click", () => { S.camZ = 1; S.camX = 0; S.camY = 0; drawHeatmap(); });

$("#prompt-bar").addEventListener("click", e => {
  const btn = e.target.closest(".pr-btn");
  if (!btn) return;
  S.promptIdx = +btn.dataset.pidx;
  renderChat({ animate: false });
});

$("#replay-btn").addEventListener("click", () => {
  if (S.replayActive) renderChat({ animate: false });
  else renderChat({ animate: true });
});

function toggleKeys(force) {
  const pop = $("#keys-popover");
  const open = force !== undefined ? force : pop.classList.contains("hide");
  pop.classList.toggle("hide", !open);
  $("#keys-btn").setAttribute("aria-expanded", String(open));
}
$("#keys-btn").addEventListener("click", () => toggleKeys());
$("#keys-close").addEventListener("click", () => toggleKeys(false));

window.addEventListener("keydown", e => {
  const el = document.activeElement;
  if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
  if (e.metaKey || e.ctrlKey || e.altKey) return;

  if (e.key === "Escape") { toggleKeys(false); return; }
  if (e.key === "?") { e.preventDefault(); toggleKeys(); return; }
  if (!S.data) return;

  if (/^[0-5]$/.test(e.key)) {
    e.preventDefault();
    selectPreset(e.key);
    return;
  }
  const k = e.key.toLowerCase();
  if (k === "b") { e.preventDefault(); toggleCollapse(); return; }
  if (e.key === "ArrowRight" || e.key === "PageDown") { e.preventDefault(); stepPreset(1); return; }
  if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); stepPreset(-1); return; }
  if (k === "v") { e.preventDefault(); setView(S.view === "spikes" ? "matrix" : "spikes"); return; }
  if (k === "d") {
    e.preventDefault();
    if (S.view !== "matrix") setView("matrix");
    const order = ["edited", "diff", "original"];
    setMode(order[(order.indexOf(S.mode) + 1) % order.length]);
    return;
  }
  if (k === "z" && S.view === "matrix") {
    e.preventDefault();
    setZoomLevel(S.zoomLevel === "patch" ? "overview" : "patch");
    return;
  }
  if (k === "p") {
    e.preventDefault();
    if (S.replayActive) renderChat({ animate: false });
    else renderChat({ animate: true });
    return;
  }
  if (k === "f" && S.view === "matrix") {
    e.preventDefault();
    S.camZ = 1; S.camX = 0; S.camY = 0; drawHeatmap();
    return;
  }
  if ((e.key === "+" || e.key === "=") && S.view === "matrix") { e.preventDefault(); zoomCanvasAt(1.6, CW / 2, CH / 2); return; }
  if ((e.key === "-" || e.key === "_") && S.view === "matrix") { e.preventDefault(); zoomCanvasAt(1 / 1.6, CW / 2, CH / 2); return; }
});

// ---------- Boot ----------
async function init() {
  try {
    const res = await fetch("./data/presets.json");
    if (!res.ok) throw new Error(`HTTP ${res.status} loading ./data/presets.json`);
    S.data = await res.json();
  } catch (err) {
    $("#brief-title").textContent = "Could not load measured presets";
    $("#brief-sub").textContent = `${err.message}. Serve weights-lab/ over HTTP (e.g. python3 -m http.server) rather than file://.`;
    const empty = $("#heatmap-empty");
    empty.classList.remove("hide");
    empty.textContent = "Failed to load ./data/presets.json — serve this folder over HTTP or GitHub Pages.";
    return;
  }

  const reqPreset = URL_PARAMS.get("preset") || "0";
  const reqView = URL_PARAMS.get("view");
  const reqMode = URL_PARAMS.get("mode");
  const reqZoom = URL_PARAMS.get("zoom");

  selectPreset(reqPreset, {
    forceView: reqView === "spikes" || reqView === "matrix" ? reqView : null,
    forceZoom: reqZoom === "patch" ? "patch" : null,
  });
  if (reqMode && ["edited", "diff", "original"].includes(reqMode)) {
    setMode(reqMode);
  }

  window.__weightsLab = { S, selectPreset, stepPreset, toggleCollapse, setView, setMode, setZoomLevel };
}

init();
