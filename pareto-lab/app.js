(() => {
  const DATA = window.PARETO_LAB_DATA;
  const state = {
    trackId: 'trackA',
    view: 'tree',            // 'tree' | 'frontier' | 'table'
    stepIndex: 4,            // 0..4 (starts at Step 5 / full lab ready to inspect)
    selectedNodeId: 'e10',
    frontierMode: {
      trackA: 'latency',
      trackB: 'sparsity'
    },
    justRevealedIds: new Set(),
    mobileDrawerOpen: false
  };

  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));

  const currentTrack = () => DATA.tracks[state.trackId];
  const currentStep = () => currentTrack().steps[state.stepIndex];
  const visibleNodes = () => {
    const allowed = new Set(currentStep().visibleIds);
    return currentTrack().nodes.filter(n => allowed.has(n.id));
  };
  const nodeMap = () => Object.fromEntries(currentTrack().nodes.map(n => [n.id, n]));

  function fmtMetric(track, val) {
    if (val === null || val === undefined) return '–';
    return track.id === 'trackB' ? `${val.toFixed(1)}%` : val.toFixed(1);
  }

  function fmtDelta(track, val) {
    if (val === null || val === undefined) return '';
    const sign = val > 0 ? '+' : val < 0 ? '−' : '±';
    const unit = track.id === 'trackB' ? '%' : '';
    return `${sign}${Math.abs(val).toFixed(1)}${unit}`;
  }

  function deltaClass(val) {
    if (val > 0.001) return 'good';
    if (val < -0.001) return 'bad';
    return 'flat';
  }

  function getLineageSet(selectedId, byId) {
    const set = new Set();
    let cur = byId[selectedId];
    while (cur && cur.parent) {
      set.add(cur.id);
      cur = byId[cur.parent];
    }
    return set;
  }

  /* ---------------- Top Controls & Simulator Bar ---------------- */
  function syncChrome() {
    const track = currentTrack();
    $('track-meta').textContent = track.subtitle;

    ['trackA', 'trackB'].forEach(tid => {
      const btn = $(`btn-${tid}`);
      const on = state.trackId === tid;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
    });

    ['tree', 'frontier', 'table'].forEach(v => {
      const btn = $(`btn-view-${v}`);
      const on = state.view === v;
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-selected', String(on));
    });

    // Simulator step pills
    const stepsEl = $('sim-steps');
    stepsEl.innerHTML = track.steps.map((st, idx) => {
      const cls = idx === state.stepIndex ? 'active' : idx < state.stepIndex ? 'done' : '';
      return `<button class="step-pill ${cls}" type="button" data-step="${idx}" title="${esc(st.label)}">
        <span class="step-num">${st.step}</span>
        <span class="step-text">${esc(st.short)}</span>
      </button>`;
    }).join('');

    stepsEl.querySelectorAll('.step-pill').forEach(btn => {
      btn.addEventListener('click', () => setStep(Number(btn.dataset.step)));
    });

    const st = currentStep();
    $('sim-feed').textContent = st.cmd;
    $('sim-feed').title = `${st.cmd} — ${st.verdict}`;

    const isLast = state.stepIndex >= track.steps.length - 1;
    $('sim-cta-icon').textContent = isLast ? '↺' : '▶';
    $('sim-cta-label').textContent = isLast ? 'Replay Loop (Step 1)' : 'Run Next Hypothesis';
  }

  /* ---------------- Tree View (Desktop 2D + Mobile Vertical) ---------------- */
  function buildNodeCardInner(track, node, byId) {
    const parent = node.parent ? byId[node.parent] : null;
    const dParent = parent ? node.score - parent.score : null;

    let footLeft = '';
    let footRight = '';
    if (track.id === 'trackA') {
      footLeft = node.measuredCost
        ? `<span class="node-foot-accent">${esc(node.latencyDisplay)} · ${esc(node.costDisplay)}</span>`
        : `<span>${esc(node.latencyDisplay)}</span>`;
      footRight = node.statNote ? 'p≈0.21' : `${node.trials} trials`;
    } else {
      footLeft = `<span>AUROC <b>${node.auroc.toFixed(3)}</b></span>`;
      footRight = `<span${node.status === 'pareto' || node.status === 'winner' ? ' class="node-foot-accent"' : ''}>${esc(node.sparsityLabel)}</span>`;
    }

    return `
      <div>
        <div class="node-top">
          <span class="node-id">${esc(node.id)}</span>
          <span class="node-badge badge-${esc(node.status)}">${esc(node.statusLabel)}</span>
        </div>
        <div class="node-title">${esc(node.title)}</div>
        <div class="node-slug">${esc(node.branch)}</div>
      </div>
      <div>
        <div class="node-metric-row">
          <span class="node-score">${fmtMetric(track, node.score)}</span>
          ${dParent !== null
            ? `<span class="delta-pill ${deltaClass(dParent)}">${fmtDelta(track, dParent)}</span>`
            : `<span class="delta-pill flat">root</span>`}
        </div>
        <div class="node-foot">
          ${footLeft}
          <span>${footRight}</span>
        </div>
      </div>
    `;
  }

  function renderTree(pane) {
    const track = currentTrack();
    const list = visibleNodes();
    const byId = nodeMap();
    const visSet = new Set(list.map(n => n.id));
    const hotEdges = getLineageSet(state.selectedNodeId, byId);
    const { width, height, coords, railY, railLabel } = track.layout;

    // Build SVG edges
    let edgesSvg = '';
    list.forEach(node => {
      if (!node.parent || !visSet.has(node.parent)) return;
      const pBox = coords[node.parent];
      const cBox = coords[node.id];
      if (!pBox || !cBox) return;

      let d = '';
      // Special sweeping tier connector for Track A e6 -> e7
      if (track.id === 'trackA' && node.parent === 'e6' && node.id === 'e7') {
        const sx = pBox.x + pBox.w / 2;
        const sy = pBox.y + pBox.h;
        const ex = cBox.x + cBox.w / 2;
        const ey = cBox.y;
        const ry = railY;
        const r = 18;
        d = `M ${sx} ${sy} V ${ry - r} Q ${sx} ${ry} ${sx - r} ${ry} H ${ex + r} Q ${ex} ${ry} ${ex} ${ry + r} V ${ey}`;
      } else {
        const x1 = pBox.x + pBox.w;
        const y1 = pBox.y + pBox.h / 2;
        const x2 = cBox.x;
        const y2 = cBox.y + cBox.h / 2;
        const midX = (x1 + x2) / 2;
        d = `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;
      }

      let edgeKind = 'promoted-edge';
      if (node.status === 'killed') edgeKind = 'killed-edge';
      else if (node.status === 'winner') edgeKind = 'winner-edge';
      else if (node.status === 'audit') edgeKind = 'audit-edge';
      const isHot = hotEdges.has(node.id);

      edgesSvg += `<path class="edge-path ${edgeKind} ${isHot ? 'hot' : ''}" d="${d}"/>`;

      // Inline edge micro-label on key fork transitions
      if (track.id === 'trackA' && node.id === 'e10') {
        const lx = (pBox.x + pBox.w + cBox.x) / 2;
        const ly = cBox.y + cBox.h / 2 - 12;
        edgesSvg += `<text class="edge-label-pill" x="${lx}" y="${ly}" text-anchor="middle">drop 2 blockers</text>`;
      }
      if (track.id === 'trackB' && node.id === 'w6') {
        const lx = (pBox.x + pBox.w + cBox.x) / 2;
        const ly = cBox.y + cBox.h / 2 - 12;
        edgesSvg += `<text class="edge-label-pill" x="${lx}" y="${ly}" text-anchor="middle">recall audit</text>`;
      }
    });

    const cardsHtml = list.map(node => {
      const b = coords[node.id];
      const sel = node.id === state.selectedNodeId ? 'selected' : '';
      const rev = state.justRevealedIds.has(node.id) ? 'just-revealed' : '';
      return `<button type="button" class="exp-node status-${esc(node.status)} ${sel} ${rev}"
        data-node-id="${esc(node.id)}"
        style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px">
        ${buildNodeCardInner(track, node, byId)}
      </button>`;
    }).join('');

    const railHtml = (railY && visSet.has('e7'))
      ? `<div class="rail-pill" style="left:${width * 0.5}px;top:${railY}px">${esc(railLabel)}</div>`
      : '';

    // Mobile vertical git-branch list
    const depthOf = id => {
      if (track.id === 'trackA') {
        if (id === 'e8' || id === 'e9') return 1;
        if (id === 'e10') return 2;
        return 0;
      }
      if (id === 'w3' || id === 'w4' || id === 'w5') return 1;
      if (id === 'w6') return 2;
      return 0;
    };

    const mobileCardsHtml = list.map(node => {
      const sel = node.id === state.selectedNodeId ? 'selected' : '';
      const rev = state.justRevealedIds.has(node.id) ? 'just-revealed' : '';
      const indent = depthOf(node.id);
      return `<div class="m-node-row indent-${indent}">
        <div class="m-branch-rail"><span class="m-branch-dot ${esc(node.status)}"></span></div>
        <button type="button" class="exp-node m-card status-${esc(node.status)} ${sel} ${rev}" data-node-id="${esc(node.id)}">
          ${buildNodeCardInner(track, node, byId)}
        </button>
      </div>`;
    }).join('');

    pane.innerHTML = `
      <div class="tree-viewport">
        <div class="stage-bar">
          <div class="stage-heading">
            <h2>${esc(track.title)}</h2>
            <span class="cmd-chip">$ ${esc(track.command)}</span>
          </div>
          <div class="legend-strip">
            <span class="legend-item"><span class="dot winner"></span>Pareto Winner</span>
            <span class="legend-item"><span class="dot promoted"></span>Promoted</span>
            <span class="legend-item"><span class="dot killed"></span>Killed Regression</span>
            ${track.id === 'trackB' ? '<span class="legend-item"><span class="dot audit"></span>Honest Audit</span>' : '<span class="legend-item"><span class="dot tradeoff"></span>Trade-off</span>'}
          </div>
        </div>
        <div class="tree-canvas-wrap" id="tree-canvas-wrap">
          <div class="tree-stage" id="tree-stage" style="width:${width}px;height:${height}px">
            <svg class="tree-edges" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${edgesSvg}</svg>
            ${railHtml}
            ${cardsHtml}
          </div>
        </div>
        <div class="mobile-tree">${mobileCardsHtml}</div>
      </div>
    `;

    pane.querySelectorAll('[data-node-id]').forEach(el => {
      el.addEventListener('click', () => selectNode(el.dataset.nodeId, true));
    });

    fitDesktopTree();
  }

  function fitDesktopTree() {
    const wrap = $('tree-canvas-wrap');
    const stage = $('tree-stage');
    if (!wrap || !stage || wrap.offsetParent === null) return;
    const track = currentTrack();
    const availW = wrap.clientWidth - 8;
    const availH = wrap.clientHeight - 8;
    if (availW <= 0 || availH <= 0) return;
    const scale = Math.min(1, availW / track.layout.width, availH / track.layout.height);
    stage.style.transform = `scale(${scale.toFixed(4)})`;
  }

  /* ---------------- Pareto Frontier View ---------------- */
  function renderFrontier(pane) {
    const track = currentTrack();
    const list = visibleNodes();
    const modeId = state.frontierMode[track.id];
    const mode = track.frontierModes.find(m => m.id === modeId) || track.frontierModes[0];

    const W = 980, H = 540;
    const M = { top: 42, right: 44, bottom: 62, left: 74 };
    const pw = W - M.left - M.right;
    const ph = H - M.top - M.bottom;

    // Build plotted points + optional reference lines
    let pts = [];
    let refLines = [];
    let xTicks = [];
    let xDomain = [0, 10];
    let yTicks = [];
    let yDomain = mode.yDomain;
    let bandRects = [];

    const sx = v => M.left + ((v - xDomain[0]) / ((xDomain[1] - xDomain[0]) || 1)) * pw;
    const sy = v => M.top + ph - ((v - yDomain[0]) / ((yDomain[1] - yDomain[0]) || 1)) * ph;

    if (track.id === 'trackA') {
      yTicks = [30, 40, 50, 60, 70, 80, 90];
      if (mode.id === 'latency') {
        xDomain = [0, 44];
        xTicks = [
          { v: 4.5, label: 'Bare' },
          { v: 10.5, label: '+Search' },
          { v: 19.5, label: '19.5s (1-pass)' },
          { v: 30, label: '30s' },
          { v: 39.3, label: '39.3s (2-pass)' }
        ];
        bandRects = [{ x0: 16.2, x1: 22.8, label: '1-pass budget (~19.5s)' }];
        pts = list.map(n => ({
          node: n, x: n.plotLatency, y: n.score,
          xText: n.measuredCost ? `${n.latencySec}s (measured)` : n.latencyDisplay,
          yText: `${n.score.toFixed(1)} / 100`
        }));
      } else if (mode.id === 'cost') {
        xDomain = [0, 2.7];
        xTicks = [
          { v: 0.28, label: 'Bare' },
          { v: 0.68, label: '+Search' },
          { v: 1.24, label: '$1.24 (1-pass)' },
          { v: 1.8, label: '$1.80' },
          { v: 2.37, label: '$2.37 (2-pass)' }
        ];
        bandRects = [{ x0: 1.05, x1: 1.43, label: '1-pass budget (~$1.24)' }];
        pts = list.map(n => ({
          node: n, x: n.plotCost, y: n.score,
          xText: n.measuredCost ? `$${n.costUsd.toFixed(2)} (measured)` : n.costDisplay,
          yText: `${n.score.toFixed(1)} / 100`
        }));
      } else {
        // Chronological round progression
        xDomain = [0.6, 10.6];
        xTicks = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(i => ({ v: i, label: `e${i}` }));
        pts = list.map((n, idx) => ({
          node: n, x: Number(n.id.slice(1)), y: n.score,
          xText: `Branch ${n.id} (${n.branch})`,
          yText: `${n.score.toFixed(1)} / 100`
        }));
      }
    } else {
      // Track B
      if (mode.id === 'sparsity' || mode.id === 'auroc') {
        const isAuroc = mode.id === 'auroc';
        yTicks = isAuroc ? [0.60, 0.70, 0.80, 0.85, 0.90] : [45, 55, 65, 75, 80, 85];
        xDomain = [0, 88];
        xTicks = [
          { v: 0, label: '0' },
          { v: 10, label: '10/80' },
          { v: 20, label: '20/80' },
          { v: 40, label: '40/80' },
          { v: 60, label: '60/80' },
          { v: 80, label: '80/80 (dense)' }
        ];
        list.forEach(n => {
          const val = isAuroc ? n.auroc : n.score;
          if (n.sparsityMid !== null) {
            pts.push({
              node: n,
              x: n.sparsityMid,
              xMin: n.sparsityMin,
              xMax: n.sparsityMax,
              y: val,
              xText: `${n.sparsityLabel} active L1`,
              yText: isAuroc ? `${n.auroc.toFixed(3)} AUROC` : `${n.score.toFixed(1)}% acc`
            });
          } else {
            refLines.push({
              node: n,
              y: val,
              color: n.status === 'audit' ? '#7aa8f8' : '#a8a398',
              label: `${n.shortTitle}: ${isAuroc ? n.auroc.toFixed(3) : n.score.toFixed(1) + '%'}`
            });
          }
        });
      } else {
        // Accuracy vs Training Data Required
        yTicks = [45, 55, 65, 75, 80, 85];
        xDomain = [-0.45, 1.45];
        xTicks = [
          { v: 0, label: '0 Training Rows (Zero-Data)' },
          { v: 1, label: 'Supervised Training (Needs Data)' }
        ];
        bandRects = [{ x0: -0.22, x1: 0.22, label: 'Zero-Data Zone (0 rows)' }];
        pts = list.map(n => ({
          node: n,
          x: n.needsData ? 1 : 0,
          y: n.score,
          xText: n.needsData ? 'Supervised (needs labeled data)' : '0 training rows',
          yText: `${n.score.toFixed(1)}% acc · ${n.auroc.toFixed(3)} AUROC`
        }));
      }
    }

    // Compute true Pareto frontier (minimize X, maximize Y)
    const ordered = [...pts].sort((a, b) => (a.x - b.x) || (b.y - a.y));
    const frontier = [];
    let bestY = -Infinity;
    ordered.forEach(p => {
      if (p.y > bestY + 1e-9) {
        bestY = p.y;
        frontier.push(p);
      }
    });
    const frontIds = new Set(frontier.map(p => p.node.id));
    const dominated = pts.filter(p => !frontIds.has(p.node.id)).map(p => {
      // Find the frontier point dominating p (same or smaller X with >= Y)
      let dom = null;
      for (const f of frontier) {
        if (f.x <= p.x + 1e-9 && f.y >= p.y - 1e-9) dom = f;
      }
      const sameX = dom && Math.abs(dom.x - p.x) < 0.05;
      const dx = dom ? Math.max(0, p.x - dom.x) : 0;
      const dy = dom ? Math.max(0, dom.y - p.y) : 0;
      return { ...p, dom, sameX, dx, dy };
    });

    // Build SVG
    let svg = `<svg id="frontier-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">`;
    svg += `<defs>
      <filter id="goldGlow" x="-40%" y="-40%" width="180%" height="180%">
        <feGaussianBlur stdDeviation="3.5" result="blur"/>
        <feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
    </defs>`;

    // Subtle compute / zero-data vertical bands
    bandRects.forEach(b => {
      const bx = sx(b.x0);
      const bw = sx(b.x1) - bx;
      svg += `<rect x="${bx.toFixed(1)}" y="${M.top}" width="${bw.toFixed(1)}" height="${ph}" rx="6" fill="rgba(255,212,92,0.045)" stroke="rgba(255,212,92,0.2)" stroke-dasharray="4 4"/>`;
      svg += `<text x="${(bx + bw / 2).toFixed(1)}" y="${M.top - 11}" text-anchor="middle" font-size="12.5" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" fill="#ffd45c" opacity="0.9">${esc(b.label)}</text>`;
    });

    // Y Grid + labels
    yTicks.forEach(yv => {
      const y = sy(yv);
      svg += `<line x1="${M.left}" x2="${W - M.right}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#202028" stroke-width="1"/>`;
      const lbl = mode.id === 'auroc' ? yv.toFixed(2) : (track.id === 'trackB' ? `${yv}%` : String(yv));
      svg += `<text x="${M.left - 12}" y="${(y + 4.5).toFixed(1)}" text-anchor="end" font-size="13" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" fill="#a8a398">${esc(lbl)}</text>`;
    });

    // X axis + ticks
    const axisY = M.top + ph;
    svg += `<line x1="${M.left}" x2="${W - M.right}" y1="${axisY}" y2="${axisY}" stroke="#3c3c4a" stroke-width="1.2"/>`;
    svg += `<line x1="${M.left}" x2="${M.left}" y1="${M.top}" y2="${axisY}" stroke="#3c3c4a" stroke-width="1.2"/>`;

    xTicks.forEach(t => {
      const x = sx(t.v);
      svg += `<line x1="${x.toFixed(1)}" x2="${x.toFixed(1)}" y1="${axisY}" y2="${(axisY + 6).toFixed(1)}" stroke="#4c4c5c" stroke-width="1.2"/>`;
      svg += `<text x="${x.toFixed(1)}" y="${(axisY + 24).toFixed(1)}" text-anchor="middle" font-size="12.5" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" fill="#a8a398">${esc(t.label)}</text>`;
    });

    // Axis titles
    svg += `<text x="${M.left + pw / 2}" y="${H - 12}" text-anchor="middle" font-size="13" font-weight="600" fill="#a8a398">${esc(mode.xTitle)}</text>`;
    svg += `<text x="19" y="${M.top + ph / 2}" text-anchor="middle" font-size="13" font-weight="600" fill="#a8a398" transform="rotate(-90 19 ${M.top + ph / 2})">${esc(mode.yTitle)}</text>`;

    // Horizontal reference lines (e.g., Expert Rule & Clean SI Audit on Sparsity/AUROC charts)
    const sortedRefs = [...refLines].sort((a, b) => b.y - a.y);
    sortedRefs.forEach((rl, i) => {
      const y = sy(rl.y);
      const isSel = rl.node.id === state.selectedNodeId;
      const ly = i === 0 ? y - 7 : y + 16;
      svg += `<line x1="${M.left}" x2="${W - M.right}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="${rl.color}" stroke-width="${isSel ? 2 : 1.4}" stroke-dasharray="6 5" opacity="0.82"/>`;
      svg += `<text class="f-hit" data-id="${esc(rl.node.id)}" x="${W - M.right - 8}" y="${ly.toFixed(1)}" text-anchor="end" font-size="12" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" fill="${rl.color}" font-weight="${isSel ? 700 : 600}" paint-order="stroke" stroke="#111114" stroke-width="5" stroke-linejoin="round">${esc(rl.label)}</text>`;
    });

    // Stepped Pareto Frontier Path
    if (frontier.length >= 1) {
      let pathD = '';
      frontier.forEach((f, i) => {
        const fx = sx(f.x);
        const fy = sy(f.y);
        if (i === 0) {
          pathD += `M ${M.left.toFixed(1)} ${fy.toFixed(1)} L ${fx.toFixed(1)} ${fy.toFixed(1)}`;
        } else {
          const prevY = sy(frontier[i - 1].y);
          pathD += ` L ${fx.toFixed(1)} ${prevY.toFixed(1)} L ${fx.toFixed(1)} ${fy.toFixed(1)}`;
        }
      });
      const last = frontier[frontier.length - 1];
      const endX = Math.min(W - M.right, sx(last.x) + 46);
      pathD += ` L ${endX.toFixed(1)} ${sy(last.y).toFixed(1)}`;

      // Subtle shaded area under frontier
      const areaD = `${pathD} L ${endX.toFixed(1)} ${axisY.toFixed(1)} L ${M.left.toFixed(1)} ${axisY.toFixed(1)} Z`;
      svg += `<path d="${areaD}" fill="rgba(255,212,92,0.045)"/>`;
      svg += `<path class="frontier-line-anim" d="${pathD}" fill="none" stroke="#ffd45c" stroke-width="2.8" stroke-linejoin="miter" stroke-linecap="square" filter="url(#goldGlow)"/>`;
    }

    // Sparsity range whiskers for Track B (8-9/80 and 12-31/80)
    pts.forEach(p => {
      if (p.xMin !== undefined && p.xMax !== undefined && p.xMax > p.xMin) {
        const y = sy(p.y);
        const x1 = sx(p.xMin);
        const x2 = sx(p.xMax);
        svg += `<line x1="${x1.toFixed(1)}" x2="${x2.toFixed(1)}" y1="${y.toFixed(1)}" y2="${y.toFixed(1)}" stroke="#ffd45c" stroke-width="2.4" opacity="0.55"/>`;
        svg += `<line x1="${x1.toFixed(1)}" x2="${x1.toFixed(1)}" y1="${(y - 5).toFixed(1)}" y2="${(y + 5).toFixed(1)}" stroke="#ffd45c" stroke-width="1.8" opacity="0.7"/>`;
        svg += `<line x1="${x2.toFixed(1)}" x2="${x2.toFixed(1)}" y1="${(y - 5).toFixed(1)}" y2="${(y + 5).toFixed(1)}" stroke="#ffd45c" stroke-width="1.8" opacity="0.7"/>`;
      }
    });

    // Lag stems for dominated runs
    dominated.forEach(p => {
      if (!p.dom) return;
      const px = sx(p.x);
      const py = sy(p.y);
      const isKilled = p.node.status === 'killed';
      if (p.sameX) {
        // Vertical regression / sub-frontier stem
        const domY = sy(p.dom.y);
        if (isKilled) {
          svg += `<line x1="${px.toFixed(1)}" x2="${px.toFixed(1)}" y1="${domY.toFixed(1)}" y2="${py.toFixed(1)}" stroke="#ff6f61" stroke-width="1.8" stroke-dasharray="4 4" opacity="0.85"/>`;
        }
      } else {
        // Horizontal lag stem back to frontier x
        const fx = sx(p.dom.x);
        svg += `<line x1="${fx.toFixed(1)}" x2="${px.toFixed(1)}" y1="${py.toFixed(1)}" y2="${py.toFixed(1)}" stroke="#ff6f61" stroke-width="1.8" stroke-dasharray="5 4" opacity="0.85"/>`;
      }
    });

    // 2D label collision avoidance
    const placed = [];
    pts.forEach(p => {
      const px = sx(p.x), py = sy(p.y);
      placed.push({ x1: px - 9, y1: py - 9, x2: px + 9, y2: py + 9 });
    });
    const collides = (x1, y1, x2, y2) => placed.some(b => !(x2 < b.x1 || x1 > b.x2 || y2 < b.y1 || y1 > b.y2));
    const placeLabel = (x, y, text, anchor, fs, preferUp) => {
      const w = text.length * (fs * 0.58) + 8;
      const h = fs + 5;
      const x1 = anchor === 'end' ? x - w : anchor === 'middle' ? x - w / 2 : x;
      const x2 = x1 + w;
      const offsets = preferUp ? [0, -17, 17, -34, 34, -50, 50] : [0, 17, -17, 34, -34, 50, -50];
      let bestY = y;
      for (const dy of offsets) {
        const cy = y + dy;
        if (cy < M.top + 8 || cy > axisY - 6) continue;
        if (!collides(x1, cy - h + 4, x2, cy + 3)) { bestY = cy; break; }
      }
      placed.push({ x1, y1: bestY - h + 4, x2, y2: bestY + 3 });
      return bestY;
    };

    const halo = 'paint-order="stroke" stroke="#111114" stroke-width="5" stroke-linejoin="round"';

    // Draw frontier dots + gold labels first so frontier labels claim prime real estate
    frontier.forEach((f, idx) => {
      const fx = sx(f.x), fy = sy(f.y);
      const isPeak = idx === frontier.length - 1;
      const isSel = f.node.id === state.selectedNodeId;

      if (isSel || isPeak) {
        svg += `<circle cx="${fx.toFixed(1)}" cy="${fy.toFixed(1)}" r="${isSel ? 13 : 10}" fill="rgba(255,212,92,0.18)" stroke="#ffd45c" stroke-width="${isSel ? 1.8 : 1.1}"/>`;
      }
      svg += `<circle class="f-hit" data-id="${esc(f.node.id)}" cx="${fx.toFixed(1)}" cy="${fy.toFixed(1)}" r="${isPeak ? 7 : 5.8}" fill="#ffd45c" stroke="#09090b" stroke-width="1.8"/>`;

      const valStr = mode.id === 'auroc' ? f.y.toFixed(3) : (track.id === 'trackB' ? `${f.y.toFixed(1)}%` : f.y.toFixed(1));
      const label = `${isPeak ? '★ ' : ''}${f.node.shortTitle} (${valStr})`;
      const fs = isPeak ? 14 : 13;
      let anchor = 'start';
      let lx = fx + 12;
      let baseY = fy - 14;
      if (fx > W - M.right - 150) {
        anchor = 'end';
        lx = fx - 12;
      } else if (!isPeak && track.id === 'trackA' && mode.id !== 'round') {
        anchor = 'middle';
        lx = fx;
        baseY = fy - 16;
      } else if (track.id === 'trackA' && mode.id === 'round' && !isPeak) {
        if (fx - M.left < 130) {
          anchor = 'start';
          lx = fx + 10;
        } else {
          anchor = 'end';
          lx = fx - 10;
        }
        baseY = fy - 12;
      }
      const ly = placeLabel(lx, baseY, label, anchor, fs, true);
      svg += `<text class="f-hit" data-id="${esc(f.node.id)}" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}" font-size="${fs}" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" fill="${isPeak ? '#ffd45c' : '#f3efe7'}" font-weight="${isPeak ? 700 : 600}" ${halo}>${esc(label)}</text>`;
    });

    // Draw dominated dots + collision-free labels (never placed on top of a left-going lag stem)
    dominated.sort((a, b) => sy(a.y) - sy(b.y)).forEach(p => {
      const px = sx(p.x), py = sy(p.y);
      const isSel = p.node.id === state.selectedNodeId;
      const isKilled = p.node.status === 'killed';
      const isAudit = p.node.status === 'audit';
      const color = isKilled ? '#ff6f61' : isAudit ? '#7aa8f8' : p.node.status === 'tradeoff' ? '#f0b26b' : '#8e8a80';

      if (isSel) {
        svg += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="12" fill="rgba(255,212,92,0.18)" stroke="#ffd45c" stroke-width="1.5"/>`;
      }
      svg += `<circle class="f-hit" data-id="${esc(p.node.id)}" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${isKilled ? 6.8 : 5.4}" fill="${color}" stroke="#09090b" stroke-width="1.6"/>`;

      const valStr = mode.id === 'auroc' ? p.y.toFixed(3) : (track.id === 'trackB' ? `${p.y.toFixed(1)}%` : p.y.toFixed(1));
      let tag = '';
      if (isKilled) tag = ` (${valStr}, ${fmtDelta(track, p.node.score - 74.7)})`;
      else if (!p.sameX && p.dx > 0.05) {
        if (mode.id === 'latency') tag = ` (${valStr} · +${p.dx.toFixed(1)}s)`;
        else if (mode.id === 'cost') tag = ` (${valStr} · +$${p.dx.toFixed(2)})`;
        else if (mode.id === 'sparsity' || mode.id === 'auroc') tag = ` (${valStr} · +${Math.round(p.dx)} wt)`;
        else if (mode.id === 'data') tag = ` (${valStr} · needs data)`;
      } else if (track.id === 'trackB') {
        tag = ` (${valStr})`;
      }

      const label = `${p.node.shortTitle}${tag}`;
      const hasLeftStem = !p.sameX && p.dx > 0.05;
      let anchor = 'start';
      let lx = px + 12;
      let baseY = py + 4;
      let preferUp = false;

      if (hasLeftStem) {
        // Never draw across the horizontal red lag stem going left from (px, py)
        const estW = label.length * 7.5 + 16;
        if (px + 12 + estW > W - 12) {
          anchor = 'end';
          lx = Math.min(px + 6, W - 12);
          baseY = py - 14;
          preferUp = true;
        } else {
          anchor = 'start';
          lx = px + 12;
          baseY = py + 18;
          preferUp = false;
        }
      } else if (track.id === 'trackB' && mode.id === 'data') {
        // Fan stacked Zero-Data column points cleanly left & right
        const goLeft = p.node.id === 'w4' || p.node.id === 'w6';
        anchor = goLeft ? 'end' : 'start';
        lx = goLeft ? px - 13 : px + 13;
        baseY = py + 4;
      } else if (px > W - M.right - 130) {
        anchor = 'end';
        lx = px - 12;
      }

      const ly = placeLabel(lx, baseY, label, anchor, 12.5, preferUp);
      svg += `<text class="f-hit" data-id="${esc(p.node.id)}" x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${anchor}" font-size="12.5" font-family="ui-monospace,SFMono-Regular,Menlo,monospace" fill="${isKilled ? '#ff6f61' : isAudit ? '#7aa8f8' : '#c6c1b6'}" font-weight="${isKilled || isSel ? 700 : 500}" ${halo}>${esc(label)}</text>`;
    });

    svg += '</svg>';

    pane.innerHTML = `
      <div class="frontier-viewport">
        <div class="stage-bar">
          <div class="stage-heading">
            <h2>Pareto Frontier · ${esc(mode.label)}</h2>
          </div>
          <div class="axis-pills" role="group" aria-label="Frontier Axes">
            ${track.frontierModes.map(m => `
              <button type="button" class="axis-btn ${m.id === mode.id ? 'active' : ''}" data-fmode="${esc(m.id)}">
                ${esc(m.label)}
              </button>
            `).join('')}
          </div>
        </div>
        <div class="frontier-card">
          <div class="frontier-svg-wrap">${svg}</div>
          <div class="frontier-footer">
            <span>${esc(mode.note)}</span>
            <span class="frontier-counts">${frontier.length} frontier · ${dominated.length} dominated</span>
          </div>
        </div>
      </div>
    `;

    pane.querySelectorAll('[data-fmode]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.frontierMode[track.id] = btn.dataset.fmode;
        renderStage();
      });
    });

    const tip = $('chart-tooltip');
    const ptById = Object.fromEntries(pts.map(p => [p.node.id, p]));
    const refById = Object.fromEntries(refLines.map(r => [r.node.id, r]));

    const moveTip = ev => {
      let x = ev.clientX + 14;
      let y = ev.clientY + 14;
      if (x + 300 > window.innerWidth) x = ev.clientX - 310;
      if (y + 130 > window.innerHeight) y = ev.clientY - 140;
      tip.style.left = `${Math.max(8, x)}px`;
      tip.style.top = `${Math.max(8, y)}px`;
    };

    pane.querySelectorAll('.f-hit').forEach(el => {
      const id = el.dataset.id;
      const node = nodeMap()[id];
      const pt = ptById[id];
      const ref = refById[id];
      const onFront = frontIds.has(id);

      el.addEventListener('click', () => selectNode(id, true));
      el.addEventListener('mouseenter', ev => {
        if (!node) return;
        tip.innerHTML = `
          <div class="tt-head">
            <span>${esc(node.id)} · ${esc(node.title)}</span>
            <span class="node-badge badge-${esc(node.status)}">${onFront ? 'Frontier' : esc(node.statusLabel)}</span>
          </div>
          <div class="tt-row"><span>${esc(track.metricLabel)}</span><b>${pt ? esc(pt.yText) : fmtMetric(track, node.score)}</b></div>
          ${pt ? `<div class="tt-row"><span>X Axis</span><b>${esc(pt.xText)}</b></div>` : ''}
          ${ref ? `<div class="tt-row"><span>Reference</span><b>${esc(ref.label)}</b></div>` : ''}
          <div class="tt-row"><span>Branch</span><b>${esc(node.branch)}</b></div>
          <div class="tt-hint">Click to inspect diff &amp; lesson</div>
        `;
        tip.classList.add('show');
        tip.setAttribute('aria-hidden', 'false');
        moveTip(ev);
      });
      el.addEventListener('mousemove', moveTip);
      el.addEventListener('mouseleave', () => {
        tip.classList.remove('show');
        tip.setAttribute('aria-hidden', 'true');
      });
    });
  }

  /* ---------------- Table View ---------------- */
  function renderTable(pane) {
    const track = currentTrack();
    const list = visibleNodes();
    const byId = nodeMap();
    const baseScore = byId[track.baselineId].score;

    // Tree-indented order
    const kids = {};
    const visIds = new Set(list.map(n => n.id));
    list.forEach(n => {
      const key = (n.parent && visIds.has(n.parent)) ? n.parent : '__root';
      (kids[key] ||= []).push(n);
    });
    const ordered = [];
    const walk = (node, pre, isLast, depth) => {
      ordered.push({ node, prefix: depth ? pre + (isLast ? '└ ' : '├ ') : '' });
      const ks = kids[node.id] || [];
      ks.forEach((k, i) => walk(k, depth ? pre + (isLast ? '  ' : '│ ') : '', i === ks.length - 1, depth + 1));
    };
    (kids.__root || []).forEach(r => walk(r, '', true, 0));

    const headerCols = track.id === 'trackA'
      ? `<th>Experiment / Branch</th><th class="num">Score /100</th><th class="num">vs Parent</th><th>Status</th><th class="num">vs Base</th><th class="num">Latency</th><th class="num">Cost</th>`
      : `<th>Experiment / Branch</th><th class="num">Accuracy</th><th class="num">vs Parent</th><th>Status</th><th class="num">AUROC</th><th class="num">Train Data</th><th class="num">L1 Sparsity</th>`;

    const rowsHtml = ordered.map(({ node, prefix }) => {
      const parent = node.parent ? byId[node.parent] : null;
      const dParent = parent ? node.score - parent.score : null;
      const dBase = node.id === track.baselineId ? null : node.score - baseScore;
      const sel = node.id === state.selectedNodeId ? 'selected' : '';

      const extraCols = track.id === 'trackA'
        ? `<td class="num">${dBase !== null ? `<span class="delta-pill ${deltaClass(dBase)}">${fmtDelta(track, dBase)}</span>` : '–'}</td>
           <td class="num">${esc(node.latencyDisplay)}</td>
           <td class="num">${esc(node.costDisplay)}</td>`
        : `<td class="num"><b>${node.auroc.toFixed(3)}</b></td>
           <td class="num">${esc(node.trainData)}</td>
           <td class="num">${esc(node.sparsityLabel)}</td>`;

      return `<tr class="${sel}" data-node-id="${esc(node.id)}">
        <td>
          <div class="tbl-branch-cell">
            <span class="tbl-tree-pre">${esc(prefix)}</span>
            <div>
              <div class="tbl-title">${esc(node.id)} · ${esc(node.title)}</div>
              <div class="tbl-slug">${esc(node.branch)}</div>
            </div>
          </div>
        </td>
        <td class="num tbl-score">${fmtMetric(track, node.score)}</td>
        <td class="num">${dParent !== null ? `<span class="delta-pill ${deltaClass(dParent)}">${fmtDelta(track, dParent)}</span>` : '<span class="delta-pill flat">root</span>'}</td>
        <td><span class="node-badge badge-${esc(node.status)}">${esc(node.statusLabel)}</span></td>
        ${extraCols}
      </tr>`;
    }).join('');

    pane.innerHTML = `
      <div class="table-viewport">
        <div class="stage-bar">
          <div class="stage-heading">
            <h2>${esc(track.title)} · Ledger</h2>
            <span class="cmd-chip">${list.length} / ${track.nodes.length} branches visible</span>
          </div>
        </div>
        <div class="table-card">
          <table class="exp-table">
            <thead><tr>${headerCols}</tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
      </div>
    `;

    pane.querySelectorAll('tr[data-node-id]').forEach(row => {
      row.addEventListener('click', () => selectNode(row.dataset.nodeId, true));
    });
  }

  /* ---------------- Inspector Drawer ---------------- */
  function renderInspector() {
    const track = currentTrack();
    const byId = nodeMap();
    const visIds = new Set(currentStep().visibleIds);
    let node = byId[state.selectedNodeId];
    if (!node || !visIds.has(node.id)) {
      node = byId[currentStep().focusId] || visibleNodes()[0];
      state.selectedNodeId = node.id;
    }

    const parent = node.parent ? byId[node.parent] : null;
    const dParent = parent ? node.score - parent.score : null;
    const base = byId[track.baselineId];
    const dBase = node.id === track.baselineId ? null : node.score - base.score;
    const children = track.nodes.filter(n => n.parent === node.id && visIds.has(n.id));

    const scoreColor = (node.status === 'winner' || node.status === 'pareto')
      ? 'gold' : node.status === 'killed' ? 'red' : '';

    let metricTiles = '';
    if (track.id === 'trackA') {
      metricTiles = `
        <div class="metric-tile span-2">
          <div>
            <div class="metric-k">${esc(track.metricLabel)} (${node.trials} trials)</div>
            <div class="metric-v ${scoreColor}">${node.score.toFixed(1)}<span style="font-size:14px;color:var(--muted)"> / 100</span></div>
          </div>
          <div style="text-align:right">
            ${dParent !== null ? `<div class="delta-pill ${deltaClass(dParent)}">${fmtDelta(track, dParent)} vs ${esc(parent.id)}</div>` : '<div class="delta-pill flat">Root baseline</div>'}
            ${dBase !== null ? `<div class="metric-sub">${fmtDelta(track, dBase)} vs baseline</div>` : ''}
          </div>
        </div>
        <div class="metric-tile">
          <div class="metric-k">Latency</div>
          <div class="metric-v sm">${esc(node.latencyDisplay)}</div>
          <div class="metric-sub">${node.measuredCost ? 'Measured wall-clock' : 'Compute tier'}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-k">Cost / Variant</div>
          <div class="metric-v sm">${esc(node.costDisplay)}</div>
          <div class="metric-sub">${node.measuredCost ? 'Measured API cost' : 'Compute tier'}</div>
        </div>
      `;
    } else {
      metricTiles = `
        <div class="metric-tile">
          <div class="metric-k">Held-out Acc</div>
          <div class="metric-v ${scoreColor}">${node.score.toFixed(1)}%</div>
          <div class="metric-sub">${dParent !== null ? `${fmtDelta(track, dParent)} vs ${esc(parent.id)}` : 'Null floor (177 pts)'}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-k">Held-out AUROC</div>
          <div class="metric-v ${node.id === 'w4' ? 'gold' : ''}">${node.auroc.toFixed(3)}</div>
          <div class="metric-sub">${parent ? `${(node.auroc - parent.auroc >= 0 ? '+' : '−')}${Math.abs(node.auroc - parent.auroc).toFixed(3)} vs ${esc(parent.id)}` : '97-weight net'}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-k">Training Data</div>
          <div class="metric-v sm">${esc(node.trainData)}</div>
          <div class="metric-sub">${node.needsData ? 'Supervised split' : 'Task card only'}</div>
        </div>
        <div class="metric-tile">
          <div class="metric-k">L1 Sparsity</div>
          <div class="metric-v sm">${esc(node.sparsityLabel)}</div>
          <div class="metric-sub">10→8→1 layer-1</div>
        </div>
      `;
    }

    const diffHtml = node.diff.map(line =>
      `<div class="diff-line ${esc(line.type)}">${esc(line.text)}</div>`
    ).join('');

    const lineageChips = [];
    if (parent && visIds.has(parent.id)) {
      lineageChips.push(`<button type="button" class="lineage-chip" data-jump="${esc(parent.id)}"><span class="dir">← parent</span><b>${esc(parent.id)}</b> ${esc(parent.title)}</button>`);
    }
    children.forEach(ch => {
      lineageChips.push(`<button type="button" class="lineage-chip" data-jump="${esc(ch.id)}"><span class="dir">child →</span><b>${esc(ch.id)}</b> ${esc(ch.title)}</button>`);
    });

    const lessonTone = node.status === 'killed' ? 'killed' : node.status === 'audit' ? 'audit' : '';

    $('inspector-content').innerHTML = `
      <div class="inspector-top">
        <span class="branch-pill" title="${esc(node.branch)}">
          <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="4.5" cy="3.5" r="1.8" stroke="currentColor" stroke-width="1.4"/>
            <circle cx="4.5" cy="12.5" r="1.8" stroke="currentColor" stroke-width="1.4"/>
            <circle cx="11.5" cy="6.5" r="1.8" stroke="currentColor" stroke-width="1.4"/>
            <path d="M4.5 5.3v5.4M4.5 9.5c0-2 7-1 7-1.2" stroke="currentColor" stroke-width="1.4"/>
          </svg>
          <span>${esc(node.id)} · ${esc(node.branch)}</span>
        </span>
        <span class="node-badge badge-${esc(node.status)}">${esc(node.statusLabel)}</span>
        <button class="inspector-close-mobile" id="btn-close-drawer" type="button" aria-label="Close inspector">✕</button>
      </div>

      <h2 class="inspector-title">${esc(node.title)}</h2>

      <div class="hero-metric-box">${metricTiles}</div>

      ${node.statNote ? `<div class="stat-callout">Stat check: ${esc(node.statNote)}</div>` : ''}

      <div class="inspector-section">
        <span class="section-label">Hypothesis</span>
        <p class="section-body">${esc(node.hypothesis)}</p>
      </div>

      <div class="inspector-section">
        <span class="section-label">Branch Diff</span>
        <div class="diff-box">${diffHtml}</div>
      </div>

      <div class="lesson-card ${lessonTone}">
        <span class="section-label">Lesson Learned</span>
        <p>${esc(node.lesson)}</p>
      </div>

      ${lineageChips.length ? `
        <div class="inspector-section">
          <span class="section-label">Git Lineage</span>
          <div class="lineage-row">${lineageChips.join('')}</div>
        </div>
      ` : ''}
    `;

    const closeBtn = $('btn-close-drawer');
    if (closeBtn) closeBtn.addEventListener('click', closeMobileDrawer);

    $('inspector-content').querySelectorAll('[data-jump]').forEach(btn => {
      btn.addEventListener('click', () => selectNode(btn.dataset.jump, false));
    });
  }

  /* ---------------- Actions & State Transitions ---------------- */
  function renderStage() {
    const pane = $('stage-pane');
    $('chart-tooltip').classList.remove('show');
    if (state.view === 'tree') renderTree(pane);
    else if (state.view === 'frontier') renderFrontier(pane);
    else renderTable(pane);
  }

  function renderAll() {
    syncChrome();
    renderInspector();
    renderStage();
  }

  function selectNode(id, openDrawerOnMobile) {
    state.selectedNodeId = id;
    state.justRevealedIds.clear();
    renderInspector();
    renderStage();
    if (openDrawerOnMobile && window.innerWidth <= 960) {
      openMobileDrawer();
    }
  }

  function setTrack(trackId) {
    if (state.trackId === trackId) return;
    state.trackId = trackId;
    const track = currentTrack();
    state.stepIndex = track.steps.length - 1;
    state.selectedNodeId = track.defaultNodeId;
    state.justRevealedIds.clear();
    closeMobileDrawer();
    renderAll();
  }

  function setView(view) {
    if (state.view === view) return;
    state.view = view;
    state.justRevealedIds.clear();
    renderAll();
  }

  function setStep(nextIndex) {
    const track = currentTrack();
    const prevVisible = new Set(currentStep().visibleIds);
    const bounded = ((nextIndex % track.steps.length) + track.steps.length) % track.steps.length;
    state.stepIndex = bounded;

    const nextSt = currentStep();
    state.justRevealedIds = new Set(
      nextSt.visibleIds.filter(id => !prevVisible.has(id) || bounded === 0)
    );
    state.selectedNodeId = nextSt.focusId;
    renderAll();
  }

  function openMobileDrawer() {
    state.mobileDrawerOpen = true;
    $('inspector-pane').classList.add('mobile-open');
    $('drawer-backdrop').classList.add('show');
  }

  function closeMobileDrawer() {
    state.mobileDrawerOpen = false;
    $('inspector-pane').classList.remove('mobile-open');
    $('drawer-backdrop').classList.remove('show');
  }

  function openSkillsModal() {
    $('skills-modal').hidden = false;
    $('btn-close-skills').focus();
  }

  function closeSkillsModal() {
    $('skills-modal').hidden = true;
  }

  /* ---------------- Event Wiring ---------------- */
  $('btn-trackA').addEventListener('click', () => setTrack('trackA'));
  $('btn-trackB').addEventListener('click', () => setTrack('trackB'));
  $('btn-view-tree').addEventListener('click', () => setView('tree'));
  $('btn-view-frontier').addEventListener('click', () => setView('frontier'));
  $('btn-view-table').addEventListener('click', () => setView('table'));

  $('btn-next-step').addEventListener('click', () => {
    const len = currentTrack().steps.length;
    const next = state.stepIndex >= len - 1 ? 0 : state.stepIndex + 1;
    setStep(next);
  });

  $('btn-prev-step').addEventListener('click', () => {
    setStep(state.stepIndex - 1);
  });

  $('drawer-backdrop').addEventListener('click', closeMobileDrawer);
  $('btn-skills').addEventListener('click', openSkillsModal);
  $('btn-close-skills').addEventListener('click', closeSkillsModal);
  $('skills-modal').addEventListener('click', ev => {
    if (ev.target === $('skills-modal')) closeSkillsModal();
  });

  window.addEventListener('resize', () => {
    if (state.view === 'tree') fitDesktopTree();
    if (window.innerWidth > 960 && state.mobileDrawerOpen) closeMobileDrawer();
  });

  window.addEventListener('keydown', ev => {
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const tag = (ev.target && ev.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    if (ev.key === 'Escape') {
      if (!$('skills-modal').hidden) { closeSkillsModal(); return; }
      if (state.mobileDrawerOpen) { closeMobileDrawer(); return; }
      return;
    }
    if (!$('skills-modal').hidden) return;

    if (ev.key === '1') { setView('tree'); }
    else if (ev.key === '2') { setView('frontier'); }
    else if (ev.key === '3') { setView('table'); }
    else if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      const len = currentTrack().steps.length;
      setStep(state.stepIndex >= len - 1 ? 0 : state.stepIndex + 1);
    } else if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      setStep(state.stepIndex - 1);
    } else if (ev.key === 'a' || ev.key === 'A') {
      setTrack('trackA');
    } else if (ev.key === 'b' || ev.key === 'B') {
      setTrack('trackB');
    }
  });

  // Initial render
  renderAll();
})();
