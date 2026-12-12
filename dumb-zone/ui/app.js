import { NOLIMA, NOLIMA_LENGTHS, MCP_GITHUB_TOKENS, ZONES, WINDOWS } from './data.js';

if (window.self !== window.top) document.body.classList.add('is-embedded');

const MODEL_COLORS = {
  'gpt-4o': '#ffd45c',
  'gpt-4.1': '#6fcf97',
  'gemini-2.0-flash': '#60a5fa',
  'claude-3.5-sonnet': '#c084fc',
  'llama-4-scout': '#f97316'
};

const BLOCK_DEFS = {
  overhead: { label: 'System + Tools + Memory', tokens: 17800, color: '#71717a', sample: '# System prompt (9.1K) + Tool definitions (8.2K) + AGENTS.md (0.56K)\n' },
  mcp:      { label: 'MCP Server (GitHub · 35 tools)', tokens: MCP_GITHUB_TOKENS, color: '#a1a1aa', sample: '# MCP GitHub tool schemas (~26,000 tokens loaded before turn 1)\n' },
  file:     { label: 'auth_service.py', tokens: 15000, color: '#93c5fd', sample: '// Pasted source file: auth_service.py (15K tokens)\n' },
  logs:     { label: 'tool_output_trace.log', tokens: 28000, color: '#60a5fa', sample: '[tool_output] pytest + stack trace dump (28K tokens)\n' },
  repo:     { label: 'repo_context_dump.txt', tokens: 45000, color: '#3b82f6', sample: '// Multi-file repository context dump (45K tokens)\n' },
  summary:  { label: 'Compacted summary', tokens: 4500, color: '#34d399', sample: '[COMPACTED SUMMARY — 4.5K tokens: core goal, file paths, open bug]\n' }
};

const shell = document.getElementById('shell');
const zoneLabel = document.getElementById('zone-label');
const zoneIcoUse = document.getElementById('zone-ico-use');
const winSeg = document.getElementById('win-seg');
const scaleSeg = document.getElementById('scale-seg');
const modelTabs = document.getElementById('model-tabs');
const plotSvg = document.getElementById('plot');
const kpiTokens = document.getElementById('kpi-tokens');
const kpiPct = document.getElementById('kpi-pct');
const kpiModel = document.getElementById('kpi-model');
const kpiScore = document.getElementById('kpi-score');
const meterTitle = document.getElementById('meter-title');
const claimVal = document.getElementById('claim-val');
const effVal = document.getElementById('eff-val');
const barFill = document.getElementById('bar-fill');
const barLegend = document.getElementById('bar-legend');
const insightLine = document.getElementById('insight-line');
const promptInput = document.getElementById('prompt-input');
const edLiveCount = document.getElementById('ed-live-count');
const attachedEl = document.getElementById('attached-blocks');
const chkStageScale = document.getElementById('chk-stage-scale');
const btnCompact = document.getElementById('btn-compact');
const btnClear = document.getElementById('btn-clear');
const edHint = document.getElementById('ed-hint');

let modelId = 'gpt-4o';
let winIdx = 1; // 200K default
let xScale = 'log';
let blocks = []; // { id, type, label, tokens, color }
let nextBlockId = 1;

function fmtTok(n) {
  if (n >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
  if (n >= 100000) return `${Math.round(n / 1000)}K`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(Math.round(n));
}

function estimateTypedTokens(text) {
  const trimmed = text.trim();
  if (!trimmed) return { words: 0, realTok: 0, effectiveTok: 0 };
  const words = trimmed.split(/\s+/).length;
  // Standard ~1.33 tokens/word approximation for English/code
  const realTok = Math.max(1, Math.round(words * 1.33));
  const effectiveTok = chkStageScale.checked ? words * 500 : realTok;
  return { words, realTok, effectiveTok };
}

function getContextState() {
  const typed = estimateTypedTokens(promptInput.value);
  const blockSum = blocks.reduce((s, b) => s + b.tokens, 0);
  const total = blockSum + typed.effectiveTok;
  return { total, typed, blockSum };
}

function getScoreAt(model, tokens) {
  if (tokens < 1000) return { val: model.base, atLabel: 'short context', pastMax: false };
  let bestIdx = 0;
  for (let i = 0; i < NOLIMA_LENGTHS.length; i++) {
    if (model.scores[i] !== null && NOLIMA_LENGTHS[i] <= tokens) bestIdx = i;
  }
  const lastIdx = model.scores.reduce((acc, v, i) => (v !== null ? i : acc), 0);
  return {
    val: model.scores[bestIdx],
    atLabel: `${NOLIMA_LENGTHS[bestIdx] / 1000}K`,
    pastMax: tokens > NOLIMA_LENGTHS[lastIdx],
    maxLabel: `${NOLIMA_LENGTHS[lastIdx] / 1000}K`
  };
}

function interpY(model, tokens) {
  const pts = [[0, model.base]];
  for (let i = 0; i < NOLIMA_LENGTHS.length; i++) {
    if (model.scores[i] !== null) pts.push([NOLIMA_LENGTHS[i], model.scores[i]]);
  }
  const t = Math.max(0, tokens);
  if (t <= pts[0][0]) return pts[0][1];
  if (t >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  for (let i = 1; i < pts.length; i++) {
    if (t <= pts[i][0]) {
      const a = xScale === 'log' ? Math.log2(Math.max(500, pts[i - 1][0])) : pts[i - 1][0];
      const b = xScale === 'log' ? Math.log2(Math.max(500, pts[i][0])) : pts[i][0];
      const c = xScale === 'log' ? Math.log2(Math.max(500, t)) : t;
      const frac = b === a ? 0 : (c - a) / (b - a);
      return pts[i - 1][1] + frac * (pts[i][1] - pts[i - 1][1]);
    }
  }
  return pts[pts.length - 1][1];
}

// SVG plot coords
const VW = 920, VH = 460;
const PAD = { l: 56, r: 128, t: 32, b: 46 };
const PW = VW - PAD.l - PAD.r;
const PH = VH - PAD.t - PAD.b;
const MAX_TOK = 150000;
const LOG_MIN = Math.log2(500);
const LOG_MAX = Math.log2(MAX_TOK);

function xOf(tok) {
  const clamped = Math.max(0, Math.min(MAX_TOK, tok));
  if (xScale === 'linear') return PAD.l + (clamped / MAX_TOK) * PW;
  const lv = Math.log2(Math.max(500, clamped));
  return PAD.l + ((lv - LOG_MIN) / (LOG_MAX - LOG_MIN)) * PW;
}
function yOf(pct) {
  return PAD.t + (1 - pct / 100) * PH;
}

function drawPlot(totalTokens, winTokens, zone) {
  const model = NOLIMA.find(m => m.id === modelId) || NOLIMA[0];
  const zoneRight = PAD.l + PW;
  const x40 = Math.max(PAD.l, Math.min(zoneRight, xOf(winTokens * ZONES.dumb)));
  const x60 = Math.max(PAD.l, Math.min(zoneRight, xOf(winTokens * ZONES.deep)));
  const xCur = xOf(totalTokens);
  const yCur = yOf(interpY(model, totalTokens));
  const yEff = yOf(model.base * 0.85);

  let s = '';

  // Shaded Smart / Dumb / Deep Dumb vertical zones
  s += `<rect x="${PAD.l}" y="${PAD.t}" width="${Math.max(0, x40 - PAD.l)}" height="${PH}" fill="rgba(111,207,151,0.06)" />`;
  if (x60 > x40) s += `<rect x="${x40}" y="${PAD.t}" width="${x60 - x40}" height="${PH}" fill="rgba(255,212,92,0.075)" />`;
  if (zoneRight > x60) s += `<rect x="${x60}" y="${PAD.t}" width="${zoneRight - x60}" height="${PH}" fill="rgba(255,111,97,0.085)" />`;

  // Zone headers cleanly above plot area + subtle Einstein / Mr. Bean anchors inside the plot
  if (x40 - PAD.l > 120) {
    const cx = (PAD.l + x40) / 2;
    s += `<text x="${cx}" y="${PAD.t - 10}" text-anchor="middle" fill="rgba(111,207,151,0.85)" font-size="11" font-weight="700" font-family="ui-monospace,monospace">SMART ZONE · EINSTEIN</text>`;
    s += `<g style="color:#6fcf97" opacity="${zone === 'smart' ? '0.95' : '0.35'}"><use href="#ico-einstein" x="${(PAD.l + 10).toFixed(1)}" y="${PAD.t + 26}" width="34" height="34" /></g>`;
  }
  if (x60 - x40 > 78) s += `<text x="${(x40 + x60) / 2}" y="${PAD.t - 10}" text-anchor="middle" fill="rgba(255,212,92,0.88)" font-size="11" font-weight="700" font-family="ui-monospace,monospace">DUMB ZONE</text>`;
  if (zoneRight - x60 > 78) {
    const cx = (x60 + zoneRight) / 2;
    s += `<text x="${cx}" y="${PAD.t - 10}" text-anchor="middle" fill="rgba(255,111,97,0.9)" font-size="11" font-weight="700" font-family="ui-monospace,monospace">MR. BEAN ZONE</text>`;
    s += `<g style="color:#ff6f61" opacity="${zone === 'deep' ? '0.95' : '0.35'}"><use href="#ico-bean" x="${(zoneRight - 44).toFixed(1)}" y="${PAD.t + 26}" width="34" height="34" /></g>`;
  }

  // Horizontal grid
  for (const p of [0, 25, 50, 75, 100]) {
    const y = yOf(p);
    s += `<line x1="${PAD.l}" y1="${y}" x2="${zoneRight}" y2="${y}" stroke="rgba(255,255,255,0.065)" stroke-width="1" />`;
    s += `<text x="${PAD.l - 10}" y="${y + 4}" text-anchor="end" fill="#71717a" font-size="11.5" font-family="ui-monospace,monospace">${p}%</text>`;
  }

  // 85%-of-base NoLiMa effective-length threshold line
  s += `<line x1="${PAD.l}" y1="${yEff.toFixed(1)}" x2="${zoneRight}" y2="${yEff.toFixed(1)}" stroke="rgba(255,212,92,0.4)" stroke-width="1.2" stroke-dasharray="4 4" />`;
  s += `<text x="${zoneRight - 6}" y="${(yEff - 5).toFixed(1)}" text-anchor="end" fill="rgba(255,212,92,0.7)" font-size="10.5" font-family="ui-monospace,monospace">85% of base (${(model.base * 0.85).toFixed(1)}%)</text>`;

  // X ticks
  const ticks = xScale === 'log' ? [1000, 2000, 4000, 8000, 16000, 32000, 64000, 128000] : [0, 25000, 50000, 75000, 100000, 128000, 150000];
  for (const t of ticks) {
    const x = xOf(t);
    s += `<line x1="${x.toFixed(1)}" y1="${PAD.t}" x2="${x.toFixed(1)}" y2="${PAD.t + PH}" stroke="rgba(255,255,255,0.04)" stroke-width="1" />`;
    s += `<text x="${x.toFixed(1)}" y="${PAD.t + PH + 22}" text-anchor="middle" fill="#a1a1aa" font-size="11.5" font-family="ui-monospace,monospace">${t === 0 ? '0' : `${t / 1000}K`}</text>`;
  }
  s += `<text x="${PAD.l + PW / 2}" y="${VH - 6}" text-anchor="middle" fill="#71717a" font-size="11.5" font-family="-apple-system,sans-serif">Tokens in context (${xScale} scale) · NoLiMa benchmark accuracy</text>`;

  // 40% & 60% vertical lines
  if (winTokens * ZONES.dumb <= MAX_TOK) {
    s += `<line x1="${x40.toFixed(1)}" y1="${PAD.t}" x2="${x40.toFixed(1)}" y2="${PAD.t + PH}" stroke="rgba(255,212,92,0.7)" stroke-width="1.5" stroke-dasharray="5 4" />`;
  }
  if (winTokens * ZONES.deep <= MAX_TOK) {
    s += `<line x1="${x60.toFixed(1)}" y1="${PAD.t}" x2="${x60.toFixed(1)}" y2="${PAD.t + PH}" stroke="rgba(255,111,97,0.7)" stroke-width="1.5" stroke-dasharray="5 4" />`;
  }

  // Curves (inactive subtle, active crisp)
  const ordered = [...NOLIMA.filter(m => m.id !== modelId), model];
  for (const m of ordered) {
    const isSel = m.id === modelId;
    const col = MODEL_COLORS[m.id];
    const pts = [];
    for (let i = 0; i < NOLIMA_LENGTHS.length; i++) {
      if (m.scores[i] !== null) pts.push([xOf(NOLIMA_LENGTHS[i]), yOf(m.scores[i])]);
    }
    const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
    if (isSel) s += `<path d="${d}" fill="none" stroke="${col}" stroke-width="7" stroke-opacity="0.16" stroke-linecap="round" stroke-linejoin="round" />`;
    s += `<path d="${d}" fill="none" stroke="${col}" stroke-width="${isSel ? 3 : 1.5}" stroke-opacity="${isSel ? 1 : 0.3}" stroke-linecap="round" stroke-linejoin="round" data-model="${m.id}" style="cursor:pointer" />`;
    if (isSel) {
      for (const [x, y] of pts) {
        s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="#09090b" stroke="${col}" stroke-width="2" />`;
      }
    }
    const last = pts[pts.length - 1];
    const dy = m.id === 'gpt-4.1' ? -6 : m.id === 'llama-4-scout' ? 12 : 4;
    s += `<text x="${(last[0] + 8).toFixed(1)}" y="${(last[1] + dy).toFixed(1)}" fill="${col}" fill-opacity="${isSel ? 1 : 0.55}" font-size="${isSel ? 12.5 : 11}" font-weight="${isSel ? 700 : 500}" font-family="-apple-system,sans-serif" data-model="${m.id}" style="cursor:pointer">${m.name}</text>`;
  }

  // Live tracking crosshair + dot from the Right editor!
  const zCol = zone === 'deep' ? '#ff6f61' : zone === 'dumb' ? '#ffd45c' : '#6fcf97';
  const sc = getScoreAt(model, totalTokens);
  s += `<line x1="${xCur.toFixed(1)}" y1="${PAD.t}" x2="${xCur.toFixed(1)}" y2="${PAD.t + PH}" stroke="${zCol}" stroke-width="2" stroke-dasharray="4 4" />`;
  s += `<circle cx="${xCur.toFixed(1)}" cy="${yCur.toFixed(1)}" r="14" fill="${zCol}" fill-opacity="0.22" />`;
  s += `<circle cx="${xCur.toFixed(1)}" cy="${yCur.toFixed(1)}" r="6.5" fill="${zCol}" stroke="#09090b" stroke-width="2.2" />`;

  // Live callout pill with Einstein / Mr. Bean icon riding the curve
  const pw = 224, ph = 52;
  const flip = xCur + pw + 18 > zoneRight;
  const px = flip ? xCur - pw - 14 : xCur + 14;
  const py = Math.max(PAD.t + 28, Math.min(PAD.t + PH - ph - 8, yCur - ph / 2));
  const scLabel = sc.pastMax ? `≤${sc.val}% (>${sc.maxLabel})` : `${sc.val}% (${sc.atLabel})`;
  const icoId = zone === 'smart' ? '#ico-einstein' : '#ico-bean';
  const personaTitle = zone === 'deep' ? 'Mr. Bean · Deep Dumb Zone' : zone === 'dumb' ? 'Turning into Mr. Bean' : 'Einstein · Sharp';
  s += `<g>
    <rect x="${px.toFixed(1)}" y="${py.toFixed(1)}" width="${pw}" height="${ph}" rx="10" fill="#141418" stroke="${zCol}" stroke-width="1.5" />
    <g style="color:${zCol}"><use href="${icoId}" x="${(px + 7).toFixed(1)}" y="${(py + 9).toFixed(1)}" width="34" height="34" /></g>
    <text x="${(px + 46).toFixed(1)}" y="${(py + 22).toFixed(1)}" fill="${zCol}" font-size="11.5" font-weight="700" font-family="-apple-system,sans-serif">${personaTitle}</text>
    <text x="${(px + 46).toFixed(1)}" y="${(py + 40).toFixed(1)}" fill="#f4f4f5" font-size="12" font-weight="600" font-family="ui-monospace,monospace">${fmtTok(totalTokens)} tok · ${scLabel}</text>
  </g>`;

  plotSvg.innerHTML = s;
}

function renderAttached() {
  attachedEl.innerHTML = '';
  for (const b of blocks) {
    const chip = document.createElement('span');
    chip.className = 'blk-chip';
    chip.innerHTML = `<i style="background:${b.color}"></i><span>${b.label}</span><code>${fmtTok(b.tokens)}</code><button type="button" aria-label="Remove">&times;</button>`;
    chip.querySelector('button').addEventListener('click', () => {
      blocks = blocks.filter(x => x.id !== b.id);
      render();
    });
    attachedEl.appendChild(chip);
  }
}

function render() {
  const model = NOLIMA.find(m => m.id === modelId) || NOLIMA[0];
  const win = WINDOWS[winIdx];
  const { total, typed } = getContextState();
  const pct = (total / win.tokens) * 100;
  const zone = pct >= 60 ? 'deep' : pct >= 40 ? 'dumb' : 'smart';

  shell.dataset.zone = zone;
  if (zoneIcoUse) zoneIcoUse.setAttribute('href', zone === 'smart' ? '#ico-einstein' : '#ico-bean');
  zoneLabel.textContent = zone === 'deep'
    ? 'Mr. Bean · Deep Dumb Zone (60%+)'
    : zone === 'dumb'
      ? 'Slipping → Mr. Bean · Dumb Zone (40–60%)'
      : 'Einstein · Smart Zone (0–40%)';

  [...winSeg.children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === winIdx)));
  [...scaleSeg.children].forEach(b => b.setAttribute('aria-pressed', String(b.dataset.scale === xScale)));
  [...modelTabs.children].forEach(b => b.classList.toggle('active', b.dataset.id === modelId));

  const sc = getScoreAt(model, total);
  kpiTokens.textContent = fmtTok(total);
  kpiPct.textContent = `${pct < 10 ? pct.toFixed(1) : Math.round(pct)}%`;
  kpiModel.textContent = `${model.name} NoLiMa`;
  kpiScore.textContent = sc.pastMax ? `≤${sc.val.toFixed(1)}%` : `${sc.val.toFixed(1)}%`;

  edLiveCount.textContent = chkStageScale.checked
    ? `${typed.words} words · ${fmtTok(typed.effectiveTok)} scaled (${typed.realTok} raw)`
    : `${typed.words} words · ${fmtTok(typed.realTok)} tokens`;

  meterTitle.textContent = `Context utilization · ${fmtTok(total)} / ${win.label}`;
  claimVal.textContent = model.claimed;
  effVal.textContent = model.effective;

  // Stacked breakdown bar
  const grouped = new Map();
  for (const b of blocks) {
    const prev = grouped.get(b.label) || { label: b.label, tokens: 0, color: b.color };
    prev.tokens += b.tokens;
    grouped.set(b.label, prev);
  }
  if (typed.effectiveTok > 0) {
    grouped.set('Typed / pasted text', { label: 'Your text', tokens: typed.effectiveTok, color: '#ffd45c' });
  }
  barFill.innerHTML = '';
  barLegend.innerHTML = '';
  for (const item of grouped.values()) {
    const wPct = Math.min(100, (item.tokens / win.tokens) * 100);
    const d = document.createElement('div');
    d.className = 'bar-seg';
    d.style.width = `${wPct.toFixed(2)}%`;
    d.style.background = item.color;
    barFill.appendChild(d);

    const leg = document.createElement('span');
    leg.className = 'leg';
    leg.innerHTML = `<i style="background:${item.color}"></i>${item.label} <b>${fmtTok(item.tokens)}</b>`;
    barLegend.appendChild(leg);
  }
  if (!grouped.size) {
    barLegend.innerHTML = '<span class="leg" style="color:#71717a">Empty context — start typing or inject realistic agent context on the right.</span>';
  }

  if (win.tokens >= 1000000 && total >= 32000) {
    insightLine.textContent = `1M window illusion: bar looks only ${pct.toFixed(1)}% full, yet ${model.name} NoLiMa accuracy already fell from ${model.base}% to ${sc.val}%.`;
  } else if (total > 0 && pct >= 40) {
    insightLine.textContent = `Crossed ${Math.round(pct)}% of ${win.label} — ${model.name} drops from ${model.base}% to ${sc.val}%. Try /compact to recover.`;
  } else if (total > 0 && sc.val < model.base * 0.85) {
    insightLine.textContent = `Past ${model.name}'s ${model.effective} effective length (<85% of ${model.base}% base) even before hitting 40% of ${win.label}.`;
  } else {
    insightLine.textContent = '';
  }

  renderAttached();
  drawPlot(total, win.tokens, zone);
}

// Build static controls
WINDOWS.forEach((w, idx) => {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = w.label;
  b.addEventListener('click', () => { winIdx = idx; render(); });
  winSeg.appendChild(b);
});
scaleSeg.addEventListener('click', e => {
  const b = e.target.closest('button[data-scale]');
  if (!b) return;
  xScale = b.dataset.scale;
  render();
});
NOLIMA.forEach(m => {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'm-tab';
  b.dataset.id = m.id;
  b.innerHTML = `<i style="background:${MODEL_COLORS[m.id]}"></i>${m.name}`;
  b.addEventListener('click', () => { modelId = m.id; render(); });
  modelTabs.appendChild(b);
});
plotSvg.addEventListener('click', e => {
  const hit = e.target.getAttribute && e.target.getAttribute('data-model');
  if (hit) { modelId = hit; render(); }
});

document.getElementById('quick-bar').addEventListener('click', e => {
  const b = e.target.closest('button[data-add]');
  if (!b) return;
  const def = BLOCK_DEFS[b.dataset.add];
  if (!def) return;
  blocks.push({ id: nextBlockId++, type: b.dataset.add, label: def.label, tokens: def.tokens, color: def.color });
  if (promptInput.value.length < 4000) {
    promptInput.value += (promptInput.value && !promptInput.value.endsWith('\n') ? '\n' : '') + def.sample;
  }
  edHint.textContent = `Added ${def.label} (+${fmtTok(def.tokens)} tok)`;
  render();
});

promptInput.addEventListener('input', () => {
  if (/^\/compact\s*$/im.test(promptInput.value.trim())) {
    doCompact();
    return;
  }
  render();
});
chkStageScale.addEventListener('change', render);

function doCompact() {
  const before = getContextState().total;
  if (before === 0) return;
  // Keep overhead if it was present, replace everything else with 4.5K measured compaction summary
  const keepOverhead = blocks.filter(b => b.type === 'overhead');
  const def = BLOCK_DEFS.summary;
  blocks = [...keepOverhead, { id: nextBlockId++, type: 'summary', label: def.label, tokens: def.tokens, color: def.color }];
  promptInput.value = 'Summary: working on auth_service.py rate-limit fix; test failure reproduced in login route.';
  const after = getContextState().total;
  edHint.textContent = `Compacted ${fmtTok(before)} → ${fmtTok(after)} tokens (details outside summary are lost)`;
  render();
}

btnCompact.addEventListener('click', doCompact);
btnClear.addEventListener('click', () => {
  blocks = [];
  promptInput.value = '';
  edHint.textContent = 'Cleared — back to 0 tokens';
  render();
});

window.addEventListener('keydown', e => {
  if (document.activeElement === promptInput) {
    if (e.key === 'Escape') promptInput.blur();
    return;
  }
  if (e.key === 'c' || e.key === 'C') doCompact();
  else if (e.key === 'r' || e.key === 'R') btnClear.click();
  else if (e.key === 'Escape' && window.self !== window.top) {
    window.parent.postMessage({ type: 'deck-nav', dir: 'next' }, '*');
  }
});

// Seed with a clean minimal prompt so the graph immediately shows live tracking
promptInput.value = 'Fix rate limiting on POST /login so repeated failed attempts return HTTP 429.';
render();
