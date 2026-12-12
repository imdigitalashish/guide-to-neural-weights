import { tokenize, countTokens } from './tokenizer.js';
import {
  WINDOWS,
  ZONES,
  SEGMENTS,
  FIXED_MESSAGES,
  SCRIPTED_TURNS,
  REPO_DUMP_PRESET,
  buildCustomReply,
} from './scenarios.js';

const $ = (id) => document.getElementById(id);

const isEmbedded = (() => {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
})();

const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
const reducedMotion = () => motionQuery.matches;

const fmtNum = (n) => Math.round(n).toLocaleString('en-US');
const fmtShort = (n) => {
  if (n >= 1000000) return `${+(n / 1000000).toFixed(2)}M`;
  if (n >= 10000) return `${(n / 1000).toFixed(1)}K`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return `${Math.round(n)}`;
};

function notifyParentDeck(dir) {
  if (!isEmbedded) return;
  try {
    window.parent?.postMessage({ type: 'deck-nav', dir }, '*');
  } catch {
    // Ignore cross-origin postMessage restrictions
  }
}

/* ───────── Application State ───────── */

let msgCounter = 1;
const nextId = (prefix) => `${prefix}-${msgCounter++}`;

function createInitialState() {
  return {
    winTokens: WINDOWS[0].tokens, // default 8K so "hi" → files → traceback dramatically fills 0% → 92%
    scriptedStep: 0,              // highest scripted step reached (0..6)
    requestCount: 0,              // total POST /v1/chat/completions calls fired
    cumulativeSentTokens: 0,      // sum of input tokens sent across every stateless API call
    lastRequestInputTokens: 0,    // input tokens sent on the most recent API request
    lastRequestResentTokens: 0,
    lastRequestResentCount: 0,
    lastRequestNewTokens: 0,
    chatEvents: [],               // left-panel visual timeline (messages + compaction dividers)
    apiMessages: [],              // right-panel active dynamic messages[] after FIXED_MESSAGES
    compacted: false,
    viewMode: 'messages',         // 'messages' | 'json'
    callout: {
      tone: 'neutral',
      html: 'Before you even say <b>"hi"</b>, system instructions &amp; tool schemas already sit in the context.',
    },
    expandedIds: new Set(),
    latestMessageIds: new Set(),  // animated on render
  };
}

let state = createInitialState();
const undoStack = [];
let pulseTimer = 0;

function cloneState(s) {
  return {
    ...s,
    chatEvents: s.chatEvents.map((e) => ({ ...e })),
    apiMessages: s.apiMessages.map((m) => ({ ...m })),
    callout: { ...s.callout },
    expandedIds: new Set(s.expandedIds),
    latestMessageIds: new Set(),
  };
}

function pushUndo() {
  undoStack.push(cloneState(state));
  if (undoStack.length > 60) undoStack.shift();
}

/* ───────── Token Accounting ───────── */

function allActiveApiMessages() {
  return [...FIXED_MESSAGES, ...state.apiMessages];
}

function segmentTotals() {
  const totals = {
    system: 0,
    tools: 0,
    summary: 0,
    user: 0,
    assistant: 0,
    tool: 0,
    mistake: 0,
  };
  for (const m of allActiveApiMessages()) {
    const key = m.mistake ? 'mistake' : m.segment;
    totals[key] = (totals[key] || 0) + m.totalTokens;
  }
  return totals;
}

function totalContextTokens() {
  return allActiveApiMessages().reduce((sum, m) => sum + m.totalTokens, 0);
}

function zoneOf(used, win) {
  const ratio = used / win;
  if (used > win) return 'over';
  if (ratio >= ZONES.red) return 'red';
  if (ratio >= ZONES.dumb) return 'dumb';
  return 'smart';
}

const ZONE_LABELS = {
  smart: 'Smart zone',
  dumb: 'Dumb zone',
  red: 'Red zone',
  over: 'Over limit',
};

/* ───────── Core Turn Execution (Stateless POST /v1/chat/completions) ───────── */

function markPriorAsResent() {
  for (const m of state.apiMessages) {
    m.delivery = 'resent';
  }
}

function addTurn({
  userText,
  userDisplayText,
  userAttachment,
  userTokens,
  userExtraNote,
  toolCallLabel,
  toolOutputText,
  toolOutputTokens,
  toolExtraNote,
  assistantText,
  assistantTokens,
  mistake = false,
  mistakeReason = '',
  calloutHtml = null,
  scriptedStep = null,
}) {
  pushUndo();

  const priorMsgs = allActiveApiMessages();
  const priorTokens = priorMsgs.reduce((s, m) => s + m.totalTokens, 0);
  const priorCount = priorMsgs.length;

  markPriorAsResent();

  const uTokens = userTokens ?? Math.max(1, countTokens(userText));
  const userMsgId = nextId('user');
  const newApiMsgs = [
    {
      id: userMsgId,
      role: 'user',
      segment: 'user',
      label: userAttachment ? 'User + pasted content' : 'User message',
      content: userText,
      totalTokens: uTokens,
      extraNote: userExtraNote || '',
      delivery: 'new',
      turnNum: state.requestCount + 1,
    },
  ];

  let newInputTokens = uTokens;
  const freshIds = [userMsgId];

  if (toolOutputText) {
    const tTokens = toolOutputTokens ?? Math.max(1, countTokens(toolOutputText));
    const toolMsgId = nextId('tool');
    newApiMsgs.push({
      id: toolMsgId,
      role: 'tool',
      segment: 'tool',
      label: toolCallLabel || 'Tool output',
      content: toolOutputText,
      totalTokens: tTokens,
      extraNote: toolExtraNote || '',
      delivery: 'new',
      turnNum: state.requestCount + 1,
    });
    newInputTokens += tTokens;
    freshIds.push(toolMsgId);
  }

  // Record this stateless POST /v1/chat/completions request!
  const requestInputTokens = priorTokens + newInputTokens;
  state.requestCount += 1;
  state.cumulativeSentTokens += requestInputTokens;
  state.lastRequestInputTokens = requestInputTokens;
  state.lastRequestResentTokens = priorTokens;
  state.lastRequestResentCount = priorCount;
  state.lastRequestNewTokens = newInputTokens;

  // Assistant reply enters conversation history (will be resent on the NEXT call)
  const aTokens = assistantTokens ?? Math.max(1, countTokens(assistantText));
  const asstMsgId = nextId('asst');
  newApiMsgs.push({
    id: asstMsgId,
    role: 'assistant',
    segment: 'assistant',
    label: mistake ? 'Assistant reply (hallucinated)' : 'Assistant reply',
    content: assistantText,
    totalTokens: aTokens,
    extraNote: '',
    delivery: 'reply',
    mistake,
    mistakeReason,
    turnNum: state.requestCount,
  });
  freshIds.push(asstMsgId);

  state.apiMessages.push(...newApiMsgs);
  state.latestMessageIds = new Set(freshIds);

  // Append chat bubbles on the left
  state.chatEvents.push({
    id: nextId('chat-u'),
    kind: 'message',
    role: 'user',
    text: userDisplayText || userText,
    attachment: userAttachment || '',
    tokens: uTokens,
    compacted: false,
  });

  if (toolCallLabel) {
    state.chatEvents.push({
      id: nextId('chat-tool'),
      kind: 'tool-event',
      label: toolCallLabel,
      tokens: toolOutputTokens,
      compacted: false,
    });
  }

  state.chatEvents.push({
    id: nextId('chat-a'),
    kind: 'message',
    role: 'assistant',
    text: assistantText,
    tokens: aTokens,
    mistake,
    mistakeReason,
    compacted: false,
  });

  if (scriptedStep != null) {
    state.scriptedStep = Math.max(state.scriptedStep, scriptedStep);
  }

  const totalAfter = totalContextTokens();
  const zone = zoneOf(totalAfter, state.winTokens);

  if (calloutHtml) {
    const tone = zone === 'over' || zone === 'red' ? 'bad' : zone === 'dumb' ? 'warn' : 'neutral';
    state.callout = { tone, html: calloutHtml };
  } else {
    state.callout = buildDynamicCallout(uTokens, requestInputTokens, priorTokens, totalAfter, zone);
  }

  pulseRequestBadge();
  render({ scrollChat: true, scrollPayload: true, animateNew: true });
}

function buildDynamicCallout(userTok, reqInputTok, resentTok, totalAfter, zone) {
  const pct = Math.round((totalAfter / state.winTokens) * 100);
  if (zone === 'over') {
    return {
      tone: 'bad',
      html: `<b>Over the ${fmtWindowLabel(state.winTokens)} window (${pct}%)!</b> The API must compact or drop older messages.`,
    };
  }
  if (zone === 'red') {
    return {
      tone: 'bad',
      html: `<b>Red Zone (${pct}%):</b> Request #${state.requestCount} resent ${fmtNum(resentTok)} prior tokens — recall drops and mistakes compound.`,
    };
  }
  if (zone === 'dumb') {
    return {
      tone: 'warn',
      html: `<b>Dumb Zone (${pct}%):</b> Past 40% fill — Request #${state.requestCount} sent ${fmtNum(reqInputTok)} tokens total.`,
    };
  }
  return {
    tone: 'neutral',
    html: `Sent <b>${fmtNum(reqInputTok)} tokens</b> (${fmtNum(resentTok)} resent + ${fmtNum(userTok)} new) in Request #${state.requestCount}.`,
  };
}

function runScriptedStep(stepNumber) {
  const turn = SCRIPTED_TURNS.find((t) => t.step === stepNumber);
  if (!turn) return;
  addTurn({
    userText: turn.userFullText || turn.userText,
    userDisplayText: turn.userText,
    userAttachment: turn.userAttachment || '',
    userTokens: turn.userTokens,
    userExtraNote: turn.userExtraNote || '',
    toolCallLabel: turn.toolCallLabel || '',
    toolOutputText: turn.toolOutputText || '',
    toolOutputTokens: turn.toolOutputTokens || 0,
    toolExtraNote: turn.toolExtraNote || '',
    assistantText: turn.assistantText,
    assistantTokens: turn.assistantTokens,
    mistake: !!turn.mistake,
    mistakeReason: turn.mistakeReason || '',
    calloutHtml: turn.callout,
    scriptedStep: turn.step,
  });
}

function stepForward() {
  const next = state.scriptedStep + 1;
  if (next <= SCRIPTED_TURNS.length) {
    runScriptedStep(next);
  } else if (isEmbedded) {
    notifyParentDeck('next');
  }
}

function stepBack() {
  if (undoStack.length === 0) {
    if (isEmbedded) notifyParentDeck('prev');
    return;
  }
  state = undoStack.pop();
  render({ scrollChat: true, scrollPayload: false, animateNew: false });
}

function sendCustomMessage(rawText) {
  const text = rawText.trim();
  if (!text) return;

  const uTokens = Math.max(1, countTokens(text));
  const usedAfterUser = totalContextTokens() + uTokens;
  const pctAfterUser = usedAfterUser / state.winTokens;
  const hasMistake = state.apiMessages.some((m) => m.mistake);
  const reply = buildCustomReply(text, pctAfterUser, hasMistake);

  addTurn({
    userText: text,
    userDisplayText: text,
    userTokens: uTokens,
    assistantText: reply.text,
    assistantTokens: Math.max(1, countTokens(reply.text)),
    mistake: !!reply.mistake,
    mistakeReason: reply.mistakeReason || '',
  });
}

function injectRepoDump() {
  addTurn({
    userText: REPO_DUMP_PRESET.userFullText,
    userDisplayText: REPO_DUMP_PRESET.userText,
    userAttachment: '4 service files + 2,400 log lines (+28,000 tok)',
    userTokens: REPO_DUMP_PRESET.userTokens,
    userExtraNote: REPO_DUMP_PRESET.userExtraNote,
    assistantText: REPO_DUMP_PRESET.assistantText,
    assistantTokens: REPO_DUMP_PRESET.assistantTokens,
  });
}

function compactContext() {
  flashButton('btnCompact');
  const dynamicTokens = state.apiMessages.reduce((s, m) => s + m.totalTokens, 0);
  const summaryTokens = 380;

  if (state.apiMessages.length === 0 || dynamicTokens <= summaryTokens) {
    state.callout = {
      tone: 'neutral',
      html: `Nothing worth compacting yet — chat history is smaller than a <b>${summaryTokens}-token</b> summary.`,
    };
    render({ scrollChat: false, scrollPayload: false, animateNew: false });
    return;
  }

  pushUndo();

  const turnsCollapsed = state.apiMessages.length;
  // Dim previous chat bubbles in the left pane and add a divider
  for (const ev of state.chatEvents) {
    ev.compacted = true;
  }
  state.chatEvents.push({
    id: nextId('div'),
    kind: 'divider',
    text: `Compacted ${fmtNum(dynamicTokens)} tok (${turnsCollapsed} API blocks) → ${summaryTokens}-token summary · fine details dropped`,
  });

  const summaryId = nextId('sum');
  state.apiMessages = [
    {
      id: summaryId,
      role: 'assistant',
      segment: 'summary',
      label: 'Compacted summary (lossy)',
      content:
        'Summary of earlier chat: Building FastAPI /login with JWT (python-jose). Earlier auth.py snippet, full pytest traceback, and failed debug turns were collapsed into this summary. Exact line numbers & edge cases were dropped.',
      totalTokens: summaryTokens,
      extraNote: 'lossy summary replacing full conversation history',
      delivery: 'summary',
      mistake: false,
      turnNum: state.requestCount,
    },
  ];
  state.compacted = true;
  state.latestMessageIds = new Set([summaryId]);
  state.callout = {
    tone: 'good',
    html: `<b>Compacted ${fmtNum(dynamicTokens)} → ${summaryTokens} tokens!</b> Back in the Smart Zone — but exact line numbers, traceback lines, and edge cases were lost.`,
  };

  render({ scrollChat: true, scrollPayload: true, animateNew: true });
}

function freshChat() {
  flashButton('btnFresh');
  if (state.apiMessages.length === 0 && state.chatEvents.length === 0 && state.requestCount === 0) {
    state.callout = {
      tone: 'good',
      html: `Already a fresh chat — only the <b>${fmtNum(totalContextTokens())} fixed overhead tokens</b> are loaded.`,
    };
    render({ scrollChat: false, scrollPayload: false, animateNew: false });
    return;
  }

  pushUndo();
  const prevWin = state.winTokens;
  const prevView = state.viewMode;
  state = createInitialState();
  state.winTokens = prevWin;
  state.viewMode = prevView;
  state.callout = {
    tone: 'good',
    html: `<b>Fresh chat started!</b> Old mistakes and bloated tool outputs are gone — only ${fmtNum(totalContextTokens())} fixed tokens remain.`,
  };

  render({ scrollChat: true, scrollPayload: false, animateNew: false });
}

function setWindow(tokens) {
  state.winTokens = tokens;
  const used = totalContextTokens();
  const pct = Math.round((used / tokens) * 100);
  const zone = zoneOf(used, tokens);
  const tone = zone === 'red' || zone === 'over' ? 'bad' : zone === 'dumb' ? 'warn' : 'neutral';
  state.callout = {
    tone,
    html: `Window switched to <b>${fmtWindowLabel(tokens)}</b> — your ${fmtNum(used)} tokens now fill <b>${pct}%</b> (${ZONE_LABELS[zone]}).`,
  };
  render({ scrollChat: false, scrollPayload: false, animateNew: false });
}

function fmtWindowLabel(tokens) {
  return WINDOWS.find((w) => w.tokens === tokens)?.label || fmtShort(tokens);
}

/* ───────── UI Helpers ───────── */

function flashButton(id) {
  const btn = $(id);
  if (!btn) return;
  btn.classList.add('flash');
  setTimeout(() => btn.classList.remove('flash'), 380);
}

function pulseRequestBadge() {
  const badge = $('reqBadge');
  badge.classList.add('pulse');
  clearTimeout(pulseTimer);
  pulseTimer = setTimeout(() => badge.classList.remove('pulse'), 550);
}

/* ───────── Build Static Controls ───────── */

const segBarEls = {};
const segLegendEls = {};

function initStaticDOM() {
  // Window size buttons
  const winWrap = $('windowToggle');
  for (const w of WINDOWS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = w.label;
    btn.dataset.tokens = String(w.tokens);
    btn.addEventListener('click', (e) => {
      if (e.detail > 0) btn.blur();
      setWindow(w.tokens);
    });
    winWrap.append(btn);
  }

  // Context bar segments + legend
  const bar = $('contextBar');
  const legend = $('segLegend');
  for (const seg of SEGMENTS) {
    const d = document.createElement('div');
    d.className = `bar-seg ${seg.id}`;
    d.style.setProperty('--c', seg.color);
    d.style.clipPath = 'inset(0 100% 0 0)';
    bar.append(d);
    segBarEls[seg.id] = d;

    const li = document.createElement('li');
    li.className = seg.id;
    li.style.setProperty('--c', seg.color);
    li.innerHTML = '<i></i><span></span><b>0</b>';
    li.querySelector('span').textContent = seg.label;
    legend.append(li);
    segLegendEls[seg.id] = li;
  }

  // Preset quick-turn chips
  const chips = $('presetChips');
  for (const turn of SCRIPTED_TURNS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-btn';
    btn.dataset.step = String(turn.step);
    btn.textContent = turn.chipLabel;
    btn.addEventListener('click', (e) => {
      if (e.detail > 0) btn.blur();
      runScriptedStep(turn.step);
    });
    chips.append(btn);
  }
}

/* ───────── Render Functions ───────── */

function render(opts = {}) {
  const used = totalContextTokens();
  const win = state.winTokens;
  const pct = Math.round((used / win) * 100);
  const zone = zoneOf(used, win);

  document.body.dataset.zone = zone;

  renderTopbar();
  renderMeter(used, win, pct, zone);
  renderChat(pct, zone, !!opts.scrollChat);
  renderPayload(!!opts.scrollPayload, !!opts.animateNew);
}

function renderTopbar() {
  $('stepReadout').innerHTML = `<b>Step ${state.scriptedStep}</b><span> / ${SCRIPTED_TURNS.length}</span>`;
  $('btnPrev').disabled = undoStack.length === 0;
  $('btnNext').disabled = state.scriptedStep >= SCRIPTED_TURNS.length;

  // Highlight next preset chip
  const nextStep = state.scriptedStep + 1;
  for (const btn of $('presetChips').children) {
    const s = Number(btn.dataset.step);
    btn.classList.toggle('next-up', s === nextStep);
    btn.classList.toggle('done', s <= state.scriptedStep);
  }
}

function renderMeter(used, win, pct, zone) {
  const segs = segmentTotals();
  const denom = used > win ? used : win;

  let cursorPct = 0;
  for (const seg of SEGMENTS) {
    const val = segs[seg.id] || 0;
    const widthPct = (val / denom) * 100;
    const startPct = cursorPct;
    const endPct = Math.min(100, cursorPct + widthPct);
    const rightInset = Math.max(0, 100 - endPct);
    segBarEls[seg.id].style.clipPath =
      widthPct > 0.05
        ? `inset(0 ${rightInset.toFixed(3)}% 0 ${startPct.toFixed(3)}%)`
        : `inset(0 ${(100 - startPct).toFixed(3)}% 0 ${startPct.toFixed(3)}%)`;
    cursorPct = endPct;

    const li = segLegendEls[seg.id];
    li.querySelector('b').textContent = val > 0 ? fmtNum(val) : '0';
    li.classList.toggle('zero', val === 0);
  }

  $('usedTokens').textContent = fmtNum(used);
  $('ofWindow').textContent = `/ ${fmtWindowLabel(win)} tokens`;
  $('usedPct').textContent = `${pct}%`;
  $('zoneLabel').textContent = ZONE_LABELS[zone];
  $('overBadge').hidden = zone !== 'over';

  const bar = $('contextBar');
  bar.setAttribute('aria-valuenow', String(Math.min(pct, 100)));
  bar.setAttribute('aria-valuetext', `${fmtNum(used)} of ${fmtWindowLabel(win)} tokens (${pct}%, ${ZONE_LABELS[zone]})`);

  $('meterSub').textContent =
    state.requestCount === 0
      ? 'loaded before you type "hi"'
      : `after ${state.requestCount} API call${state.requestCount === 1 ? '' : 's'}`;

  for (const btn of $('windowToggle').children) {
    btn.setAttribute('aria-pressed', String(Number(btn.dataset.tokens) === win));
  }

  const callout = $('calloutStrip');
  callout.innerHTML = state.callout.html;
  callout.className = 'callout-strip' + (state.callout.tone !== 'neutral' ? ` tone-${state.callout.tone}` : '');

  $('mobileJumpLabel').textContent = `API · Req #${state.requestCount}`;
}

const ICON_TERM =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 17 10 11 4 5"/><line x1="12" x2="20" y1="19" y2="19"/></svg>';
const ICON_CLIP =
  '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>';
const ICON_WARN =
  '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>';
const ICON_SEND_EMPTY =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8"/><path d="M8 13h5"/></svg>';

function renderChat(pct, zone, shouldScroll) {
  const statusEl = $('chatStatus');
  statusEl.textContent =
    state.requestCount === 0
      ? 'Turn 0 · Ready'
      : `Turn ${state.requestCount} · ${pct}% ${ZONE_LABELS[zone]}`;
  statusEl.classList.toggle('live', state.requestCount > 0);

  const thread = $('chatThread');
  thread.innerHTML = '';

  if (state.chatEvents.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'chat-empty';
    empty.innerHTML = `
      <div class="empty-icon">${ICON_SEND_EMPTY}</div>
      <h3>Say <span>"hi"</span> and inspect the live request</h3>
      <p>Type a message below, choose a scripted turn, or press <kbd>→</kbd> / <kbd>Space</kbd> to step forward.</p>
      <button type="button" class="empty-cta" id="btnSayHi">
        <span>Send "hi"</span>
        <span class="empty-cta-meta">1 token</span>
      </button>
    `;
    empty.querySelector('#btnSayHi').addEventListener('click', (e) => {
      if (e.detail > 0) e.currentTarget.blur();
      runScriptedStep(1);
    });
    thread.append(empty);
    return;
  }

  for (const ev of state.chatEvents) {
    if (ev.kind === 'divider') {
      const div = document.createElement('div');
      div.className = 'compact-divider';
      div.textContent = ev.text;
      thread.append(div);
      continue;
    }

    if (ev.kind === 'tool-event') {
      const row = document.createElement('div');
      row.className = `chat-msg assistant${ev.compacted ? ' compacted' : ''}`;
      const chip = document.createElement('div');
      chip.className = 'tool-event-chip';
      chip.innerHTML = ICON_TERM;
      const span = document.createElement('span');
      span.textContent = `${ev.label} → +${fmtNum(ev.tokens)} tok`;
      chip.append(span);
      row.append(chip);
      thread.append(row);
      continue;
    }

    const row = document.createElement('article');
    row.className = `chat-msg ${ev.role}${ev.compacted ? ' compacted' : ''}${ev.mistake ? ' mistake' : ''}`;

    const meta = document.createElement('div');
    meta.className = 'chat-msg-meta';
    const who = document.createElement('span');
    who.textContent = ev.role === 'user' ? 'You' : 'Assistant';
    const tokTag = document.createElement('span');
    tokTag.className = 'tok-tag';
    tokTag.textContent = `${fmtNum(ev.tokens)} tok`;
    meta.append(who, tokTag);
    row.append(meta);

    const bubble = document.createElement('div');
    bubble.className = 'bubble';
    renderFormattedText(bubble, ev.text);

    if (ev.attachment) {
      const att = document.createElement('div');
      att.className = 'bubble-attachment';
      att.innerHTML = ICON_CLIP;
      const attText = document.createElement('span');
      attText.textContent = ev.attachment;
      att.append(attText);
      bubble.append(att);
    }

    row.append(bubble);

    if (ev.mistake && ev.mistakeReason) {
      const flag = document.createElement('div');
      flag.className = 'mistake-flag';
      flag.innerHTML = ICON_WARN;
      const flagText = document.createElement('span');
      flagText.textContent = ev.mistakeReason;
      flag.append(flagText);
      row.append(flag);
    }

    thread.append(row);
  }

  if (shouldScroll) {
    thread.scrollTop = thread.scrollHeight;
  }
}

/** Safely render plain text with inline `code` and fenced ```python ... ``` blocks (zero innerHTML injection). */
function renderFormattedText(container, text) {
  const parts = String(text).split(/(```[\s\S]*?```)/g);
  for (const part of parts) {
    if (part.startsWith('```') && part.endsWith('```')) {
      const codeBody = part.replace(/^```[a-z]*\n?/i, '').replace(/\n?```$/, '');
      const pre = document.createElement('pre');
      pre.textContent = codeBody;
      container.append(pre);
      continue;
    }
    // Split inline backticks
    const spans = part.split(/(`[^`]+`)/g);
    for (const s of spans) {
      if (!s) continue;
      if (s.startsWith('`') && s.endsWith('`')) {
        const code = document.createElement('code');
        code.textContent = s.slice(1, -1);
        container.append(code);
      } else {
        container.append(document.createTextNode(s));
      }
    }
  }
}

/* ───────── Right Panel: Live POST /v1/chat/completions + Token Pills ───────── */

const ROLE_COLORS = {
  system: 'var(--c-system)',
  tools: 'var(--c-tools)',
  summary: 'var(--c-summary)',
  user: 'var(--c-user)',
  assistant: 'var(--c-assistant)',
  tool: 'var(--c-tool)',
  mistake: 'var(--c-mistake)',
};

function renderPayload(shouldScroll, animateNew) {
  const msgs = allActiveApiMessages();
  const reqBadge = $('reqBadge');
  if (state.requestCount === 0) {
    reqBadge.textContent = 'Idle · 0 calls';
    reqBadge.classList.remove('active');
  } else {
    reqBadge.textContent = `Request #${state.requestCount} · ${fmtNum(state.lastRequestInputTokens)} tok sent`;
    reqBadge.classList.add('active');
  }

  // Statelessness banner
  const banner = $('statelessBanner');
  if (state.requestCount === 0) {
    banner.innerHTML = `Ready — send <b>"hi"</b> to watch all <code>${msgs.length}</code> messages fire in <code>POST /v1/chat/completions</code>.`;
  } else if (state.compacted && state.apiMessages.length === 1 && state.apiMessages[0].delivery === 'summary') {
    banner.innerHTML = `Compacted · Next API call will send <code>${msgs.length}</code> blocks (<code>${fmtNum(totalContextTokens())}</code> tok) instead of full raw history.`;
  } else {
    banner.innerHTML =
      `Stateless API · Request #${state.requestCount} sent ` +
      `<span class="hl-resent">${state.lastRequestResentCount} resent blocks (${fmtNum(state.lastRequestResentTokens)} tok)</span>` +
      ` + <span class="hl-new">${fmtNum(state.lastRequestNewTokens)} new tok</span>`;
  }

  $('cumulativeStat').innerHTML = `Total sent across ${state.requestCount} call${state.requestCount === 1 ? '' : 's'}: <b>${fmtNum(state.cumulativeSentTokens)}</b> tok`;

  $('tabMessages').setAttribute('aria-pressed', String(state.viewMode === 'messages'));
  $('tabJson').setAttribute('aria-pressed', String(state.viewMode === 'json'));

  const listEl = $('messagesList');
  const jsonEl = $('rawJson');

  if (state.viewMode === 'json') {
    listEl.hidden = true;
    jsonEl.hidden = false;
    jsonEl.innerHTML = renderHighlightedJson(msgs);
  } else {
    listEl.hidden = false;
    jsonEl.hidden = true;
    renderMessageCards(listEl, msgs, animateNew);
  }

  if (shouldScroll) {
    const body = $('payloadBody');
    body.scrollTop = body.scrollHeight;
  }
}

function renderMessageCards(container, msgs, animateNew) {
  container.innerHTML = '';

  for (const m of msgs) {
    const isFresh = animateNew && state.latestMessageIds.has(m.id);
    const roleColor = m.mistake
      ? ROLE_COLORS.mistake
      : m.segment === 'summary'
      ? ROLE_COLORS.summary
      : ROLE_COLORS[m.role] || ROLE_COLORS.system;

    const card = document.createElement('div');
    card.className = 'api-msg-card';
    card.style.setProperty('--role-c', roleColor);

    if (m.mistake) card.classList.add('is-mistake');
    else if (m.delivery === 'new') card.classList.add('is-new');
    else if (m.delivery === 'resent') card.classList.add('is-resent');

    // Header row
    const head = document.createElement('div');
    head.className = 'api-msg-head';

    const left = document.createElement('div');
    left.className = 'api-msg-left';

    const roleKey = m.mistake ? 'mistake' : m.segment === 'summary' ? 'summary' : m.role;
    const roleChip = document.createElement('span');
    roleChip.className = 'role-chip';
    roleChip.dataset.role = roleKey;
    roleChip.textContent = m.segment === 'summary' ? 'summary' : m.role;
    left.append(roleChip);

    const status = document.createElement('span');
    if (m.fixed) {
      status.className = 'status-tag fixed';
      status.textContent = state.requestCount > 0 ? 'FIXED · RESENT' : 'PRELOADED';
    } else if (m.mistake) {
      status.className = 'status-tag mistake';
      status.textContent = m.delivery === 'resent' ? 'MISTAKE · RESENT' : 'MISTAKE IN CONTEXT';
    } else if (m.delivery === 'summary') {
      status.className = 'status-tag summary';
      status.textContent = 'COMPACTED';
    } else if (m.delivery === 'resent') {
      status.className = 'status-tag resent';
      status.textContent = 'RESENT';
    } else if (m.delivery === 'new') {
      status.className = 'status-tag new';
      status.textContent = 'NEW';
    } else {
      status.className = 'status-tag reply';
      status.textContent = 'REPLY · NEXT REQ';
    }
    left.append(status);

    if (m.label) {
      const lbl = document.createElement('span');
      lbl.className = 'api-msg-label';
      lbl.textContent = m.label;
      left.append(lbl);
    }

    const tokCount = document.createElement('span');
    tokCount.className = 'api-tok-count';
    tokCount.textContent = `${fmtNum(m.totalTokens)} tok`;

    head.append(left, tokCount);
    card.append(head);

    // Token pills stream
    const stream = document.createElement('div');
    stream.className = 'token-stream';

    const isExpanded = state.expandedIds.has(m.id);
    const previewCap = m.fixed ? (isExpanded ? 64 : 14) : isExpanded ? 96 : 26;
    const allPreviewTokens = tokenize(m.content, 110);
    const visibleTokens = allPreviewTokens.slice(0, previewCap);
    const remainingCount = Math.max(0, m.totalTokens - visibleTokens.length);

    visibleTokens.forEach((tok, idx) => {
      const pill = document.createElement('span');
      pill.className = `tok-pill c${tok.colorIdx}`;
      pill.title = `Token "${tok.text.replace(/\n/g, '\\n')}" · toy ID ${tok.id}`;

      if (isFresh && !reducedMotion() && idx < 28) {
        pill.classList.add('stream-in');
        pill.style.animationDelay = `${idx * 18}ms`;
      }

      const txt = document.createElement('span');
      txt.textContent = tok.display;
      const tid = document.createElement('span');
      tid.className = 'tid';
      tid.textContent = String(tok.id);
      pill.append(txt, tid);
      stream.append(pill);
    });

    if (remainingCount > 0 || (isExpanded && allPreviewTokens.length > (m.fixed ? 14 : 26))) {
      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'tok-more-btn';
      if (isExpanded) {
        moreBtn.textContent =
          remainingCount > 0
            ? `+ ${fmtNum(remainingCount)} more tok (${m.extraNote || 'truncated preview'}) · collapse`
            : 'Collapse tokens';
      } else {
        moreBtn.textContent = `+ ${fmtNum(remainingCount)} more tok${m.extraNote ? ` · ${m.extraNote}` : ''}`;
      }
      moreBtn.addEventListener('click', (e) => {
        if (e.detail > 0) moreBtn.blur();
        if (state.expandedIds.has(m.id)) state.expandedIds.delete(m.id);
        else state.expandedIds.add(m.id);
        render({ scrollChat: false, scrollPayload: false, animateNew: false });
      });
      stream.append(moreBtn);
    }

    card.append(stream);
    container.append(card);
  }
}

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderHighlightedJson(msgs) {
  const payload = {
    model: 'chat-model',
    max_context_tokens: state.winTokens,
    tools: ['read_file', 'search_code', 'run_pytest', 'edit_file'],
    messages: msgs
      .filter((m) => m.role !== 'tools')
      .map((m) => {
        const snippet = m.content.length > 150 ? m.content.slice(0, 150) + '…' : m.content;
        return {
          role: m.segment === 'summary' ? 'assistant (summary)' : m.role,
          _status: m.fixed ? 'fixed (resent every call)' : m.delivery,
          _tokens: m.totalTokens,
          content: snippet,
        };
      }),
  };

  const raw = JSON.stringify(payload, null, 2);
  return escapeHtml(raw).replace(
    /(&quot;(?:\\.|(?!&quot;).)*?&quot;)(\s*:)?|\b(\d+)\b/g,
    (match, str, colon, num) => {
      if (colon) return `<span class="jk">${str}</span>${colon}`;
      if (str) return `<span class="js">${str}</span>`;
      if (num) return `<span class="jn">${num}</span>`;
      return match;
    }
  );
}

/* ───────── Event Wiring & Clicker Keyboard Shortcuts ───────── */

function isTypingTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || el.isContentEditable;
}

function bindEvents() {
  $('btnPrev').addEventListener('click', (e) => {
    if (e.detail > 0) e.currentTarget.blur();
    stepBack();
  });
  $('btnNext').addEventListener('click', (e) => {
    if (e.detail > 0) e.currentTarget.blur();
    stepForward();
  });
  $('btnCompact').addEventListener('click', (e) => {
    if (e.detail > 0) e.currentTarget.blur();
    compactContext();
  });
  $('btnFresh').addEventListener('click', (e) => {
    if (e.detail > 0) e.currentTarget.blur();
    freshChat();
  });
  $('btnDump').addEventListener('click', (e) => {
    if (e.detail > 0) e.currentTarget.blur();
    injectRepoDump();
  });

  $('tabMessages').addEventListener('click', (e) => {
    if (e.detail > 0) e.currentTarget.blur();
    state.viewMode = 'messages';
    render({ scrollChat: false, scrollPayload: false, animateNew: false });
  });
  $('tabJson').addEventListener('click', (e) => {
    if (e.detail > 0) e.currentTarget.blur();
    state.viewMode = 'json';
    render({ scrollChat: false, scrollPayload: false, animateNew: false });
  });

  $('btnJumpApi').addEventListener('click', () => {
    $('payloadCard').scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
  });

  $('composerForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = $('chatInput');
    const val = input.value;
    if (!val.trim()) return;
    input.value = '';
    sendCustomMessage(val);
  });

  window.addEventListener('keydown', (e) => {
    if (e.isComposing || e.metaKey || e.ctrlKey || e.altKey) return;

    const typing = isTypingTarget(document.activeElement);

    if (e.key === 'Escape') {
      if (typing) {
        e.preventDefault();
        document.activeElement.blur();
        return;
      }
      document.activeElement?.blur?.();
      if (isEmbedded) {
        e.preventDefault();
        notifyParentDeck('next');
      }
      return;
    }

    if (typing) return;

    // Shift + Left/Right lets presenter immediately jump slides when embedded
    if (e.shiftKey && isEmbedded) {
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        notifyParentDeck('next');
        return;
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        notifyParentDeck('prev');
        return;
      }
    }

    if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') {
      e.preventDefault();
      stepForward();
    } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
      e.preventDefault();
      stepBack();
    } else if (e.key === 'c' || e.key === 'C') {
      e.preventDefault();
      compactContext();
    } else if (e.key === 'r' || e.key === 'R') {
      e.preventDefault();
      freshChat();
    } else if (e.key === 'w' || e.key === 'W') {
      e.preventDefault();
      const idx = WINDOWS.findIndex((w) => w.tokens === state.winTokens);
      setWindow(WINDOWS[(idx + 1) % WINDOWS.length].tokens);
    } else if (e.key === 'j' || e.key === 'J') {
      e.preventDefault();
      state.viewMode = state.viewMode === 'messages' ? 'json' : 'messages';
      render({ scrollChat: false, scrollPayload: false, animateNew: false });
    }
  });
}

/* ───────── Boot ───────── */

initStaticDOM();
bindEvents();
render({ scrollChat: false, scrollPayload: false, animateNew: false });
