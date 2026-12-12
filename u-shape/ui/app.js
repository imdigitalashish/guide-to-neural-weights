(() => {
  if (window.self !== window.top) document.body.classList.add('is-embedded');

  const PRESETS = {
    agents: {
      fact: 'CRITICAL RULE: Never process refunds older than 14 days without VP sign-off.',
      lines: [
        'Policy 01: Always greet customers politely and verify their order ID before responding.',
        'Policy 02: Standard domestic shipping takes 3–5 business days across tier-1 cities.',
        'Policy 03: Express delivery upgrades are free for orders above ₹2,500.',
        'Policy 04: Promo codes cannot be stacked with seasonal clearance discounts.',
        'Policy 05: Address changes are permitted until the warehouse prints the dispatch label.',
        'Policy 06: Damaged items require a photo within 48 hours of delivery confirmation.',
        'Policy 07: Gift cards expire 12 months from the date of issue and are non-transferable.',
        'Policy 08: Warranty replacements ship via ground courier once the serial number matches.',
        'Policy 09: Subscription renewals notify the customer 72 hours before billing.',
        'Policy 10: Enterprise accounts with SLA tier-1 route escalations directly to account ops.',
        'Policy 11: International customs duties are paid by the recipient at delivery.',
        'Policy 12: Log every resolved ticket with category tag, order ID, and resolution time.'
      ]
    },
    rag: {
      fact: 'Doc 6 (Production Runbook): Primary checkout database failover port is 47291.',
      lines: [
        'Doc 1 (Staging): Staging analytics proxy runs on port 51020 behind internal VPN.',
        'Doc 2 (File Server): Internal asset file server listens on admin port 52731.',
        'Doc 3 (Metrics): Prometheus scraper scrapes node metrics on port 9100 every 15s.',
        'Doc 4 (Cache): Regional Redis replica cluster serves read traffic on port 6379.',
        'Doc 5 (Search): Document search index exposes gRPC health checks on port 8084.',
        'Doc 7 (Billing): Sandbox invoice webhook worker receives test hooks on port 44120.',
        'Doc 8 (Auth): OAuth token introspection service runs on port 8443 with mTLS.',
        'Doc 9 (Queue): Background email worker pulls jobs from RabbitMQ on port 5672.',
        'Doc 10 (CDN): Edge cache purge API runs on port 8801 with bearer token auth.'
      ]
    },
    wifi: {
      fact: 'The Wi-Fi password at the venue is blue-dorayaki-42.',
      lines: [
        'The Wi-Fi password at the library is silver-idli-15.',
        'The Wi-Fi password at the hostel is purple-dhokla-72.',
        'The Wi-Fi password at the canteen is silver-momo-71.',
        'The Wi-Fi password at the gym is yellow-rasgulla-37.',
        'The Wi-Fi password at the auditorium is brown-vada-46.',
        'The Wi-Fi password at the guest house is pink-jalebi-89.',
        'The Wi-Fi password at the staff room is purple-dhokla-87.',
        'The Wi-Fi password at the admin block is pink-momo-22.',
        'The Wi-Fi password at the sports complex is green-pakora-70.'
      ]
    }
  };

  const PAD_SNIPPETS = [
    'Background context: log rotation archives stdout daily and retains 30 days of cold backups.',
    'Reference note: retry backoff starts at 250ms with exponential jitter capped at 8 seconds.',
    'Supplemental chunk: telemetry spans propagate traceparent headers across all worker queues.',
    'Appendix entry: batch ingestion validates schema version before committing rows to storage.'
  ];

  const shell = document.getElementById('shell');
  const posLabel = document.getElementById('pos-label');
  const btnFix = document.getElementById('btn-fix');
  const kpiDepth = document.getElementById('kpi-depth');
  const kpiAttn = document.getElementById('kpi-attn');
  const kpiRecall = document.getElementById('kpi-recall');
  const attnSvg = document.getElementById('attn-svg');
  const recallSvg = document.getElementById('recall-svg');
  const evText = document.getElementById('ev-text');
  const edStats = document.getElementById('ed-stats');
  const modeSeg = document.getElementById('mode-seg');
  const factInput = document.getElementById('fact-input');
  const docInput = document.getElementById('doc-input');
  const docHeatmap = document.getElementById('doc-heatmap');
  const presetBar = document.getElementById('preset-bar');
  const placeBtns = document.getElementById('place-btns');
  const btnPadTop = document.getElementById('btn-pad-top');
  const btnPadBot = document.getElementById('btn-pad-bot');

  let attnData = null;
  let recallData = null;
  let fixOn = false;
  let viewMode = 'heatmap'; // 'heatmap' | 'edit'
  let padCounter = 0;

  function buildDocWithFact(lines, fact, targetDepth) {
    const clean = lines.filter(l => l.trim() && l.trim() !== fact.trim());
    const idx = Math.round(targetDepth * clean.length);
    const out = [...clean];
    out.splice(idx, 0, fact);
    return out.join('\n');
  }

  function loadPreset(key, depth = 0.5) {
    const p = PRESETS[key];
    if (!p) return;
    factInput.value = p.fact;
    docInput.value = buildDocWithFact(p.lines, p.fact, depth);
    presetBar.querySelectorAll('.p-btn[data-preset]').forEach(b => b.classList.toggle('active', b.dataset.preset === key));
    render();
  }

  function getFactDepth() {
    const text = docInput.value;
    const fact = factInput.value.trim();
    if (!text.trim()) return { depth: 0.5, found: false, words: 0 };
    const words = text.trim().split(/\s+/).length;
    if (!fact) return { depth: 0.5, found: false, words };
    const idx = text.indexOf(fact);
    if (idx === -1) {
      // Fallback: case-insensitive search on first 24 chars
      const lowIdx = text.toLowerCase().indexOf(fact.slice(0, 24).toLowerCase());
      if (lowIdx === -1) return { depth: 0.5, found: false, words };
      const denom = Math.max(1, text.length - fact.length);
      return { depth: Math.max(0, Math.min(1, lowIdx / denom)), found: true, words };
    }
    const denom = Math.max(1, text.length - fact.length);
    return { depth: Math.max(0, Math.min(1, idx / denom)), found: true, words };
  }

  function moveFactTo(targetDepth) {
    const fact = factInput.value.trim();
    if (!fact) return;
    const lines = docInput.value.split('\n').filter(l => l.trim() !== fact);
    const idx = Math.round(targetDepth * lines.length);
    lines.splice(idx, 0, fact);
    docInput.value = lines.join('\n');
    render();
  }

  function getNeedleMultiples(runObj) {
    if (!runObj || !runObj.by_depth) return [];
    return runObj.by_depth.map(pt => {
      const spanLen = Math.max(1, pt.needle_span[1] - pt.needle_span[0]);
      const perTok = pt.needle_mass / spanLen;
      return { depth: pt.depth, mult: perTok / pt.uniform };
    });
  }

  function interpArr(pts, depth, key) {
    if (!pts.length) return 1;
    if (depth <= pts[0].depth) return pts[0][key];
    if (depth >= pts[pts.length - 1].depth) return pts[pts.length - 1][key];
    for (let i = 1; i < pts.length; i++) {
      if (depth <= pts[i].depth) {
        const t = (depth - pts[i - 1].depth) / (pts[i].depth - pts[i - 1].depth);
        return pts[i - 1][key] + t * (pts[i][key] - pts[i - 1][key]);
      }
    }
    return pts[pts.length - 1][key];
  }

  function nearestRecallPoint(points, depth) {
    if (!points || !points.length) return null;
    let best = points[0], bestD = Infinity;
    for (const pt of points) {
      const d = Math.abs(pt.depth - depth);
      if (d < bestD) { bestD = d; best = pt; }
    }
    return best;
  }

  // Draw Plot 1: Isolated Token 0 Sink + 60-bin Measured Document Attention + Needle Attention U-Curve
  function drawAttentionPlot(depth) {
    if (!attnData) return;
    const runKey = fixOn ? 'lookalikes-both' : 'lookalikes-after';
    const run = attnData.runs[runKey] || attnData.runs['lookalikes-after'];
    const nn = run.no_needle;
    const sinkPct = (nn.sink * 100).toFixed(1);
    const sinkMult = Math.round(nn.sink / nn.uniform);
    const binsMult = nn.bins.map(b => b / nn.uniform);
    const needlePts = getNeedleMultiples(run);

    const VW = 920, VH = 235;
    const sinkX = 40, sinkW = 50;
    const docL = 176, docR = 894, docW = docR - docL;
    const topY = 26, botY = 194, H = botY - topY;
    // Log scale for per-token multiple: 0.05× .. 6× on document curve
    const yLog = m => {
      const lv = Math.log10(Math.max(0.05, Math.min(6, m)));
      const frac = (lv - Math.log10(0.05)) / (Math.log10(6) - Math.log10(0.05));
      return botY - frac * H;
    };

    let s = '';

    // Shaded middle valley (10%..60%)
    const x10 = docL + 0.1 * docW, x60 = docL + 0.6 * docW;
    s += `<rect x="${x10.toFixed(1)}" y="${topY}" width="${(x60 - x10).toFixed(1)}" height="${H}" fill="rgba(255,111,97,0.065)" />`;

    // Horizontal log guides (0.1×, 0.5×, 1× even share, 4×)
    for (const [val, lbl] of [[0.1, '0.1×'], [0.5, '0.5×'], [1, '1× even'], [4, '4×']]) {
      const y = yLog(val);
      s += `<line x1="${docL}" y1="${y.toFixed(1)}" x2="${docR}" y2="${y.toFixed(1)}" stroke="${val === 1 ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.06)'}" stroke-width="1" ${val === 1 ? 'stroke-dasharray="4 4"' : ''} />`;
      s += `<text x="${docL - 8}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="${val === 1 ? '#a1a1aa' : '#71717a'}" font-size="10.5" font-family="ui-monospace,monospace">${lbl}</text>`;
    }

    // Isolated Token 0 Attention Sink bar on far left
    s += `<rect x="${sinkX - 18}" y="${topY}" width="${sinkW + 36}" height="${H}" rx="8" fill="rgba(255,212,92,0.05)" stroke="rgba(255,212,92,0.2)" stroke-width="1" />`;
    s += `<rect x="${sinkX}" y="${topY + 26}" width="${sinkW}" height="${H - 26}" rx="5" fill="rgba(255,212,92,0.28)" stroke="#ffd45c" stroke-width="1.5" />`;
    s += `<text x="${sinkX + sinkW / 2}" y="${topY + 17}" text-anchor="middle" fill="#ffd45c" font-size="11.5" font-weight="700" font-family="ui-monospace,monospace">${sinkPct}%</text>`;
    s += `<text x="${sinkX + sinkW / 2}" y="${topY + 54}" text-anchor="middle" fill="#fef3c7" font-size="10.5" font-weight="700" font-family="ui-monospace,monospace">${sinkMult}×</text>`;
    s += `<text x="${sinkX + sinkW / 2}" y="${topY + 70}" text-anchor="middle" fill="#d4d4d8" font-size="9.5" font-family="-apple-system,sans-serif">parked</text>`;
    s += `<text x="${sinkX + sinkW / 2}" y="${botY + 16}" text-anchor="middle" fill="#ffd45c" font-size="10.5" font-weight="600" font-family="ui-monospace,monospace">Token 0</text>`;
    s += `<text x="${sinkX + sinkW / 2}" y="${botY + 30}" text-anchor="middle" fill="#71717a" font-size="9.5" font-family="ui-monospace,monospace">&lt;|im_start|&gt;</text>`;

    // 60-bin measured background document attention line
    const binPath = binsMult.map((m, i) => {
      const x = docL + ((i + 0.5) / binsMult.length) * docW;
      const y = yLog(m);
      return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    s += `<path d="${binPath}" fill="none" stroke="rgba(161,161,170,0.45)" stroke-width="1.6" stroke-linejoin="round" />`;

    // Needle's own attention U-curve (2.22× -> 0.51× -> 3.79×)
    const uPath = needlePts.map((pt, i) => {
      const x = docL + pt.depth * docW;
      const y = yLog(pt.mult);
      return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`;
    }).join(' ');
    s += `<path d="${uPath}" fill="none" stroke="#60a5fa" stroke-width="6" stroke-opacity="0.18" stroke-linecap="round" stroke-linejoin="round" />`;
    s += `<path d="${uPath}" fill="none" stroke="#60a5fa" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />`;
    for (const pt of needlePts) {
      const x = docL + pt.depth * docW;
      const y = yLog(pt.mult);
      s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.4" fill="#09090b" stroke="#60a5fa" stroke-width="1.8" />`;
    }

    // Legend top-right inside chart
    s += `<text x="${docR - 4}" y="${topY + 14}" text-anchor="end" fill="#60a5fa" font-size="11" font-weight="600" font-family="-apple-system,sans-serif">● Needle attention (U-curve)</text>`;
    s += `<text x="${docR - 180}" y="${topY + 14}" text-anchor="end" fill="#a1a1aa" font-size="11" font-family="-apple-system,sans-serif">━ Doc 60-bin baseline</text>`;

    // Live depth crosshair from the Right text editor!
    const curMult = interpArr(needlePts, depth, 'mult');
    const xPin = docL + depth * docW;
    const yPin = yLog(curMult);
    const isMid = depth >= 0.1 && depth <= 0.65;
    const col = isMid && !fixOn ? '#ff6f61' : '#6fcf97';
    s += `<line x1="${xPin.toFixed(1)}" y1="${topY}" x2="${xPin.toFixed(1)}" y2="${botY}" stroke="${col}" stroke-width="2" stroke-dasharray="4 4" />`;
    s += `<circle cx="${xPin.toFixed(1)}" cy="${yPin.toFixed(1)}" r="12" fill="${col}" fill-opacity="0.22" />`;
    s += `<circle cx="${xPin.toFixed(1)}" cy="${yPin.toFixed(1)}" r="5.5" fill="${col}" stroke="#09090b" stroke-width="2" />`;

    // Depth axis labels
    for (const p of [0, 20, 40, 50, 60, 80, 100]) {
      const x = docL + (p / 100) * docW;
      s += `<text x="${x.toFixed(1)}" y="${botY + 17}" text-anchor="middle" fill="#a1a1aa" font-size="10.5" font-family="ui-monospace,monospace">${p}%</text>`;
    }
    s += `<text x="${docL + docW / 2}" y="${botY + 33}" text-anchor="middle" fill="#71717a" font-size="10.5" font-family="-apple-system,sans-serif">Position inside your pasted document (drag graph or edit text on right)</text>`;

    attnSvg.innerHTML = s;
    return curMult;
  }

  // Draw Plot 2: Measured 8K Recall Curve + Fix Overlay
  function drawRecallPlot(depth) {
    if (!recallData) return null;
    const basePts = recallData.conditions['lookalikes-after'].by_length['8192'].points;
    const fixPts = recallData.conditions['lookalikes-both'].by_length['8192'].points;
    const activePts = fixOn ? fixPts : basePts;

    const VW = 920, VH = 205;
    const docL = 176, docR = 894, docW = docR - docL;
    const topY = 20, botY = 166, H = botY - topY;
    // Y axis: 5/10 .. 10/10 so the U dip is crisp and clearly scaled
    const yOf = corr => botY - ((Math.max(5, corr) - 5) / 5) * H;

    let s = '';
    const x10 = docL + 0.1 * docW, x60 = docL + 0.6 * docW;
    s += `<rect x="${x10.toFixed(1)}" y="${topY}" width="${(x60 - x10).toFixed(1)}" height="${H}" fill="rgba(255,111,97,0.07)" />`;
    s += `<text x="${(x10 + x60) / 2}" y="${botY - 12}" text-anchor="middle" fill="rgba(255,111,97,0.75)" font-size="10.5" font-weight="600" font-family="ui-monospace,monospace">MIDDLE 10–60%: ${fixOn ? '60/60 WITH FIX' : '50/60 FOUND (ALL MISSES HERE)'}</text>`;

    for (const c of [6, 8, 10]) {
      const y = yOf(c);
      s += `<line x1="${docL}" y1="${y.toFixed(1)}" x2="${docR}" y2="${y.toFixed(1)}" stroke="rgba(255,255,255,0.065)" stroke-width="1" />`;
      s += `<text x="${docL - 10}" y="${(y + 4).toFixed(1)}" text-anchor="end" fill="#a1a1aa" font-size="11" font-family="ui-monospace,monospace">${c}/10</text>`;
    }

    // Left summary readout in margin (aligned under Token 0 slot)
    const endSum = basePts.filter(p => p.depth === 0 || p.depth >= 0.7).reduce((a, p) => a + p.correct, 0);
    const midSum = activePts.filter(p => p.depth >= 0.1 && p.depth <= 0.6).reduce((a, p) => a + p.correct, 0);
    s += `<rect x="44" y="${topY + 12}" width="92" height="118" rx="8" fill="rgba(255,255,255,0.025)" stroke="rgba(255,255,255,0.08)" />`;
    s += `<text x="90" y="${topY + 34}" text-anchor="middle" fill="#a1a1aa" font-size="10" font-family="-apple-system,sans-serif">Ends</text>`;
    s += `<text x="90" y="${topY + 54}" text-anchor="middle" fill="#6fcf97" font-size="15" font-weight="700" font-family="ui-monospace,monospace">${endSum}/50</text>`;
    s += `<text x="90" y="${topY + 86}" text-anchor="middle" fill="#a1a1aa" font-size="10" font-family="-apple-system,sans-serif">Middle</text>`;
    s += `<text x="90" y="${topY + 106}" text-anchor="middle" fill="${fixOn ? '#6fcf97' : '#ff6f61'}" font-size="15" font-weight="700" font-family="ui-monospace,monospace">${midSum}/60</text>`;

    // Baseline curve (dashed if Fix is on)
    const baseD = basePts.map((p, i) => `${i ? 'L' : 'M'}${(docL + p.depth * docW).toFixed(1)},${yOf(p.correct).toFixed(1)}`).join(' ');
    s += `<path d="${baseD}" fill="none" stroke="${fixOn ? 'rgba(161,161,170,0.45)' : '#f4f4f5'}" stroke-width="${fixOn ? 1.8 : 2.8}" ${fixOn ? 'stroke-dasharray="5 4"' : ''} stroke-linecap="round" stroke-linejoin="round" />`;

    if (fixOn) {
      const fixD = fixPts.map((p, i) => `${i ? 'L' : 'M'}${(docL + p.depth * docW).toFixed(1)},${yOf(p.correct).toFixed(1)}`).join(' ');
      s += `<path d="${fixD}" fill="none" stroke="#6fcf97" stroke-width="6" stroke-opacity="0.16" stroke-linecap="round" stroke-linejoin="round" />`;
      s += `<path d="${fixD}" fill="none" stroke="#6fcf97" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" />`;
    }

    for (const p of activePts) {
      const x = docL + p.depth * docW;
      const y = yOf(p.correct);
      const col = p.correct === 10 ? '#6fcf97' : '#ff6f61';
      s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.5" fill="#09090b" stroke="${col}" stroke-width="2.2" />`;
    }

    // Active crosshair aligned to your Key Fact depth
    const near = nearestRecallPoint(activePts, depth);
    const xPin = docL + depth * docW;
    const yPin = yOf(near.correct);
    const pinCol = near.correct === 10 ? '#6fcf97' : '#ff6f61';
    s += `<line x1="${xPin.toFixed(1)}" y1="${topY}" x2="${xPin.toFixed(1)}" y2="${botY}" stroke="${pinCol}" stroke-width="2" stroke-dasharray="4 4" />`;
    s += `<circle cx="${xPin.toFixed(1)}" cy="${yPin.toFixed(1)}" r="11" fill="${pinCol}" fill-opacity="0.22" />`;
    s += `<circle cx="${xPin.toFixed(1)}" cy="${yPin.toFixed(1)}" r="5.5" fill="${pinCol}" stroke="#09090b" stroke-width="2" />`;

    for (const p of [0, 20, 40, 50, 60, 80, 100]) {
      const x = docL + (p / 100) * docW;
      s += `<text x="${x.toFixed(1)}" y="${botY + 18}" text-anchor="middle" fill="#a1a1aa" font-size="10.5" font-family="ui-monospace,monospace">${p}%</text>`;
    }

    recallSvg.innerHTML = s;
    return near;
  }

  // Render live attention heatmap over YOUR actual pasted text!
  function renderHeatmap(fact) {
    const lines = docInput.value.split('\n');
    const run = attnData && (attnData.runs[fixOn ? 'lookalikes-both' : 'lookalikes-after'] || attnData.runs['lookalikes-after']);
    const needlePts = run ? getNeedleMultiples(run) : [];
    const total = Math.max(1, lines.length - 1);

    docHeatmap.innerHTML = '';
    lines.forEach((line, idx) => {
      if (!line.trim()) return;
      const d = lines.length <= 1 ? 0.5 : idx / total;
      const mult = needlePts.length ? interpArr(needlePts, d, 'mult') : (d < 0.15 || d > 0.85 ? 2.5 : 0.6);
      const isFact = fact && (line.includes(fact) || line.toLowerCase().includes(fact.slice(0, 24).toLowerCase()));
      const isEdge = d < 0.12 || d > 0.72 || fixOn;

      const el = document.createElement('div');
      el.className = `hm-line${isFact ? ' is-fact' : ''}`;
      // Shade background & text opacity genuinely by U-shaped attention strength
      if (isEdge) {
        const alpha = Math.min(0.22, 0.06 + (mult / 4) * 0.14);
        el.style.background = `rgba(111, 207, 151, ${alpha.toFixed(3)})`;
        el.style.borderLeftColor = isFact ? '#ffd45c' : 'rgba(111, 207, 151, 0.75)';
        el.style.color = '#f4f4f5';
      } else {
        el.style.background = 'rgba(255, 111, 97, 0.08)';
        el.style.borderLeftColor = isFact ? '#ffd45c' : 'rgba(255, 111, 97, 0.35)';
        el.style.color = 'rgba(244, 244, 245, 0.48)';
      }

      el.textContent = line;
      if (isFact) {
        const badge = document.createElement('span');
        badge.className = 'hm-badge';
        badge.style.background = isEdge ? 'rgba(111, 207, 151, 0.25)' : 'rgba(255, 111, 97, 0.28)';
        badge.style.color = isEdge ? '#6fcf97' : '#ff9c92';
        badge.textContent = `${Math.round(d * 100)}% depth · ${mult.toFixed(2)}× attn`;
        el.appendChild(badge);
      }
      docHeatmap.appendChild(el);
    });
  }

  function render() {
    const { depth, found, words } = getFactDepth();
    const pct = Math.round(depth * 100);
    const inMiddle = depth >= 0.1 && depth <= 0.65;
    const zone = (inMiddle && !fixOn) ? 'mid' : 'edge';

    shell.dataset.zone = zone;
    posLabel.textContent = !found
      ? 'Tracked rule not found in text (showing 50%)'
      : fixOn
        ? `Key fact at ${pct}% · Query-first fix recovers middle`
        : inMiddle
          ? `Key fact at ${pct}% · Lost in the middle trough`
          : `Key fact at ${pct}% · High-attention ${depth < 0.5 ? 'start' : 'end'}`;

    edStats.textContent = `${words} words · ${docInput.value.split('\n').filter(Boolean).length} lines`;
    btnFix.setAttribute('aria-pressed', String(fixOn));

    modeSeg.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === viewMode)));
    docInput.hidden = viewMode !== 'edit';
    docHeatmap.hidden = viewMode !== 'heatmap';

    const curMult = drawAttentionPlot(depth);
    const near = drawRecallPlot(depth);

    kpiDepth.textContent = `${pct}%`;
    kpiAttn.textContent = curMult ? `${curMult.toFixed(2)}×` : '—';
    kpiRecall.textContent = near ? `${near.correct}/${near.n}` : '—';

    if (near) {
      if (near.misses && near.misses.length) {
        const m = near.misses[0];
        evText.innerHTML = `<b>Measured at ${Math.round(near.depth * 100)}% depth (${near.correct}/${near.n}):</b> Qwen2.5-3B answered <span class="miss">“${m.said}”</span> instead of <span class="truth">“${m.answer}”</span> (${m.kind} confusion).`;
      } else {
        evText.innerHTML = `<b>Measured at ${Math.round(near.depth * 100)}% depth (${near.correct}/${near.n}):</b> All 10 books recalled accurately${fixOn ? ' with question placed before &amp; after' : ' near the high-attention edge'}.`;
      }
    }

    if (viewMode === 'heatmap') renderHeatmap(factInput.value.trim());
  }

  // Click/drag on either SVG moves the tracked rule directly inside the document!
  function bindSvgDrag(svgEl, docL, docR) {
    let drag = false;
    const move = e => {
      const rect = svgEl.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 920;
      const d = Math.max(0, Math.min(1, (x - docL) / (docR - docL)));
      moveFactTo(d);
    };
    svgEl.addEventListener('pointerdown', e => { drag = true; svgEl.setPointerCapture(e.pointerId); move(e); });
    svgEl.addEventListener('pointermove', e => { if (drag) move(e); });
    svgEl.addEventListener('pointerup', () => { drag = false; });
  }
  bindSvgDrag(attnSvg, 176, 894);
  bindSvgDrag(recallSvg, 176, 894);

  btnFix.addEventListener('click', () => { fixOn = !fixOn; render(); });
  modeSeg.addEventListener('click', e => {
    const b = e.target.closest('button[data-mode]');
    if (!b) return;
    viewMode = b.dataset.mode;
    render();
    if (viewMode === 'edit') docInput.focus();
  });
  placeBtns.addEventListener('click', e => {
    const b = e.target.closest('button[data-pos]');
    if (!b) return;
    moveFactTo(b.dataset.pos === 'start' ? 0 : b.dataset.pos === 'end' ? 1 : 0.5);
  });
  presetBar.addEventListener('click', e => {
    const b = e.target.closest('button[data-preset]');
    if (!b) return;
    loadPreset(b.dataset.preset, 0.5);
  });
  btnPadTop.addEventListener('click', () => {
    const snip = PAD_SNIPPETS[padCounter++ % PAD_SNIPPETS.length];
    docInput.value = snip + '\n' + snip + '\n' + docInput.value;
    render();
  });
  btnPadBot.addEventListener('click', () => {
    const snip = PAD_SNIPPETS[padCounter++ % PAD_SNIPPETS.length];
    docInput.value = docInput.value + '\n' + snip + '\n' + snip;
    render();
  });
  docInput.addEventListener('input', render);
  factInput.addEventListener('input', render);

  window.addEventListener('keydown', e => {
    if (document.activeElement === docInput || document.activeElement === factInput) {
      if (e.key === 'Escape') document.activeElement.blur();
      return;
    }
    if (e.key === 'q' || e.key === 'Q') { fixOn = !fixOn; render(); }
    else if (e.key === '1') moveFactTo(0);
    else if (e.key === '2') moveFactTo(0.5);
    else if (e.key === '3') moveFactTo(1);
    else if (e.key === 'Escape' && window.self !== window.top) {
      window.parent.postMessage({ type: 'deck-nav', dir: 'next' }, '*');
    }
  });

  Promise.all([
    fetch('data/attention.json').then(r => r.json()),
    fetch('data/recall.json').then(r => r.json())
  ]).then(([a, r]) => {
    attnData = a;
    recallData = r;
    loadPreset('agents', 0.5);
  }).catch(() => loadPreset('agents', 0.5));
})();
