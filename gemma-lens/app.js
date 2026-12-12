(() => {
  "use strict";

  const MODE_COLORS = {
    baseline: "#f4f4f5",
    steer: "#f5c542",
    ablate: "#f87171",
    swap: "#34d399",
  };

  const state = {
    data: null,
    presetIdx: 0,
    view: "terrain", // terrain | heatmap | circuit
    mode: "baseline", // baseline | steer | ablate | swap
    swapVariantIdx: 0, // 0 = primary, 1+ = alternates
    selectedLayer: 12,
    selectedTokenIdx: 0,
    selectedFeatureId: null,
    selectedCircuitNodeId: null,
    camPreset: "iso",
  };

  const dom = {
    modelPill: document.getElementById("model-pill"),
    presetBar: document.getElementById("preset-bar"),
    scenarioTag: document.getElementById("scenario-tag"),
    scenarioDesc: document.getElementById("scenario-desc"),
    tokenRibbon: document.getElementById("token-ribbon"),
    terrainAxisText: document.getElementById("terrain-axis-text"),
    terrainWrap: document.getElementById("terrain-wrap"),
    terrainCanvas: document.getElementById("terrain-canvas"),
    terrainHover: document.getElementById("terrain-hover"),
    heatmapGrid: document.getElementById("heatmap-grid"),
    heatmapTargetPill: document.getElementById("heatmap-target-pill"),
    circuitMetaText: document.getElementById("circuit-meta-text"),
    circuitSvg: document.getElementById("circuit-svg"),
    swapAltBar: document.getElementById("swap-alt-bar"),
    hookBanner: document.getElementById("hook-banner"),
    baselineOutput: document.getElementById("baseline-output"),
    intervenedCard: document.getElementById("intervened-card"),
    intervenedLabel: document.getElementById("intervened-label"),
    intervenedHookTag: document.getElementById("intervened-hook-tag"),
    intervenedOutput: document.getElementById("intervened-output"),
    interventionNote: document.getElementById("intervention-note"),
    inspectorLoc: document.getElementById("inspector-loc"),
    inspectorMetrics: document.getElementById("inspector-metrics"),
    latentList: document.getElementById("latent-list"),
    logitPills: document.getElementById("logit-pills"),
    edgeList: document.getElementById("edge-list"),
    statusLeft: document.getElementById("status-left"),
  };

  function getPreset() {
    return state.data ? state.data.presets[state.presetIdx] : null;
  }

  function getActiveIntervention() {
    const preset = getPreset();
    if (!preset || state.mode === "baseline") return null;
    const base = preset.interventions[state.mode];
    if (!base) return null;
    if (state.mode === "swap" && state.swapVariantIdx > 0 && base.alternates && base.alternates[state.swapVariantIdx - 1]) {
      return base.alternates[state.swapVariantIdx - 1];
    }
    return base;
  }

  function getFeatureTokens(layer, fid) {
    if (!state.data || fid == null) return [];
    return state.data.features[`${layer}:${fid}`] || [];
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatTok(tok) {
    if (tok === " ") return "␣";
    if (tok === "\n") return "↵";
    return tok;
  }

  /* ---------- Color Interpolation ---------- */
  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function activationRGB(norm) {
    const t = Math.max(0, Math.min(1, norm));
    // #1a1f27 -> #277957 -> #6fcf97 -> #ffd45c
    if (t < 0.35) {
      const u = t / 0.35;
      return [Math.round(lerp(26, 39, u)), Math.round(lerp(31, 121, u)), Math.round(lerp(39, 87, u))];
    }
    if (t < 0.72) {
      const u = (t - 0.35) / 0.37;
      return [Math.round(lerp(39, 111, u)), Math.round(lerp(121, 207, u)), Math.round(lerp(87, 151, u))];
    }
    const u = (t - 0.72) / 0.28;
    return [Math.round(lerp(111, 255, u)), Math.round(lerp(207, 212, u)), Math.round(lerp(151, 92, u))];
  }

  function rgbStr(rgb, scale = 1, alpha = 1) {
    const r = Math.max(0, Math.min(255, Math.round(rgb[0] * scale)));
    const g = Math.max(0, Math.min(255, Math.round(rgb[1] * scale)));
    const b = Math.max(0, Math.min(255, Math.round(rgb[2] * scale)));
    return alpha < 1 ? `rgba(${r},${g},${b},${alpha})` : `rgb(${r},${g},${b})`;
  }

  function hexToRgb(hex) {
    const n = parseInt(hex.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  /* ---------- Word-Level Diff Highlighting ---------- */
  function highlightDiff(baselineText, modifiedText) {
    if (!modifiedText || modifiedText === baselineText) {
      return escapeHtml(modifiedText || "");
    }
    const baseWords = baselineText.split(/(\s+)/);
    const modWords = modifiedText.split(/(\s+)/);

    // Simple LCS on word tokens (texts are short, <= 80 words)
    const m = baseWords.length;
    const n = modWords.length;
    const dp = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (baseWords[i] === modWords[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
      }
    }

    const inCommon = new Uint8Array(n);
    let i = 0, j = 0;
    while (i < m && j < n) {
      if (baseWords[i] === modWords[j]) {
        inCommon[j] = 1;
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        i++;
      } else {
        j++;
      }
    }

    let html = "";
    let buf = "";
    const flush = () => {
      if (buf) {
        html += `<span class="diff-added">${escapeHtml(buf)}</span>`;
        buf = "";
      }
    };
    for (let k = 0; k < n; k++) {
      if (inCommon[k]) {
        flush();
        html += escapeHtml(modWords[k]);
      } else {
        buf += modWords[k];
      }
    }
    flush();
    return html;
  }

  /* ---------- Lightweight HiDPI 3D Canvas Terrain Engine ---------- */
  const terrain = {
    cam: { theta: -0.62, phi: 0.90, dist: 24 },
    targetCam: { theta: -0.62, phi: 0.90, dist: 24 },
    dragging: false,
    moved: false,
    lastX: 0,
    lastY: 0,
    hoveredCell: null, // { layer, tokIdx }
    hitPolys: [], // back-to-front sorted, test in reverse
    rafId: 0,
    time: 0,
    pinchDist: null,
  };

  function setCameraPreset(name) {
    state.camPreset = name;
    document.querySelectorAll(".cam-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.cam === name);
    });
    if (name === "iso") {
      terrain.targetCam = { theta: -0.62, phi: 0.90, dist: 24 };
    } else if (name === "top") {
      terrain.targetCam = { theta: 0.0, phi: 0.14, dist: 25 };
    } else if (name === "side") {
      terrain.targetCam = { theta: 0.0, phi: 1.34, dist: 23 };
    }
  }

  function pointInPoly(px, py, pts) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const xi = pts[i][0], yi = pts[i][1];
      const xj = pts[j][0], yj = pts[j][1];
      const intersect = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function renderTerrainFrame(ts) {
    terrain.rafId = requestAnimationFrame(renderTerrainFrame);
    terrain.time = ts * 0.001;

    if (state.view !== "terrain" || !state.data) return;

    // Smooth camera easing
    terrain.cam.theta += (terrain.targetCam.theta - terrain.cam.theta) * 0.14;
    terrain.cam.phi += (terrain.targetCam.phi - terrain.cam.phi) * 0.14;
    terrain.cam.dist += (terrain.targetCam.dist - terrain.cam.dist) * 0.14;

    const canvas = dom.terrainCanvas;
    const wrap = dom.terrainWrap;
    const rect = wrap.getBoundingClientRect();
    const w = Math.max(200, Math.floor(rect.width));
    const h = Math.max(180, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }

    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Subtle radial stage backdrop
    const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.45, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.72);
    bgGrad.addColorStop(0, "#12151b");
    bgGrad.addColorStop(1, "#08090c");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, w, h);

    const preset = getPreset();
    if (!preset) return;

    const tokens = preset.tokens;
    const layers = preset.layers; // [6..17]
    const nTok = tokens.length;
    const nLay = layers.length;
    const maxAct = preset.max_act || 1;

    const spacingX = Math.min(0.68, 15.8 / Math.max(1, nTok));
    const spacingZ = Math.min(0.92, 10.6 / Math.max(1, nLay));
    const halfW = (nTok * spacingX) / 2;
    const halfD = (nLay * spacingZ) / 2;
    const barW = spacingX * 0.72;
    const barD = spacingZ * 0.72;

    // Camera basis vectors looking at target (0, 1.35, 0)
    const targetY = 1.35;
    const { theta, phi, dist } = terrain.cam;
    const sinP = Math.sin(phi), cosP = Math.cos(phi);
    const sinT = Math.sin(theta), cosT = Math.cos(theta);

    const camX = dist * sinP * sinT;
    const camY = targetY + dist * cosP;
    const camZ = dist * sinP * cosT;

    // Forward = normalize(target - cam)
    let fx = -camX, fy = targetY - camY, fz = -camZ;
    const fl = Math.hypot(fx, fy, fz) || 1;
    fx /= fl; fy /= fl; fz /= fl;

    // Right = normalize(forward × worldUp(0,1,0)) = (-fz, 0, fx)
    let rx = -fz, ry = 0, rz = fx;
    const rl = Math.hypot(rx, rz) || 1;
    rx /= rl; rz /= rl;

    // Up = right × forward
    const ux = ry * fz - rz * fy;
    const uy = rz * fx - rx * fz;
    const uz = rx * fy - ry * fx;

    const isNarrow = w < 520;
    const fovScale = Math.min(w, h) * (isNarrow ? 0.96 : 1.18);
    const cx = w * 0.5;
    const cy = h * (isNarrow ? 0.59 : 0.54);

    function project(x, y, z) {
      const dx = x - camX;
      const dy = y - camY;
      const dz = z - camZ;
      const px = dx * rx + dy * ry + dz * rz;
      const py = dx * ux + dy * uy + dz * uz;
      const pz = dx * fx + dy * fy + dz * fz;
      const zSafe = Math.max(0.5, pz);
      const s = fovScale / zSafe;
      return [cx + px * s, cy - py * s, pz];
    }

    // Draw optical base plate
    const pad = 0.75;
    const bp = [
      project(-halfW - pad, 0, -halfD - pad),
      project(halfW + pad, 0, -halfD - pad),
      project(halfW + pad, 0, halfD + pad),
      project(-halfW - pad, 0, halfD + pad),
    ];
    ctx.beginPath();
    ctx.moveTo(bp[0][0], bp[0][1]);
    for (let i = 1; i < 4; i++) ctx.lineTo(bp[i][0], bp[i][1]);
    ctx.closePath();
    ctx.fillStyle = "rgba(18, 21, 28, 0.92)";
    ctx.fill();
    ctx.strokeStyle = "rgba(243, 239, 231, 0.14)";
    ctx.lineWidth = 1;
    ctx.stroke();

    // Subtle grid lines along base
    ctx.strokeStyle = "rgba(243, 239, 231, 0.055)";
    ctx.lineWidth = 1;
    for (let li = 0; li <= nLay; li++) {
      const z = -halfD + li * spacingZ;
      const a = project(-halfW, 0, z);
      const b = project(halfW, 0, z);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }
    for (let ti = 0; ti <= nTok; ti += Math.max(1, Math.floor(nTok / 14))) {
      const x = -halfW + ti * spacingX;
      const a = project(x, 0, -halfD);
      const b = project(x, 0, halfD);
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
    }

    // Prompt vs Generated floor divider line
    const firstGenIdx = tokens.findIndex((t) => t.role === "generated");
    if (firstGenIdx > 0) {
      const divX = -halfW + firstGenIdx * spacingX;
      const a = project(divX, 0.02, -halfD - 0.35);
      const b = project(divX, 0.02, halfD + 0.35);
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = "rgba(111, 207, 151, 0.55)";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.lineTo(b[0], b[1]);
      ctx.stroke();
      ctx.restore();
    }

    // Active intervention layer highlight stripe on floor
    const iv = getActiveIntervention();
    const modeColor = MODE_COLORS[state.mode];
    const modeRgb = hexToRgb(modeColor);

    if (iv) {
      const lIdx = layers.indexOf(iv.layer);
      if (lIdx >= 0) {
        // Higher layer toward -Z (back), lower layer toward +Z (front)
        const zCenter = (nLay - 1 - lIdx - (nLay - 1) / 2) * spacingZ;
        const z0 = zCenter - spacingZ * 0.48;
        const z1 = zCenter + spacingZ * 0.48;
        const strip = [
          project(-halfW - 0.35, 0.02, z0),
          project(halfW + 0.35, 0.02, z0),
          project(halfW + 0.35, 0.02, z1),
          project(-halfW - 0.35, 0.02, z1),
        ];
        ctx.beginPath();
        ctx.moveTo(strip[0][0], strip[0][1]);
        for (let i = 1; i < 4; i++) ctx.lineTo(strip[i][0], strip[i][1]);
        ctx.closePath();
        ctx.fillStyle = rgbStr(modeRgb, 1, 0.17);
        ctx.fill();
        ctx.strokeStyle = rgbStr(modeRgb, 1, 0.65);
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }

    // Layer axis labels on left edge
    ctx.font = "600 10.5px " + getComputedStyle(document.documentElement).getPropertyValue("--font-mono");
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (let li = 0; li < nLay; li += 2) {
      const layer = layers[li];
      const z = (nLay - 1 - li - (nLay - 1) / 2) * spacingZ;
      const p = project(-halfW - 0.65, 0, z);
      ctx.fillStyle = iv && iv.layer === layer ? modeColor : "rgba(168, 163, 152, 0.72)";
      ctx.fillText(`L${layer}`, p[0], p[1]);
    }
    if (iv && (layers.indexOf(iv.layer) % 2 === 1)) {
      const li = layers.indexOf(iv.layer);
      const z = (nLay - 1 - li - (nLay - 1) / 2) * spacingZ;
      const p = project(-halfW - 0.65, 0, z);
      ctx.fillStyle = modeColor;
      ctx.fillText(`L${iv.layer}`, p[0], p[1]);
    }

    // Build all 3D columns & depth-sort back-to-front
    const cols = [];
    for (let li = 0; li < nLay; li++) {
      const layer = layers[li];
      const rowCells = preset.matrix[String(layer)];
      const z = (nLay - 1 - li - (nLay - 1) / 2) * spacingZ;
      for (let ti = 0; ti < nTok; ti++) {
        const cell = rowCells[ti];
        const topItem = cell && cell.length ? cell[0] : null;
        const val = topItem ? topItem[1] : 0;
        const norm = Math.min(1, val / maxAct);
        const x = (ti - (nTok - 1) / 2) * spacingX;

        const isTargetLayer = iv && iv.layer === layer;
        const isTargetPeak = isTargetLayer && iv.peak_token_idx === ti;
        const isSelected = state.selectedLayer === layer && state.selectedTokenIdx === ti;
        const isHovered = terrain.hoveredCell && terrain.hoveredCell.layer === layer && terrain.hoveredCell.tokIdx === ti;

        let barH = Math.max(0.06, Math.pow(norm, 0.76) * 5.6);
        if (isTargetPeak && state.mode === "steer") {
          barH = Math.max(barH * 1.18, 3.8);
        } else if (isTargetPeak && state.mode === "swap") {
          barH = Math.max(barH, 3.5);
        }

        const dx = x - camX;
        const dy = barH * 0.5 - camY;
        const dz = z - camZ;
        const depth = dx * fx + dy * fy + dz * fz;

        cols.push({
          layer,
          ti,
          x,
          z,
          barH,
          norm,
          val,
          topItem,
          depth,
          isTargetLayer,
          isTargetPeak,
          isSelected,
          isHovered,
          isGen: tokens[ti].role === "generated",
        });
      }
    }

    cols.sort((a, b) => b.depth - a.depth);
    terrain.hitPolys = [];

    const pulse = 0.5 + 0.5 * Math.sin(terrain.time * 4.2);
    let beaconSpec = null;

    for (const c of cols) {
      const hx = barW * 0.5;
      const hz = barD * 0.5;
      const x0 = c.x - hx, x1 = c.x + hx;
      const z0 = c.z - hz, z1 = c.z + hz;
      const y0 = 0, y1 = c.barH;

      // 8 corners: bottom 0..3, top 4..7
      const p0 = project(x0, y0, z0);
      const p1 = project(x1, y0, z0);
      const p2 = project(x1, y0, z1);
      const p3 = project(x0, y0, z1);
      const p4 = project(x0, y1, z0);
      const p5 = project(x1, y1, z0);
      const p6 = project(x1, y1, z1);
      const p7 = project(x0, y1, z1);

      let baseRgb = activationRGB(c.norm);
      let alpha = 0.94;
      if (iv) {
        if (c.isTargetPeak) {
          baseRgb = modeRgb;
          alpha = state.mode === "ablate" ? 0.35 : 0.98;
        } else if (c.isTargetLayer) {
          baseRgb = [
            Math.round(lerp(baseRgb[0], modeRgb[0], 0.35)),
            Math.round(lerp(baseRgb[1], modeRgb[1], 0.35)),
            Math.round(lerp(baseRgb[2], modeRgb[2], 0.35)),
          ];
        } else {
          alpha = 0.72;
        }
      }
      if (c.isSelected || c.isHovered) {
        baseRgb = [
          Math.min(255, baseRgb[0] + 45),
          Math.min(255, baseRgb[1] + 45),
          Math.min(255, baseRgb[2] + 45),
        ];
        alpha = 1;
      }

      // Draw visible side faces based on camera relative to pillar center
      const drawFace = (pts, shade, strokeCol) => {
        ctx.beginPath();
        ctx.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
        ctx.closePath();
        ctx.fillStyle = rgbStr(baseRgb, shade, alpha);
        ctx.fill();
        if (strokeCol) {
          ctx.strokeStyle = strokeCol;
          ctx.lineWidth = c.isSelected || c.isTargetPeak ? 1.5 : 0.65;
          ctx.stroke();
        }
      };

      const strokeBase = c.isSelected
        ? "#ffffff"
        : c.isTargetPeak
          ? modeColor
          : c.isHovered
            ? "rgba(255, 255, 255, 0.85)"
            : "rgba(0, 0, 0, 0.32)";

      // Front (+Z) or Back (-Z)
      if (camZ > c.z) {
        drawFace([p3, p2, p6, p7], 0.76, strokeBase);
      } else {
        drawFace([p0, p1, p5, p4], 0.72, strokeBase);
      }
      // Right (+X) or Left (-X)
      if (camX > c.x) {
        drawFace([p2, p1, p5, p6], 0.56, strokeBase);
      } else {
        drawFace([p0, p3, p7, p4], 0.60, strokeBase);
      }
      // Top (+Y)
      drawFace([p4, p5, p6, p7], 1.08, strokeBase);

      // Ablated pillar dashed ghost outline
      if (c.isTargetPeak && state.mode === "ablate") {
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = modeColor;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(p4[0], p4[1]);
        ctx.lineTo(p5[0], p5[1]);
        ctx.lineTo(p6[0], p6[1]);
        ctx.lineTo(p7[0], p7[1]);
        ctx.closePath();
        ctx.stroke();
        ctx.restore();
      }

      if (c.isTargetPeak) {
        beaconSpec = {
          topCenter: project(c.x, c.barH + 0.25, c.z),
          beamTop: project(c.x, c.barH + 1.9, c.z),
          c,
        };
      }

      // Compute compact screen-space bounding quad for hit testing (top + front silhouette)
      const allPts = [p0, p1, p2, p3, p4, p5, p6, p7];
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const pt of allPts) {
        if (pt[0] < minX) minX = pt[0];
        if (pt[0] > maxX) maxX = pt[0];
        if (pt[1] < minY) minY = pt[1];
        if (pt[1] > maxY) maxY = pt[1];
      }
      terrain.hitPolys.push({
        layer: c.layer,
        tokIdx: c.ti,
        box: [minX, minY, maxX, maxY],
        topQuad: [p4, p5, p6, p7],
      });
    }

    // Draw vertical intervention laser beacon & crisp callout pill on top of all bars
    if (beaconSpec && iv) {
      const { topCenter, beamTop } = beaconSpec;
      ctx.save();
      const grad = ctx.createLinearGradient(topCenter[0], topCenter[1], beamTop[0], beamTop[1]);
      grad.addColorStop(0, rgbStr(modeRgb, 1, 0.95));
      grad.addColorStop(1, rgbStr(modeRgb, 1, 0.08));
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(topCenter[0], topCenter[1]);
      ctx.lineTo(beamTop[0], beamTop[1]);
      ctx.stroke();

      // Pulsing ring at pillar crown
      ctx.beginPath();
      ctx.arc(topCenter[0], topCenter[1], 5 + pulse * 4, 0, Math.PI * 2);
      ctx.strokeStyle = rgbStr(modeRgb, 1, 0.9 - pulse * 0.45);
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Floating pill label
      const tagText = state.mode === "swap"
        ? `SWAP L${iv.layer} #${iv.feature_idx} → #${iv.swap_feature_idx}`
        : `${state.mode.toUpperCase()} L${iv.layer} #${iv.feature_idx}`;
      ctx.font = "700 11.5px " + getComputedStyle(document.documentElement).getPropertyValue("--font-mono");
      const tw = ctx.measureText(tagText).width;
      const pw = tw + 16;
      const ph = 24;
      const px = Math.max(10, Math.min(w - pw - 10, beamTop[0] - pw / 2));
      const py = Math.max(isNarrow ? 92 : 48, beamTop[1] - ph - 4);

      ctx.fillStyle = "rgba(10, 10, 10, 0.92)";
      ctx.strokeStyle = modeColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(px, py, pw, ph, 6);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = modeColor;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(tagText, px + pw / 2, py + ph / 2 + 0.5);
      ctx.restore();
    }

    // Draw key token ticks along front edge (+Z)
    ctx.font = "500 10.5px " + getComputedStyle(document.documentElement).getPropertyValue("--font-mono");
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const step = Math.max(1, Math.ceil(nTok / (isNarrow ? 8 : 12)));
    for (let ti = 0; ti < nTok; ti++) {
      const isKey = ti === state.selectedTokenIdx || (iv && iv.peak_token_idx === ti) || ti % step === 0;
      if (!isKey) continue;
      const x = (ti - (nTok - 1) / 2) * spacingX;
      const p = project(x, 0, halfD + 0.65);
      if (p[0] < 24 || p[0] > w - 24 || p[1] > h - 38) continue;
      const txt = formatTok(tokens[ti].text).trim() || "␣";
      ctx.fillStyle = ti === state.selectedTokenIdx
        ? "#ffffff"
        : tokens[ti].role === "generated"
          ? "rgba(111, 207, 151, 0.85)"
          : "rgba(168, 163, 152, 0.62)";
      ctx.fillText(txt.slice(0, 8), p[0], p[1]);
    }
  }

  function pickTerrainHit(clientX, clientY) {
    const rect = dom.terrainCanvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    // Iterate front-to-back (reverse of draw order)
    for (let i = terrain.hitPolys.length - 1; i >= 0; i--) {
      const hp = terrain.hitPolys[i];
      const [minX, minY, maxX, maxY] = hp.box;
      if (x >= minX && x <= maxX && y >= minY && y <= maxY) {
        return { layer: hp.layer, tokIdx: hp.tokIdx, localX: x, localY: y, rect };
      }
    }
    return null;
  }

  function updateTerrainHoverCard(hit) {
    if (!hit) {
      dom.terrainHover.classList.add("hidden");
      return;
    }
    const preset = getPreset();
    if (!preset) return;
    const tok = preset.tokens[hit.tokIdx];
    const cell = preset.matrix[String(hit.layer)][hit.tokIdx];
    const top = cell && cell.length ? cell[0] : null;
    const promoted = top ? getFeatureTokens(hit.layer, top[0]) : [];
    dom.terrainHover.innerHTML = `
      <div class="hover-top">
        <span class="hover-layer">L${hit.layer} · ${escapeHtml(JSON.stringify(tok.text))}</span>
        <span class="hover-score">${top ? top[1].toFixed(1) : "0.0"}</span>
      </div>
      <div class="hover-sub">
        ${top ? `<strong>#${top[0]}</strong> → ${escapeHtml(promoted.join(", "))}` : "No active latent"}
      </div>
    `;
    dom.terrainHover.classList.remove("hidden");
    const left = Math.min(hit.rect.width - 230, Math.max(10, hit.localX + 14));
    const topPx = Math.min(hit.rect.height - 76, Math.max(48, hit.localY - 26));
    dom.terrainHover.style.left = `${left}px`;
    dom.terrainHover.style.top = `${topPx}px`;
  }

  function bindTerrainEvents() {
    const el = dom.terrainCanvas;

    el.addEventListener("pointerdown", (e) => {
      terrain.dragging = true;
      terrain.moved = false;
      terrain.lastX = e.clientX;
      terrain.lastY = e.clientY;
      el.setPointerCapture?.(e.pointerId);
    });

    el.addEventListener("pointermove", (e) => {
      if (terrain.dragging) {
        const dx = e.clientX - terrain.lastX;
        const dy = e.clientY - terrain.lastY;
        if (Math.abs(dx) + Math.abs(dy) > 3) terrain.moved = true;
        terrain.lastX = e.clientX;
        terrain.lastY = e.clientY;
        terrain.targetCam.theta -= dx * 0.008;
        terrain.targetCam.phi = Math.max(0.12, Math.min(1.42, terrain.targetCam.phi - dy * 0.008));
        dom.terrainHover.classList.add("hidden");
        return;
      }
      const hit = pickTerrainHit(e.clientX, e.clientY);
      terrain.hoveredCell = hit ? { layer: hit.layer, tokIdx: hit.tokIdx } : null;
      el.style.cursor = hit ? "pointer" : "grab";
      updateTerrainHoverCard(hit);
    });

    el.addEventListener("pointerup", (e) => {
      if (terrain.dragging && !terrain.moved) {
        const hit = pickTerrainHit(e.clientX, e.clientY);
        if (hit) {
          selectCell(hit.layer, hit.tokIdx, null);
        }
      }
      terrain.dragging = false;
    });

    el.addEventListener("pointerleave", () => {
      terrain.hoveredCell = null;
      dom.terrainHover.classList.add("hidden");
    });

    el.addEventListener("wheel", (e) => {
      e.preventDefault();
      terrain.targetCam.dist = Math.max(12, Math.min(38, terrain.targetCam.dist + e.deltaY * 0.018));
    }, { passive: false });
  }

  /* ---------- 2D Heatmap Renderer ---------- */
  function renderHeatmap() {
    const preset = getPreset();
    if (!preset) return;
    const tokens = preset.tokens;
    const layersDesc = [...preset.layers].reverse(); // L17 -> L6
    const maxAct = preset.max_act || 1;
    const iv = getActiveIntervention();
    const modeColor = MODE_COLORS[state.mode];
    const firstGenIdx = tokens.findIndex((t) => t.role === "generated");

    dom.heatmapTargetPill.textContent = iv
      ? `${state.mode.toUpperCase()} target: L${iv.layer} #${iv.feature_idx}`
      : "Mode: Baseline (no hook)";
    dom.heatmapTargetPill.style.color = iv ? modeColor : "";

    dom.heatmapGrid.style.gridTemplateColumns = `78px repeat(${tokens.length}, minmax(30px, 1fr))`;
    dom.heatmapGrid.style.setProperty("--mode-color", modeColor);

    const frag = document.createDocumentFragment();

    // Header row
    const corner = document.createElement("div");
    corner.className = "hm-row-label";
    corner.textContent = "LAYER";
    frag.appendChild(corner);

    tokens.forEach((tok) => {
      const th = document.createElement("div");
      th.className = `hm-col-head${tok.role === "generated" ? " generated" : ""}${tok.idx === state.selectedTokenIdx ? " selected" : ""}`;
      th.textContent = formatTok(tok.text).trim() || "␣";
      th.title = `#${tok.idx} ${JSON.stringify(tok.text)} (${tok.role})`;
      th.addEventListener("click", () => selectCell(state.selectedLayer, tok.idx, null));
      frag.appendChild(th);
    });

    // Layer rows
    layersDesc.forEach((layer) => {
      const isTargetLayer = iv && iv.layer === layer;
      const metrics = preset.layer_metrics[String(layer)];
      const rl = document.createElement("div");
      rl.className = `hm-row-label${isTargetLayer ? " target-layer" : ""}`;
      rl.innerHTML = `<span>L${layer}</span><span class="hm-l0">L0 ${metrics ? metrics.l0.toFixed(0) : ""}</span>`;
      rl.title = metrics ? `Layer ${layer} · Avg L0=${metrics.l0}, FVU=${metrics.fvu}` : `Layer ${layer}`;
      frag.appendChild(rl);

      const rowCells = preset.matrix[String(layer)];
      tokens.forEach((tok) => {
        const cell = rowCells[tok.idx];
        const top = cell && cell.length ? cell[0] : null;
        const val = top ? top[1] : 0;
        const norm = Math.min(1, val / maxAct);
        const rgb = activationRGB(norm);

        const div = document.createElement("button");
        div.type = "button";
        const isSel = state.selectedLayer === layer && state.selectedTokenIdx === tok.idx;
        const isPeak = isTargetLayer && iv.peak_token_idx === tok.idx;
        div.className = "hm-cell"
          + (isSel ? " selected" : "")
          + (isTargetLayer ? " target-layer" : "")
          + (isPeak ? " target-peak" : "")
          + (tok.idx === firstGenIdx ? " gen-start" : "");
        div.style.background = rgbStr(rgb, 0.92, 0.25 + norm * 0.72);
        if (norm > 0.45 || isPeak) {
          div.textContent = top ? Math.round(val / 100) / 10 + "k" : "";
        }
        const promoted = top ? getFeatureTokens(layer, top[0]).join(", ") : "";
        div.title = `L${layer} · ${JSON.stringify(tok.text)} · #${top ? top[0] : "-"} (${val.toFixed(1)}) → ${promoted}`;
        div.addEventListener("click", () => selectCell(layer, tok.idx, top ? top[0] : null));
        frag.appendChild(div);
      });
    });

    dom.heatmapGrid.innerHTML = "";
    dom.heatmapGrid.appendChild(frag);
  }

  /* ---------- Causal Circuit SVG Renderer ---------- */
  function renderCircuit() {
    const preset = getPreset();
    if (!preset || !preset.circuit) return;
    const circuit = preset.circuit;
    const svg = dom.circuitSvg;
    const iv = getActiveIntervention();
    const modeColor = MODE_COLORS[state.mode];

    dom.circuitMetaText.textContent =
      `Decision token #${circuit.visible_token_idx} (${JSON.stringify(circuit.token_text)}) · ${circuit.nodes.length} nodes · ${circuit.edges.length} virtual edges`;

    const layersDesc = [...new Set(circuit.nodes.map((n) => n.layer))].sort((a, b) => b - a);
    const rowH = 54;
    const padX = 68;
    const padY = 30;
    const width = 760;
    const height = layersDesc.length * rowH + padY * 2;

    const posMap = new Map();
    const rowMeta = [];

    layersDesc.forEach((l, rIdx) => {
      const rowNodes = circuit.nodes.filter((n) => n.layer === l).sort((a, b) => a.rank - b.rank);
      const y = padY + rIdx * rowH;
      const isOut = rowNodes[0] && rowNodes[0].kind === "output";
      rowMeta.push({ layer: l, y, label: isOut ? "LOGITS" : `L${l}` });
      const usableW = width - padX * 2;
      const step = usableW / Math.max(1, rowNodes.length);
      rowNodes.forEach((n, idx) => {
        posMap.set(n.id, { x: padX + step * idx + step / 2, y, node: n });
      });
    });

    const maxW = Math.max(1, ...circuit.edges.map((e) => Math.abs(e.weight)));
    const selId = state.selectedCircuitNodeId;
    const connected = selId ? new Set([selId]) : null;
    if (connected) {
      for (const e of circuit.edges) {
        if (e.source === selId) connected.add(e.target);
        if (e.target === selId) connected.add(e.source);
      }
    }

    let html = "";

    // Horizontal layer lines
    for (const rm of rowMeta) {
      const isTarget = iv && iv.layer === rm.layer;
      html += `<line x1="52" y1="${rm.y}" x2="${width - 14}" y2="${rm.y}" stroke="${isTarget ? modeColor : "rgba(243,239,231,0.08)"}" stroke-dasharray="3 4" stroke-opacity="${isTarget ? 0.55 : 1}"/>`;
      html += `<text x="10" y="${rm.y + 4}" fill="${rm.label === "LOGITS" ? "#74c0fc" : isTarget ? modeColor : "#8b867d"}" font-size="11" font-family="monospace" font-weight="700">${rm.label}</text>`;
    }

    // Edges
    for (const e of circuit.edges) {
      const p1 = posMap.get(e.source);
      const p2 = posMap.get(e.target);
      if (!p1 || !p2) continue;
      const isDirect = !selId || e.source === selId || e.target === selId;
      const norm = Math.min(1, Math.abs(e.weight) / maxW);
      const sw = 0.8 + norm * 3.0;
      const col = e.weight >= 0 ? "#34d399" : "#f87171";
      const op = isDirect ? 0.30 + norm * 0.68 : 0.12;
      const midY = (p1.y + p2.y) / 2;
      html += `<path d="M ${p1.x} ${p1.y - 16} C ${p1.x} ${midY}, ${p2.x} ${midY}, ${p2.x} ${p2.y + 16}" fill="none" stroke="${col}" stroke-width="${sw.toFixed(2)}" stroke-opacity="${op.toFixed(2)}"/>`;
    }

    // Nodes
    const boxW = 152;
    const boxH = 36;
    for (const n of circuit.nodes) {
      const pos = posMap.get(n.id);
      if (!pos) continue;
      const isOut = n.kind === "output";
      const isSel = selId === n.id;
      const isIvFeat = iv && !isOut && n.layer === iv.layer && n.feature_idx === iv.feature_idx;
      const dimmed = connected && !connected.has(n.id);
      const stroke = isSel
        ? "#ffffff"
        : isIvFeat
          ? modeColor
          : isOut
            ? "rgba(96,165,250,0.8)"
            : "rgba(52,211,153,0.5)";
      const fill = isOut ? "#101a29" : isIvFeat ? "rgba(245,197,66,0.14)" : "#15161b";
      const titleText = isOut ? JSON.stringify(n.label) : `L${n.layer} #${n.feature_idx}`;
      const subText = isOut
        ? `${(n.prob * 100).toFixed(1)}% prob`
        : (n.top_tokens || []).slice(0, 2).map((t) => formatTok(t).trim() || "␣").join(" · ");

      html += `
        <g class="circuit-node" data-node-id="${escapeHtml(n.id)}" transform="translate(${(pos.x - boxW / 2).toFixed(1)}, ${(pos.y - boxH / 2).toFixed(1)})" style="cursor:pointer;opacity:${dimmed ? 0.42 : 1}">
          <rect width="${boxW}" height="${boxH}" rx="5" fill="${fill}" stroke="${stroke}" stroke-width="${isSel || isIvFeat ? 2 : 1}"/>
          <text x="8" y="15" fill="${isOut ? "#93c5fd" : "#f4f4f5"}" font-size="11.5" font-family="monospace" font-weight="700">${escapeHtml(titleText)}</text>
          ${!isOut ? `<text x="${boxW - 8}" y="15" text-anchor="end" fill="#a1a1aa" font-size="10.5" font-family="monospace">${n.act.toFixed(0)}</text>` : ""}
          <text x="8" y="29" fill="${isOut ? "#a1a1aa" : "#34d399"}" font-size="10.5" font-family="monospace">${escapeHtml(subText.slice(0, 22))}</text>
        </g>
      `;
    }

    svg.setAttribute("width", String(width));
    svg.setAttribute("height", String(height));
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.innerHTML = html;

    svg.onclick = () => {
      if (state.selectedCircuitNodeId !== null) {
        state.selectedCircuitNodeId = null;
        renderCircuit();
      }
    };

    svg.querySelectorAll(".circuit-node").forEach((g) => {
      g.addEventListener("click", (e) => {
        e.stopPropagation();
        const nid = g.getAttribute("data-node-id");
        state.selectedCircuitNodeId = state.selectedCircuitNodeId === nid ? null : nid;
        const nodeObj = circuit.nodes.find((x) => x.id === nid);
        if (nodeObj && nodeObj.kind === "latent") {
          state.selectedLayer = nodeObj.layer;
          state.selectedTokenIdx = circuit.visible_token_idx;
          state.selectedFeatureId = nodeObj.feature_idx;
          renderInspector();
          renderTokenRibbon();
        }
        renderCircuit();
      });
    });
  }

  /* ---------- Token Ribbon ---------- */
  function renderTokenRibbon() {
    const preset = getPreset();
    if (!preset) return;
    const iv = getActiveIntervention();
    const modeColor = MODE_COLORS[state.mode];
    dom.tokenRibbon.style.setProperty("--mode-color", modeColor);

    const frag = document.createDocumentFragment();
    let insertedDivider = false;

    preset.tokens.forEach((tok) => {
      if (tok.role === "generated" && !insertedDivider) {
        insertedDivider = true;
        const div = document.createElement("span");
        div.className = "tok-divider";
        div.textContent = "OUTPUT →";
        frag.appendChild(div);
      }
      const btn = document.createElement("button");
      btn.type = "button";
      const isPeak = iv && iv.peak_token_idx === tok.idx;
      btn.className = "tok-chip"
        + (tok.role === "generated" ? " generated" : "")
        + (tok.idx === state.selectedTokenIdx ? " selected" : "")
        + (isPeak ? " target-peak" : "");
      btn.textContent = formatTok(tok.text);
      btn.title = `Token #${tok.idx} (${tok.role}): ${JSON.stringify(tok.text)}`;
      btn.addEventListener("click", () => selectCell(state.selectedLayer, tok.idx, null));
      frag.appendChild(btn);
    });

    dom.tokenRibbon.innerHTML = "";
    dom.tokenRibbon.appendChild(frag);
    const activeChip = dom.tokenRibbon.querySelector(".tok-chip.selected");
    if (activeChip) {
      activeChip.scrollIntoView({ inline: "nearest", block: "nearest" });
    }
  }

  /* ---------- Intervention Panel ---------- */
  function renderInterventionPanel() {
    const preset = getPreset();
    if (!preset) return;
    const iv = getActiveIntervention();

    // Update mode button active state
    document.querySelectorAll(".mode-btn").forEach((b) => {
      const active = b.dataset.mode === state.mode;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", String(active));
    });

    // Swap alternate variants (e.g. Geography: Japan -> Tokyo vs India -> New Delhi)
    const swapBase = preset.interventions.swap;
    if (state.mode === "swap" && swapBase && swapBase.alternates && swapBase.alternates.length > 0) {
      const variants = [
        { label: swapBase.label || "Primary Swap", idx: 0 },
        ...swapBase.alternates.map((a, i) => ({ label: a.label || `Alt ${i + 1}`, idx: i + 1 })),
      ];
      dom.swapAltBar.innerHTML = variants
        .map((v) => `<button type="button" class="swap-alt-btn${state.swapVariantIdx === v.idx ? " active" : ""}" data-alt="${v.idx}">${escapeHtml(v.label)}</button>`)
        .join("");
      dom.swapAltBar.classList.remove("hidden");
      dom.swapAltBar.querySelectorAll(".swap-alt-btn").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.swapVariantIdx = Number(btn.dataset.alt);
          syncSelectionToIntervention();
          renderAll();
        });
      });
    } else {
      dom.swapAltBar.classList.add("hidden");
      dom.swapAltBar.innerHTML = "";
    }

    // Hook Banner + Side-by-side comparison
    dom.baselineOutput.textContent = preset.baseline_text;
    dom.intervenedCard.className = "output-card intervened-card" + (iv ? ` mode-${state.mode}` : "");

    if (!iv) {
      dom.hookBanner.className = "hook-banner";
      dom.hookBanner.innerHTML = `
        <span><strong>Baseline forward pass</strong> · no residual-stream hook</span>
        <span class="hook-eq">Tap Steer, Ablate, or Swap →</span>
      `;
      dom.intervenedLabel.textContent = "PROMPT";
      dom.intervenedHookTag.textContent = `${preset.tokens.filter((t) => t.role === "prompt").length} prompt toks`;
      dom.intervenedOutput.textContent = preset.prompt;
      dom.interventionNote.textContent =
        "Explore the 3D terrain or tap Steer (S), Ablate (A), or Swap (W) to apply a real Gemma Scope 2 residual-stream hook and compare outputs side-by-side.";
      return;
    }

    dom.hookBanner.className = `hook-banner ${state.mode}`;
    const srcToks = (iv.feature_tokens || []).slice(0, 3).map((t) => t.trim()).filter(Boolean).join(", ");
    let specHtml = "";
    let eqHtml = "";
    if (state.mode === "steer") {
      specHtml = `<strong>STEER L${iv.layer} #${iv.feature_idx}</strong> (${escapeHtml(srcToks)}) · strength +${iv.strength}`;
      eqHtml = `h ← h + ${iv.strength}·‖h‖·w_dec`;
    } else if (state.mode === "ablate") {
      specHtml = `<strong>ABLATE L${iv.layer} #${iv.feature_idx}</strong> (${escapeHtml(srcToks)}) · peak ${iv.baseline_peak_act}`;
      eqHtml = `h ← h − a_i·w_dec`;
    } else if (state.mode === "swap") {
      const tgtToks = (iv.swap_feature_tokens || []).slice(0, 3).map((t) => t.trim()).filter(Boolean).join(", ");
      specHtml = `<strong>SWAP L${iv.layer} #${iv.feature_idx}</strong> (${escapeHtml(srcToks)}) → <strong>#${iv.swap_feature_idx}</strong> (${escapeHtml(tgtToks)})`;
      eqHtml = `h ← h − a_i·w_src + ${iv.strength}·‖h‖·w_tgt`;
    }
    dom.hookBanner.innerHTML = `<span>${specHtml}</span><span class="hook-eq">${eqHtml}</span>`;

    dom.intervenedLabel.textContent = `${state.mode.toUpperCase()} OUTPUT`;
    dom.intervenedHookTag.textContent = `L${iv.layer} #${iv.feature_idx}${iv.swap_feature_idx != null ? `→#${iv.swap_feature_idx}` : ""}`;
    dom.intervenedOutput.innerHTML = highlightDiff(preset.baseline_text, iv.output_text);
    dom.interventionNote.textContent = iv.summary;
  }

  /* ---------- Feature Inspector ---------- */
  function renderInspector() {
    const preset = getPreset();
    if (!preset) return;
    const layer = state.selectedLayer;
    const tokIdx = Math.max(0, Math.min(preset.tokens.length - 1, state.selectedTokenIdx));
    const tok = preset.tokens[tokIdx];
    const cell = preset.matrix[String(layer)][tokIdx] || [];
    const metrics = preset.layer_metrics[String(layer)] || { l0: 0, fvu: 0 };
    const iv = getActiveIntervention();
    const modeColor = MODE_COLORS[state.mode];

    // Determine primary inspected feature
    let activeFid = state.selectedFeatureId;
    if (activeFid == null) {
      if (iv && iv.layer === layer && iv.peak_token_idx === tokIdx) {
        activeFid = iv.feature_idx;
      } else if (cell.length > 0) {
        activeFid = cell[0][0];
      }
    }

    const activeCellItem = cell.find((x) => x[0] === activeFid);
    const activeScore = activeCellItem
      ? activeCellItem[1]
      : (iv && iv.layer === layer && iv.feature_idx === activeFid ? iv.baseline_peak_act : 0);

    dom.inspectorLoc.textContent = activeFid != null
      ? `L${layer} · #${activeFid}`
      : `L${layer} · tok #${tokIdx}`;

    const freqChip = iv && iv.layer === layer && iv.feature_idx === activeFid && iv.corpus_freq != null
      ? `<span class="metric-chip">Freq <strong>${(iv.corpus_freq * 100).toFixed(3)}%</strong></span>`
      : "";

    dom.inspectorMetrics.innerHTML = `
      <span class="metric-chip">Tok <strong>${escapeHtml(JSON.stringify(tok.text))}</strong> (${tok.role})</span>
      <span class="metric-chip">Act <strong>${activeScore.toFixed(1)}</strong></span>
      <span class="metric-chip">L${layer} L0 <strong>${metrics.l0}</strong></span>
      <span class="metric-chip">FVU <strong>${metrics.fvu.toFixed(3)}</strong></span>
      ${freqChip}
    `;

    // Build latent list (include targeted intervention feature at top if viewing its layer & it wasn't in top-5)
    const displayLatents = cell.map(([fid, val]) => ({ fid, val, injected: false }));
    if (iv && iv.layer === layer && !displayLatents.some((x) => x.fid === iv.feature_idx)) {
      displayLatents.unshift({ fid: iv.feature_idx, val: iv.baseline_peak_act, injected: true });
    }
    if (iv && state.mode === "swap" && iv.layer === layer && iv.swap_feature_idx != null && !displayLatents.some((x) => x.fid === iv.swap_feature_idx)) {
      displayLatents.splice(1, 0, { fid: iv.swap_feature_idx, val: 0, swapTarget: true });
    }

    const maxCellVal = Math.max(1, ...displayLatents.map((x) => x.val), preset.max_act * 0.35);
    dom.latentList.style.setProperty("--mode-color", modeColor);

    if (displayLatents.length === 0) {
      dom.latentList.innerHTML = `<div class="metric-chip">No active JumpReLU latents at L${layer} token #${tokIdx}.</div>`;
    } else {
      dom.latentList.innerHTML = displayLatents.slice(0, 5).map((item) => {
        const toks = getFeatureTokens(layer, item.fid);
        const pct = Math.min(100, (item.val / maxCellVal) * 100);
        const isTarget = iv && iv.layer === layer && (item.fid === iv.feature_idx || item.fid === iv.swap_feature_idx);
        const isSel = item.fid === activeFid;
        const badgeTag = item.swapTarget ? "SWAP TGT" : (item.injected ? state.mode.toUpperCase() : item.val.toFixed(0));
        return `
          <div class="latent-row${isSel ? " active" : ""}${isTarget ? " target-feat" : ""}" data-fid="${item.fid}">
            <span class="latent-id">L${layer} #${item.fid}</span>
            <div class="latent-tokens">
              ${toks.map((t) => `<span class="tok-badge">${escapeHtml(formatTok(t))}</span>`).join("")}
            </div>
            <div class="latent-bar-wrap">
              <span class="latent-val">${badgeTag}</span>
              <div class="latent-bar"><div class="latent-bar-fill" style="width:${pct.toFixed(1)}%"></div></div>
            </div>
          </div>
        `;
      }).join("");

      dom.latentList.querySelectorAll(".latent-row").forEach((row) => {
        row.addEventListener("click", () => {
          state.selectedFeatureId = Number(row.dataset.fid);
          renderInspector();
        });
      });
    }

    // Direct Logit Lens for this (layer, tokIdx)
    const ll = preset.logit_lens[String(layer)][tokIdx] || [];
    dom.logitPills.innerHTML = ll.map(([tStr, prob]) => `
      <div class="logit-item">
        <span class="logit-tok">${escapeHtml(JSON.stringify(tStr))}</span>
        <span class="logit-prob">${(prob * 100).toFixed(1)}%</span>
      </div>
    `).join("");

    // Causal circuit edges connected to active feature (or strongest edges touching selected layer)
    const nodeKey = activeFid != null ? `L${layer}:${activeFid}` : null;
    const allEdges = preset.circuit ? preset.circuit.edges : [];
    const nodeLookup = new Map((preset.circuit ? preset.circuit.nodes : []).map((n) => [n.id, n]));
    const formatNodeId = (nid) => {
      const n = nodeLookup.get(nid);
      if (n && n.kind === "output") return `LOGIT ${JSON.stringify(n.label)}`;
      return nid;
    };
    let matched = nodeKey ? allEdges.filter((e) => e.source === nodeKey || e.target === nodeKey) : [];
    if (matched.length === 0) {
      const prefix = `L${layer}:`;
      matched = allEdges.filter((e) => e.source.startsWith(prefix) || e.target.startsWith(prefix));
    }
    matched = matched.slice().sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight)).slice(0, 4);

    if (matched.length === 0) {
      dom.edgeList.innerHTML = `<div class="metric-chip">Switch to Circuit (C) to inspect token #${preset.circuit.visible_token_idx} paths.</div>`;
    } else {
      dom.edgeList.innerHTML = matched.map((e) => {
        const cls = e.weight >= 0 ? "edge-pos" : "edge-neg";
        const sign = e.weight >= 0 ? "+" : "";
        return `
          <div class="edge-item">
            <span>${escapeHtml(formatNodeId(e.source))} → ${escapeHtml(formatNodeId(e.target))}</span>
            <span class="${cls}">${sign}${e.weight.toFixed(1)}</span>
          </div>
        `;
      }).join("");
    }
  }

  /* ---------- Selection & Navigation Helpers ---------- */
  function selectCell(layer, tokIdx, fid) {
    state.selectedLayer = layer;
    state.selectedTokenIdx = tokIdx;
    state.selectedFeatureId = fid;
    renderTokenRibbon();
    renderInspector();
    if (state.view === "heatmap") renderHeatmap();
  }

  function syncSelectionToIntervention() {
    const preset = getPreset();
    if (!preset) return;
    const iv = getActiveIntervention();
    if (iv) {
      state.selectedLayer = iv.layer;
      state.selectedTokenIdx = iv.peak_token_idx;
      state.selectedFeatureId = iv.feature_idx;
    } else {
      state.selectedLayer = 12;
      state.selectedTokenIdx = preset.circuit ? preset.circuit.visible_token_idx : 0;
      state.selectedFeatureId = null;
    }
  }

  function setPreset(idx) {
    if (!state.data || idx < 0 || idx >= state.data.presets.length) return;
    state.presetIdx = idx;
    state.swapVariantIdx = 0;
    state.selectedCircuitNodeId = null;
    syncSelectionToIntervention();
    renderPresets();
    renderAll();
  }

  function setMode(mode) {
    state.mode = mode;
    state.swapVariantIdx = 0;
    syncSelectionToIntervention();
    renderAll();
  }

  function setView(view) {
    state.view = view;
    document.querySelectorAll(".seg-btn").forEach((b) => {
      const active = b.dataset.view === view;
      b.classList.toggle("active", active);
      b.setAttribute("aria-selected", String(active));
    });
    document.querySelectorAll(".stage-view").forEach((el) => {
      el.classList.toggle("active", el.id === `view-${view}`);
    });
    if (view === "heatmap") renderHeatmap();
    if (view === "circuit") renderCircuit();
  }

  function renderPresets() {
    if (!state.data) return;
    dom.presetBar.innerHTML = state.data.presets.map((p, idx) => `
      <button type="button" class="preset-btn${idx === state.presetIdx ? " active" : ""}" data-idx="${idx}">
        <kbd>${escapeHtml(p.key)}</kbd>
        <span>${escapeHtml(p.short_title)}</span>
      </button>
    `).join("");

    dom.presetBar.querySelectorAll(".preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => setPreset(Number(btn.dataset.idx)));
    });
  }

  function renderAll() {
    const preset = getPreset();
    if (!preset) return;
    dom.scenarioTag.textContent = preset.tag;
    dom.scenarioDesc.textContent = preset.description;
    dom.terrainAxisText.textContent =
      `X: ${preset.tokens.length} Tokens · Z: L${preset.layers[0]}→L${preset.layers[preset.layers.length - 1]} · Y: JumpReLU Act (max ${preset.max_act.toFixed(0)})`;

    renderTokenRibbon();
    renderInterventionPanel();
    renderInspector();
    if (state.view === "heatmap") renderHeatmap();
    if (state.view === "circuit") renderCircuit();
  }

  /* ---------- Event Wiring ---------- */
  function bindControls() {
    document.querySelectorAll(".seg-btn").forEach((b) => {
      b.addEventListener("click", () => setView(b.dataset.view));
    });
    document.querySelectorAll(".cam-btn").forEach((b) => {
      b.addEventListener("click", () => setCameraPreset(b.dataset.cam));
    });
    document.querySelectorAll(".mode-btn").forEach((b) => {
      b.addEventListener("click", () => setMode(b.dataset.mode));
    });

    window.addEventListener("keydown", (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA") return;

      const k = e.key.toLowerCase();
      if (e.shiftKey && e.code === "Digit3") {
        setView("terrain");
      } else if (e.shiftKey && e.code === "Digit2") {
        setView("heatmap");
      } else if (!e.shiftKey && k >= "1" && k <= "5") {
        setPreset(Number(k) - 1);
      } else if (k === "0") {
        setMode("baseline");
      } else if (k === "s") {
        setMode("steer");
      } else if (k === "a") {
        setMode("ablate");
      } else if (k === "w") {
        setMode("swap");
      } else if (k === "t") {
        setView("terrain");
      } else if (k === "h") {
        setView("heatmap");
      } else if (k === "c") {
        setView("circuit");
      } else if (k === "v") {
        const order = ["terrain", "heatmap", "circuit"];
        setView(order[(order.indexOf(state.view) + 1) % order.length]);
      }
    });

    bindTerrainEvents();
  }

  /* ---------- Boot ---------- */
  async function init() {
    bindControls();
    try {
      const res = await fetch("./data/traces.json");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      state.data = await res.json();
      dom.modelPill.textContent = `${state.data.model_id.replace("google/", "")} · ${state.data.sae_width} SAE · L${state.data.layer_start}–L${state.data.layer_end}`;
      dom.statusLeft.textContent = `Measured on ${state.data.model_id} + ${state.data.sae_repo_id} (${state.data.sae_lens} ${state.data.sae_width}, ${state.data.presets.length} presets)`;
      renderPresets();
      syncSelectionToIntervention();
      renderAll();
      terrain.rafId = requestAnimationFrame(renderTerrainFrame);
    } catch (err) {
      dom.scenarioDesc.textContent = `Failed to load ./data/traces.json: ${err.message}`;
    }
  }

  init();
})();
