// Concept Dials: ask Gemma, see the concepts behind its answer, move one, ask again. Everything live.
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const LOOPBACK = ['127.0.0.1', 'localhost', '[::1]', ''].includes(location.hostname);
const PORT = 8792;
const API = params.get('api') || (LOOPBACK && location.port === String(PORT) ? location.origin : `http://127.0.0.1:${PORT}`);
const EMBEDDED = window.parent !== window;
const MAX = 15;
const STEP = 0.5;

const ui = {
  app: $('app'), conn: $('conn'), form: $('ask'), q: $('q'), go: $('go'), chips: $('chips'),
  before: $('before'), after: $('after'), offline: $('offline'),
  dials: $('dials'), reset: $('reset'), suggest: $('suggest'), suggestText: $('suggest-text'), suggestGo: $('suggest-go'),
  find: $('find'), results: $('results'),
};
const card = (el) => ({ el, answer: el.querySelector('.answer'), meta: el.querySelector('.meta'), badge: el.querySelector('.badge') });
const BEFORE = card(ui.before);
const AFTER = card(ui.after);

const state = {
  conn: 'connecting',
  prompt: '',
  before: null,        // {answer, seconds}
  dials: [],           // {id, name, label, says, natural, value, touched, added, el}
  starter: null,
  starters: [],
  recorded: null,
  view: 'live',        // 'live' | 'recorded'
  seq: 0,
  names: new Map(),
};

const fmt = (v) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(path, body) {
  const r = await fetch(`${API}${path}`, body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(30000) }
    : { cache: 'no-store', signal: AbortSignal.timeout(8000) });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || `HTTP ${r.status}`);
  return data;
}

// ---------------------------------------------------------------------------------------------
// Connection
// ---------------------------------------------------------------------------------------------
function setConn(mode, detail) {
  const was = state.conn;
  state.conn = mode;
  ui.app.dataset.conn = mode;
  ui.conn.dataset.conn = mode;
  ui.conn.textContent = { live: 'live · on this laptop', loading: 'loading model…', connecting: 'connecting…', offline: 'offline', error: 'model error' }[mode];
  ui.conn.title = detail || (mode === 'offline' ? `No model server at ${API}. Run concept-dials/start.sh` : '');
  ui.go.disabled = mode !== 'live';
  ui.find.disabled = mode !== 'live';
  ui.offline.hidden = mode === 'live' || mode === 'connecting';
  if (mode === 'loading') ui.offline.textContent = 'Model is loading on this laptop… (a few seconds)';
  else if (mode === 'error') ui.offline.textContent = `Model error: ${detail || 'see the terminal running start.sh'}`;
  else ui.offline.innerHTML = 'Model offline. Start it with <code>concept-dials/start.sh</code>, then this page goes live by itself.';
  // Came back to life while showing a recording: replace it with the real thing.
  if (was !== 'live' && mode === 'live' && state.view === 'recorded' && state.prompt) ask(state.prompt, state.starter);
}

async function poll() {
  try {
    const s = await api('/api/state');
    if (s.state === 'ready') setConn('live');
    else setConn(s.state === 'loading' ? 'loading' : 'error', s.error);
    if (s.concepts) $('ncon').textContent = s.concepts.toLocaleString('en-US');
    if (s.load_seconds) ui.conn.title = `${s.model} on ${s.device} · loaded in ${s.load_seconds} s · ${s.sae}`;
  } catch {
    setConn('offline');
  }
  setTimeout(poll, state.conn === 'live' ? 3000 : 1500);
}

// ---------------------------------------------------------------------------------------------
// Answers
// ---------------------------------------------------------------------------------------------
function showCard(c, { text = '', html = null, meta = '', status = 'empty', recorded = false } = {}) {
  if (html !== null) c.answer.innerHTML = html;
  else c.answer.textContent = text;
  c.meta.innerHTML = meta;
  c.el.dataset.state = status;
  c.badge.hidden = !recorded;
}

const words = (s) => s.match(/\S+/g) || [];
const norm = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

// Word-level diff: highlight the words of `b` that are not in the longest common subsequence with `a`.
function diffHtml(a, b) {
  const A = words(a).map(norm);
  const parts = b.match(/\S+|\s+/g) || [];
  const B = parts.filter((p) => /\S/.test(p));
  const Bn = B.map(norm);
  const n = A.length, m = B.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === Bn[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const keep = new Set();
  for (let i = 0, j = 0; i < n && j < m;) {
    if (A[i] === Bn[j]) { keep.add(j); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
  }
  let k = 0;
  return parts.map((p) => {
    if (!/\S/.test(p)) return esc(p);
    const j = k++;
    return keep.has(j) ? esc(p) : `<mark>${esc(p)}</mark>`;
  }).join('');
}

const moveText = (list) => list.map((d) => `${esc(d.name)} → ${fmt(d.value)}`).join(' · ');

function showAfter(res, moved, recorded = false) {
  const same = res.answer.trim() === (state.before?.answer || '').trim();
  const when = recorded ? 'recorded earlier on this laptop, not live' : `<b>${res.seconds.toFixed(2)} s</b>`;
  showCard(AFTER, {
    html: diffHtml(state.before?.answer || '', res.answer),
    meta: `${when} · <span class="moved">${moveText(moved)}</span>${same ? ' · same answer' : ''}`,
    status: same ? 'same' : 'changed',
    recorded,
  });
}

function clearAfter() {
  showCard(AFTER, {});
}

// ---------------------------------------------------------------------------------------------
// Ask
// ---------------------------------------------------------------------------------------------
async function ask(prompt, starter = null) {
  prompt = prompt.trim();
  if (!prompt) return;
  starter = starter || state.starters.find((s) => s.prompt.toLowerCase() === prompt.toLowerCase()) || null;
  state.prompt = prompt;
  state.starter = starter;
  ui.q.value = prompt;
  markChip(starter);
  if (state.conn !== 'live') {
    if (starter && state.recorded?.examples?.[starter.id]) return showRecorded(starter);
    ui.offline.animate([{ transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'none' }], { duration: 240 });
    return;
  }
  state.view = 'live';
  const seq = ++state.seq;
  setDials([]);
  ui.suggest.hidden = true;
  clearAfter();
  showCard(BEFORE, { text: BEFORE.answer.textContent, status: 'busy' });
  try {
    const res = await api('/api/ask', { prompt, dials: [], concepts: true });
    if (seq !== state.seq) return;
    state.before = res;
    showCard(BEFORE, { text: res.answer, meta: `<b>${res.seconds.toFixed(2)} s</b> · live on this laptop`, status: 'done' });
    setDials(res.concepts.map((c) => ({ ...c, natural: Math.min(c.level, MAX) })));
    if (starter) showSuggestion(starter);
  } catch (err) {
    if (seq !== state.seq) return;
    showCard(BEFORE, { text: '', meta: `Could not reach the model: ${esc(err.message)}`, status: 'empty' });
  }
}

let runTimer = 0;
function scheduleRun() {
  clearTimeout(runTimer);
  runTimer = setTimeout(runAfter, 80);
}

async function runAfter() {
  syncReset();
  if (state.view === 'recorded') return;
  const moved = state.dials.filter((d) => d.touched);
  const seq = ++state.seq;
  if (!moved.length) { clearAfter(); return; }
  if (state.conn !== 'live' || !state.before) return;
  AFTER.el.dataset.state = 'busy';
  try {
    const res = await api('/api/ask', { prompt: state.prompt, dials: moved.map((d) => [d.id, d.value]) });
    if (seq !== state.seq) return;
    showAfter(res, moved);
  } catch (err) {
    if (seq !== state.seq) return;
    showCard(AFTER, { meta: `Could not reach the model: ${esc(err.message)}` });
  }
}

async function reset() {
  for (const d of state.dials) { d.value = d.natural; d.touched = false; }
  setDials(state.dials.filter((d) => !d.added));
  clearAfter();
  if (state.view === 'recorded' || state.conn !== 'live' || !state.prompt) return;
  const seq = ++state.seq;
  BEFORE.el.dataset.state = 'busy';
  try {
    const res = await api('/api/ask', { prompt: state.prompt, dials: [] });
    if (seq !== state.seq) return;
    const same = res.answer.trim() === state.before.answer.trim();
    state.before = { ...state.before, answer: res.answer };
    showCard(BEFORE, {
      text: res.answer,
      meta: `<b>${res.seconds.toFixed(2)} s</b> · all dials back · ${same ? 'same answer as before' : 'answer differs'}`,
      status: 'done',
    });
  } catch (err) {
    if (seq === state.seq) BEFORE.el.dataset.state = 'done';
  }
}

// ---------------------------------------------------------------------------------------------
// Dials
// ---------------------------------------------------------------------------------------------
function setDials(list) {
  state.dials = list;
  ui.dials.replaceChildren(...list.map(dialEl));
  syncReset();
}

function dialEl(d) {
  d.value ??= d.natural;
  d.touched ??= false;
  const li = document.createElement('li');
  li.className = `dial${d.added ? ' added' : ''}`;
  li.dataset.natural = d.natural > 0.05 ? '1' : '0';
  const says = d.says?.length ? `makes Gemma say: ${d.says.slice(0, 4).join(', ')}` : '';
  const title = d.label && d.label.toLowerCase() !== d.name.toLowerCase() ? `${d.label} (concept #${d.id})` : `concept #${d.id}`;
  li.innerHTML = `
    <div class="dial-head"><span class="name" title="${esc(title)}">${esc(d.name)}</span><span class="val"></span></div>
    <div class="track"><i class="now" title="where Gemma had it" style="left:${(d.natural / MAX) * 100}%"></i>
      <input type="range" min="0" max="${MAX}" step="${STEP}" aria-label="${esc(d.name)} strength"></div>
    <div class="says">${esc(says)}</div>`;
  const input = li.querySelector('input');
  const val = li.querySelector('.val');
  d.el = li;
  d.sync = () => {
    input.value = d.value;
    input.style.setProperty('--pct', `${(d.value / MAX) * 100}%`);
    val.textContent = fmt(d.value);
    li.dataset.touched = d.touched;
  };
  input.addEventListener('input', () => {
    d.value = Number(input.value);
    d.touched = Math.abs(d.value - d.natural) >= 0.3 || (d.added && d.value > 0);
    d.sync();
    syncReset();
  });
  input.addEventListener('change', () => {
    if (!d.touched) d.value = d.natural;
    d.sync();
    scheduleRun();
  });
  input.disabled = state.view === 'recorded';
  d.sync();
  return li;
}

function syncReset() {
  ui.reset.disabled = !state.dials.some((d) => d.touched || d.added);
}

async function conceptInfo(id) {
  if (state.names.has(id)) return state.names.get(id);
  const c = await api(`/api/concept?id=${id}`);
  state.names.set(id, c);
  return c;
}

function addConcept(c, focus = true) {
  let d = state.dials.find((x) => x.id === c.id);
  if (!d) {
    d = { ...c, natural: 0, value: 0, touched: false, added: true };
    state.dials.push(d);
    ui.dials.append(dialEl(d));
  }
  syncReset();
  d.el.scrollIntoView({ block: 'nearest' });
  if (focus) d.el.querySelector('input').focus({ preventScroll: true });
  return d;
}

// ---------------------------------------------------------------------------------------------
// Suggested move for the examples
// ---------------------------------------------------------------------------------------------
async function moveNames(starter) {
  const rec = state.recorded?.examples?.[starter.id];
  return Promise.all(starter.move.map(async ([id, level]) => {
    const here = state.dials.find((d) => d.id === id);
    if (here) return { ...here, value: level };
    if (state.view === 'recorded' && rec) return { ...rec.move.find((m) => m.id === id), value: level };
    return { ...(await conceptInfo(id)), value: level };
  }));
}

async function showSuggestion(starter) {
  try {
    const list = await moveNames(starter);
    if (state.starter !== starter) return;
    ui.suggestText.innerHTML = list.map((d) => `<b>${esc(d.name)}</b> → ${fmt(d.value)}`).join(' &nbsp;·&nbsp; ');
    ui.suggest.hidden = false;
  } catch { ui.suggest.hidden = true; }
}

async function doSuggestion() {
  const starter = state.starter;
  if (!starter) return;
  const targets = await moveNames(starter);
  const rows = targets.map((t) => {
    const d = state.dials.find((x) => x.id === t.id) || addConcept({ id: t.id, name: t.name, label: t.label, says: t.says }, false);
    return { d, from: d.value, to: t.value };
  });
  const t0 = performance.now();
  for (;;) {
    const k = Math.min(1, (performance.now() - t0) / 650);
    const e = 1 - (1 - k) ** 3;
    for (const r of rows) {
      r.d.value = Math.round((r.from + (r.to - r.from) * e) / STEP) * STEP;
      r.d.touched = true;
      r.d.sync();
    }
    if (k >= 1) break;
    await sleep(16);
  }
  for (const r of rows) { r.d.value = r.to; r.d.sync(); }
  syncReset();
  if (state.view === 'recorded') {
    const rec = state.recorded.examples[starter.id];
    showAfter(rec.after, rows.map((r) => r.d), true);
  } else runAfter();
}

// ---------------------------------------------------------------------------------------------
// Recorded fallback (only when the model server is down; always labelled)
// ---------------------------------------------------------------------------------------------
function showRecorded(starter) {
  const rec = state.recorded.examples[starter.id];
  state.view = 'recorded';
  state.before = rec.before;
  showCard(BEFORE, { text: rec.before.answer, meta: 'recorded earlier on this laptop, not live', status: 'done', recorded: true });
  clearAfter();
  setDials(rec.before.concepts.map((c) => ({ ...c, natural: Math.min(c.level, MAX) })));
  showSuggestion(starter);
}

// ---------------------------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------------------------
let findTimer = 0;
let found = [];
let sel = -1;
function renderResults() {
  if (!ui.find.value.trim()) { ui.results.hidden = true; return; }
  ui.results.hidden = false;
  if (!found.length) {
    ui.results.innerHTML = '<li class="none">No concept found for that word</li>';
    return;
  }
  ui.results.innerHTML = found.map((c, i) => `<li role="option" data-i="${i}" aria-selected="${i === sel}">
    <div class="rn">${esc(c.name)}</div><div class="rs">makes Gemma say: ${esc(c.says.join(', '))}</div></li>`).join('');
}
async function search() {
  const q = ui.find.value.trim();
  if (!q) { found = []; renderResults(); return; }
  try {
    const r = await api(`/api/search?q=${encodeURIComponent(q)}`);
    if (ui.find.value.trim() !== q) return;
    found = r.results.slice(0, 5);
    sel = found.length ? 0 : -1;
    renderResults();
  } catch { /* offline: ignore */ }
}
function pick(i) {
  const c = found[i];
  if (!c) return;
  ui.find.value = '';
  found = [];
  renderResults();
  addConcept(c);
}

// ---------------------------------------------------------------------------------------------
// Wiring
// ---------------------------------------------------------------------------------------------
function markChip(starter) {
  for (const b of ui.chips.children) b.setAttribute('aria-pressed', String(starter?.id === b.dataset.id));
}

ui.form.addEventListener('submit', (e) => { e.preventDefault(); ask(ui.q.value); });
ui.reset.addEventListener('click', reset);
ui.suggestGo.addEventListener('click', doSuggestion);
ui.find.addEventListener('input', () => { clearTimeout(findTimer); findTimer = setTimeout(search, 120); });
ui.find.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if (found.length) { sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + found.length) % found.length; renderResults(); }
  } else if (e.key === 'Enter') { e.preventDefault(); pick(Math.max(sel, 0)); }
  else if (e.key === 'Escape') { ui.find.value = ''; found = []; renderResults(); }
});
ui.find.addEventListener('blur', () => setTimeout(() => { ui.results.hidden = true; }, 150));
ui.find.addEventListener('focus', () => { if (ui.find.value.trim()) renderResults(); });
ui.results.addEventListener('mousedown', (e) => {
  const li = e.target.closest('li[data-i]');
  if (li) { e.preventDefault(); pick(Number(li.dataset.i)); }
});

// In the deck: ←/→ (and the clicker's PageUp/PageDown) go back to the slides unless a control needs them.
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && document.activeElement !== document.body) document.activeElement.blur();
  if (!EMBEDDED || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
  const t = e.target;
  const isRange = t instanceof HTMLInputElement && t.type === 'range';
  const isText = (t instanceof HTMLInputElement && !isRange) || t instanceof HTMLTextAreaElement;
  let dir = null;
  if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !isRange && !isText) dir = e.key === 'ArrowRight' ? 'next' : 'prev';
  if ((e.key === 'PageDown' || e.key === 'PageUp') && !isRange) dir = e.key === 'PageDown' ? 'next' : 'prev';
  if (!dir) return;
  e.preventDefault();
  try { if (window.frameElement) window.frameElement.blur(); window.parent.focus(); } catch (_) { /* cross-origin */ }
  window.parent.postMessage({ type: 'deck-nav', dir }, '*');
});

async function boot() {
  try {
    state.starters = await (await fetch('./data/starters.json', { cache: 'no-store' })).json();
  } catch { state.starters = []; }
  ui.chips.replaceChildren(...state.starters.map((s) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.dataset.id = s.id;
    b.textContent = s.chip;
    b.title = s.prompt;
    b.addEventListener('click', () => ask(s.prompt, s));
    return b;
  }));
  fetch('./data/recorded.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).then((d) => { state.recorded = d; }).catch(() => {});
  setConn('connecting');
  poll();
}
boot();
