// Pehla Pyaar: ₹100 of Attention (tab 1) + Middle Mix-ups & Fix (tab 2).
// Every measured number on screen is read at load time from ../data/attention.json and ../data/recall.json.
// The only paper numbers are the two results marked CITED in index.html (Gated Attention, Liu et al. 2023).

const EMBEDDED = window.self !== window.top;
if (EMBEDDED) document.documentElement.classList.add('is-embedded');

const $ = id => document.getElementById(id);
const app = $('app');
const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const SANS = '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", Inter, Roboto, "Helvetica Neue", Arial, sans-serif';
const MONO = 'ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';

const RUN = 'lookalikes-after';   // question after the document (baseline)
const RUN_FIX = 'lookalikes-both'; // question before and after (the fix)
const LEN = '8192';
const DOC_REGIONS = ['first', 'middle', 'last'];
const COLOR = { token0: '#ffd45c', prompt: '#a1a1aa', first: '#d4d4d8', middle: '#ff6f61', last: '#d4d4d8', question: '#60a5fa' };

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeInOut = x => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const int = n => Math.round(n).toLocaleString('en-US');
const pct = (v, d = 1) => `${(v * 100).toFixed(d)}%`;
const kLabel = n => `${Math.round(Number(n) / 1024)}K`;
const dLabel = d => `${Math.round(d * 100)}%`;
const sig2 = x => { const p = Math.pow(10, Math.floor(Math.log10(x)) - 1); return Math.round(x / p) * p; };
function rng(seed) {
  return () => {
    seed |= 0; seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// Lengths for the per-token view, where the average middle-of-document token is 1 mm.
function fmtLen(mm) {
  if (mm < 9.5) return `${Math.max(1, Math.round(mm))} mm`;
  if (mm < 995) { const cm = mm / 10; return `${cm < 9.95 ? cm.toFixed(1) : Math.round(cm)} cm`; }
  return `${(mm / 1000).toFixed(1)} m`;
}
function fmtTick(mm) {
  if (mm === 0) return '0';
  if (mm >= 1000) return `${+(mm / 1000).toFixed(2)} m`;
  if (mm >= 10) return `${+(mm / 10).toFixed(1)} cm`;
  return `${+mm.toFixed(1)} mm`;
}
function niceStep(raw) {
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}
const niceCeil = v => { const s = niceStep(v / 4); return Math.ceil(v / s) * s; };

// ---------- Sound (Web Audio, no files) ----------
const audio = { ctx: null, out: null, muted: false, lastClink: 0 };
try { audio.muted = localStorage.getItem('us-muted') === '1'; } catch { /* storage blocked */ }
function ac() {
  if (audio.muted) return null;
  if (!audio.ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    audio.ctx = new C();
    const lp = audio.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 7000;
    audio.out = audio.ctx.createGain();
    audio.out.gain.value = 0.9;
    audio.out.connect(lp).connect(audio.ctx.destination);
  }
  if (audio.ctx.state === 'suspended') audio.ctx.resume();
  return audio.ctx;
}
function blip(freq, { type = 'sine', dur = 0.1, gain = 0.05, delay = 0, to = 0, attack = 0.004 } = {}) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + 0.005 + delay;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(audio.out);
  o.start(t);
  o.stop(t + dur + 0.03);
}
const sfx = {
  clink(mine = false) {
    const a = ac();
    if (!a || a.currentTime - audio.lastClink < 0.024) return;
    audio.lastClink = a.currentTime;
    const f = (mine ? 1700 : 2150) + Math.random() * 700;
    blip(f, { dur: 0.13, gain: 0.032 });
    blip(f * 1.51, { dur: 0.08, gain: 0.016 });
    blip(f * 2.43, { type: 'triangle', dur: 0.05, gain: 0.008 });
  },
  pour: () => { blip(380, { to: 1100, dur: 0.28, gain: 0.035, attack: 0.03 }); },
  reveal: () => { blip(196, { type: 'triangle', dur: 0.5, gain: 0.05 }); blip(1568, { dur: 0.5, gain: 0.02, delay: 0.08 }); blip(2093, { dur: 0.6, gain: 0.014, delay: 0.16 }); },
  close: () => blip(900, { dur: 0.05, gain: 0.02 }),
  zoomOut: () => { blip(140, { type: 'triangle', to: 560, dur: 2.3, gain: 0.03, attack: 0.25 }); blip(880, { dur: 0.25, gain: 0.02, delay: 2.2 }); },
  tick: () => blip(1250, { dur: 0.035, gain: 0.025 }),
  fixOn: () => { blip(523, { dur: 0.16, gain: 0.04 }); blip(659, { dur: 0.16, gain: 0.04, delay: 0.09 }); blip(988, { dur: 0.3, gain: 0.035, delay: 0.18 }); },
  fixOff: () => { blip(659, { dur: 0.14, gain: 0.035 }); blip(440, { dur: 0.22, gain: 0.035, delay: 0.09 }); },
};

// ---------- Data ----------
let D = null;   // tab 1 (attention)
let R2 = null;  // tab 2 (recall)

function largestRemainder(shares, total) {
  const raw = shares.map(s => s * total);
  const out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  raw.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
  return out;
}

function deriveAttention(att) {
  const run = att.runs[RUN];
  const nn = run.no_needle;
  const sh = nn.share, pt = nn.per_token;
  const defs = [
    ['token0', run.token0, 'Token 0', sh.token0, nn.sink],
    ['prompt', 'System + instruction', 'System', sh.prompt_before_doc, nn.prefix_rest_per_token],
    ['first', 'Document · first 10%', 'First 10%', sh.doc_first10, pt.doc_first10],
    ['middle', 'Document · middle 80%', 'Middle 80%', sh.doc_middle80, pt.doc_middle80],
    ['last', 'Document · last 10%', 'Last 10%', sh.doc_last10, pt.doc_last10],
    ['question', 'Question', 'Question', sh.after_doc, pt.after_doc],
  ];
  const sum = defs.reduce((a, d) => a + d[3], 0);
  const coins = largestRemainder(defs.map(d => d[3] / sum), 100);
  let t = 0;
  const regions = defs.map(([id, name, short, share, perTok], i) => {
    const tokens = Math.round(share / perTok);
    const r = { id, name, short, rawShare: share, p: share / sum, perTok, tokens, coins: coins[i], t0: t, t1: t + tokens, color: COLOR[id], single: !DOC_REGIONS.includes(id), landed: 0, mine: 0 };
    t += tokens;
    return r;
  });
  const reg = Object.fromEntries(regions.map(r => [r.id, r]));
  const mid = reg.middle.perTok;
  regions.forEach(r => { r.mm = r.perTok / mid; });
  const docLen = nn.doc_span[1] - nn.doc_span[0];
  const hKey = Object.keys(run).find(k => /^no_needle_\d+_haystacks$/.test(k));
  const h10 = hKey ? { ...run[hKey], n: Number(hKey.match(/\d+/)[0]) } : null;
  return {
    model: att.model_short, ctx: att.context_tokens_target, heads: att.heads, layers: att.layers,
    book: att.representative.book, question: att.representative.question, token0: run.token0,
    T: nn.tokens, sumT: t, regions, reg, bins: nn.bins, edges: nn.bin_edges, docSpan: nn.doc_span,
    qTokens: nn.question_span[1] - nn.question_span[0],
    sink: nn.sink, evenX: nn.sink / nn.uniform, sinkByLayer: nn.sink_by_layer,
    lookalikes: run.lookalike_pos.map(f => nn.doc_span[0] + f * docLen), nLookalikes: run.lookalike_pos.length,
    h10: h10 ? { n: h10.n, min: h10.sink_min, max: h10.sink_max } : null,
    binMM: nn.bins.map(v => v / mid),
  };
}

function deriveRecall(rec, att) {
  const base = rec.conditions[RUN].by_length[LEN];
  const fix = rec.conditions[RUN_FIX].by_length[LEN];
  const n = base.points[0].n;
  const missDepths = base.points.filter(p => p.misses.length).map(p => p.depth);
  const lo = Math.min(...missDepths), hi = Math.max(...missDepths);
  const inMid = d => d >= lo - 1e-9 && d <= hi + 1e-9;
  const tally = (pts, f) => pts.filter(p => f(p.depth)).reduce((a, p) => [a[0] + p.correct, a[1] + p.n], [0, 0]);
  const needleAttn = runId => att.runs[runId].by_depth.map(d => d.needle_mass / (d.needle_span[1] - d.needle_span[0]) / d.uniform);
  const endsLabel = (() => {
    const ends = rec.depths.filter(d => !inMid(d)).map(d => Math.round(d * 100));
    const runs = [];
    ends.forEach(v => { const r = runs[runs.length - 1]; if (r && v - r[1] === 10) r[1] = v; else runs.push([v, v]); });
    return runs.map(([a, b]) => (a === b ? `${a}%` : `${a}–${b}%`)).join(' + ');
  })();
  return {
    model: rec.model_short, len: LEN, n, depths: rec.depths, needles: rec.needles, base, fix, lo, hi, inMid,
    books: rec.needles.length, nLookalikes: rec.needles[0].lookalikes.length,
    mid: tally(base.points, inMid), ends: tally(base.points, d => !inMid(d)),
    fixMid: tally(fix.points, inMid), fixEnds: tally(fix.points, d => !inMid(d)),
    midLabel: `${Math.round(lo * 100)}–${dLabel(hi)}`, endsLabel,
    attnBase: needleAttn(RUN), attnFix: needleAttn(RUN_FIX),
    attnModel: att.model_short, attnCtx: att.context_tokens_target,
    lookalikePos: base.lookalike_pos[0] || [],
  };
}

// Word-level diff (LCS) between the needle sentence and a look-alike sentence.
function wordDiff(a, b) {
  const A = a.split(' '), B = b.split(' ');
  const norm = w => w.toLowerCase().replace(/[.,!?]+$/, '');
  const dp = Array.from({ length: A.length + 1 }, () => new Array(B.length + 1).fill(0));
  for (let i = A.length - 1; i >= 0; i--) for (let j = B.length - 1; j >= 0; j--) {
    dp[i][j] = norm(A[i]) === norm(B[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  }
  const aD = new Set(), bD = new Set();
  let i = 0, j = 0;
  while (i < A.length && j < B.length) {
    if (norm(A[i]) === norm(B[j])) { i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) aD.add(i++); else bD.add(j++);
  }
  while (i < A.length) aD.add(i++);
  while (j < B.length) bD.add(j++);
  return { A, B, aD, bD, norm };
}
function markSentence(words, diff, valueWords, norm, keyCls, valCls) {
  return words.map((w, k) => {
    const v = valueWords.has(norm(w));
    if (v) return `<mark class="${valCls}">${esc(w)}</mark>`;
    if (diff.has(k)) return `<mark class="${keyCls}">${esc(w)}</mark>`;
    return esc(w);
  }).join(' ');
}
const keyOf = (words, diff, valueWords, norm) => words.filter((w, k) => diff.has(k) && !valueWords.has(norm(w))).map(w => w.replace(/[.,!?]+$/, '')).join(' ');

function describeMiss(m) {
  const nd = R2.needles[m.trial];
  const said = m.said, lc = s => s.toLowerCase();
  const valueSet = s => new Set(lc(s).split(/\s+/).map(w => w.replace(/[.,!?]+$/, '')));
  const out = { said, answer: m.answer, question: nd.question, book: nd.book, kind: m.kind, html: '' };
  if (m.kind === 'garbled') {
    const parts = said.split('-'), ans = m.answer.split('-').map(lc);
    const fromTruth = parts.map(p => ans.includes(lc(p)));
    const foreign = parts.filter((p, k) => !fromTruth[k]);
    const src = nd.lookalikes.find(l => foreign.every(p => lc(l).includes(lc(p)))) || nd.lookalikes.find(l => foreign.some(p => lc(l).includes(lc(p))));
    const truthTpl = parts.map((p, k) => (fromTruth[k] ? p : '…')).join('-');
    out.label = 'Blend';
    if (src) {
      const d = wordDiff(nd.statement, src);
      const srcVal = src.split(' ').find(w => foreign.some(p => lc(w).includes(lc(p)))) || '';
      const needleKey = keyOf(d.A, d.aD, valueSet(m.answer), d.norm);
      const srcKey = keyOf(d.B, d.bD, valueSet(srcVal.replace(/[.,!?]+$/, '')), d.norm);
      out.html = `<span class="lbl">blend</span><mark class="t">${esc(truthTpl)}</mark> from the ${esc(needleKey)} + <mark class="v">${esc(foreign.join('-'))}</mark> from the <mark class="k">${esc(srcKey)}</mark>: “${esc(src.replace(/\.$/, ''))}”`;
    }
    return out;
  }
  const src = nd.lookalikes.find(l => lc(l).includes(lc(said)));
  out.label = src ? 'Look-alike' : 'Not there';
  if (src) {
    const d = wordDiff(nd.statement, src);
    out.html = `<span class="lbl">from</span>${markSentence(d.B, d.bD, valueSet(said), d.norm, 'k', 'v')}`;
    out.key = keyOf(d.B, d.bD, valueSet(said), d.norm);
  }
  return out;
}

// ---------- State ----------
const S = {
  tab: 1,
  started: false, done: false, revealed: false,
  coins: [],
  zoom: false, zoomA: 0,
  pt: false, ptA: 0, ptZ: 0, ptT: 0,
  mineTotal: 0,
  depth: 5, fix: false,
  hot: false,
};

// ================= TAB 1 · ₹100 of attention (canvas) =================
const plot1 = $('plot1');
const cv = $('cv');
const ctx = cv.getContext('2d');
let G = null;       // geometry, rebuilt on resize
let cols = [];      // coin columns (token-space positions → screen x in layout1)
let plan = [];      // column index for each of the 100 coins, in pour order
let whoPill = null; // hit box of the "Who's that?" pill
let lastNow = performance.now();
const ZOOM = 0.14;

function quantiles(a, b, n) {
  const segs = [];
  for (let i = 0; i < D.bins.length; i++) {
    const lo = Math.max(a, D.edges[i]), hi = Math.min(b, D.edges[i + 1]);
    if (hi > lo) segs.push({ lo, hi, m: D.bins[i] * (hi - lo) });
  }
  const M = segs.reduce((s, g) => s + g.m, 0);
  const out = [];
  for (let k = 0; k < n; k++) {
    let target = ((k + 0.5) / n) * M;
    for (const g of segs) {
      if (target <= g.m) { out.push(g.lo + (target / g.m) * (g.hi - g.lo)); break; }
      target -= g.m;
    }
  }
  return out;
}

function buildColumns() {
  cols = [];
  D.regions.forEach(r => {
    r.cols = [];
    const add = (tok, fixed) => { const c = { r, tok, fixed, x: 0, n: 0, landed: 0, landedMain: 0 }; cols.push(c); r.cols.push(c); };
    if (r.single) add(r.id === 'token0' ? 0.5 : (r.t0 + r.t1) / 2, r.id === 'token0' || r.id === 'question');
    else quantiles(r.t0, r.t1, r.coins).forEach(tok => add(tok, false));
  });
  plan = [];
  D.regions.forEach(r => {
    if (r.single) for (let k = 0; k < r.coins; k++) plan.push(cols.indexOf(r.cols[0]));
    else r.cols.forEach(c => plan.push(cols.indexOf(c)));
  });
  const rand = rng(1941);
  for (let i = plan.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [plan[i], plan[j]] = [plan[j], plan[i]]; }
}

function relax(list, sep, L, R) {
  const order = list.slice().sort((a, b) => a.x - b.x);
  for (let it = 0; it < 120; it++) {
    let moved = false;
    for (let i = 0; i < order.length - 1; i++) {
      const a = order[i], b = order[i + 1], d = b.x - a.x;
      if (d >= sep - 0.01) continue;
      const push = sep - d;
      if (a.fixed && b.fixed) continue;
      if (a.fixed) b.x += push; else if (b.fixed) a.x -= push; else { a.x -= push / 2; b.x += push / 2; }
      moved = true;
    }
    order.forEach(c => { if (!c.fixed) c.x = clamp(c.x, L + sep, R - sep); });
    if (!moved) break;
  }
}

function layout1() {
  const rect = plot1.getBoundingClientRect();
  const W = rect.width, H = rect.height;
  if (W < 20 || H < 20 || !D) return false;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  cv.width = Math.round(W * dpr);
  cv.height = Math.round(H * dpr);
  const compact = W < 700;
  const s = compact ? 0.62 : clamp(W / 1400, 0.72, 1.12);
  const L = Math.round(compact ? 56 : 118 * s);
  const R = Math.round(W - (compact ? 20 : 64 * s));
  const barH = Math.round(compact ? 14 : 24 * s);
  const below = Math.round(compact ? 50 : 84 * s);
  const barY = Math.round(H - below - barH);
  const maxStack = Math.max(...D.regions.map(r => (r.single ? r.coins : 1)));
  const topPad = compact ? 64 : 98 * s;
  const emitGap = compact ? 40 : 84 * s;
  const cw = Math.round(compact ? 15 : 28 * s);
  const th = clamp((barY - topPad - emitGap) / (maxStack + 4), 2.4, compact ? 4.6 : 10 * s);
  const tokW = (R - L - 1) / (D.T - 1);
  const tx = t => (t <= 1 ? L + t : L + 1 + (t - 1) * tokW);
  cols.forEach(c => { c.x = tx(c.tok); });
  relax(cols, cw + (compact ? 2 : 4), L, R);
  const q = D.reg.question.cols[0];
  G = { W, H, dpr, compact, s, L, R, barH, barY, cw, th, tokW, tx, ry: Math.max(1.6, cw * 0.17), ex: q.x, ey: barY - maxStack * th - emitGap, maxStack };
  return true;
}

// ---------- Tab 1 actions ----------
function flightMs(col) {
  if (REDUCED) return 260;
  return 760 + 560 * Math.abs(col.x - G.ex) / G.W;
}
function launch(ci, t0, mine) {
  const col = cols[ci];
  const c = { col: ci, slot: col.n++, t0, dur: flightMs(col), mine, landed: false, spin: Math.random() * 6 };
  S.coins.push(c);
  return c;
}

function drop() {
  if (!D || !G) return;
  ac();
  if (S.started) clearCoins();
  setPT(false);
  setZoom(false);
  S.started = true;
  S.done = false;
  const now = performance.now();
  const stagger = REDUCED ? 4 : 26;
  plan.forEach((ci, i) => launch(ci, now + 120 + i * stagger, false));
  $('hint1').classList.add('hide');
  $('btn-drop').classList.remove('ready');
  $('btn-drop').innerHTML = 'Drop ₹100 again <kbd>Space</kbd>';
  sfx.pour();
  renderLedger();
}

function clearCoins() {
  S.coins = [];
  cols.forEach(c => { c.n = 0; c.landed = 0; c.landedMain = 0; });
  D.regions.forEach(r => { r.landed = 0; r.mine = 0; });
  S.started = false;
  S.done = false;
  S.mineTotal = 0;
}

function land(c) {
  c.landed = true;
  const col = cols[c.col];
  col.landed++;
  if (c.mine) { col.r.mine++; onMineLanded(col.r); sfx.clink(true); return; }
  col.landedMain++;
  col.r.landed++;
  sfx.clink();
  renderLedger(col.r.id);
  if (!S.done && S.coins.every(k => k.mine || k.landed)) {
    S.done = true;
    $('btn-who').classList.add('nudge');
    const t0 = D.reg.token0;
    toast(`<b>₹${t0.landed}</b> of ₹100 landed on a 1-token sliver nobody typed. Who's that? <b>Z</b>`, 4200);
    renderLedger();
  }
}

function sampleRegion() {
  let u = Math.random();
  for (const r of D.regions) { if (u < r.p) return r; u -= r.p; }
  return D.regions[D.regions.length - 1];
}
function dropMine() {
  if (!D || !G) return;
  ac();
  const r = sampleRegion();
  const col = r.cols[Math.floor(Math.random() * r.cols.length)];
  launch(cols.indexOf(col), performance.now(), true);
  S.mineTotal++;
  $('mine-out').innerHTML = 'Your ₹1 is in the air…';
}
const MINE_MSG = {
  token0: r => `Your ₹1 landed on <span class="y">${esc(D.token0)}</span> — <b>a token nobody typed!</b> (${pct(r.rawShare)} chance)<span class="hand">Hands up if yours did too.</span>`,
  prompt: r => `Your ₹1 landed on the <b>system prompt + instruction</b> (${pct(r.rawShare)} chance) — ${int(r.tokens)} tokens of chat template.`,
  first: r => `Your ₹1 landed in the <b>first 10% of the document</b> (${pct(r.rawShare)} chance).`,
  middle: r => `Your ₹1 landed in the <span class="r">middle 80% of the document</span> (only ${pct(r.rawShare)} chance) — ${int(r.tokens)} tokens share it.`,
  last: r => `Your ₹1 landed in the <b>last 10% of the document</b> (${pct(r.rawShare)} chance).`,
  question: r => `Your ₹1 landed back on <b>the question itself</b> (${pct(r.rawShare)} chance).`,
};
function onMineLanded(r) {
  $('mine-out').innerHTML = MINE_MSG[r.id](r);
  renderTally();
  const short = r.id === 'token0' ? `<b>${esc(D.token0)}</b> — a token nobody typed!` : r.id === 'middle' ? `<span class="bad">the middle 80%</span> (only ${pct(r.rawShare)} chance)` : `<span class="blu">${esc(r.name)}</span>`;
  toast(`Your ₹1 → ${short}`, 2600);
}
function renderTally() {
  const t = $('tally');
  if (!S.mineTotal) { t.innerHTML = ''; return; }
  const chips = D.regions.filter(r => r.mine).map(r => `<span><i style="background:${r.color}"></i>${esc(r.id === 'token0' && S.revealed ? D.token0 : r.short)} <b>${r.mine}</b></span>`);
  t.innerHTML = `<span class="tot">Your coins <b>${S.mineTotal}</b></span>${chips.join('')}`;
}

function setZoom(on) {
  on = !!on && !!D;
  if (on === S.zoom) return;
  S.zoom = on;
  $('btn-who').setAttribute('aria-pressed', String(on));
  $('btn-who').classList.remove('nudge');
  const who = $('who');
  who.hidden = !on;
  if (on) {
    S.revealed = true;
    $('toast1').classList.remove('show');
    buildECG();
    positionWho();
    sfx.reveal();
    renderLedger();
    renderTally();
  } else sfx.close();
}
function setPT(on) {
  on = !!on;
  if (on === S.pt) return;
  S.pt = on;
  S.ptT = performance.now();
  $('btn-pt').setAttribute('aria-pressed', String(on));
  if (on) { $('hint1').classList.add('hide'); if (!REDUCED) sfx.zoomOut(); }
  else if (!S.started) $('hint1').classList.remove('hide');
  renderLedger();
}
function reset1() {
  clearCoins();
  setZoom(false);
  setPT(false);
  S.revealed = false;
  $('hint1').classList.remove('hide');
  $('btn-drop').classList.add('ready');
  $('btn-drop').innerHTML = 'Drop ₹100 <kbd>Space</kbd>';
  $('btn-who').classList.remove('nudge');
  $('mine-out').innerHTML = 'Where will your coin land? Tap, then raise your hand if it hits a token nobody typed.';
  renderTally();
  renderLedger();
}

let toastT = 0;
function toast(html, ms = 2400) {
  const t = $('toast1');
  t.innerHTML = html;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), ms);
}

// ---------- Tab 1 side panel ----------
function renderLedger(lit) {
  if (!D) return;
  const pt = S.pt;
  $('ledger-title').textContent = pt ? 'Attention per token' : 'Where the ₹100 went';
  $('ledger-meta').textContent = pt ? 'middle-of-doc token = 1 mm' : `${int(D.T)}-token prompt · 100 coins`;
  const head = `<div class="lh"><span>Region</span><span class="num">Tokens</span><span class="num">${pt ? 'Per token' : '₹'}</span><span class="num">Share</span></div>`;
  let spent = 0;
  const rows = D.regions.map(r => {
    spent += r.landed;
    const name = r.id === 'token0' ? (S.revealed ? D.token0 : 'Token 0 · ?') : r.name;
    const complete = S.started && r.landed >= r.coins;
    const coin = pt ? fmtLen(r.mm) : S.started ? `₹${r.landed}` : '—';
    const share = pt || complete ? pct(r.rawShare) : '—';
    return `<div class="r-${r.id}${lit === r.id ? ' lit' : ''}"><span class="nm"><i style="background:${r.color}"></i><span>${esc(name)}</span></span><span class="num tok">${int(r.tokens)}</span><span class="num coin">${coin}</span><span class="num share">${share}</span></div>`;
  });
  const tot = `<div class="tot"><span class="nm"><span>Total</span></span><span class="num tok">${int(D.T)}</span><span class="num coin">${pt ? '' : S.started ? `₹${spent}` : '—'}</span><span class="num share">${pt || S.done ? '100%' : '—'}</span></div>`;
  $('ledger').innerHTML = head + rows.join('') + tot;
}

function buildECG() {
  const svg = $('ecg');
  const w = Math.max(240, Math.round(svg.getBoundingClientRect().width || 440));
  const h = 132;
  svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
  const v = D.sinkByLayer, n = v.length;
  const pl = 36, pr = 14, pt = 22, pb = 20;
  const X = i => pl + (i * (w - pl - pr)) / (n - 1);
  const vmax = niceCeil(Math.max(...v) * 1.05);
  const Y = val => pt + (1 - val / vmax) * (h - pt - pb);
  const step = niceStep(vmax / 4);
  let s = `<defs><linearGradient id="ecg-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffd45c" stop-opacity="0.28"/><stop offset="1" stop-color="#ffd45c" stop-opacity="0"/></linearGradient></defs>`;
  for (let g = 0; g <= vmax + 1e-9; g += step) {
    s += `<line class="ecg-grid" x1="${pl}" x2="${w - pr}" y1="${Y(g).toFixed(1)}" y2="${Y(g).toFixed(1)}"/>`;
    s += `<text x="${pl - 6}" y="${(Y(g) + 3.5).toFixed(1)}" text-anchor="end" font-family="${MONO.replace(/"/g, '')}" font-size="10" fill="#71717a">${Math.round(g * 100)}%</text>`;
  }
  const pts = v.map((val, i) => `${X(i).toFixed(1)},${Y(val).toFixed(1)}`);
  s += `<path class="ecg-area" d="M${X(0)},${Y(0)} L${pts.join(' L')} L${X(n - 1)},${Y(0)} Z"/>`;
  s += `<path class="ecg-line" pathLength="1" d="M${pts.join(' L')}"/>`;
  v.forEach((val, i) => { s += `<circle cx="${X(i).toFixed(1)}" cy="${Y(val).toFixed(1)}" r="2" fill="#ffd45c" opacity="0.85"/>`; });
  const lbl = (x, y, t, anchor = 'middle', fill = '#e4e4e7', size = 10.5) => `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anchor}" font-family="${MONO.replace(/"/g, '')}" font-size="${size}" font-weight="650" fill="${fill}" paint-order="stroke" stroke="#0c0c0f" stroke-width="4">${t}</text>`;
  const quiet = 0.01;
  let lead = 0; while (lead < n && v[lead] < quiet) lead++;
  let trail = 0; while (trail < n && v[n - 1 - trail] < quiet) trail++;
  const peak = v.indexOf(Math.max(...v));
  if (lead) s += lbl(X((lead - 1) / 2), Y(0) - 8, `L0–L${lead - 1} ≈0%`, 'start', '#a1a1aa');
  if (trail) s += lbl(X(n - 1), Y(0) - 8, `L${n - trail}–L${n - 1} &lt;1%`, 'end', '#a1a1aa');
  s += lbl(X(peak), Y(v[peak]) - 8, `L${peak} · ${Math.round(v[peak] * 100)}%`, 'middle', '#ffd45c', 11);
  s += `<text x="${pl}" y="${h - 4}" font-family="${MONO.replace(/"/g, '')}" font-size="10" fill="#71717a">L0</text><text x="${w - pr}" y="${h - 4}" text-anchor="end" font-family="${MONO.replace(/"/g, '')}" font-size="10" fill="#71717a">L${n - 1}</text><text x="${(pl + w - pr) / 2}" y="${h - 4}" text-anchor="middle" font-family="${SANS.replace(/"/g, '')}" font-size="10" fill="#71717a">layer →</text>`;
  svg.innerHTML = s;
}

function positionWho() {
  const card = $('who');
  if (card.hidden) return;
  if (window.innerWidth <= 860 || !G) { card.style.left = ''; card.style.top = ''; return; }
  const stage = card.parentElement;
  const col = D.reg.token0.cols[0];
  const left = plot1.offsetLeft + col.x * (1 + ZOOM) + G.cw * 1.6 + 64 * G.s;
  card.style.left = `${Math.round(Math.max(12, Math.min(left, stage.clientWidth - card.offsetWidth - 14)))}px`;
  card.style.top = `${Math.round(plot1.offsetTop + 4)}px`;
}

// ---------- Tab 1 drawing ----------
const font = (size, weight = 500, mono = false) => `${weight} ${size}px ${mono ? MONO : SANS}`;
function txt(str, x, y, o = {}) {
  ctx.font = font(o.size || 12, o.weight || 500, o.mono);
  ctx.textAlign = o.align || 'left';
  ctx.textBaseline = o.base || 'alphabetic';
  if (o.halo) { ctx.lineJoin = 'round'; ctx.lineWidth = o.halo; ctx.strokeStyle = o.haloColor || 'rgba(17,17,20,0.95)'; ctx.strokeText(str, x, y); }
  ctx.fillStyle = o.color || '#a1a1aa';
  ctx.fillText(str, x, y);
  return ctx.measureText(str).width;
}
function rrect(x, y, w, h, r) {
  ctx.beginPath();
  if (ctx.roundRect) ctx.roundRect(x, y, w, h, r); else ctx.rect(x, y, w, h);
}
function line(x0, y0, x1, y1, color, width = 1, dash = null) {
  ctx.beginPath();
  ctx.setLineDash(dash || []);
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  ctx.setLineDash([]);
}
function heat(v) {
  const t = clamp((Math.log(v) - D.hLo) / (D.hHi - D.hLo), 0, 1);
  const e = Math.pow(t, 1.6);
  const a = [26, 26, 31], b = [255, 222, 140];
  return `rgb(${Math.round(lerp(a[0], b[0], e))},${Math.round(lerp(a[1], b[1], e))},${Math.round(lerp(a[2], b[2], e))})`;
}

function coinSide(x, yb, mine) {
  const { cw, th, ry } = G;
  const rx = cw / 2;
  ctx.beginPath();
  ctx.moveTo(x - rx, yb - th);
  ctx.lineTo(x - rx, yb);
  ctx.ellipse(x, yb, rx, ry, 0, Math.PI, 0, true);
  ctx.lineTo(x + rx, yb - th);
  ctx.closePath();
  ctx.fillStyle = mine ? '#3d6fb0' : '#b8871d';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(x, yb, rx, ry, 0, Math.PI, 0, true);
  ctx.strokeStyle = 'rgba(60,40,4,0.9)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x, yb - th, rx, ry, 0, 0, Math.PI * 2);
  ctx.fillStyle = mine ? '#ffe9a8' : '#ffd45c';
  ctx.fill();
  ctx.strokeStyle = mine ? '#60a5fa' : 'rgba(150,108,18,0.95)';
  ctx.lineWidth = mine ? 1.6 : 1;
  ctx.stroke();
}
function coinFace(x, y, r, spin, mine, alpha = 1) {
  const sx = Math.max(0.14, Math.abs(Math.cos(spin)));
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.scale(sx, 1);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = '#ffd45c';
  ctx.fill();
  ctx.lineWidth = Math.max(1.2, r * 0.17);
  ctx.strokeStyle = mine ? '#60a5fa' : '#b8871d';
  ctx.stroke();
  if (sx > 0.5 && r > 5) {
    ctx.fillStyle = 'rgba(105,70,4,0.92)';
    ctx.font = font(Math.round(r * 1.15), 800);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('₹', 0, r * 0.06);
  }
  ctx.restore();
}
function flightPos(c, now, lag = 0) {
  const col = cols[c.col];
  const p = clamp((now - lag - c.t0) / c.dur, 0, 1);
  const sx = G.ex, sy = G.ey - 4;
  const ex = col.x, ey = G.barY - c.slot * G.th - G.th * 0.5;
  const dx = ex - sx;
  const arc = (34 + Math.abs(dx) * 0.2) * (G.compact ? 0.6 : 1);
  return { x: sx + dx * p, y: sy + (ey - sy) * p - arc * 4 * p * (1 - p), p };
}

function stackTop(col) { return G.barY - col.landed * G.th - G.ry; }

function drawSliver(now, bright = false) {
  const { L, barY, barH } = G;
  const pulse = 0.5 + 0.5 * Math.sin(now / 380);
  ctx.save();
  ctx.shadowColor = 'rgba(255,212,92,0.95)';
  ctx.shadowBlur = (bright ? 18 : 9) + 9 * pulse;
  ctx.fillStyle = '#ffd45c';
  for (let k = 0; k < (bright ? 3 : 2); k++) ctx.fillRect(L, barY - 6, 1, barH + 12);
  ctx.restore();
}

function drawBar(now) {
  const { L, R, barY, barH, tx } = G;
  rrect(L - 5, barY - 4, R - L + 10, barH + 8, 6);
  ctx.fillStyle = '#121215';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 1;
  ctx.stroke();
  const P = D.reg.prompt, Q = D.reg.question;
  ctx.fillStyle = 'rgba(161,161,170,0.6)';
  ctx.fillRect(tx(P.t0), barY, tx(P.t1) - tx(P.t0), barH);
  D.bins.forEach((v, i) => {
    const x0 = tx(D.edges[i]), x1 = tx(D.edges[i + 1]);
    ctx.fillStyle = heat(v);
    ctx.fillRect(x0, barY, x1 - x0 + 0.6, barH);
  });
  ctx.fillStyle = '#60a5fa';
  ctx.fillRect(tx(Q.t0), barY, tx(Q.t1) - tx(Q.t0), barH);
  [P.t1, D.reg.first.t1, D.reg.middle.t1, Q.t0].forEach(t => {
    const x = Math.round(tx(t)) + 0.5;
    line(x, barY - 4, x, barY + barH + 4, 'rgba(9,9,11,0.9)', 1.5);
  });
  drawSliver(now);
}

function drawUnderLabels() {
  const { L, R, barY, barH, tx, s, compact } = G;
  const by = barY + barH + 6;
  for (const id of DOC_REGIONS) {
    const r = D.reg[id];
    const x0 = tx(r.t0) + 2, x1 = tx(r.t1) - 2;
    const c = id === 'middle' ? 'rgba(255,111,97,0.55)' : 'rgba(255,255,255,0.25)';
    line(x0, by, x1, by, c);
    line(x0 + 0.5, by - 3, x0 + 0.5, by + 0.5, c);
    line(x1 - 0.5, by - 3, x1 - 0.5, by + 0.5, c);
  }
  const t0name = S.revealed ? D.token0 : 'Token 0';
  const shown = r => S.pt || (S.started && r.landed >= r.coins);
  const tail = r => (shown(r) ? ` · ${pct(r.rawShare)}` : '');
  const P = D.reg.prompt, Q = D.reg.question, M = D.reg.middle;
  const pcx = (tx(P.t0) + tx(P.t1)) / 2, qcx = (tx(Q.t0) + tx(Q.t1)) / 2;
  if (compact) {
    const y1 = by + 15, y2 = by + 33;
    const mcx = (tx(M.t0) + tx(M.t1)) / 2;
    txt(`Middle 80% · ${int(M.tokens)} tok`, mcx, y1, { size: 10.5, weight: 650, color: '#ff8b7f', align: 'center' });
    line(L + 0.5, barY + barH + 2, L + 0.5, y2 - 9, 'rgba(255,212,92,0.55)');
    drawToken0Label();
    line(qcx, barY + barH + 2, qcx, y2 - 9, 'rgba(96,165,250,0.6)');
    txt(`Question · ${int(Q.tokens)} tok`, R + 14, y2, { size: 10.5, weight: 600, color: '#9cc7fb', align: 'right' });
    return;
  }
  const f1 = 13 * s, f2 = 11.5 * s;
  const y1 = by + 18 * s, y2 = y1 + 16 * s, y3 = y1 + 42 * s;
  for (const id of DOC_REGIONS) {
    const r = D.reg[id];
    const cx = (tx(r.t0) + tx(r.t1)) / 2;
    txt(id === 'middle' ? 'Document · middle 80%' : r.short, cx, y1, { size: f1, weight: 650, color: id === 'middle' ? '#ff8b7f' : '#d4d4d8', align: 'center' });
    txt(`${int(r.tokens)} tok${tail(r)}`, cx, y2, { size: f2, mono: true, color: '#71717a', align: 'center' });
  }
  drawToken0Label();
  line(pcx, barY + barH + 4, pcx, y3 - 12 * s, 'rgba(161,161,170,0.6)');
  txt(`System + instruction · ${int(P.tokens)} tok${tail(P)}`, pcx - 4, y3, { size: f2, weight: 600, color: '#a1a1aa' });
  line(qcx, barY + barH + 4, qcx, y3 - 12 * s, 'rgba(96,165,250,0.7)');
  txt(`Question · ${int(Q.tokens)} tok${tail(Q)}`, qcx + 6, y3, { size: f2, weight: 650, color: '#9cc7fb', align: 'right' });
}
function drawToken0Label() {
  const { L, barY, barH, s, compact } = G;
  const t0 = D.reg.token0;
  const name = S.revealed ? D.token0 : 'Token 0';
  const sub = `1 token${S.pt || (S.started && t0.landed >= t0.coins) ? ` · ${pct(t0.rawShare)}` : ''}`;
  if (compact) { txt(name, 2, barY + barH + 39, { size: 10.5, weight: 700, mono: true, color: '#ffd45c' }); return; }
  txt(name, L - 20 * s, barY + barH / 2, { size: 14 * s, weight: 750, mono: true, color: '#ffd45c', align: 'right', base: 'middle' });
  txt(sub, L - 20 * s, barY + barH / 2 + 18 * s, { size: 10.5 * s, mono: true, color: '#a1a1aa', align: 'right', base: 'middle' });
}

function drawEmitter(now) {
  const { ex, ey, s, compact, barY } = G;
  const r = compact ? 15 : 26 * s;
  const pouring = S.started && !S.done;
  const glow = pouring ? 1 : 0.55 + 0.25 * Math.sin(now / 600);
  const qcol = D.reg.question.cols[0];
  line(ex, ey + 4, ex, Math.min(barY - 8, stackTop(qcol) - (compact ? 24 : 40 * s)), 'rgba(96,165,250,0.3)', 1.2, [3, 5]);
  ctx.save();
  ctx.shadowColor = 'rgba(96,165,250,0.95)';
  ctx.shadowBlur = 18 * glow;
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#60a5fa';
  ctx.lineWidth = compact ? 2.5 : 3.5 * s;
  ctx.beginPath();
  ctx.arc(ex, ey, r, Math.PI * 1.05, Math.PI * 1.95);
  ctx.stroke();
  ctx.globalAlpha *= 0.55;
  ctx.lineWidth = compact ? 1.5 : 2 * s;
  ctx.beginPath();
  ctx.arc(ex, ey, r * 0.62, Math.PI * 1.1, Math.PI * 1.9);
  ctx.stroke();
  ctx.restore();
  ctx.beginPath();
  ctx.arc(ex, ey - 2, compact ? 2.5 : 3.5 * s, 0, Math.PI * 2);
  ctx.fillStyle = '#cfe3fd';
  ctx.fill();
  const tx0 = ex - r - (compact ? 8 : 14 * s);
  txt('The question looks back:', tx0, ey - (compact ? 16 : 26 * s), { size: compact ? 9.5 : 11.5 * s, mono: true, color: '#71717a', align: 'right' });
  txt(`“${D.question}”`, tx0, ey - (compact ? 2 : 4 * s), { size: compact ? 11 : 16 * s, weight: 600, color: '#e4e4e7', align: 'right' });
}

function drawLanded(only = null) {
  const by = new Map();
  for (const c of S.coins) {
    if (!c.landed) continue;
    const col = cols[c.col];
    if (only && col !== only) continue;
    if (!by.has(col)) by.set(col, []);
    by.get(col).push(c);
  }
  by.forEach((list, col) => {
    list.sort((a, b) => a.slot - b.slot);
    list.forEach(c => coinSide(col.x, G.barY - c.slot * G.th, c.mine));
  });
}

function drawFlying(now) {
  const r = G.compact ? 6 : 10 * G.s;
  for (const c of S.coins) {
    if (c.landed || now < c.t0) continue;
    const spin = c.spin + (now - c.t0) / 70;
    for (let k = 2; k >= 1; k--) {
      const g = flightPos(c, now, k * 34);
      if (g.p > 0) coinFace(g.x, g.y, r * (1 - k * 0.18), spin, c.mine, 0.16 / k);
    }
    const p = flightPos(c, now);
    coinFace(p.x, p.y, r, spin, c.mine);
  }
}

function drawColLabels(now, onlyToken0 = false) {
  const { s, compact, barY, tx, cw } = G;
  if (!onlyToken0) whoPill = null;
  for (const r of D.regions) {
    if (onlyToken0 && r.id !== 'token0') continue;
    if (!r.landed) continue;
    const complete = r.landed >= r.coins;
    if (r.single) {
      const col = r.cols[0];
      const big = compact ? 12.5 : 22 * s;
      const y = stackTop(col) - (compact ? 6 : 10 * s);
      const color = r.id === 'question' ? '#9cc7fb' : r.id === 'prompt' ? '#d4d4d8' : '#ffd45c';
      txt(`₹${r.landed}`, col.x, y, { size: big, weight: 750, mono: true, color, align: 'center', halo: 4 });
      if (complete) txt(pct(r.rawShare), col.x, y - big - 2, { size: compact ? 9.5 : 12 * s, mono: true, color: '#a1a1aa', align: 'center', halo: 4 });
      if (r.id === 'token0' && S.done && !S.zoom && !onlyToken0) {
        const label = compact ? "Who's that?" : "Who's that?  Z";
        ctx.font = font(compact ? 10.5 : 13 * s, 650);
        const w = ctx.measureText(label).width + (compact ? 16 : 22 * s);
        const h = compact ? 20 : 28 * s;
        const x = col.x + cw / 2 + (compact ? 6 : 12 * s), yy = y - big * 0.75 - h / 2;
        const a = 0.75 + 0.25 * Math.sin(now / 300);
        rrect(x, yy, w, h, h / 2);
        ctx.fillStyle = 'rgba(255,212,92,0.12)';
        ctx.fill();
        ctx.strokeStyle = `rgba(255,212,92,${a})`;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        txt(label, x + w / 2, yy + h / 2 + 0.5, { size: compact ? 10.5 : 13 * s, weight: 650, color: '#ffe9a8', align: 'center', base: 'middle' });
        whoPill = { x, y: yy, w, h };
      }
    } else {
      let cx = (tx(r.t0) + tx(r.t1)) / 2;
      const y = barY - (compact ? 16 : 34 * s);
      const color = r.id === 'middle' ? '#ff8b7f' : '#ffd45c';
      const label = compact ? `₹${r.landed}` : complete ? `₹${r.landed} · ${pct(r.rawShare)}` : `₹${r.landed}`;
      ctx.font = font(compact ? 11 : 16 * s, 750, true);
      const hw = ctx.measureText(label).width / 2 + (compact ? 3 : 8 * s);
      const sys = D.reg.prompt.cols[0], q = D.reg.question.cols[0];
      if (r.id === 'first') cx = Math.max(cx, sys.x + cw / 2 + hw);
      if (r.id === 'last') cx = Math.min(cx, q.x - cw / 2 - hw);
      if (compact) { txt(label, cx, y, { size: 11, weight: 750, mono: true, color, align: 'center', halo: 3 }); continue; }
      txt(label, cx, y, { size: 16 * s, weight: 750, mono: true, color, align: 'center', halo: 4 });
      if (r.id === 'middle' && complete) txt(`for ${int(r.tokens)} tokens · the dark valley`, cx, y - 22 * s, { size: 12 * s, weight: 550, color: 'rgba(255,180,171,0.8)', align: 'center', halo: 4 });
    }
  }
}

function drawHUD() {
  const { s, compact } = G;
  const x = compact ? 10 : 20 * s, y = compact ? 16 : 26 * s;
  if (S.ptA < 0.5) {
    const spent = D.regions.reduce((a, r) => a + r.landed, 0);
    txt('ATTENTION SPENT', x, y, { size: compact ? 9.5 : 11.5 * s, weight: 650, mono: true, color: '#71717a' });
    const w = txt(`₹${spent}`, x, y + (compact ? 26 : 40 * s), { size: compact ? 24 : 38 * s, weight: 750, mono: true, color: '#ffd45c' });
    txt(' / ₹100', x + w, y + (compact ? 26 : 40 * s), { size: compact ? 13 : 18 * s, weight: 600, mono: true, color: '#71717a' });
    if (!compact) txt(`${int(D.T)}-token prompt · ₹1 = 1% of the question's attention`, x, y + 62 * s, { size: 12.5 * s, color: '#a1a1aa' });
  } else {
    const t0 = D.reg.token0;
    txt('ATTENTION PER TOKEN', x, y, { size: compact ? 9.5 : 11.5 * s, weight: 650, mono: true, color: '#71717a' });
    txt('Middle-of-doc token = 1 mm', x, y + (compact ? 22 : 34 * s), { size: compact ? 16 : 26 * s, weight: 700, color: '#fafafa' });
    if (S.ptZ > 0.9) {
      ctx.save();
      ctx.globalAlpha = clamp((S.ptZ - 0.9) / 0.1, 0, 1);
      const w = txt(`${S.revealed ? D.token0 : 'Token 0'} = ${fmtLen(t0.mm)}`, x, y + (compact ? 40 : 60 * s), { size: compact ? 11.5 : 15 * s, weight: 700, mono: true, color: '#ffd45c' });
      txt(`  ≈ ${int(sig2(t0.mm))}× a middle token`, x + w, y + (compact ? 40 : 60 * s), { size: compact ? 11.5 : 15 * s, weight: 600, color: '#a1a1aa' });
      ctx.restore();
    }
  }
}

// ---------- Per-token view (P) ----------
function ptGeom() {
  const { barY, s, compact } = G;
  const plotTop = compact ? 70 : 112 * s;
  const base = barY - 3;
  const plotH = base - plotTop;
  const top = D.pt.start * Math.pow(D.pt.end / D.pt.start, S.ptZ);
  return { plotTop, base, plotH, top, hOf: mm => Math.min(mm / top, 1.03) * plotH };
}
function drawPTColumn(r, g) {
  const { tx, L } = G;
  const h = g.hOf(r.mm);
  if (r.id === 'token0') {
    ctx.save();
    ctx.shadowColor = 'rgba(255,212,92,0.9)';
    ctx.shadowBlur = 14;
    ctx.fillStyle = '#ffd45c';
    ctx.fillRect(L - 0.5, g.base - h, 2, h);
    ctx.fillRect(L - 0.5, g.base - h, 2, h);
    ctx.restore();
  } else {
    const x0 = tx(r.t0), x1 = tx(r.t1);
    ctx.fillStyle = r.id === 'question' ? 'rgba(96,165,250,0.92)' : 'rgba(161,161,170,0.85)';
    ctx.fillRect(x0, g.base - h, x1 - x0, h);
  }
  if (r.mm > g.top) {
    const x = r.id === 'token0' ? L + 0.5 : (tx(r.t0) + tx(r.t1)) / 2;
    const y = g.base - h;
    ctx.beginPath();
    ctx.moveTo(x - 6, y + 8);
    ctx.lineTo(x, y);
    ctx.lineTo(x + 6, y + 8);
    ctx.strokeStyle = r.id === 'question' ? '#9cc7fb' : r.id === 'prompt' ? '#d4d4d8' : '#ffd45c';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}
function drawPTLabel(r, g) {
  const { tx, L, s, compact } = G;
  const clipped = r.mm > g.top;
  const yTop = g.base - g.hOf(r.mm);
  const big = compact ? 13 : 22 * s, small = compact ? 9.5 : 11.5 * s;
  const val = `${clipped ? '↑ ' : ''}${fmtLen(r.mm)}`;
  if (r.id === 'token0') {
    const y = Math.max(g.plotTop + big, yTop + big * 0.9);
    const x = tx(D.reg.prompt.t1) + (compact ? 6 : 12 * s);
    txt(val, x, y, { size: big, weight: 750, mono: true, color: '#ffd45c', halo: 4 });
    txt(`${S.revealed ? D.token0 : 'Token 0'} · per token · ≈${int(sig2(r.mm))}× a middle token`, x, y + small + 6, { size: small, color: '#a1a1aa', halo: 4 });
  } else if (r.id === 'prompt') {
    const x = tx(r.t1) + (compact ? 5 : 8 * s);
    const y = clipped ? g.plotTop + big * 3.6 : yTop - 6;
    txt(`${val}  System`, x, y, { size: compact ? 10.5 : 14 * s, weight: 650, mono: true, color: '#d4d4d8', halo: 4 });
  } else if (r.id === 'question') {
    const x = tx(r.t0) - (compact ? 5 : 10 * s);
    const y = clipped ? g.plotTop + big : yTop - 4;
    txt(val, x, y, { size: compact ? 12 : 18 * s, weight: 750, mono: true, color: '#9cc7fb', align: 'right', halo: 4 });
    txt('Question · per token', x, y + small + 5, { size: small, color: '#a1a1aa', align: 'right', halo: 4 });
  }
}
function drawPerToken(now) {
  const { L, R, tx, s, compact } = G;
  const g = ptGeom();
  const rx = compact ? 6 : Math.round(18 * s);
  const step = niceStep(g.top / 5);
  line(rx + 0.5, g.base, rx + 0.5, g.base - g.plotH, 'rgba(255,255,255,0.25)');
  for (let v = 0, k = 0; v <= g.top * 1.0001 && k < 14; v += step, k++) {
    const y = Math.round(g.base - (v / g.top) * g.plotH) + 0.5;
    line(L - 6, y, R, y, 'rgba(255,255,255,0.05)');
    line(rx, y, rx + 6, y, 'rgba(255,255,255,0.4)');
    txt(fmtTick(v), rx + 9, y + 4, { size: compact ? 9 : 11.5 * s, mono: true, color: '#71717a' });
  }
  D.bins.forEach((v, i) => {
    const x0 = tx(D.edges[i]), x1 = tx(D.edges[i + 1]);
    const h = g.hOf(D.binMM[i]);
    const mid = D.edges[i] >= D.reg.middle.t0 && D.edges[i] < D.reg.middle.t1;
    ctx.fillStyle = mid ? 'rgba(255,111,97,0.6)' : 'rgba(212,212,216,0.65)';
    ctx.fillRect(x0 + 0.5, g.base - h, Math.max(0.6, x1 - x0 - 1), h);
  });
  for (const id of DOC_REGIONS) {
    const r = D.reg[id];
    const h = g.hOf(r.mm);
    if (h < 4) continue;
    const y = g.base - h;
    line(tx(r.t0), y, tx(r.t1), y, id === 'middle' ? '#ff8b7f' : '#fafafa', 1.5, [5, 4]);
    if (h > 14) txt(fmtLen(r.mm), (tx(r.t0) + tx(r.t1)) / 2, y - 6, { size: compact ? 10 : 14 * s, weight: 700, mono: true, color: id === 'middle' ? '#ff8b7f' : '#fafafa', align: 'center', halo: 4 });
  }
  ['prompt', 'question', 'token0'].forEach(id => drawPTColumn(D.reg[id], g));
  ['prompt', 'question', 'token0'].forEach(id => drawPTLabel(D.reg[id], g));
  const ia = clamp((S.ptZ - 0.78) / 0.2, 0, 1);
  if (ia > 0) drawInset(g, ia);
}
function drawInset(g, a) {
  const { L, R, barY, tx, s, compact } = G;
  const ix0 = compact ? L + 22 : L + 0.2 * (R - L), ix1 = compact ? R - 58 : L + 0.79 * (R - L);
  const iy0 = g.plotTop + (compact ? 0.4 : 0.33) * g.plotH, iy1 = g.base - (compact ? 0.08 : 0.11) * g.plotH;
  const d0 = D.docSpan[0], d1 = D.docSpan[1];
  ctx.save();
  ctx.globalAlpha *= a;
  line(ix0, iy1, tx(d0), barY - 2, 'rgba(255,255,255,0.28)', 1, [3, 4]);
  line(ix1, iy1, tx(d1), barY - 2, 'rgba(255,255,255,0.28)', 1, [3, 4]);
  rrect(ix0, iy0, ix1 - ix0, iy1 - iy0, 10);
  ctx.fillStyle = 'rgba(13,13,16,0.97)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.16)';
  ctx.lineWidth = 1;
  ctx.stroke();
  const pad = compact ? 8 : 14 * s;
  const fz = compact ? 9.5 : 12 * s;
  txt('Zoomed in · the document, per token', ix0 + pad, iy0 + pad + fz * 0.8, { size: compact ? 10.5 : 13.5 * s, weight: 650, color: '#e4e4e7' });
  if (!compact) txt(`◆ = where the ${D.nLookalikes} look-alike facts sit`, ix1 - pad, iy0 + pad + fz * 0.8, { size: fz, color: '#a1a1aa', align: 'right' });
  const cx0 = ix0 + (compact ? 30 : 50 * s), cx1 = ix1 - pad;
  const cy0 = iy0 + (compact ? 34 : 52 * s), cy1 = iy1 - (compact ? 10 : 16 * s);
  const top = D.pt.start;
  const Y = mm => cy1 - (mm / top) * (cy1 - cy0);
  const X = t => cx0 + ((t - d0) / (d1 - d0)) * (cx1 - cx0);
  const st = niceStep(top / 4);
  for (let v = 0; v <= top + 1e-9; v += st) {
    const y = Math.round(Y(v)) + 0.5;
    line(cx0, y, cx1, y, 'rgba(255,255,255,0.06)');
    txt(fmtTick(v), cx0 - 6, y + 3.5, { size: compact ? 8.5 : 10.5 * s, mono: true, color: '#71717a', align: 'right' });
  }
  D.bins.forEach((v, i) => {
    const x0 = X(D.edges[i]), x1 = X(D.edges[i + 1]);
    const mid = D.edges[i] >= D.reg.middle.t0 && D.edges[i] < D.reg.middle.t1;
    ctx.fillStyle = mid ? 'rgba(255,111,97,0.62)' : 'rgba(212,212,216,0.7)';
    const y = Y(D.binMM[i]);
    ctx.fillRect(x0 + 0.5, y, Math.max(0.6, x1 - x0 - 1.2), cy1 - y);
  });
  D.lookalikes.forEach(t => {
    let i = D.edges.findIndex((e, k) => k < D.bins.length && t >= e && t < D.edges[k + 1]);
    if (i < 0) i = D.bins.length - 1;
    const x = X(t), y = Y(D.binMM[i]) - (compact ? 6 : 9 * s);
    const d = compact ? 3 : 4.5 * s;
    ctx.beginPath();
    ctx.moveTo(x, y - d); ctx.lineTo(x + d, y); ctx.lineTo(x, y + d); ctx.lineTo(x - d, y); ctx.closePath();
    ctx.fillStyle = '#ffd45c';
    ctx.fill();
  });
  for (const id of DOC_REGIONS) {
    const r = D.reg[id];
    const y = Y(r.mm);
    const color = id === 'middle' ? '#ff8b7f' : '#fafafa';
    line(X(r.t0), y, X(r.t1), y, color, 1.6, [5, 4]);
    const label = compact ? fmtLen(r.mm) : `${r.short} · ${fmtLen(r.mm)}`;
    const o = { size: compact ? 9.5 : 12.5 * s, weight: 700, mono: true, color, halo: 4, haloColor: 'rgba(13,13,16,0.95)' };
    if (id === 'first') txt(label, X(r.t0) + 2, y - 6, o);
    else if (id === 'last') txt(label, X(r.t1) - 2, y - 6, { ...o, align: 'right' });
    else txt(label, (X(r.t0) + X(r.t1)) / 2, y + (compact ? 13 : 18 * s), { ...o, align: 'center' });
  }
  ctx.restore();
}

// ---------- Frame ----------
function draw1(now) {
  if (!G || !D) return;
  const { W, H, dpr, L, barY } = G;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const z = S.zoomA;
  const sc = 1 + ZOOM * z;
  const cam = () => { ctx.translate(0, barY); ctx.scale(sc, sc); ctx.translate(0, -barY); };
  const coinA = 1 - S.ptA;
  ctx.save();
  if (z > 0.001) cam();
  drawBar(now);
  drawUnderLabels();
  if (coinA > 0.001) {
    ctx.globalAlpha = coinA;
    drawEmitter(now);
    drawLanded();
    drawColLabels(now);
    ctx.globalAlpha = 1;
  }
  if (S.ptA > 0.001) {
    ctx.globalAlpha = S.ptA;
    drawPerToken(now);
    ctx.globalAlpha = 1;
  }
  if (coinA > 0.001) {
    ctx.globalAlpha = coinA;
    drawFlying(now);
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  if (z > 0.001) {
    ctx.fillStyle = `rgba(17,17,20,${0.66 * z})`;
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    cam();
    ctx.globalAlpha = z;
    const t0 = D.reg.token0;
    if (coinA > 0.001) {
      ctx.globalAlpha = z * coinA;
      drawLanded(t0.cols[0]);
      drawColLabels(now, true);
    }
    if (S.ptA > 0.001) {
      const g = ptGeom();
      ctx.globalAlpha = z * S.ptA;
      drawPTColumn(t0, g);
      drawPTLabel(t0, g);
    }
    ctx.globalAlpha = z;
    drawSliver(now, true);
    const rr0 = (G.compact ? 10 : 14 * G.s) * (1 + 0.12 * Math.sin(now / 260));
    ctx.beginPath();
    ctx.arc(L + 0.5, barY + G.barH / 2, rr0, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,212,92,0.85)';
    ctx.lineWidth = 2;
    ctx.stroke();
    drawToken0Label();
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  drawHUD();
}

function step1(now, dt) {
  const k = 1 - Math.exp(-dt / (REDUCED ? 1 : 110));
  S.zoomA += ((S.zoom ? 1 : 0) - S.zoomA) * k;
  S.ptA += ((S.pt ? 1 : 0) - S.ptA) * k;
  if (Math.abs(S.zoomA - (S.zoom ? 1 : 0)) < 0.002) S.zoomA = S.zoom ? 1 : 0;
  if (Math.abs(S.ptA - (S.pt ? 1 : 0)) < 0.002) S.ptA = S.pt ? 1 : 0;
  if (S.pt) S.ptZ = REDUCED ? 1 : easeInOut(clamp((now - S.ptT - 900) / 2300, 0, 1));
  else if (S.ptA === 0) S.ptZ = 0;
  for (const c of S.coins) if (!c.landed && now >= c.t0 + c.dur) land(c);
}

// ---------- Canvas pointer ----------
function toWorld(x, y) {
  if (!G || S.zoomA < 0.001) return { x, y };
  const sc = 1 + ZOOM * S.zoomA;
  return { x: x / sc, y: G.barY + (y - G.barY) / sc };
}
function overToken0(px, py) {
  if (!G || !D) return false;
  const { x, y } = toWorld(px, py);
  if (whoPill && !S.ptA && px >= whoPill.x && px <= whoPill.x + whoPill.w && py >= whoPill.y && py <= whoPill.y + whoPill.h) return true;
  const col = D.reg.token0.cols[0];
  const half = Math.max(G.cw, 16);
  if (Math.abs(x - col.x) > half) return false;
  const topY = S.pt ? ptGeom().base - ptGeom().hOf(D.reg.token0.mm) - 40 : stackTop(col) - 50;
  return y >= topY && y <= G.barY + G.barH + 10;
}
cv.addEventListener('pointermove', e => {
  const r = cv.getBoundingClientRect();
  const hot = overToken0(e.clientX - r.left, e.clientY - r.top);
  if (hot !== S.hot) { S.hot = hot; cv.style.cursor = hot ? 'pointer' : ''; }
});
cv.addEventListener('click', e => {
  const r = cv.getBoundingClientRect();
  if (overToken0(e.clientX - r.left, e.clientY - r.top)) { ac(); setZoom(!S.zoom); return; }
  if (S.zoom) { setZoom(false); return; }
  if (!S.started && !S.pt) drop();
});

// ================= TAB 2 · Middle mix-ups & the fix (SVG) =================
const plot2 = $('plot2');
const uc = $('uc');
let U = null;

function buildU() {
  if (!R2) return;
  const rect = plot2.getBoundingClientRect();
  const W = rect.width, H = rect.height;
  if (W < 20 || H < 20) return;
  const compact = W < 640;
  const f = compact ? 0.84 : 1;
  const ml = compact ? 44 : 84, mr = compact ? 8 : 24;
  const uTop = compact ? 50 : 66;
  const uBot = Math.round(H * (compact ? 0.6 : 0.6));
  const stripY = uBot + (compact ? 50 : 52);
  const spTop = stripY + (compact ? 66 : 66), spBot = H - (compact ? 18 : 24);
  const stepX = (W - ml - mr) / R2.depths.length;
  const X = d => ml + stepX / 2 + d * (R2.depths.length - 1) * stepX;
  const n = R2.n;
  const allCorrect = [...R2.base.points, ...R2.fix.points].map(p => p.correct);
  const yMin = Math.max(0, Math.min(...allCorrect) - 3);
  const Y = c => uBot - ((c - yMin) / (n - yMin)) * (uBot - uTop);
  const spMax = Math.ceil(Math.max(...R2.attnBase, ...R2.attnFix) * 1.12 * 2) / 2;
  const SY = v => spBot - (v / spMax) * (spBot - spTop);
  U = { W, H, compact, ml, mr, uTop, uBot, stripY, spTop, spBot, stepX, X, Y, SY, yMin, n };
  const mono = MONO.replace(/"/g, '');
  const T = (x, y, t, cls, o = {}) => `<text class="${cls}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${(o.size || 12) * f}"${o.anchor ? ` text-anchor="${o.anchor}"` : ''}${o.attr || ''}>${t}</text>`;
  const vx0 = X(R2.lo) - stepX / 2, vx1 = X(R2.hi) + stepX / 2;
  let s = `<defs>
    <linearGradient id="g-valley" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff6f61" stop-opacity="0.015"/><stop offset="1" stop-color="#ffb35c" stop-opacity="0.14"/></linearGradient>
    <linearGradient id="g-sp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#60a5fa" stop-opacity="0.28"/><stop offset="1" stop-color="#60a5fa" stop-opacity="0"/></linearGradient>
  </defs>`;
  s += `<rect class="ends" x="${ml}" y="${uTop - 18}" width="${vx0 - ml}" height="${uBot - uTop + 18}"/>`;
  s += `<rect class="valley" x="${vx0}" y="${uTop - 18}" width="${vx1 - vx0}" height="${uBot - uTop + 18}"/>`;
  s += `<rect class="ends" x="${vx1}" y="${uTop - 18}" width="${W - mr - vx1}" height="${uBot - uTop + 18}"/>`;
  for (let c = yMin; c <= n; c++) {
    const y = Math.round(Y(c)) + 0.5;
    s += `<line class="grid-line" x1="${ml}" x2="${W - mr}" y1="${y}" y2="${y}"/>`;
    s += T(ml - 10, y + 4, `${c}/${n}`, 'ax-text', { anchor: 'end', size: 12 });
  }
  s += `<line class="ax-line" x1="${ml}" x2="${ml}" y1="${uTop - 18}" y2="${uBot}"/><line class="ax-line" x1="${ml}" x2="${W - mr}" y1="${uBot + 0.5}" y2="${uBot + 0.5}"/>`;
  if (yMin > 0) s += `<path d="M${ml - 5},${uBot - 4} l5,-4 l5,4 M${ml - 5},${uBot - 9} l5,-4 l5,4" fill="none" stroke="#71717a" stroke-width="1.3"/>`;
  if (!compact) s += `<text class="ax-title" transform="translate(${ml - 58},${(uTop + uBot) / 2}) rotate(-90)" text-anchor="middle" font-size="12.5">found · of ${n} books</text>`;
  R2.depths.forEach((d, i) => {
    if (compact && i % 2) return;
    s += T(X(d), uBot + 20, dLabel(d), 'ax-text x', { anchor: 'middle', size: 12.5 });
  });
  // valley + ends annotations
  const midCx = (vx0 + vx1) / 2;
  s += `<g class="chip bad base-chip">${chip(midCx, Y(yMin + 0.75), `MIDDLE ${R2.midLabel} · ${R2.mid[0]}/${R2.mid[1]} found`, f)}</g>`;
  s += `<g class="chip ok fix-chip">${chip(midCx, Y(yMin + 0.75), `MIDDLE ${R2.midLabel} · ${R2.fixMid[0]}/${R2.fixMid[1]} with the fix`, f)}</g>`;
  s += T(midCx, Y(yMin + 0.75) - 22 * f, 'beech mein andhkaar', 'valley-sub', { anchor: 'middle', size: compact ? 11 : 14 });
  const endsCx = (vx1 + W - mr) / 2;
  const endsY = Y(n - (compact ? 0.75 : 0.6));
  s += `<g class="chip ok base-chip">${chip(endsCx, endsY, compact ? `ENDS · ${R2.ends[0]}/${R2.ends[1]}` : `ENDS · ${R2.endsLabel} · ${R2.ends[0]}/${R2.ends[1]}`, f)}</g>`;
  s += `<g class="chip ok fix-chip">${chip(endsCx, endsY, compact ? `ENDS · ${R2.fixEnds[0]}/${R2.fixEnds[1]}` : `ENDS · ${R2.endsLabel} · ${R2.fixEnds[0]}/${R2.fixEnds[1]}`, f)}</g>`;
  // ends glow along the perfect ends
  const pts = R2.base.points;
  let glow = '';
  pts.forEach((p, i) => {
    if (R2.inMid(p.depth) || p.correct < n) return;
    const prev = pts[i - 1];
    if (prev && !R2.inMid(prev.depth) && prev.correct === n) glow += ` L${X(p.depth)},${Y(p.correct)}`;
    else glow += ` M${X(p.depth) - 0.01},${Y(p.correct)} L${X(p.depth)},${Y(p.correct)}`;
  });
  s += `<path class="ends-glow" d="${glow.trim()}"/>`;
  const path = list => list.map((p, i) => `${i ? 'L' : 'M'}${X(p.depth).toFixed(1)},${Y(p.correct).toFixed(1)}`).join(' ');
  s += `<path class="base-path" d="${path(pts)}"/>`;
  s += `<path class="fix-path" pathLength="1" d="${path(R2.fix.points)}"/>`;
  const pr = compact ? 5 : 7;
  pts.forEach(p => { s += `<circle class="pt ${p.correct === p.n ? 'ok' : 'bad'}" cx="${X(p.depth)}" cy="${Y(p.correct)}" r="${pr}"/>`; });
  R2.fix.points.forEach(p => { s += `<circle class="fpt ${p.correct === p.n ? 'ok' : 'bad'}" cx="${X(p.depth)}" cy="${Y(p.correct)}" r="${pr}"/>`; });
  const lab = compact ? 10.5 : 12.5, rowH = compact ? 14 : 17;
  const widest = Math.max(...pts.flatMap(p => p.misses.map(m => (m.said.length + 2) * lab * 0.61)));
  const stagger = !compact && widest > stepX - 6;
  pts.forEach((p, i) => p.misses.forEach((m, k) => {
    const row = k + (stagger && i % 2 ? p.misses.length : 0);
    s += T(X(p.depth), Y(p.correct) + (compact ? 18 : 24) + row * rowH, `“${esc(m.said)}”`, `said d${i}`, { anchor: 'middle', size: lab });
  }));
  R2.fix.points.forEach((p, i) => p.misses.forEach((m, k) => {
    s += T(X(p.depth), Y(p.correct) + (compact ? 18 : 24) + k * 17, `“${esc(m.said)}”`, `fsaid d${i}`, { anchor: compact && p.depth === 0 ? 'start' : 'middle', size: compact ? 10.5 : 12.5, attr: compact && p.depth === 0 ? ` dx="-6"` : '' });
  }));
  // prompt strip with the look-alikes
  const sx0 = X(0) - stepX * 0.35, sx1 = X(1) + stepX * 0.35;
  s += T(sx0, stripY - 12, compact ? `Your ${kLabel(R2.len)} prompt` : `Needle depth in your ${kLabel(R2.len)}-token prompt →`, 'sp-title', { size: 12 });
  s += T(sx1, stripY - 12, compact ? `◆ ${R2.nLookalikes} look-alikes · ▲ needle` : `◆ ${R2.nLookalikes} look-alikes (where they sat in book 1) · ▲ needle`, 'sp-meta', { anchor: 'end', size: compact ? 10 : 11 });
  s += `<rect class="strip-bg" x="${sx0}" y="${stripY}" width="${sx1 - sx0}" height="12" rx="3"/>`;
  s += `<rect class="strip-mid" x="${X(R2.lo)}" y="${stripY + 1}" width="${X(R2.hi) - X(R2.lo)}" height="10"/>`;
  R2.lookalikePos.forEach(fr => {
    const x = X(fr);
    s += `<path class="la" d="M${x},${stripY - 1} l4.5,7 l-4.5,7 l-4.5,-7z"/>`;
  });
  // needle attention sparkline (0.5B, 2K)
  s += T(sx0, spTop - (compact ? 32 : 18), "Needle's own attention per token", 'sp-title', { size: 12.5 });
  s += compact
    ? T(sx0, spTop - 17, `Measured · ${R2.attnModel} · ${kLabel(R2.attnCtx)} · × even share`, 'sp-meta', { size: 10 })
    : T(sx1, spTop - 18, `Measured · ${R2.attnModel} · ${kLabel(R2.attnCtx)} tokens · × even share`, 'sp-meta', { anchor: 'end', size: 11 });
  for (let v = 0; v <= spMax + 1e-9; v += 1) {
    const y = Math.round(SY(v)) + 0.5;
    s += `<line class="${v === 1 ? 'sp-even' : 'grid-line'}" x1="${ml}" x2="${W - mr}" y1="${y}" y2="${y}"/>`;
    s += T(ml - 10, y + 4, `${v}×`, 'ax-text', { anchor: 'end', size: 11 });
  }
  if (!compact) s += T(W - mr - 4, SY(1) - 5, 'even share', 'sp-meta', { anchor: 'end', size: 10.5 });
  const sp = arr => arr.map((v, i) => `${i ? 'L' : 'M'}${X(R2.depths[i]).toFixed(1)},${SY(v).toFixed(1)}`).join(' ');
  s += `<path class="sp-area" d="${sp(R2.attnBase)} L${X(1)},${SY(0)} L${X(0)},${SY(0)} Z"/>`;
  s += `<path class="sp-fix" d="${sp(R2.attnFix)}"/>`;
  s += `<path class="sp-line" d="${sp(R2.attnBase)}"/>`;
  R2.attnBase.forEach((v, i) => { s += `<circle class="sp-dot" cx="${X(R2.depths[i])}" cy="${SY(v)}" r="${compact ? 3 : 4}"/>`; });
  const minI = R2.attnBase.indexOf(Math.min(...R2.attnBase));
  const last = R2.attnBase.length - 1;
  [[0, 'start', 8], [minI, 'middle', 0], [last, 'end', -8]].forEach(([i, anchor, dx]) => {
    s += T(X(R2.depths[i]) + dx, SY(R2.attnBase[i]) + (i === minI ? 20 : -9), `${R2.attnBase[i].toFixed(2)}×`, 'sp-val', { anchor, size: 12.5 });
  });
  const fMin = Math.min(...R2.attnFix);
  s += T(compact ? sx1 : X(R2.depths[minI]), spTop - 2, compact ? `fix: ${R2.attnFix[0].toFixed(2)}× → ${fMin.toFixed(2)}× → ${R2.attnFix[last].toFixed(2)}×` : `dashed = question first + last: ${R2.attnFix[0].toFixed(2)}× → ${fMin.toFixed(2)}× → ${R2.attnFix[last].toFixed(2)}×`, 'sp-fixlbl', { anchor: compact ? 'end' : 'middle', size: compact ? 9.5 : 11 });
  // cursor
  s += `<g id="cur"><line class="cur-line" x1="0" x2="0" y1="${uTop - 26}" y2="${spBot}"/>
    <g class="cur-pill"><rect x="-30" y="${uTop - 50}" width="60" height="22" rx="11"/><text id="cur-t" x="0" y="${uTop - 35}" text-anchor="middle" font-size="12.5">0%</text></g>
    <circle id="cur-u" class="cur-ring" cx="0" cy="0" r="${compact ? 10 : 13}"/>
    <path class="needle" d="M0,${stripY + 6} l-6,10 h12z"/>
    <circle id="cur-s" class="cur-ring" cx="0" cy="0" r="${compact ? 7 : 8}"/></g>`;
  s += `<rect class="hit" x="0" y="0" width="${W}" height="${H}"/>`;
  uc.setAttribute('viewBox', `0 0 ${W} ${H}`);
  uc.innerHTML = s;
  uc.classList.toggle('compact', compact);
  updateU(true);
  function chip(cx, cy, label, fs) {
    const size = (compact ? 10.5 : 12.5) * fs;
    const w = label.length * size * 0.62 + 20;
    return `<rect x="${(cx - w / 2).toFixed(1)}" y="${(cy - 12 * fs).toFixed(1)}" width="${w.toFixed(1)}" height="${(24 * fs).toFixed(1)}" rx="${(12 * fs).toFixed(1)}"/><text x="${cx.toFixed(1)}" y="${(cy + 4.2 * fs).toFixed(1)}" text-anchor="middle" font-size="${size.toFixed(1)}" font-family="${mono}">${esc(label)}</text>`;
  }
}

function updateU(instant = false) {
  if (!U || !R2) return;
  const i = S.depth;
  const d = R2.depths[i];
  const pts = S.fix ? R2.fix.points : R2.base.points;
  const cur = uc.querySelector('#cur');
  if (!cur) return;
  if (instant) cur.style.transition = 'none';
  cur.setAttribute('transform', `translate(${U.X(d).toFixed(1)},0)`);
  cur.style.transform = `translate(${U.X(d).toFixed(1)}px,0)`;
  if (instant) { void cur.getBoundingClientRect(); cur.style.transition = ''; }
  uc.querySelector('#cur-t').textContent = dLabel(d);
  uc.querySelector('#cur-u').setAttribute('cy', U.Y(pts[i].correct).toFixed(1));
  const attn = S.fix ? R2.attnFix : R2.attnBase;
  uc.querySelector('#cur-s').setAttribute('cy', U.SY(attn[i]).toFixed(1));
  uc.querySelectorAll('.said, .fsaid').forEach(el => el.classList.toggle('sel', el.classList.contains(`d${i}`)));
  renderReadout();
  renderMix();
}

function renderReadout() {
  const i = S.depth, d = R2.depths[i];
  const b = R2.base.points[i], fx = R2.fix.points[i];
  const p = S.fix ? fx : b;
  const cls = p.correct === p.n ? 'ok' : p.correct >= p.n - 1 && S.fix ? 'mid' : 'bad';
  const wrong = p.n - p.correct;
  const side = S.fix
    ? `<span>found · question <b>first + last</b></span><span class="was">without the fix: <b>${b.correct}/${b.n}</b></span>`
    : `<span>books found the right answer</span><span>${wrong ? `<b>${wrong}</b> answered with a look-alike` : 'no mix-ups at this depth'}</span>`;
  $('readout').innerHTML = `<div class="ro-where">Needle at <b>${dLabel(d)}</b> depth · ${kLabel(R2.len)} tokens</div>
    <div class="ro-row"><div class="ro-big ${cls}">${p.correct}<small>/${p.n}</small></div><div class="ro-side">${side}</div></div>`;
}

function missCard(m, state) {
  const info = describeMiss(m);
  const kindCls = state === 'fixed' ? 'ok' : info.kind === 'garbled' ? 'blend' : 'lookalike';
  const kindTxt = state === 'fixed' ? 'Fixed' : info.label;
  const said = state === 'fixed'
    ? `Was <b>${esc(info.said)}</b> → now <em>${esc(info.answer)}</em>`
    : `Said <b>${esc(info.said)}</b> · truth <em>${esc(info.answer)}</em>`;
  return `<div class="mx${state === 'fixed' ? ' fixed' : ''}"><div class="mx-top"><span class="kind ${kindCls}">${kindTxt}</span><span class="mx-q" title="${esc(info.question)}">${esc(info.book)} · ${esc(info.question)}</span></div>
    <div class="mx-said">${said}</div>${info.html && state !== 'fixed' ? `<div class="mx-src">${info.html}</div>` : ''}</div>`;
}

function renderMix() {
  const i = S.depth, d = R2.depths[i];
  const b = R2.base.points[i], fx = R2.fix.points[i];
  let body = '', title = 'What it said instead';
  if (S.fix) {
    const now = fx.misses.map(m => missCard(m, 'miss'));
    const fixed = b.misses.map(m => missCard(m, 'fixed'));
    if (!now.length && !fixed.length) body = `<p class="mix-empty"><b>${fx.correct}/${fx.n}</b> — every book's needle found at ${dLabel(d)}. No mix-ups.</p>`;
    body += now.join('') + fixed.join('');
    if (fixed.length) title = 'Mix-ups the fix removed';
    if (now.length) title = 'Still mixed up, even with the fix';
  } else if (b.misses.length) {
    body = b.misses.map(m => missCard(m, 'miss')).join('');
  } else {
    body = `<p class="mix-empty"><b>${b.correct}/${b.n}</b> — every book's needle found at ${dLabel(d)}. Move into the ${R2.midLabel} valley to see the mix-ups.</p>`;
  }
  $('mix').innerHTML = `<div class="mix-head"><span class="card-title">${title}</span><span class="meta">${dLabel(d)} · ${esc(R2.model)}</span></div>${body}`;
}

function renderFixNote() {
  const fixMiss = [];
  R2.fix.points.forEach(p => p.misses.forEach(m => fixMiss.push({ p, m, info: describeMiss(m) })));
  const caveat = `<span>Liu et al.'s caveat: putting the query first shines on key-value lookup far more than on multi-doc QA.</span>`;
  if (!S.fix) {
    $('fix-note').innerHTML = `<span>Same prompt, but the question also goes <b>before</b> the document, not just after it.</span>`;
    return;
  }
  const miss = fixMiss.map(({ p, m, info }) => `<span class="warn">Not perfect: one miss moved to ${dLabel(p.depth)} — said <b>${esc(m.said)}</b> for <b>${esc(m.answer)}</b>${info.key ? ` (the ${esc(info.key)} look-alike)` : ''}.</span>`).join('');
  $('fix-note').innerHTML = `<span class="ok">Middle ${R2.midLabel}: <b>${R2.fixMid[0]}/${R2.fixMid[1]}</b> (was ${R2.mid[0]}/${R2.mid[1]}).</span>${miss}${caveat}`;
}

function setDepth(i, sound = true) {
  i = clamp(i, 0, R2.depths.length - 1);
  if (i === S.depth) return;
  S.depth = i;
  if (sound) sfx.tick();
  updateU();
}
function setFix(on) {
  on = !!on;
  if (on === S.fix) return;
  S.fix = on;
  app.classList.toggle('fix-on', on);
  $('btn-fix').setAttribute('aria-pressed', String(on));
  if (on) sfx.fixOn(); else sfx.fixOff();
  renderFixNote();
  updateU();
}
function reset2() {
  if (!R2) return;
  S.depth = R2.depths.indexOf(0.5) >= 0 ? R2.depths.indexOf(0.5) : Math.floor(R2.depths.length / 2);
  S.fix = false;
  app.classList.remove('fix-on');
  $('btn-fix').setAttribute('aria-pressed', 'false');
  renderFixNote();
  updateU(true);
}

let dragging = false;
function depthAt(clientX) {
  const r = uc.getBoundingClientRect();
  const x = clientX - r.left;
  return Math.round((x - U.ml - U.stepX / 2) / U.stepX);
}
uc.addEventListener('pointerdown', e => {
  if (!U) return;
  ac();
  dragging = true;
  try { uc.setPointerCapture(e.pointerId); } catch { /* not capturable */ }
  setDepth(depthAt(e.clientX));
});
uc.addEventListener('pointermove', e => { if (dragging) setDepth(depthAt(e.clientX)); });
const endDrag = () => { dragging = false; };
uc.addEventListener('pointerup', endDrag);
uc.addEventListener('pointercancel', endDrag);

// ================= Shell: tabs, sound, keys, loop =================
function setTab(n) {
  if (n === S.tab) return;
  S.tab = n;
  app.dataset.tab = String(n);
  [1, 2].forEach(k => {
    const on = k === n;
    $(`view-${k}`).hidden = !on;
    const t = $(`tab-${k}`);
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  });
  sfx.tick();
  requestAnimationFrame(() => {
    if (n === 1) { layout1(); positionWho(); }
    else buildU();
  });
}

function syncSound() {
  const b = $('btn-sound');
  b.setAttribute('aria-pressed', String(!audio.muted));
  b.title = audio.muted ? 'Sound off (M)' : 'Sound on (M)';
}
function toggleMute() {
  audio.muted = !audio.muted;
  try { localStorage.setItem('us-muted', audio.muted ? '1' : '0'); } catch { /* storage blocked */ }
  syncSound();
  if (!audio.muted) sfx.tick();
}
function resetAll() {
  if (!D) return;
  reset1();
  reset2();
}

$('tabs').addEventListener('click', e => { const t = e.target.closest('.tab'); if (t) { ac(); setTab(Number(t.dataset.tab)); } });
$('tabs').addEventListener('keydown', e => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault();
  e.stopPropagation();
  const n = S.tab === 1 ? 2 : 1;
  setTab(n);
  $(`tab-${n}`).focus();
});
$('btn-sound').addEventListener('click', toggleMute);
$('btn-drop').addEventListener('click', drop);
$('hint1').addEventListener('click', drop);
$('btn-who').addEventListener('click', () => { ac(); setZoom(!S.zoom); });
$('who-x').addEventListener('click', () => setZoom(false));
$('btn-pt').addEventListener('click', () => { ac(); setPT(!S.pt); });
$('btn-reset1').addEventListener('click', reset1);
$('btn-mine').addEventListener('click', dropMine);
$('btn-fix').addEventListener('click', () => { ac(); setFix(!S.fix); });

window.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey || !D) return;
  const k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
  const isSpace = e.code === 'Space' || e.key === ' ';
  if (isSpace && e.target.closest && e.target.closest('button')) e.target.blur();
  let handled = true;
  if (k === 'Escape') {
    if (EMBEDDED) window.parent.postMessage({ type: 'deck-nav', dir: 'next' }, '*');
    else if (S.zoom) setZoom(false);
    else handled = false;
  } else if (k === '1') {
    ac();
    if (S.tab === 1) setZoom(!S.zoom); else setTab(1);
  } else if (k === '2') { ac(); setTab(2); }
  else if (k === 'm') toggleMute();
  else if (k === 'r') resetAll();
  else if (S.tab === 1) {
    if (isSpace) drop();
    else if (k === 'z') { ac(); setZoom(!S.zoom); }
    else if (k === 'p') { ac(); setPT(!S.pt); }
    else handled = false;
  } else {
    if (isSpace || k === 'q') { ac(); setFix(!S.fix); }
    else if (k === 'ArrowLeft') { ac(); setDepth(S.depth - 1); }
    else if (k === 'ArrowRight') { ac(); setDepth(S.depth + 1); }
    else if (k === 'Home') { ac(); setDepth(0); }
    else if (k === 'End') { ac(); setDepth(R2.depths.length - 1); }
    else handled = false;
  }
  if (handled) e.preventDefault();
});

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(64, now - lastNow);
  lastNow = now;
  if (!D || S.tab !== 1 || document.hidden) return;
  if (!G && !layout1()) return;
  step1(now, dt);
  draw1(now);
}

new ResizeObserver(() => { if (D && S.tab === 1) { layout1(); positionWho(); } }).observe(plot1);
new ResizeObserver(() => { if (R2 && S.tab === 2) buildU(); }).observe(plot2);

// ================= Boot =================
function fillText() {
  const a = D, r = R2;
  $('m1').innerHTML = `<i></i>Measured · ${esc(a.model)} · ${kLabel(a.ctx)} tokens · ${a.heads} heads × ${a.layers} layers`;
  $('m2').innerHTML = `<i></i>Measured · ${esc(r.model)} · ${kLabel(r.len)} tokens · ${r.books} Gutenberg books (n=${r.n}/depth)`;
  $('tab-1-sub').textContent = `${a.model.replace('-Instruct', '')} · ${kLabel(a.ctx)}`;
  $('tab-2-sub').textContent = `${r.model.replace('-Instruct', '')} · ${kLabel(r.len)}`;
  $('sub1').innerHTML = `The question looks back over the whole <b>${int(a.T)}-token</b> prompt. Softmax must hand out exactly 100% — so ₹1 = 1% of its attention.`;
  $('h2-2').textContent = `Hide one fact among ${r.nLookalikes} look-alikes. Where can the model still find it?`;
  $('who-kicker').textContent = `Who's that? · token 0 of ${int(a.T)}`;
  $('who-tok').textContent = a.token0;
  const t0 = a.reg.token0;
  $('who-stats').innerHTML = `<span><b>${pct(t0.rawShare)}</b> of the question's attention</span><span><b>${int(a.evenX)}×</b> an even share</span>${a.h10 ? `<span>${a.h10.n} haystacks: <b>${pct(a.h10.min)}–${pct(a.h10.max)}</b></span>` : ''}`;
  $('ecg-n').textContent = `${a.sinkByLayer.length} layers`;
  $('foot1').textContent = `attention from the question's ${a.qTokens} tokens, averaged over ${a.heads} heads × ${a.layers} layers, on a ${a.book} haystack with ${a.nLookalikes} look-alikes and no needle. Coins inside the document land by its measured 60-bin profile. The sink is parked attention — one ingredient, not the sole cause of lost-in-the-middle.`;
  $('foot2').textContent = `n = ${r.n} books per depth, so a single ${r.n - 2}/${r.n} vs ${r.n}/${r.n} is within noise; the pattern carries it. Every ${kLabel(r.len)} miss fell between ${dLabel(r.lo)} and ${dLabel(r.hi)} depth. The needle-attention line is from ${r.attnModel} at ${kLabel(r.attnCtx)}, not the 3B at ${kLabel(r.len)}.`;
}

function showBanner(msg) {
  const b = $('banner');
  b.innerHTML = msg;
  b.hidden = false;
}

async function boot() {
  syncSound();
  try {
    const get = url => fetch(url).then(r => (r.ok ? r.json() : Promise.reject(new Error(`${url}: HTTP ${r.status}`))));
    const [att, rec] = await Promise.all([get('data/attention.json'), get('data/recall.json')]);
    D = deriveAttention(att);
    D.hLo = Math.log(Math.min(...D.bins));
    D.hHi = Math.log(Math.max(...D.bins));
    D.pt = { start: niceCeil(Math.max(...D.binMM) * 1.1), end: Math.ceil((D.reg.token0.mm * 1.06) / 500) * 500 };
    R2 = deriveRecall(rec, att);
    buildColumns();
    fillText();
    renderLedger();
    renderTally();
    reset2();
    $('btn-drop').classList.add('ready');
    app.dataset.ready = 'true';
    layout1();
  } catch (err) {
    console.warn(err);
    showBanner(location.protocol === 'file:'
      ? 'This demo reads <code>data/*.json</code>, so it needs a local server. From the repo root run <code>./serve.sh</code> and open <code>http://127.0.0.1:8000/u-shape/</code>.'
      : `Could not load the measured data (${esc(err.message)}).`);
  }
}

boot();
requestAnimationFrame(frame);
