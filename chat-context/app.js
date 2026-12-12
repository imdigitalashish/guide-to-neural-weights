(() => {
  if (window.self !== window.top) document.body.classList.add('is-embedded');

  const canvas = document.getElementById('tub-canvas');
  const stage = document.getElementById('tub-stage');
  const ctx = canvas.getContext('2d');
  const fillBadge = document.getElementById('fill-badge');
  const tokCountEl = document.getElementById('tok-count');
  const overflowBanner = document.getElementById('overflow-banner');
  const chatFeed = document.getElementById('chat-feed');
  const emptyState = document.getElementById('empty-state');
  const chatForm = document.getElementById('chat-form');
  const chatInput = document.getElementById('chat-input');
  const btnSound = document.getElementById('btn-sound');
  const btnCompact = document.getElementById('btn-compact');
  const btnReset = document.getElementById('btn-reset');
  const quickChips = document.getElementById('quick-chips');

  // Synthesized tactile Web Audio engine (zero external files, offline-ready)
  let audioCtx = null;
  let soundOn = true;
  let lastClackMs = 0;
  let warned60 = false;

  function ensureAudio() {
    if (!soundOn) return null;
    try {
      if (!audioCtx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        audioCtx = new AC();
      }
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return audioCtx;
    } catch { return null; }
  }

  function playSend() {
    const ac = ensureAudio();
    if (!ac) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(760, t + 0.055);
    g.gain.setValueAtTime(0.06, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.07);
    osc.connect(g).connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.075);
  }

  function playLand(block, fillPct) {
    const now = performance.now();
    if (now - lastClackMs < 52) return;
    lastClackMs = now;
    const ac = ensureAudio();
    if (!ac) return;
    const t = ac.currentTime;
    // Pitch subtly rises as the tub fills (like pouring into a glass vessel)
    const baseHz = block.role === 'summary' ? 660
      : block.role === 'file' ? 280
      : block.role === 'ai' ? 370
      : 430;
    const fillBoost = 1 + (Math.min(100, fillPct) / 100) * 0.55;
    const sizeJitter = 0.92 + Math.random() * 0.16;
    const freq = Math.min(1100, baseHz * fillBoost * sizeJitter);

    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = block.role === 'summary' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.62, t + 0.065);
    g.gain.setValueAtTime(0.07, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.075);
    osc.connect(g).connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.08);
  }

  function playCompact() {
    const ac = ensureAudio();
    if (!ac) return;
    const t = ac.currentTime;
    // Soft erase whoosh (filtered noise)
    const dur = 0.28;
    const buf = ac.createBuffer(1, Math.floor(ac.sampleRate * dur), ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
    const noise = ac.createBufferSource();
    noise.buffer = buf;
    const filt = ac.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(1400, t);
    filt.frequency.exponentialRampToValueAtTime(340, t + dur);
    const ng = ac.createGain();
    ng.gain.setValueAtTime(0.08, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + dur);
    noise.connect(filt).connect(ng).connect(ac.destination);
    noise.start(t);
    noise.stop(t + dur);

    // Bright 2-note summary chime
    [587.33, 880].forEach((hz, idx) => {
      const st = t + 0.24 + idx * 0.09;
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(hz, st);
      g.gain.setValueAtTime(0.075, st);
      g.gain.exponentialRampToValueAtTime(0.0008, st + 0.24);
      osc.connect(g).connect(ac.destination);
      osc.start(st);
      osc.stop(st + 0.25);
    });
  }

  function playReset() {
    const ac = ensureAudio();
    if (!ac) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(360, t);
    osc.frequency.exponentialRampToValueAtTime(140, t + 0.16);
    g.gain.setValueAtTime(0.055, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.17);
    osc.connect(g).connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.18);
  }

  function playWarn() {
    const ac = ensureAudio();
    if (!ac) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(175, t);
    osc.frequency.exponentialRampToValueAtTime(125, t + 0.18);
    const lp = ac.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    g.gain.setValueAtTime(0.055, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.2);
    osc.connect(lp).connect(g).connect(ac.destination);
    osc.start(t);
    osc.stop(t + 0.21);
  }

  function syncSoundBtn() {
    if (!btnSound) return;
    btnSound.textContent = soundOn ? '🔊 Sound' : '🔇 Muted';
    btnSound.classList.toggle('muted', !soundOn);
    btnSound.setAttribute('aria-pressed', String(soundOn));
  }
  syncSoundBtn();

  const ROLE_COLORS = {
    user:    { fill: '#1e3a5f', stroke: '#60a5fa', text: '#eaf2ff' },
    ai:      { fill: '#153429', stroke: '#6fcf97', text: '#e7fff1' },
    file:    { fill: '#3b2e13', stroke: '#ffd45c', text: '#fff5d6' },
    summary: { fill: '#113b33', stroke: '#34d399', text: '#d1fae5' }
  };

  // Scripted responses for one-tap chips & keyboard stepping
  const PRESETS = [
    {
      key: 'hi',
      userText: 'hi',
      role: 'user',
      replyText: 'Hey! What would you like to build today?',
      userTokens: ['hi'],
      aiTokens: ['Hey!', 'What', 'would', 'you', 'like', 'to', 'build', 'today?']
    },
    {
      key: 'Build me a snake game',
      userText: 'Build me a snake game',
      role: 'user',
      replyText: 'Sure! Creating canvas grid, snake loop, food spawn, arrow keys, and score counter.',
      userTokens: ['Build', 'me', 'a', 'snake', 'game'],
      aiTokens: ['Sure!', 'canvas', 'grid', 'snake', 'loop', 'food', 'spawn', 'arrow', 'keys', 'score', 'counter']
    },
    {
      key: 'file',
      userText: 'Pasted game.js (420 lines of code)',
      role: 'file',
      replyText: 'Got it — I read game.js. Ready for your changes.',
      userTokens: [
        'game.js', 'const grid', 'init()', 'draw()', 'update()', 'snake[]',
        'food.x', 'food.y', 'dx, dy', 'collision', 'walls', 'speed',
        'keydown', 'score++', 'highScore', 'render()', 'loop()', 'reset()',
        'audio', 'colors', 'timer', 'state', 'pause', 'over'
      ],
      aiTokens: ['Got', 'it', '—', 'read', 'game.js', 'Ready', 'for', 'changes']
    },
    {
      key: 'Fix the score bug',
      userText: 'Fix the score bug',
      role: 'user',
      replyText: 'Found it — score was resetting inside draw(). Moved reset into startGame() and patched loop.',
      userTokens: ['Fix', 'the', 'score', 'bug'],
      aiTokens: ['Found', 'it', 'score', 'reset', 'in', 'draw()', 'moved', 'to', 'startGame()', 'patched', 'loop']
    },
    {
      key: 'Add levels, sound, and leaderboard',
      userText: 'Add levels, sound, and leaderboard',
      role: 'user',
      replyText: 'Added 5 speed levels, WebAudio beeps, localStorage leaderboard, pause menu, and mobile swipe controls.',
      userTokens: ['Add', 'levels', 'sound', 'and', 'leaderboard'],
      aiTokens: [
        '5 levels', 'speed++', 'WebAudio', 'beeps', 'localStorage',
        'leaderboard', 'pause', 'menu', 'mobile', 'swipe', 'controls', 'UI'
      ]
    }
  ];

  // Physics state
  let W = 800, H = 640, dpr = 1;
  let tub = { x: 90, y: 84, w: 620, h: 520 };
  let blocks = [];
  let spawnQueue = [];
  let spawnTimer = 0;
  let stepIndex = 0;
  let totalDropped = 0;
  let overflowCount = 0;
  let compactFlash = 0;

  function resize() {
    const rect = stage.getBoundingClientRect();
    W = Math.max(260, Math.floor(rect.width));
    H = Math.max(260, Math.floor(rect.height));
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.floor(W * dpr);
    canvas.height = Math.floor(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const padX = Math.max(26, Math.min(72, W * 0.08));
    const topPad = Math.max(58, Math.min(82, H * 0.11));
    const botPad = 24;
    tub = {
      x: padX,
      y: topPad,
      w: W - padX * 2,
      h: H - topPad - botPad
    };
    // Keep existing blocks inside updated tub bounds
    for (const b of blocks) {
      b.x = Math.max(tub.x + 8, Math.min(tub.x + tub.w - b.w - 8, b.x));
      b.y = Math.min(tub.y + tub.h - b.h - 6, b.y);
    }
  }

  function tokenizeFreeform(text) {
    const raw = text.trim().split(/\s+/).filter(Boolean);
    const out = [];
    for (const w of raw) {
      if (w.length <= 13) out.push(w);
      else {
        for (let i = 0; i < w.length; i += 10) out.push(w.slice(i, i + 10));
      }
    }
    return out.slice(0, 36);
  }

  function makeReply(text) {
    const low = text.toLowerCase();
    if (/^(hi|hello|hey|yo|namaste)\b/.test(low)) {
      return 'Hello! Ask me anything — notice how both your words and mine fill the window.';
    }
    if (low.includes('why') || low.includes('how')) {
      return 'Every turn stays inside this tub so the model can see the conversation so far.';
    }
    if (low.includes('compact') || low.includes('forget')) {
      return 'Hit Compact to shrink old blocks into a short summary and free up space.';
    }
    return `Got it! Working on "${text.slice(0, 36)}${text.length > 36 ? '…' : ''}" — adding my reply tokens to your context window.`;
  }

  function measureBlock(label) {
    const compact = W < 440;
    const fontSize = compact ? 14 : 18;
    ctx.font = `600 ${fontSize}px ${getComputedStyle(document.body).getPropertyValue('--sans')}`;
    const textW = ctx.measureText(label).width;
    const h = compact ? 34 : 44;
    const w = Math.max(compact ? 48 : 66, Math.min(tub.w * 0.36, Math.ceil(textW + (compact ? 22 : 32))));
    return { w, h, fontSize };
  }

  let pourCursor = 0;

  function enqueueTokens(tokens, role, delayMs = 0) {
    tokens.forEach((label, idx) => {
      spawnQueue.push({
        label,
        role,
        wait: delayMs + idx * 38
      });
    });
  }

  function spawnBlock(label, role) {
    const { w, h, fontSize } = measureBlock(label);
    // Sweep across the full tub opening so tokens pour evenly instead of piling in one narrow column
    const usableW = Math.max(40, tub.w - w - 32);
    const sweep = (0.12 + 0.76 * ((pourCursor * 0.6180339887) % 1));
    pourCursor++;
    const x = tub.x + 16 + sweep * usableW;
    const y = Math.max(6, tub.y - h - 10);
    // Gentle arc from right (chat) with spread velocity across the tub
    const vx = ((tub.x + tub.w * 0.5) - (x + w * 0.5)) * 0.25 + (Math.random() - 0.5) * 210;
    const vy = 70 + Math.random() * 80;
    blocks.push({
      x, y, vx, vy, w, h, fontSize,
      rot: (Math.random() - 0.5) * 0.14,
      vrot: (Math.random() - 0.5) * 1.1,
      label,
      role,
      alpha: 1,
      scale: 1,
      fading: false,
      erasing: false,
      landed: false,
      age: 0
    });
    totalDropped++;
  }

  function estimateFillPercent() {
    if (!blocks.length) return 0;
    const active = blocks.filter(b => !b.fading && !b.erasing);
    if (!active.length) return 0;
    const tubArea = tub.w * tub.h;
    let blockArea = 0;
    for (const b of active) {
      blockArea += (b.w + 6) * (b.h + 6);
    }
    // Packing efficiency ~0.78 for tumbling rectangles in a vessel
    return Math.min(100, Math.round((blockArea / (tubArea * 0.78)) * 100));
  }

  function updateReadouts() {
    const pct = estimateFillPercent();
    const activeCount = blocks.filter(b => !b.fading && !b.erasing).length;
    fillBadge.textContent = `${pct}% full`;
    fillBadge.classList.toggle('warn', pct >= 40 && pct < 60);
    fillBadge.classList.toggle('danger', pct >= 60);
    tokCountEl.textContent = `${activeCount} token${activeCount === 1 ? '' : 's'} in window`;
    overflowBanner.classList.toggle('show', pct >= 95 || overflowCount > 0);
  }

  function appendChatBubble(role, text, tokenCount, isFile = false) {
    if (emptyState) emptyState.style.display = 'none';
    const wrap = document.createElement('div');
    wrap.className = `msg ${role === 'ai' ? 'ai' : 'user'}${isFile ? ' file' : ''}`;
    const meta = tokenCount > 0
      ? `+${tokenCount} token${tokenCount === 1 ? '' : 's'} poured in`
      : 'command';
    wrap.innerHTML = `
      <span class="msg-role">${role === 'ai' ? 'AI' : (isFile ? 'You · File' : 'You')}</span>
      <div class="msg-bubble"></div>
      <span class="msg-meta">${meta}</span>
    `;
    wrap.querySelector('.msg-bubble').textContent = text;
    chatFeed.appendChild(wrap);
    chatFeed.scrollTop = chatFeed.scrollHeight;
  }

  function appendSystemNote(text) {
    if (emptyState) emptyState.style.display = 'none';
    const note = document.createElement('div');
    note.className = 'msg system-note';
    note.textContent = text;
    chatFeed.appendChild(note);
    chatFeed.scrollTop = chatFeed.scrollHeight;
  }

  function triggerMessage(rawKey) {
    const trimmed = rawKey.trim();
    if (!trimmed) return;
    if (/^\/compact\b/i.test(trimmed)) {
      doCompact(true);
      return;
    }
    if (/^\/(clear|reset|new)\b/i.test(trimmed)) {
      doReset();
      return;
    }

    playSend();
    const preset = PRESETS.find(p => p.key === trimmed);
    if (preset) {
      appendChatBubble('user', preset.userText, preset.userTokens.length, preset.role === 'file');
      enqueueTokens(preset.userTokens, preset.role, 0);
      const replyDelay = Math.min(620, Math.max(260, preset.userTokens.length * 28));
      setTimeout(() => {
        appendChatBubble('ai', preset.replyText, preset.aiTokens.length, false);
        enqueueTokens(preset.aiTokens, 'ai', 0);
      }, replyDelay);
      const idx = PRESETS.indexOf(preset);
      stepIndex = Math.max(stepIndex, idx + 1);
      return;
    }

    const uToks = tokenizeFreeform(trimmed);
    const reply = makeReply(trimmed);
    const aToks = tokenizeFreeform(reply);
    appendChatBubble('user', trimmed, uToks.length, false);
    enqueueTokens(uToks, 'user', 0);
    setTimeout(() => {
      appendChatBubble('ai', reply, aToks.length, false);
      enqueueTokens(aToks, 'ai', 0);
    }, Math.min(520, Math.max(220, uToks.length * 32)));
  }

  function doCompact(showCommandBubble = true) {
    const active = blocks.filter(b => !b.fading && !b.erasing);
    if (!active.length && !spawnQueue.length) {
      appendSystemNote('Nothing to compact yet — send a few messages first.');
      return;
    }
    const beforePct = estimateFillPercent();
    spawnQueue = [];
    overflowCount = 0;
    warned60 = false;
    compactFlash = 1;
    playCompact();

    if (showCommandBubble) {
      appendChatBubble('user', '/compact', 0, false);
    }

    // Keep the most recent ~4 blocks untouched; visibly erase all older blocks
    const keepCount = active.length > 6 ? 4 : Math.max(0, Math.floor(active.length * 0.25));
    const eraseCount = Math.max(0, active.length - keepCount);
    const toErase = active.slice(0, eraseCount);
    toErase.forEach((b, idx) => {
      b.erasing = true;
      b.eraseDelay = Math.min(0.22, idx * 0.004);
      b.vy = -(40 + Math.random() * 65);
      b.vx = (Math.random() - 0.5) * 90;
    });

    // Drop 3 crisp summary tokens replacing the erased history
    const summaryTokens = ['summary: goal', 'summary: code', 'summary: next'];
    enqueueTokens(summaryTokens, 'summary', 260);

    setTimeout(() => {
      const afterPct = estimateFillPercent();
      appendSystemNote(
        `Compacted — erased ${eraseCount} old tokens, kept ${keepCount} recent + ${summaryTokens.length} summary (${beforePct}% → ${afterPct}%)`
      );
    }, 420);
    updateReadouts();
  }

  function doReset() {
    playReset();
    spawnQueue = [];
    blocks = [];
    stepIndex = 0;
    totalDropped = 0;
    overflowCount = 0;
    warned60 = false;
    chatFeed.innerHTML = '';
    if (emptyState) {
      emptyState.style.display = '';
      chatFeed.appendChild(emptyState);
    }
    updateReadouts();
  }

  // Wire UI
  if (btnSound) {
    btnSound.addEventListener('click', () => {
      soundOn = !soundOn;
      syncSoundBtn();
      if (soundOn) playSend();
    });
  }
  quickChips.addEventListener('click', e => {
    const btn = e.target.closest('button[data-prompt]');
    if (!btn) return;
    triggerMessage(btn.dataset.prompt);
  });

  chatForm.addEventListener('submit', e => {
    e.preventDefault();
    const val = chatInput.value.trim();
    if (!val) return;
    chatInput.value = '';
    triggerMessage(val);
  });

  btnCompact.addEventListener('click', () => doCompact(true));
  btnReset.addEventListener('click', doReset);

  window.addEventListener('keydown', e => {
    if (document.activeElement === chatInput) {
      if (e.key === 'Escape') chatInput.blur();
      return;
    }
    if (e.key === ' ' || e.key === 'ArrowRight') {
      if (stepIndex < PRESETS.length) {
        e.preventDefault();
        triggerMessage(PRESETS[stepIndex].key);
      } else if (window.self !== window.top && e.key === 'ArrowRight') {
        window.parent.postMessage({ type: 'deck-nav', dir: 'next' }, '*');
      }
    } else if (e.key === 'ArrowLeft' && window.self !== window.top) {
      window.parent.postMessage({ type: 'deck-nav', dir: 'prev' }, '*');
    } else if (e.key === 'c' || e.key === 'C') {
      doCompact(true);
    } else if (e.key === 'm' || e.key === 'M') {
      soundOn = !soundOn;
      syncSoundBtn();
      if (soundOn) playSend();
    } else if (e.key === 'r' || e.key === 'R') {
      doReset();
    } else if (e.key === 'Escape' && window.self !== window.top) {
      window.parent.postMessage({ type: 'deck-nav', dir: 'next' }, '*');
    }
  });

  // Physics loop (60fps, smooth gravity + AABB stacking)
  const GRAVITY = 1280;
  let lastTs = 0;

  function stepPhysics(dt) {
    // Process staggered spawn queue
    if (spawnQueue.length) {
      const next = [];
      for (const item of spawnQueue) {
        item.wait -= dt * 1000;
        if (item.wait <= 0) spawnBlock(item.label, item.role);
        else next.push(item);
      }
      spawnQueue = next;
    }

    const leftWall = tub.x + 8;
    const rightWall = tub.x + tub.w - 8;
    const floor = tub.y + tub.h - 8;

    for (const b of blocks) {
      b.age += dt;
      if (b.erasing) {
        if (b.eraseDelay > 0) { b.eraseDelay -= dt; continue; }
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.scale = Math.max(0.1, (b.scale || 1) - dt * 2.6);
        b.alpha -= dt * 3.1;
        continue;
      }
      if (b.fading) {
        b.alpha -= dt * 1.9;
        b.y += 22 * dt;
        continue;
      }
      b.vy += GRAVITY * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= Math.pow(0.28, dt);
      b.rot += b.vrot * dt;
      b.vrot *= Math.pow(0.08, dt);
      b.rot *= Math.pow(0.05, dt);

      // Walls & floor
      if (b.x < leftWall) {
        b.x = leftWall;
        b.vx = Math.abs(b.vx) * 0.3;
      } else if (b.x + b.w > rightWall) {
        b.x = rightWall - b.w;
        b.vx = -Math.abs(b.vx) * 0.3;
      }
      if (b.y + b.h > floor) {
        b.y = floor - b.h;
        if (!b.landed && b.vy > 110) {
          b.landed = true;
          playLand(b, estimateFillPercent());
        }
        if (Math.abs(b.vy) < 42) b.vy = 0;
        else b.vy = -b.vy * 0.16;
        b.vx *= 0.82;
      }
    }

    // Iterative AABB separation with natural topple/slide so blocks spread evenly across the tub floor
    const active = blocks.filter(b => !b.fading && !b.erasing);
    const pad = 5;
    for (let iter = 0; iter < 6; iter++) {
      for (let i = 0; i < active.length; i++) {
        const a = active[i];
        for (let j = i + 1; j < active.length; j++) {
          const b = active[j];
          const overlapX = Math.min(a.x + a.w + pad, b.x + b.w + pad) - Math.max(a.x, b.x);
          const overlapY = Math.min(a.y + a.h + pad, b.y + b.h + pad) - Math.max(a.y, b.y);
          if (overlapX > 0 && overlapY > 0) {
            if (overlapY <= overlapX) {
              const top = a.y < b.y ? a : b;
              const bot = a.y < b.y ? b : a;
              if (!top.landed && top.vy > 120) {
                top.landed = true;
                playLand(top, estimateFillPercent());
              }
              top.y -= overlapY * 0.86;
              bot.y += overlapY * 0.14;
              if (top.vy > 0) top.vy = bot.vy * 0.25;
              // Topple sideways if off-center so piles level out naturally like marbles/bricks
              const dx = (top.x + top.w * 0.5) - (bot.x + bot.w * 0.5);
              if (Math.abs(dx) > Math.min(top.w, bot.w) * 0.16 && Math.abs(top.vx) < 95) {
                top.vx += (dx >= 0 ? 1 : -1) * 95 * dt;
              }
            } else {
              const push = overlapX * 0.54;
              if (a.x < b.x) {
                a.x -= push;
                b.x += push;
              } else {
                a.x += push;
                b.x -= push;
              }
              const avgVx = (a.vx + b.vx) * 0.35;
              a.vx = avgVx;
              b.vx = avgVx;
            }
            a.x = Math.max(leftWall, Math.min(rightWall - a.w, a.x));
            b.x = Math.max(leftWall, Math.min(rightWall - b.w, b.x));
            if (a.y + a.h > floor) a.y = floor - a.h;
            if (b.y + b.h > floor) b.y = floor - b.h;
          }
        }
      }
    }

    // Only push out oldest blocks when the tub is genuinely >= 95% full
    const pctNow = estimateFillPercent();
    if (pctNow >= 60 && !warned60) {
      warned60 = true;
      playWarn();
    }
    if (pctNow >= 96 && active.length > 24) {
      const oldest = active[0];
      if (oldest && !oldest.fading) {
        oldest.fading = true;
        overflowCount++;
      }
    }
    blocks = blocks.filter(b => b.alpha > 0.02);
    if (compactFlash > 0) compactFlash = Math.max(0, compactFlash - dt * 2.2);
    updateReadouts();
  }

  function roundRectPath(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);
    const pct = estimateFillPercent();

    // Subtle pouring guide arrow from right (Chat) into top of tub
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    ctx.moveTo(W - 8, tub.y - 26);
    ctx.quadraticCurveTo(tub.x + tub.w * 0.78, tub.y - 38, tub.x + tub.w * 0.68, tub.y - 4);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.font = `500 12px ${getComputedStyle(document.body).getPropertyValue('--sans')}`;
    ctx.textAlign = 'right';
    ctx.fillText('tokens pouring from chat ↙', W - 16, tub.y - 34);
    ctx.restore();

    // Tub interior backdrop + subtle zone tints
    const r = 16;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(tub.x, tub.y);
    ctx.lineTo(tub.x, tub.y + tub.h - r);
    ctx.quadraticCurveTo(tub.x, tub.y + tub.h, tub.x + r, tub.y + tub.h);
    ctx.lineTo(tub.x + tub.w - r, tub.y + tub.h);
    ctx.quadraticCurveTo(tub.x + tub.w, tub.y + tub.h, tub.x + tub.w, tub.y + tub.h - r);
    ctx.lineTo(tub.x + tub.w, tub.y);
    ctx.closePath();
    ctx.fillStyle = '#0b0b0f';
    ctx.fill();
    ctx.clip();

    // Subtle zone bands inside the tub (40% amber, 60%+ red)
    const y40 = tub.y + tub.h * 0.60;
    const y60 = tub.y + tub.h * 0.40;
    ctx.fillStyle = 'rgba(255, 111, 97, 0.05)';
    ctx.fillRect(tub.x, tub.y, tub.w, y60 - tub.y);
    ctx.fillStyle = 'rgba(255, 212, 92, 0.04)';
    ctx.fillRect(tub.x, y60, tub.w, y40 - y60);

    // Compact flash glow
    if (compactFlash > 0) {
      ctx.fillStyle = `rgba(111, 207, 151, ${(compactFlash * 0.14).toFixed(3)})`;
      ctx.fillRect(tub.x, tub.y, tub.w, tub.h);
    }

    // Horizontal threshold lines inside the tub
    const drawGuide = (y, label, color) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(tub.x + 10, y);
      ctx.lineTo(tub.x + tub.w - 10, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.font = `600 11.5px ${getComputedStyle(document.body).getPropertyValue('--mono')}`;
      ctx.textAlign = 'right';
      ctx.fillText(label, tub.x + tub.w - 14, y - 6);
      ctx.restore();
    };
    drawGuide(y40, '40% · getting crowded', 'rgba(255, 212, 92, 0.55)');
    drawGuide(y60, '60% · quality drops', 'rgba(255, 111, 97, 0.62)');

    // Empty hint inside tub
    if (!blocks.length && !spawnQueue.length) {
      ctx.fillStyle = 'rgba(161, 161, 170, 0.45)';
      ctx.font = `500 16px ${getComputedStyle(document.body).getPropertyValue('--sans')}`;
      ctx.textAlign = 'center';
      ctx.fillText('Empty context window', tub.x + tub.w / 2, tub.y + tub.h * 0.52);
    }
    ctx.restore();

    // Draw falling, stacked, and dissolving token rectangles
    for (const b of blocks) {
      const pal = b.erasing
        ? { fill: '#35181b', stroke: '#ff6f61', text: '#ffb4ac' }
        : (ROLE_COLORS[b.role] || ROLE_COLORS.user);
      const sc = b.scale || 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, b.alpha));
      ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
      ctx.rotate(b.rot);
      ctx.scale(sc, sc);
      roundRectPath(-b.w / 2, -b.h / 2, b.w, b.h, 8);
      ctx.fillStyle = pal.fill;
      ctx.fill();
      ctx.strokeStyle = pal.stroke;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = pal.text;
      ctx.font = `600 ${b.fontSize}px ${getComputedStyle(document.body).getPropertyValue('--sans')}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.label, 0, 0.5);
      ctx.restore();
    }

    // Open-top U-shaped tub walls (drawn crisp on top so blocks appear cleanly inside glass)
    ctx.save();
    ctx.strokeStyle = pct >= 60
      ? 'rgba(255, 111, 97, 0.7)'
      : pct >= 40
        ? 'rgba(255, 212, 92, 0.65)'
        : 'rgba(255, 255, 255, 0.28)';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(tub.x, tub.y);
    ctx.lineTo(tub.x, tub.y + tub.h - r);
    ctx.quadraticCurveTo(tub.x, tub.y + tub.h, tub.x + r, tub.y + tub.h);
    ctx.lineTo(tub.x + tub.w - r, tub.y + tub.h);
    ctx.quadraticCurveTo(tub.x + tub.w, tub.y + tub.h, tub.x + tub.w, tub.y + tub.h - r);
    ctx.lineTo(tub.x + tub.w, tub.y);
    ctx.stroke();

    // Rim lip ticks
    ctx.beginPath();
    ctx.moveTo(tub.x - 10, tub.y);
    ctx.lineTo(tub.x + 2, tub.y);
    ctx.moveTo(tub.x + tub.w - 2, tub.y);
    ctx.lineTo(tub.x + tub.w + 10, tub.y);
    ctx.stroke();

    ctx.fillStyle = 'rgba(161, 161, 170, 0.55)';
    ctx.font = `600 11px ${getComputedStyle(document.body).getPropertyValue('--mono')}`;
    ctx.textAlign = 'left';
    ctx.fillText('100% LIMIT', tub.x + 12, tub.y + 16);
    ctx.restore();
  }

  function loop(ts) {
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.035, (ts - lastTs) / 1000);
    lastTs = ts;
    stepPhysics(dt);
    draw();
    requestAnimationFrame(loop);
  }

  resize();
  window.addEventListener('resize', resize);
  updateReadouts();
  requestAnimationFrame(loop);
})();
