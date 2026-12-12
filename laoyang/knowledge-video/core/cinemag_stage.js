/* =====================================================================
   老杨魔方 · 4号 / 影图轨 (Cinemag Track v1) & 5号 / 实证轨 (TrueStory Track v1)
   核心渲染引擎 (1080×1920)
   设计哲学：高清实景/一手原件 × 确定性电影运镜 × 黑金/浅纸实证标注层
   4号影图轨 6 大图码融合原语：
     1. cinemag_mask      — 镂空大字开场（text-as-mask 纯净镂空透底图 + 渐显剧照）
     2. cinemag_spotlight — 原件/现场聚光聚焦（push_to + 暗角压暗 + 暖金划重点 + 悬浮批注）
     3. cinemag_parallax  — 2.5D 三层视差舞台（背景/中景主体/前景数据层独立速率）
     4. cinemag_flash     — 闪光三连特写（paparazzi-flash 快门连切 + 爆出核心大数）
     5. cinemag_split     — 双图分屏对照（上下滑入 + 暖金动态标尺 + 反差指标）
     6. cinemag_quote     — 画报金句收尾（压暗电影底图 + 慢速扫光 + 衬线/黑体大金句）
   5号实证轨 4 大实证原语（兼容全部 cinemag_* + 可选 paper_mode 浅色档案纸模式）：
     7. truestory_doc_zoom — 一手原件两段式「提前一秒发现」：全景无遮挡 → 焦点推镜高亮 + 来源口径角标
     8. truestory_callout  — 实证原件/数据卡 + 核心大数 + 错峰批注卡 + 来源口径角标
     9. truestory_contrast — 双证据上下对照 + 反差结论条 + 来源口径角标（兼容深/浅双主题）
    10. truestory_close    — 克制实证收口（3 条事实结论 / 核心判断 + 来源 + 评论区提问）
   ===================================================================== */
(function () {
  const W = 1080, H = 1920;
  // 全局安全边距：左右各留 88px 呼吸空间（可用主栏宽 904px），卡片内再留 32px 内边距
  const SAFE_X = 88;
  const SAFE_W = W - SAFE_X * 2; // 904
  const PAD = 32;

  const PAL = {
    bg: '#090B10',
    panel: '#121620',
    panelAlpha: 'rgba(14,18,26,0.86)',
    gold: '#F59B23',
    goldBright: '#FFD07A',
    goldRgb: '245,155,35',
    accent: '#6CCAD8',
    accentRgb: '108,202,216',
    ivory: '#F5F2EB',
    slate: '#C9C5BC',
    muted: '#8C909C',
    red: '#E85D4A',
    line: 'rgba(255,255,255,0.16)',
    docMount: '#11151E',
    pillText: '#090B10',
    shadow: 'rgba(0,0,0,0.85)',
  };

  // 5号 / 实证轨可选浅色档案纸主题（paper_mode: true）
  const PAPER_PAL = {
    bg: '#F3EFE6',
    panel: '#FFFFFF',
    panelAlpha: 'rgba(255,253,248,0.94)',
    gold: '#C87D14',
    goldBright: '#B86D0B',
    goldRgb: '200,125,20',
    accent: '#1F6E7A',
    accentRgb: '31,110,122',
    ivory: '#151820',
    slate: '#444954',
    muted: '#6C717D',
    red: '#C23B2B',
    line: 'rgba(21,24,32,0.16)',
    docMount: '#FAF7F0',
    pillText: '#FFFFFF',
    shadow: 'rgba(21,24,32,0.14)',
  };

  const cl = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, p) => a + (b - a) * p;
  const easeOut = p => 1 - Math.pow(1 - cl(p), 3);
  const easeInOut = p => {
    const x = cl(p);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  };
  const easeExpo = p => {
    const x = cl(p);
    return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
  };
  const seg = (age, a, b) => cl((age - a) / Math.max(0.02, b - a));

  // ---------- 全局文字安全自适应：先自动缩字，极端超长再省略，绝不越界 ----------
  function fitText(g, text, maxW, startSize, minSize = 20, weight = '800', family = '"NSC", sans-serif') {
    const s = String(text || '').trim();
    const limit = Math.max(40, maxW);
    let fs = startSize;
    g.font = `${weight} ${fs}px ${family}`;
    while (fs > minSize && g.measureText(s).width > limit) {
      fs -= 2;
      g.font = `${weight} ${fs}px ${family}`;
    }
    let out = s;
    if (g.measureText(out).width > limit && out.length > 2) {
      while (out.length > 1 && g.measureText(out + '…').width > limit) {
        out = out.slice(0, -1);
      }
      out += '…';
    }
    return { fs, text: out, width: g.measureText(out).width };
  }

  // ---------- 异步图片缓存与加载等待 ----------
  const IMG_CACHE = new Map();
  function getImg(src) {
    if (!src || typeof src !== 'string') return { img: null, ready: false, promise: null };
    let entry = IMG_CACHE.get(src);
    if (!entry) {
      const im = new Image();
      entry = { img: im, ready: false, failed: false, promise: null };
      entry.promise = new Promise(resolve => {
        im.onload = () => { entry.ready = true; resolve(); };
        im.onerror = () => { entry.failed = true; resolve(); };
      });
      im.src = src;
      IMG_CACHE.set(src, entry);
    }
    return entry;
  }

  // ---------- 防露边电影运镜引擎（保证 scale >= 1 且位移夹在安全余量内） ----------
  function computeCam(mode, age, localT, opts = {}) {
    const p = easeInOut(age);
    const fx = cl(opts.fx != null ? opts.fx : 0.5, 0.12, 0.88);
    const fy = cl(opts.fy != null ? opts.fy : 0.5, 0.12, 0.88);
    let scale = 1.04, tx = 0, ty = 0;

    if (mode === 'dolly_out') {
      scale = lerp(1.18, 1.03, p);
      tx = lerp(0.015, -0.01, p);
      ty = Math.sin(localT * 0.45) * 0.006;
    } else if (mode === 'push_to') {
      scale = lerp(1.04, opts.zoom || 1.34, easeOut(age));
      tx = (0.5 - fx) * (scale - 1.0) * 0.92;
      ty = (0.5 - fy) * (scale - 1.0) * 0.92;
    } else if (mode === 'pan_left') {
      scale = 1.14;
      tx = lerp(0.055, -0.055, p);
      ty = Math.sin(localT * 0.5) * 0.005;
    } else if (mode === 'pan_right') {
      scale = 1.14;
      tx = lerp(-0.055, 0.055, p);
      ty = Math.cos(localT * 0.5) * 0.005;
    } else if (mode === 'handheld') {
      scale = lerp(1.05, 1.11, p);
      tx = Math.sin(localT * 1.15) * 0.009 + Math.cos(localT * 2.3) * 0.004;
      ty = Math.cos(localT * 0.95) * 0.008 + Math.sin(localT * 1.85) * 0.003;
    } else {
      scale = lerp(1.02, 1.15, p);
      tx = Math.sin(localT * 0.4) * 0.008;
      ty = lerp(0.008, -0.012, p);
    }

    scale = Math.max(1.01, scale);
    const maxShift = (scale - 1) / (2 * scale);
    tx = cl(tx, -maxShift, maxShift);
    ty = cl(ty, -maxShift, maxShift);
    return { scale, tx, ty };
  }

  function drawCoverImg(g, img, x, y, w, h, cam, opts = {}) {
    g.save();
    g.beginPath();
    if (opts.radius) roundRectPath(g, x, y, w, h, opts.radius);
    else g.rect(x, y, w, h);
    g.clip();

    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const iw = img.naturalWidth, ih = img.naturalHeight;
      const baseScale = Math.max(w / iw, h / ih);
      const s = baseScale * (cam ? cam.scale : 1.02);
      const dw = iw * s, dh = ih * s;
      const cx = x + w / 2 + (cam ? cam.tx * dw : 0);
      const cy = y + h / 2 + (cam ? cam.ty * dh : 0);
      g.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
    } else {
      const grad = g.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, '#171C28');
      grad.addColorStop(0.5, '#0F131C');
      grad.addColorStop(1, '#1A1510');
      g.fillStyle = grad;
      g.fillRect(x, y, w, h);
    }

    const dim = opts.dim != null ? opts.dim : 0.36;
    if (dim > 0) {
      g.fillStyle = `rgba(9,11,16,${dim})`;
      g.fillRect(x, y, w, h);
    }
    if (opts.goldTint !== false) {
      const gg = g.createLinearGradient(x, y, x + w, y + h);
      gg.addColorStop(0, 'rgba(108,202,216,0.08)');
      gg.addColorStop(0.55, 'rgba(9,11,16,0.02)');
      gg.addColorStop(1, 'rgba(245,155,35,0.14)');
      g.fillStyle = gg;
      g.fillRect(x, y, w, h);
    }
    g.restore();
  }

  // ---------- 5号实证轨专用：一手原件全景无裁切→焦点推镜渲染器 ----------
  function drawDocStageImg(g, img, x, y, w, h, revealP, opts = {}) {
    const P = opts.P || PAL;
    const isPaper = !!opts.isPaper;
    const fx = cl(opts.fx != null ? opts.fx : 0.5, 0.14, 0.86);
    const fy = cl(opts.fy != null ? opts.fy : 0.5, 0.14, 0.86);
    const targetZoom = Math.max(1.12, Number(opts.zoom || 1.38));

    g.save();
    g.beginPath();
    if (opts.radius) roundRectPath(g, x, y, w, h, opts.radius);
    else g.rect(x, y, w, h);
    g.clip();

    // 干净档案装裱底板（无花哨渐变）
    g.fillStyle = P.docMount;
    g.fillRect(x, y, w, h);

    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      const iw = img.naturalWidth, ih = img.naturalHeight;
      const pad = 16;
      const containScale = Math.min((w - pad * 2) / iw, (h - pad * 2) / ih);
      const coverScale = Math.max(w / iw, h / ih);
      // Phase 1 (revealP = 0): 完整 uncropped contain 全景；Phase 2 (revealP -> 1): 平滑推进到焦点
      const s = lerp(containScale, Math.max(containScale * targetZoom, coverScale * 1.06), revealP);
      const dw = iw * s, dh = ih * s;
      const baseCx = x + w / 2;
      const baseCy = y + h / 2;
      const shiftX = (0.5 - fx) * dw * 0.72 * revealP;
      const shiftY = (0.5 - fy) * dh * 0.72 * revealP;
      const maxX = Math.max(0, (dw - w) / 2);
      const maxY = Math.max(0, (dh - h) / 2);
      const cx = baseCx + cl(shiftX, -maxX, maxX);
      const cy = baseCy + cl(shiftY, -maxY, maxY);

      if (revealP < 0.35) {
        g.shadowColor = isPaper ? 'rgba(21,24,32,0.18)' : 'rgba(0,0,0,0.65)';
        g.shadowBlur = 22 * (1 - revealP);
        g.shadowOffsetY = 8 * (1 - revealP);
      }
      g.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
      g.shadowBlur = 0;
      g.shadowOffsetY = 0;

      // 返回焦点在视窗内的实际屏幕坐标，供聚焦框对齐
      const focusScreenX = cx - dw / 2 + fx * dw;
      const focusScreenY = cy - dh / 2 + fy * dh;
      g.restore();
      return { focusScreenX: cl(focusScreenX, x + 90, x + w - 90), focusScreenY: cl(focusScreenY, y + 70, y + h - 70) };
    } else {
      // 无图片时的档案网格兜底底板
      g.strokeStyle = isPaper ? 'rgba(21,24,32,0.08)' : 'rgba(245,155,35,0.10)';
      g.lineWidth = 1;
      for (let gx = x + 40; gx < x + w; gx += 48) {
        g.beginPath(); g.moveTo(gx, y); g.lineTo(gx, y + h); g.stroke();
      }
      for (let gy = y + 40; gy < y + h; gy += 48) {
        g.beginPath(); g.moveTo(x, gy); g.lineTo(x + w, gy); g.stroke();
      }
      g.fillStyle = P.muted;
      g.font = '700 26px "SF Mono", "NSC", monospace';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('PRIMARY EVIDENCE DOCUMENT', x + w / 2, y + h / 2);
      g.restore();
      return { focusScreenX: x + w * fx, focusScreenY: y + h * fy };
    }
  }

  // ---------- 5号实证轨专用：Source & Scope Badge（紧贴证据画框下方） ----------
  function drawSourceScopeBadge(g, x, y, w, d, P, isPaper) {
    const badgeType = String(d.badge_type || d.evidence_type || '').trim();
    const source = String(d.source || '').trim();
    const scope = String(d.scope || '').trim();
    if (!badgeType && !source && !scope) return 0;

    const barH = 44;
    g.save();
    let curX = x;
    if (badgeType) {
      const isPrimary = badgeType.includes('原件') || badgeType.includes('一手');
      const pillColor = isPrimary ? P.gold : P.accent;
      const bf = fitText(g, badgeType, 220, 21, 16, '900', '"NSC", sans-serif');
      const bw = bf.width + 24;
      g.fillStyle = pillColor;
      g.beginPath(); roundRectPath(g, curX, y + 5, bw, 34, 5); g.fill();
      g.fillStyle = P.pillText;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(bf.text, curX + bw / 2, y + 22);
      curX += bw + 14;
    }

    const parts = [];
    if (source) parts.push(`来源：${source}`);
    if (scope) parts.push(`口径：${scope}`);
    if (parts.length) {
      const metaText = parts.join('  |  ');
      const remW = Math.max(120, x + w - curX);
      const mf = fitText(g, metaText, remW, 21, 16, '700', '"SF Mono", "NSC", monospace');
      g.fillStyle = isPaper ? P.slate : P.muted;
      g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText(mf.text, curX, y + 22);
    }
    g.restore();
    return barH;
  }

  function roundRectPath(g, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    g.moveTo(x + rr, y);
    g.arcTo(x + w, y, x + w, y + h, rr);
    g.arcTo(x + w, y + h, x, y + h, rr);
    g.arcTo(x, y + h, x, y, rr);
    g.arcTo(x, y, x + w, y, rr);
    g.closePath();
  }

  function drawCornerBrackets(g, x, y, w, h, len = 22, color = PAL.gold, lw = 3) {
    g.save();
    g.strokeStyle = color;
    g.lineWidth = lw;
    g.lineCap = 'square';
    g.beginPath();
    g.moveTo(x, y + len); g.lineTo(x, y); g.lineTo(x + len, y);
    g.moveTo(x + w - len, y); g.lineTo(x + w, y); g.lineTo(x + w, y + len);
    g.moveTo(x, y + h - len); g.lineTo(x, y + h); g.lineTo(x + len, y + h);
    g.moveTo(x + w - len, y + h); g.lineTo(x + w, y + h); g.lineTo(x + w, y + h - len);
    g.stroke();
    g.restore();
  }

  function wrapLines(g, text, maxW, maxLines = 3) {
    const s = String(text || '').trim();
    if (!s) return [];
    const hard = s.split(/\n|<br\s*\/?>/i);
    const out = [];
    for (const part of hard) {
      let cur = '';
      for (const ch of part) {
        if (g.measureText(cur + ch).width > maxW && cur.length > 0) {
          out.push(cur);
          cur = ch;
          if (out.length >= maxLines) return out;
        } else {
          cur += ch;
        }
      }
      if (cur && out.length < maxLines) out.push(cur);
    }
    return out.slice(0, maxLines);
  }

  function drawHeader(g, kicker, title, p, P = PAL, isPaper = false) {
    if (p <= 0.01) return;
    const ep = easeOut(p);
    g.save();
    g.globalAlpha = ep;
    const x = SAFE_X, y0 = 198 + (1 - ep) * 18;
    if (kicker) {
      g.fillStyle = P.gold;
      g.fillRect(x, y0 - 12, 6, 24);
      const kf = fitText(g, String(kicker).toUpperCase(), SAFE_W - 22, 24, 18, '800', '"SF Mono", "NSC", monospace');
      g.fillStyle = P.goldBright;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(kf.text, x + 18, y0);
    }
    if (title) {
      const tf = fitText(g, title, SAFE_W, 52, 32, '900');
      g.fillStyle = P.ivory;
      g.textAlign = 'left';
      g.textBaseline = 'top';
      if (!isPaper) {
        g.shadowColor = 'rgba(0,0,0,0.85)';
        g.shadowBlur = 16;
      }
      g.fillText(tf.text, x, kicker ? y0 + 24 : y0 - 14);
      g.shadowBlur = 0;
    }
    g.restore();
  }

  // 离屏 canvas 用于 text-as-mask 纯净镂空合成
  let _maskCanvas = null;
  function getMaskCanvas() {
    if (!_maskCanvas) {
      _maskCanvas = document.createElement('canvas');
      _maskCanvas.width = W;
      _maskCanvas.height = H;
    }
    return _maskCanvas;
  }

  // ===================================================================
  // 1. cinemag_mask — 镂空大字开场（纯净镂空零交叉线 / 可选纯色模式 + 剧照视窗）
  // ===================================================================
  function drawMaskShot(g, d, age, localT, imgs) {
    const im = imgs.photo;
    const cam = computeCam(d.camera || 'dolly_in', age, localT);

    drawCoverImg(g, im, 0, 0, W, H, cam, { dim: 0.78 });

    const sweepX = lerp(-240, W + 240, (localT * 0.14) % 1);
    const beam = g.createLinearGradient(sweepX - 180, 0, sweepX + 180, H);
    beam.addColorStop(0, 'rgba(245,155,35,0)');
    beam.addColorStop(0.5, 'rgba(245,155,35,0.08)');
    beam.addColorStop(1, 'rgba(245,155,35,0)');
    g.fillStyle = beam;
    g.fillRect(0, 0, W, H);

    const pHead = 0.72 + 0.28 * easeOut(seg(age, 0.0, 0.12));
    if (d.kicker) {
      g.save();
      g.globalAlpha = pHead;
      const kf = fitText(g, `◆  ${d.kicker}  ◆`, SAFE_W, 26, 18, '800', '"SF Mono", "NSC", monospace');
      g.fillStyle = PAL.goldBright;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(kf.text, W / 2, 236);
      g.restore();
    }

    const maskText = String(d.mask_title || d.title || '深度洞察');
    const rawLines = maskText.includes('|')
      ? maskText.split('|')
      : (maskText.length > 5
          ? [maskText.slice(0, Math.ceil(maskText.length / 2)), maskText.slice(Math.ceil(maskText.length / 2))]
          : [maskText]);

    const pMask = easeExpo(seg(age, 0.0, 0.28));
    const maskScale = lerp(1.06, 1.0, pMask);
    const maxChars = Math.max(...rawLines.map(l => l.length));
    let mfs = maxChars <= 4 ? 196 : (maxChars <= 6 ? 148 : 118);

    const mc = getMaskCanvas();
    const mg = mc.getContext('2d');
    mg.clearRect(0, 0, W, H);
    mg.font = `900 ${mfs}px "NSC", sans-serif`;
    const maxMaskW = SAFE_W - 44;
    while (mfs > 84 && Math.max(...rawLines.map(l => mg.measureText(l).width)) > maxMaskW) {
      mfs -= 6;
      mg.font = `900 ${mfs}px "NSC", sans-serif`;
    }
    const lh = mfs * 1.14;
    const startY = -((rawLines.length - 1) * lh) / 2;

    if (d.mask_style === 'solid') {
      g.save();
      g.globalAlpha = 0.90 + 0.10 * cl(seg(age, 0.0, 0.12));
      g.translate(W / 2, 540);
      g.scale(maskScale, maskScale);
      g.font = `900 ${mfs}px "NSC", sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const grad = g.createLinearGradient(0, -lh, 0, lh);
      grad.addColorStop(0, '#FFF5DC');
      grad.addColorStop(0.5, PAL.goldBright);
      grad.addColorStop(1, PAL.gold);
      g.fillStyle = grad;
      g.shadowColor = 'rgba(0,0,0,0.88)';
      g.shadowBlur = 28;
      g.shadowOffsetY = 12;
      rawLines.forEach((ln, idx) => {
        g.fillText(ln, 0, startY + idx * lh);
      });
      g.restore();
    } else {
      drawCoverImg(mg, im, 0, 260, W, 620, computeCam('dolly_in', age, localT), { dim: 0.04, goldTint: false });
      const tint = mg.createLinearGradient(0, 320, 0, 760);
      tint.addColorStop(0, 'rgba(255,232,182,0.22)');
      tint.addColorStop(0.5, 'rgba(245,155,35,0.10)');
      tint.addColorStop(1, 'rgba(255,210,122,0.18)');
      mg.fillStyle = tint;
      mg.fillRect(0, 260, W, 620);

      mg.save();
      mg.globalCompositeOperation = 'destination-in';
      mg.translate(W / 2, 540);
      mg.scale(maskScale, maskScale);
      mg.font = `900 ${mfs}px "NSC", sans-serif`;
      mg.textAlign = 'center';
      mg.textBaseline = 'middle';
      mg.fillStyle = '#FFFFFF';
      rawLines.forEach((ln, idx) => {
        mg.fillText(ln, 0, startY + idx * lh);
      });
      mg.restore();

      g.save();
      g.globalAlpha = 0.90 + 0.10 * cl(seg(age, 0.0, 0.12));
      g.filter = 'drop-shadow(0 0 1.6px rgba(255,214,136,0.92)) drop-shadow(0 0 18px rgba(245,155,35,0.28)) drop-shadow(0 16px 32px rgba(0,0,0,0.92))';
      g.drawImage(mc, 0, 0);
      g.filter = 'none';
      g.restore();
    }

    const pCard = 0.45 + 0.55 * easeOut(seg(age, 0.0, 0.28));
    if (pCard > 0.01) {
      const cx = SAFE_X, cy = 830 + (1 - pCard) * 32, cw = SAFE_W, ch = 410;
      g.save();
      g.globalAlpha = pCard;
      drawCoverImg(g, im, cx, cy, cw, ch, computeCam('pan_right', age, localT), { dim: 0.24, radius: 10 });
      drawCornerBrackets(g, cx - 6, cy - 6, cw + 12, ch + 12, 26, PAL.gold, 3);

      const gradB = g.createLinearGradient(cx, cy + ch - 180, cx, cy + ch);
      gradB.addColorStop(0, 'rgba(9,11,16,0)');
      gradB.addColorStop(1, 'rgba(9,11,16,0.92)');
      g.fillStyle = gradB;
      g.fillRect(cx, cy + ch - 180, cw, 180);

      if (d.big_num) {
        const nf = fitText(g, d.big_num, cw * 0.48, 76, 44, '900');
        g.fillStyle = PAL.goldBright;
        g.textAlign = 'left';
        g.textBaseline = 'bottom';
        g.fillText(nf.text, cx + PAD, cy + ch - 26);
        if (d.big_label) {
          const remW = cw - PAD * 2 - nf.width - 18;
          const lf = fitText(g, d.big_label, remW, 30, 20, '800');
          g.fillStyle = PAL.ivory;
          g.fillText(lf.text, cx + PAD + nf.width + 18, cy + ch - 34);
        }
      } else if (d.hook_line) {
        const hf = fitText(g, d.hook_line, cw - PAD * 2, 36, 22, '900');
        g.fillStyle = PAL.ivory;
        g.textAlign = 'left';
        g.textBaseline = 'bottom';
        g.fillText(hf.text, cx + PAD, cy + ch - 32);
      }
      if (d.badge) {
        const bf = fitText(g, d.badge, cw * 0.48, 22, 16, '800', '"SF Mono", "NSC", monospace');
        const bw = bf.width + 28;
        g.fillStyle = 'rgba(245,155,35,0.92)';
        g.beginPath(); roundRectPath(g, cx + cw - bw - 22, cy + 20, bw, 38, 4); g.fill();
        g.fillStyle = '#090B10';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(bf.text, cx + cw - bw / 2 - 22, cy + 39);
      }
      g.restore();
    }
  }

  // ===================================================================
  // 2. cinemag_spotlight — 原件/现场聚光聚焦（push_to + 暗角 + 荧光划重点 + 批注）
  // ===================================================================
  function drawSpotlightShot(g, d, age, localT, imgs) {
    const im = imgs.photo;
    drawCoverImg(g, im, 0, 0, W, H, computeCam('dolly_in', age, localT), { dim: 0.86 });
    drawHeader(g, d.kicker || 'EVIDENCE SPOTLIGHT', d.title || '', seg(age, 0.0, 0.18));

    const fx = cl(d.focus_x != null ? d.focus_x : 0.52, 0.2, 0.8);
    const fy = cl(d.focus_y != null ? d.focus_y : 0.48, 0.2, 0.8);
    const pFrame = easeOut(seg(age, 0.04, 0.28));
    const vx = SAFE_X, vy = 316 + (1 - pFrame) * 24, vw = SAFE_W, vh = 610;

    g.save();
    g.globalAlpha = pFrame;

    const cam = computeCam('push_to', seg(age, 0.08, 0.72), localT, { fx, fy, zoom: d.zoom || 1.28 });
    drawCoverImg(g, im, vx, vy, vw, vh, cam, { dim: 0.14, radius: 10 });

    const spotP = easeOut(seg(age, 0.22, 0.56));
    const sx = vx + vw * lerp(0.5, fx, 0.35);
    const sy = vy + vh * lerp(0.5, fy, 0.35);
    g.save();
    g.beginPath(); roundRectPath(g, vx, vy, vw, vh, 10); g.clip();
    const rad = g.createRadialGradient(sx, sy, 120, sx, sy, 560);
    rad.addColorStop(0, 'rgba(9,11,16,0.0)');
    rad.addColorStop(0.55, `rgba(9,11,16,${(0.32 * spotP).toFixed(3)})`);
    rad.addColorStop(1, `rgba(9,11,16,${(0.76 * spotP).toFixed(3)})`);
    g.fillStyle = rad;
    g.fillRect(vx, vy, vw, vh);

    if (spotP > 0.05) {
      const boxW = Math.min(540, vw * 0.62), boxH = 128;
      const bx = cl(sx - boxW / 2, vx + 36, vx + vw - boxW - 36);
      const by = cl(sy - boxH / 2, vy + 36, vy + vh - boxH - 36);
      g.fillStyle = `rgba(245,155,35,${(0.14 * spotP).toFixed(3)})`;
      g.fillRect(bx, by, boxW * spotP, boxH);
      drawCornerBrackets(g, bx, by, boxW, boxH, 20, PAL.goldBright, 3.5);
      if (d.highlight_text) {
        const hf = fitText(g, d.highlight_text, boxW - 40, 32, 20, '900');
        g.fillStyle = '#FFF7E8';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.shadowColor = 'rgba(0,0,0,0.92)'; g.shadowBlur = 12;
        g.fillText(hf.text, bx + boxW / 2, by + boxH / 2);
        g.shadowBlur = 0;
      }
    }
    g.restore();

    g.strokeStyle = 'rgba(245,155,35,0.45)';
    g.lineWidth = 2;
    g.beginPath(); roundRectPath(g, vx, vy, vw, vh, 10); g.stroke();
    if (d.source) {
      const sf = fitText(g, `SOURCE: ${d.source}`, vw, 22, 16, '700', '"SF Mono", "NSC", monospace');
      g.fillStyle = PAL.muted;
      g.textAlign = 'right'; g.textBaseline = 'top';
      g.fillText(sf.text, vx + vw, vy + vh + 12);
    }

    const notes = (d.callouts || []).slice(0, 3);
    notes.forEach((item, idx) => {
      const np = easeOut(seg(age, 0.34 + idx * 0.14, 0.54 + idx * 0.14));
      if (np <= 0.01) return;
      const ny = vy + vh + 54 + idx * 96 + (1 - np) * 18;
      const txt = typeof item === 'string' ? item : `${item.label || ''}${item.val ? ' · ' + item.val : ''}`;
      g.save();
      g.globalAlpha = np;
      g.fillStyle = PAL.panelAlpha;
      g.beginPath(); roundRectPath(g, vx, ny, vw, 78, 8); g.fill();
      g.fillStyle = idx === 0 ? PAL.gold : PAL.accent;
      g.fillRect(vx, ny, 7, 78);
      const nf = fitText(g, txt, vw - PAD * 2, 29, 20, '800');
      g.fillStyle = PAL.ivory;
      g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText(nf.text, vx + PAD, ny + 39);
      g.restore();
    });

    g.restore();
  }

  // ===================================================================
  // 3. cinemag_parallax — 2.5D 三层视差舞台（背景 / 中景主体 / 前景数据层）
  // ===================================================================
  function drawParallaxShot(g, d, age, localT, imgs) {
    const bgIm = imgs.bg_photo || imgs.photo;
    const fgIm = imgs.fg_photo || imgs.photo2 || imgs.photo;
    const p = easeInOut(age);

    const bgCam = { scale: lerp(1.03, 1.11, p), tx: lerp(-0.018, 0.018, p), ty: lerp(0.01, -0.01, p) };
    drawCoverImg(g, bgIm, 0, 0, W, H, bgCam, { dim: 0.68 });

    g.save();
    g.strokeStyle = 'rgba(108,202,216,0.08)';
    g.lineWidth = 1;
    const gridShift = lerp(-24, 24, p);
    for (let gx = 90; gx < W; gx += 120) {
      g.beginPath(); g.moveTo(gx + gridShift, 180); g.lineTo(gx + gridShift, 1340); g.stroke();
    }
    g.restore();

    drawHeader(g, d.kicker || '2.5D DEPTH STAGE', d.title || '', seg(age, 0.0, 0.18));

    const midP = easeOut(seg(age, 0.06, 0.34));
    const mw = 840, mh = 560;
    const mx = cl((W - mw) / 2 + lerp(20, -20, p), SAFE_X, W - SAFE_X - mw);
    const my = 328 + (1 - midP) * 36 + Math.sin(localT * 1.1) * 6;
    g.save();
    g.globalAlpha = midP;
    g.shadowColor = 'rgba(0,0,0,0.82)';
    g.shadowBlur = 46;
    g.shadowOffsetY = 24;
    g.fillStyle = '#0D1018';
    g.beginPath(); roundRectPath(g, mx, my, mw, mh, 14); g.fill();
    g.shadowBlur = 0; g.shadowOffsetY = 0;

    const midCam = computeCam('dolly_in', age, localT);
    drawCoverImg(g, fgIm, mx, my, mw, mh, midCam, { dim: 0.16, radius: 14 });
    drawCornerBrackets(g, mx - 8, my - 8, mw + 16, mh + 16, 26, PAL.gold, 3);
    g.restore();

    const fgP = easeOut(seg(age, 0.20, 0.48));
    const fgShiftX = lerp(-12, 30, p);
    if (fgP > 0.01 && (d.big_num || d.big_label)) {
      const fw = 520;
      const bx = cl(SAFE_X + 12 + fgShiftX, SAFE_X, W - SAFE_X - fw);
      const by = 816 + (1 - fgP) * 28;
      g.save();
      g.globalAlpha = fgP;
      g.fillStyle = 'rgba(11,14,22,0.92)';
      g.beginPath(); roundRectPath(g, bx, by, fw, 152, 10); g.fill();
      g.strokeStyle = PAL.gold; g.lineWidth = 2.5;
      g.beginPath(); roundRectPath(g, bx, by, fw, 152, 10); g.stroke();
      const nf = fitText(g, d.big_num || '', fw - PAD * 2, 70, 42, '900');
      g.fillStyle = PAL.goldBright;
      g.textAlign = 'left'; g.textBaseline = 'top';
      g.fillText(nf.text, bx + PAD, by + 18);
      const lf = fitText(g, d.big_label || '', fw - PAD * 2, 28, 20, '800');
      g.fillStyle = PAL.ivory;
      g.fillText(lf.text, bx + PAD, by + 102);
      g.restore();
    }

    const pts = (d.points || []).slice(0, 3);
    const pw = SAFE_W - 24;
    pts.forEach((pt, idx) => {
      const pp = easeOut(seg(age, 0.34 + idx * 0.14, 0.56 + idx * 0.14));
      if (pp <= 0.01) return;
      const py = 1006 + idx * 96 + (1 - pp) * 18;
      const px = cl(SAFE_X + 12 + lerp(12, -12, p) * (0.6 + idx * 0.2), SAFE_X, W - SAFE_X - pw);
      g.save();
      g.globalAlpha = pp;
      g.fillStyle = PAL.panelAlpha;
      g.beginPath(); roundRectPath(g, px, py, pw, 78, 8); g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1.5;
      g.beginPath(); roundRectPath(g, px, py, pw, 78, 8); g.stroke();
      g.font = '900 24px "SF Mono", monospace';
      g.fillStyle = PAL.gold;
      g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText(`0${idx + 1}`, px + 26, py + 39);
      const pf = fitText(g, pt, pw - 78 - PAD, 29, 20, '800');
      g.fillStyle = PAL.ivory;
      g.fillText(pf.text, px + 78, py + 39);
      g.restore();
    });
  }

  // ===================================================================
  // 4. cinemag_flash — 闪光三连特写（paparazzi-flash 连切 + 定格核心大数）
  // ===================================================================
  function drawFlashShot(g, d, age, localT, imgs) {
    const crops = (d.crops && d.crops.length >= 3) ? d.crops.slice(0, 3) : [
      { fx: 0.32, fy: 0.38, label: '细节特写 01' },
      { fx: 0.68, fy: 0.45, label: '细节特写 02' },
      { fx: 0.50, fy: 0.60, label: '核心聚焦 03' },
    ];
    const pool = [imgs.photo, imgs.photo2 || imgs.photo, imgs.fg_photo || imgs.photo];

    if (age < 0.68) {
      const slot = Math.min(2, Math.floor((age / 0.68) * 3));
      const subAge = ((age / 0.68) * 3) - slot;
      const c = crops[slot];
      const im = pool[slot] || imgs.photo;
      const cam = computeCam('push_to', subAge, localT, { fx: c.fx || 0.5, fy: c.fy || 0.5, zoom: 1.38 });
      drawCoverImg(g, im, 0, 0, W, H, cam, { dim: 0.28 });

      drawCornerBrackets(g, SAFE_X, 240, SAFE_W, 980, 40, 'rgba(255,208,122,0.85)', 3.5);
      g.save();
      g.strokeStyle = 'rgba(255,208,122,0.55)'; g.lineWidth = 2;
      g.beginPath();
      g.moveTo(W / 2 - 22, 730); g.lineTo(W / 2 + 22, 730);
      g.moveTo(W / 2, 708); g.lineTo(W / 2, 752);
      g.stroke();

      g.font = '800 24px "SF Mono", monospace';
      g.fillStyle = PAL.goldBright;
      g.textAlign = 'left'; g.textBaseline = 'top';
      g.fillText(`FRAME 0${slot + 1} / 03`, SAFE_X + PAD, 272);
      if (c.label) {
        const cf = fitText(g, c.label, SAFE_W - PAD * 2, 44, 24, '900');
        g.fillStyle = PAL.ivory;
        g.shadowColor = 'rgba(0,0,0,0.92)'; g.shadowBlur = 16;
        g.fillText(cf.text, SAFE_X + PAD, 1136);
        g.shadowBlur = 0;
      }
      g.restore();

      const flashA = Math.max(0, 1 - subAge * 4.2) * 0.72;
      if (flashA > 0.01) {
        g.fillStyle = `rgba(255,246,228,${flashA.toFixed(3)})`;
        g.fillRect(0, 0, W, H);
      }
    } else {
      const pSlam = easeExpo(seg(age, 0.68, 0.84));
      drawCoverImg(g, pool[2] || imgs.photo, 0, 0, W, H, computeCam('dolly_out', seg(age, 0.68, 1), localT), { dim: 0.76 });
      const flashA = Math.max(0, 1 - seg(age, 0.68, 0.76)) * 0.65;
      if (flashA > 0.01) {
        g.fillStyle = `rgba(255,240,210,${flashA.toFixed(3)})`;
        g.fillRect(0, 0, W, H);
      }
      drawHeader(g, d.kicker || 'KEY NUMBER', d.title || '', 1);
      g.save();
      g.translate(W / 2, 690);
      const sc = lerp(1.22, 1.0, pSlam);
      g.scale(sc, sc);
      g.globalAlpha = pSlam;
      const nf = fitText(g, d.big_num || '4.5%', SAFE_W - 80, 152, 76, '900');
      g.fillStyle = PAL.goldBright;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.shadowColor = 'rgba(245,155,35,0.45)'; g.shadowBlur = 32;
      g.fillText(nf.text, 0, 0);
      g.shadowBlur = 0;

      if (d.verdict || d.big_label) {
        const vf = fitText(g, d.verdict || d.big_label, SAFE_W - 60, 38, 22, '800');
        g.fillStyle = PAL.ivory;
        g.fillText(vf.text, 0, 128);
      }
      g.restore();
    }
  }

  // ===================================================================
  // 5. cinemag_split / truestory_contrast — 双图分屏对照（兼容深/浅双主题 + 来源角标）
  // ===================================================================
  function drawSplitShot(g, d, age, localT, imgs, P = PAL, isPaper = false, showBadge = false) {
    g.fillStyle = P.bg;
    g.fillRect(0, 0, W, H);
    drawHeader(g, d.kicker || (showBadge ? 'EVIDENCE CONTRAST' : 'VISUAL CONTRAST'), d.title || '', seg(age, 0.0, 0.16), P, isPaper);

    const pTop = easeOut(seg(age, 0.05, 0.34));
    const pBot = easeOut(seg(age, 0.16, 0.45));
    const vx = SAFE_X, vw = SAFE_W, topY = 308, panelH = showBadge ? 412 : 440, gap = 22;
    const botY = topY + panelH + gap;

    g.save();
    g.globalAlpha = pTop;
    const txOff = (1 - pTop) * -54;
    drawCoverImg(g, imgs.photo, vx + txOff, topY, vw, panelH, computeCam('dolly_in', age, localT), { dim: isPaper ? 0.18 : 0.34, radius: 10, goldTint: !isPaper });
    drawSplitOverlay(g, vx + txOff, topY, vw, panelH, d.top_tag || d.left_tag || '对照 A', d.top_val || d.left_val || '', d.top_desc || d.left_desc || '', PAL.accent);
    if (isPaper) {
      g.strokeStyle = P.line; g.lineWidth = 2;
      g.beginPath(); roundRectPath(g, vx + txOff, topY, vw, panelH, 10); g.stroke();
    }
    g.restore();

    g.save();
    g.globalAlpha = pBot;
    const bxOff = (1 - pBot) * 54;
    drawCoverImg(g, imgs.photo2 || imgs.photo, vx + bxOff, botY, vw, panelH, computeCam('pan_left', age, localT), { dim: isPaper ? 0.18 : 0.30, radius: 10, goldTint: !isPaper });
    drawSplitOverlay(g, vx + bxOff, botY, vw, panelH, d.bottom_tag || d.right_tag || '对照 B', d.bottom_val || d.right_val || '', d.bottom_desc || d.right_desc || '', PAL.gold);
    if (isPaper) {
      g.strokeStyle = P.line; g.lineWidth = 2;
      g.beginPath(); roundRectPath(g, vx + bxOff, botY, vw, panelH, 10); g.stroke();
    }
    g.restore();

    const pDiv = easeOut(seg(age, 0.28, 0.52));
    if (pDiv > 0.01) {
      const midY = topY + panelH + gap / 2;
      g.save();
      g.strokeStyle = P.goldBright;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(W / 2 - (vw / 2) * pDiv, midY);
      g.lineTo(W / 2 + (vw / 2) * pDiv, midY);
      g.stroke();

      g.translate(W / 2, midY);
      g.fillStyle = isPaper ? '#FFFFFF' : '#090B10';
      g.strokeStyle = P.gold; g.lineWidth = 3;
      g.beginPath(); roundRectPath(g, -46, -24, 92, 48, 24); g.fill(); g.stroke();
      g.font = '900 24px "SF Mono", monospace';
      g.fillStyle = P.goldBright;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(d.vs_label || 'VS', 0, 1);
      g.restore();
    }

    let nextY = botY + panelH + 14;
    if (showBadge) {
      const bh = drawSourceScopeBadge(g, vx, nextY, vw, d, P, isPaper);
      if (bh > 0) nextY += bh + 10;
    }

    const pNote = easeOut(seg(age, 0.46, 0.72));
    if (pNote > 0.01 && d.gap_note) {
      const ny = nextY + 8;
      g.save();
      g.globalAlpha = pNote;
      g.fillStyle = isPaper ? 'rgba(200,125,20,0.12)' : 'rgba(245,155,35,0.14)';
      g.beginPath(); roundRectPath(g, vx, ny, vw, 72, 8); g.fill();
      g.strokeStyle = isPaper ? 'rgba(200,125,20,0.48)' : 'rgba(245,155,35,0.55)'; g.lineWidth = 1.5;
      g.beginPath(); roundRectPath(g, vx, ny, vw, 72, 8); g.stroke();
      const nf = fitText(g, d.gap_note, vw - PAD * 2, 29, 20, '900');
      g.fillStyle = P.goldBright;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(nf.text, W / 2, ny + 36);
      g.restore();
    }
  }

  function drawSplitOverlay(g, x, y, w, h, tag, val, desc, accentColor) {
    const gr = g.createLinearGradient(x, y + h - 190, x, y + h);
    gr.addColorStop(0, 'rgba(9,11,16,0)');
    gr.addColorStop(1, 'rgba(9,11,16,0.90)');
    g.fillStyle = gr;
    g.fillRect(x, y + h - 190, w, 190);

    const tf = fitText(g, tag, w - 80, 24, 18, '800');
    const tw = tf.width + 32;
    g.fillStyle = 'rgba(9,11,16,0.84)';
    g.beginPath(); roundRectPath(g, x + 22, y + 22, tw, 42, 6); g.fill();
    g.strokeStyle = accentColor; g.lineWidth = 2;
    g.beginPath(); roundRectPath(g, x + 22, y + 22, tw, 42, 6); g.stroke();
    g.fillStyle = accentColor;
    g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(tf.text, x + 38, y + 43);

    if (val) {
      const vf = fitText(g, val, w * 0.45, 64, 38, '900');
      g.fillStyle = accentColor;
      g.textAlign = 'left'; g.textBaseline = 'bottom';
      g.fillText(vf.text, x + PAD, y + h - 22);
      if (desc) {
        const remW = w - PAD * 2 - vf.width - 18;
        const df = fitText(g, desc, remW, 29, 20, '800');
        g.fillStyle = PAL.ivory;
        g.fillText(df.text, x + PAD + vf.width + 18, y + h - 30);
      }
    } else if (desc) {
      const df = fitText(g, desc, w - PAD * 2, 33, 22, '800');
      g.fillStyle = PAL.ivory;
      g.textAlign = 'left'; g.textBaseline = 'bottom';
      g.fillText(df.text, x + PAD, y + h - 28);
    }
  }

  // ===================================================================
  // 6. cinemag_quote — 画报金句收尾（压暗电影底图 + 慢扫光 + 大字金句）
  // ===================================================================
  function drawQuoteShot(g, d, age, localT, imgs) {
    const im = imgs.photo;
    drawCoverImg(g, im, 0, 0, W, H, computeCam('dolly_out', age, localT), { dim: 0.72 });

    const sweep = lerp(-200, W + 200, (localT * 0.12) % 1);
    const gl = g.createLinearGradient(sweep - 160, 0, sweep + 160, H);
    gl.addColorStop(0, 'rgba(245,155,35,0)');
    gl.addColorStop(0.5, 'rgba(245,155,35,0.10)');
    gl.addColorStop(1, 'rgba(245,155,35,0)');
    g.fillStyle = gl;
    g.fillRect(0, 0, W, H);

    drawHeader(g, d.kicker || 'EDITORIAL VERDICT', d.title || '', seg(age, 0.0, 0.18));

    g.save();
    g.font = '900 220px Georgia, serif';
    g.fillStyle = 'rgba(245,155,35,0.16)';
    g.textAlign = 'left'; g.textBaseline = 'top';
    g.fillText('“', SAFE_X - 12, 340);
    g.restore();

    const quoteText = String(d.quote || d.verdict || d.title || '');
    g.save();
    let qfs = 54;
    g.font = `900 ${qfs}px "NSC", sans-serif`;
    const lines = d.lines && d.lines.length ? d.lines.map(String) : wrapLines(g, quoteText, SAFE_W, 4);
    while (qfs > 32 && lines.length && Math.max(...lines.map(l => g.measureText(l).width)) > SAFE_W) {
      qfs -= 2;
      g.font = `900 ${qfs}px "NSC", sans-serif`;
    }
    const lineStep = Math.round(qfs * 1.48);
    lines.forEach((ln, idx) => {
      const lp = easeOut(seg(age, 0.12 + idx * 0.12, 0.34 + idx * 0.12));
      if (lp <= 0.01) return;
      const y = 470 + idx * lineStep + (1 - lp) * 20;
      const lf = fitText(g, ln, SAFE_W, qfs, 26, '900');
      g.globalAlpha = lp;
      g.fillStyle = idx === lines.length - 1 ? PAL.goldBright : PAL.ivory;
      g.textAlign = 'left'; g.textBaseline = 'top';
      g.shadowColor = 'rgba(0,0,0,0.88)'; g.shadowBlur = 18;
      g.fillText(lf.text, SAFE_X, y);
      g.shadowBlur = 0;
    });
    g.restore();

    const pFoot = easeOut(seg(age, 0.48, 0.72));
    if (pFoot > 0.01) {
      g.save();
      g.globalAlpha = pFoot;
      const fy = 470 + lines.length * lineStep + 34;
      g.strokeStyle = PAL.gold; g.lineWidth = 3;
      g.beginPath(); g.moveTo(SAFE_X, fy); g.lineTo(SAFE_X + 128 * pFoot, fy); g.stroke();
      if (d.source || d.credit) {
        const sf = fitText(g, d.source || d.credit, SAFE_W - 148, 26, 18, '700');
        g.fillStyle = PAL.slate;
        g.textAlign = 'left'; g.textBaseline = 'middle';
        g.fillText(sf.text, SAFE_X + 148, fy);
      }
      if (d.question) {
        const qy = Math.min(1110, fy + 64);
        g.fillStyle = PAL.panelAlpha;
        g.beginPath(); roundRectPath(g, SAFE_X, qy, SAFE_W, 128, 10); g.fill();
        g.strokeStyle = 'rgba(245,155,35,0.52)'; g.lineWidth = 2;
        g.beginPath(); roundRectPath(g, SAFE_X, qy, SAFE_W, 128, 10); g.stroke();
        g.font = '800 22px "SF Mono", "NSC", monospace';
        g.fillStyle = PAL.gold;
        g.textAlign = 'left'; g.textBaseline = 'top';
        g.fillText('评论区聊聊', SAFE_X + PAD, qy + 22);
        const qf = fitText(g, d.question, SAFE_W - PAD * 2, 31, 22, '900');
        g.fillStyle = PAL.ivory;
        g.fillText(qf.text, SAFE_X + PAD, qy + 62);
      }
      g.restore();
    }
  }

  // ===================================================================
  // 7. truestory_doc_zoom — 5号实证轨核心原语：「提前一秒发现」两段式原件推镜
  //    Phase 1 (localT < reveal_delay): 完整无裁切原件全景（0 压暗，让观众先自己看见原件）
  //    Phase 2 (localT >= reveal_delay): 平滑推镜聚焦 (focus_x, focus_y) + 暖金高亮框 + 轻暗角 + 错峰批注
  // ===================================================================
  function drawTrueStoryDocZoom(g, d, age, localT, dur, imgs, P, isPaper) {
    const im = imgs.photo;
    if (!isPaper && im) {
      drawCoverImg(g, im, 0, 0, W, H, computeCam('dolly_in', age, localT), { dim: 0.90, goldTint: false });
    } else {
      g.fillStyle = P.bg;
      g.fillRect(0, 0, W, H);
    }

    // 首帧即呈现标题（零延迟空屏）
    const headP = 0.78 + 0.22 * easeOut(seg(age, 0.0, 0.14));
    drawHeader(g, d.kicker || 'PRIMARY EVIDENCE', d.title || '', headP, P, isPaper);

    const rawDelay = d.reveal_delay != null ? Number(d.reveal_delay) : 0.8;
    const revealDelay = cl(isNaN(rawDelay) ? 0.8 : rawDelay, 0.2, dur * 0.45);
    const transDur = Math.max(0.45, Math.min(1.05, (dur - revealDelay) * 0.48));
    const revealP = localT < revealDelay ? 0 : easeOut(cl((localT - revealDelay) / transDur, 0, 1));

    const fx = cl(d.focus_x != null ? Number(d.focus_x) : 0.50, 0.16, 0.84);
    const fy = cl(d.focus_y != null ? Number(d.focus_y) : 0.48, 0.16, 0.84);

    const vx = SAFE_X, vy = 312, vw = SAFE_W, vh = 596;
    const frameP = 0.84 + 0.16 * easeOut(seg(age, 0.0, 0.16));

    g.save();
    g.globalAlpha = frameP;

    // 证据原件主舞台（Phase 1 无裁切全景，Phase 2 推镜到焦点）
    const focusPt = drawDocStageImg(g, im, vx, vy, vw, vh, revealP, {
      P, isPaper, fx, fy, zoom: d.zoom || 1.38, radius: 10,
    });

    // Phase 2：轻暗角 + 香槟金高亮聚焦框（Phase 1 保持 0 遮挡）
    if (revealP > 0.02) {
      g.save();
      g.beginPath(); roundRectPath(g, vx, vy, vw, vh, 10); g.clip();
      const sx = focusPt.focusScreenX;
      const sy = focusPt.focusScreenY;
      const rad = g.createRadialGradient(sx, sy, 130, sx, sy, 560);
      if (isPaper) {
        rad.addColorStop(0, 'rgba(21,24,32,0)');
        rad.addColorStop(0.62, `rgba(21,24,32,${(0.14 * revealP).toFixed(3)})`);
        rad.addColorStop(1, `rgba(21,24,32,${(0.42 * revealP).toFixed(3)})`);
      } else {
        rad.addColorStop(0, 'rgba(9,11,16,0)');
        rad.addColorStop(0.58, `rgba(9,11,16,${(0.28 * revealP).toFixed(3)})`);
        rad.addColorStop(1, `rgba(9,11,16,${(0.68 * revealP).toFixed(3)})`);
      }
      g.fillStyle = rad;
      g.fillRect(vx, vy, vw, vh);

      const boxW = Math.min(560, vw * 0.64), boxH = 112;
      const bx = cl(sx - boxW / 2, vx + 30, vx + vw - boxW - 30);
      const by = cl(sy - boxH / 2, vy + 30, vy + vh - boxH - 30);
      g.fillStyle = `rgba(${P.goldRgb},${((isPaper ? 0.18 : 0.16) * revealP).toFixed(3)})`;
      g.fillRect(bx, by, boxW * revealP, boxH);
      drawCornerBrackets(g, bx, by, boxW, boxH, 20, P.goldBright, 3.5);

      if (d.highlight_text) {
        const hf = fitText(g, d.highlight_text, boxW - 36, 30, 20, '900');
        g.fillStyle = isPaper ? '#151820' : '#FFF7E8';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        if (!isPaper) { g.shadowColor = 'rgba(0,0,0,0.92)'; g.shadowBlur = 12; }
        g.fillText(hf.text, bx + boxW / 2, by + boxH / 2);
        g.shadowBlur = 0;
      }
      g.restore();
    }

    // 外框描边
    g.strokeStyle = isPaper ? 'rgba(21,24,32,0.22)' : 'rgba(245,155,35,0.46)';
    g.lineWidth = 2;
    g.beginPath(); roundRectPath(g, vx, vy, vw, vh, 10); g.stroke();

    // 紧贴证据框下方的 Source & Scope Badge
    const badgeH = drawSourceScopeBadge(g, vx, vy + vh + 10, vw, {
      badge_type: d.badge_type || '一手原件',
      source: d.source,
      scope: d.scope,
    }, P, isPaper);

    // 错峰批注卡（在 revealDelay 之后依次滑入，最多 3 条）
    const notes = (d.callouts || []).slice(0, 3);
    const listTop = vy + vh + 22 + badgeH;
    notes.forEach((item, idx) => {
      const startT = revealDelay + 0.12 + idx * 0.42;
      const np = easeOut(cl((localT - startT) / 0.36, 0, 1));
      if (np <= 0.01) return;
      const ny = listTop + idx * 92 + (1 - np) * 16;
      const txt = typeof item === 'string' ? item : `${item.label || ''}${item.val ? ' · ' + item.val : ''}`;
      g.save();
      g.globalAlpha = np;
      g.fillStyle = P.panelAlpha;
      g.beginPath(); roundRectPath(g, vx, ny, vw, 76, 8); g.fill();
      if (isPaper) {
        g.strokeStyle = P.line; g.lineWidth = 1.5;
        g.beginPath(); roundRectPath(g, vx, ny, vw, 76, 8); g.stroke();
      }
      g.fillStyle = idx === 0 ? P.gold : P.accent;
      g.fillRect(vx, ny, 7, 76);
      const nf = fitText(g, txt, vw - PAD * 2, 28, 20, '800');
      g.fillStyle = P.ivory;
      g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText(nf.text, vx + PAD, ny + 38);
      g.restore();
    });

    g.restore();
  }

  // ===================================================================
  // 8. truestory_callout — 5号实证轨：实证数据/原件要点拆解（支持深/浅双主题）
  // ===================================================================
  function drawTrueStoryCallout(g, d, age, localT, imgs, P, isPaper) {
    const im = imgs.photo;
    if (!isPaper && im) {
      drawCoverImg(g, im, 0, 0, W, H, computeCam('dolly_in', age, localT), { dim: 0.88, goldTint: false });
    } else {
      g.fillStyle = P.bg;
      g.fillRect(0, 0, W, H);
    }

    drawHeader(g, d.kicker || 'EVIDENCE CALLOUT', d.title || '', 0.78 + 0.22 * easeOut(seg(age, 0.0, 0.15)), P, isPaper);

    const vx = SAFE_X, vy = 312, vw = SAFE_W, vh = 468;
    const pFrame = easeOut(seg(age, 0.0, 0.22));
    g.save();
    g.globalAlpha = 0.72 + 0.28 * pFrame;

    if (d.doc_fit === 'contain') {
      drawDocStageImg(g, im, vx, vy, vw, vh, 0, { P, isPaper, radius: 10 });
    } else {
      drawCoverImg(g, im, vx, vy, vw, vh, computeCam(d.camera || 'dolly_in', age, localT), {
        dim: isPaper ? 0.14 : 0.22, radius: 10, goldTint: !isPaper,
      });
    }
    g.strokeStyle = isPaper ? 'rgba(21,24,32,0.20)' : 'rgba(245,155,35,0.44)';
    g.lineWidth = 2;
    g.beginPath(); roundRectPath(g, vx, vy, vw, vh, 10); g.stroke();

    // 右下/左下悬浮核心大数卡（如有 big_num）
    if (d.big_num || d.big_label) {
      const bp = easeOut(seg(age, 0.14, 0.38));
      const bw = Math.min(540, vw - 44), bh = 128;
      const bx = vx + 22, by = vy + vh - bh - 22 + (1 - bp) * 18;
      g.save();
      g.globalAlpha = bp;
      g.fillStyle = isPaper ? 'rgba(255,253,248,0.95)' : 'rgba(11,14,22,0.92)';
      g.beginPath(); roundRectPath(g, bx, by, bw, bh, 8); g.fill();
      g.strokeStyle = P.gold; g.lineWidth = 2.5;
      g.beginPath(); roundRectPath(g, bx, by, bw, bh, 8); g.stroke();
      const nf = fitText(g, d.big_num || '', bw - PAD * 2, 60, 36, '900');
      g.fillStyle = P.goldBright;
      g.textAlign = 'left'; g.textBaseline = 'top';
      g.fillText(nf.text, bx + PAD, by + 16);
      if (d.big_label) {
        const lf = fitText(g, d.big_label, bw - PAD * 2, 26, 18, '800');
        g.fillStyle = P.ivory;
        g.fillText(lf.text, bx + PAD, by + 84);
      }
      g.restore();
    }

    const badgeH = drawSourceScopeBadge(g, vx, vy + vh + 10, vw, {
      badge_type: d.badge_type || '数据重绘',
      source: d.source,
      scope: d.scope,
    }, P, isPaper);

    const items = (d.callouts || d.points || []).slice(0, 3);
    const listTop = vy + vh + 24 + badgeH;
    items.forEach((item, idx) => {
      const ip = easeOut(seg(age, 0.24 + idx * 0.14, 0.46 + idx * 0.14));
      if (ip <= 0.01) return;
      const iy = listTop + idx * 96 + (1 - ip) * 18;
      const txt = typeof item === 'string' ? item : `${item.label || ''}${item.val ? ' · ' + item.val : ''}`;
      g.save();
      g.globalAlpha = ip;
      g.fillStyle = P.panelAlpha;
      g.beginPath(); roundRectPath(g, vx, iy, vw, 80, 8); g.fill();
      g.strokeStyle = P.line; g.lineWidth = 1.5;
      g.beginPath(); roundRectPath(g, vx, iy, vw, 80, 8); g.stroke();
      g.font = '900 24px "SF Mono", monospace';
      g.fillStyle = P.gold;
      g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText(`0${idx + 1}`, vx + 26, iy + 40);
      const tf = fitText(g, txt, vw - 78 - PAD, 29, 20, '800');
      g.fillStyle = P.ivory;
      g.fillText(tf.text, vx + 78, iy + 40);
      g.restore();
    });

    g.restore();
  }

  // ===================================================================
  // 9. truestory_close — 5号实证轨：克制实证收口（3 条事实结论 / 核心判断 + 提问）
  // ===================================================================
  function drawTrueStoryClose(g, d, age, localT, imgs, P, isPaper) {
    const im = imgs.photo;
    if (!isPaper && im) {
      drawCoverImg(g, im, 0, 0, W, H, computeCam('dolly_out', age, localT), { dim: 0.84, goldTint: false });
    } else {
      g.fillStyle = P.bg;
      g.fillRect(0, 0, W, H);
    }

    drawHeader(g, d.kicker || 'EVIDENCE SUMMARY', d.title || '回到事实本身', 0.8 + 0.2 * easeOut(seg(age, 0.0, 0.16)), P, isPaper);

    const takeaways = (d.takeaways || []).slice(0, 3);
    let curY = 340;

    if (takeaways.length) {
      takeaways.forEach((tk, idx) => {
        const tp = easeOut(seg(age, 0.08 + idx * 0.14, 0.30 + idx * 0.14));
        if (tp <= 0.01) return;
        const y = curY + idx * 144 + (1 - tp) * 18;
        g.save();
        g.globalAlpha = tp;
        g.fillStyle = P.panelAlpha;
        g.beginPath(); roundRectPath(g, SAFE_X, y, SAFE_W, 122, 10); g.fill();
        g.strokeStyle = P.line; g.lineWidth = 1.5;
        g.beginPath(); roundRectPath(g, SAFE_X, y, SAFE_W, 122, 10); g.stroke();
        g.fillStyle = idx === takeaways.length - 1 ? P.gold : P.accent;
        g.fillRect(SAFE_X, y, 8, 122);

        g.font = '900 22px "SF Mono", monospace';
        g.fillStyle = P.goldBright;
        g.textAlign = 'left'; g.textBaseline = 'top';
        g.fillText(`FACT 0${idx + 1}`, SAFE_X + PAD, y + 20);

        const tf = fitText(g, String(tk), SAFE_W - PAD * 2, 33, 22, '800');
        g.fillStyle = P.ivory;
        g.fillText(tf.text, SAFE_X + PAD, y + 58);
        g.restore();
      });
      curY += takeaways.length * 144 + 28;
    } else {
      const quoteText = String(d.quote || d.verdict || d.title || '');
      g.save();
      let qfs = 50;
      g.font = `900 ${qfs}px "NSC", sans-serif`;
      const lines = d.lines && d.lines.length ? d.lines.map(String) : wrapLines(g, quoteText, SAFE_W, 4);
      while (qfs > 32 && lines.length && Math.max(...lines.map(l => g.measureText(l).width)) > SAFE_W) {
        qfs -= 2;
        g.font = `900 ${qfs}px "NSC", sans-serif`;
      }
      const step = Math.round(qfs * 1.48);
      lines.forEach((ln, idx) => {
        const lp = easeOut(seg(age, 0.10 + idx * 0.12, 0.32 + idx * 0.12));
        if (lp <= 0.01) return;
        const y = curY + 40 + idx * step + (1 - lp) * 18;
        const lf = fitText(g, ln, SAFE_W, qfs, 26, '900');
        g.globalAlpha = lp;
        g.fillStyle = idx === lines.length - 1 ? P.goldBright : P.ivory;
        g.textAlign = 'left'; g.textBaseline = 'top';
        g.fillText(lf.text, SAFE_X, y);
      });
      g.restore();
      curY += 60 + lines.length * step + 30;
    }

    // 来源与口径脚注
    const pFoot = easeOut(seg(age, 0.42, 0.68));
    if (pFoot > 0.01) {
      g.save();
      g.globalAlpha = pFoot;
      if (d.source || d.scope || d.credit) {
        drawSourceScopeBadge(g, SAFE_X, curY, SAFE_W, {
          badge_type: d.badge_type || '实证来源',
          source: d.source || d.credit,
          scope: d.scope,
        }, P, isPaper);
        curY += 64;
      }
      if (d.question) {
        const qy = Math.min(1110, curY + 12);
        g.fillStyle = P.panelAlpha;
        g.beginPath(); roundRectPath(g, SAFE_X, qy, SAFE_W, 128, 10); g.fill();
        g.strokeStyle = isPaper ? 'rgba(200,125,20,0.48)' : 'rgba(245,155,35,0.52)'; g.lineWidth = 2;
        g.beginPath(); roundRectPath(g, SAFE_X, qy, SAFE_W, 128, 10); g.stroke();
        g.font = '800 22px "SF Mono", "NSC", monospace';
        g.fillStyle = P.gold;
        g.textAlign = 'left'; g.textBaseline = 'top';
        g.fillText('评论区聊聊', SAFE_X + PAD, qy + 22);
        const qf = fitText(g, d.question, SAFE_W - PAD * 2, 31, 22, '900');
        g.fillStyle = P.ivory;
        g.fillText(qf.text, SAFE_X + PAD, qy + 62);
      }
      g.restore();
    }
  }

  // ---------- 主入口：window.renderCinemag ----------
  window.renderCinemag = function renderCinemag(t, D, curCard) {
    const canvas = document.getElementById('cm-stage');
    if (!canvas || !curCard) return null;
    const g = canvas.getContext('2d');
    const d = curCard.data || {};
    const t0 = curCard.t0 || 0;
    const t1 = curCard.t1 || (D.dur || 10);
    const dur = Math.max(0.5, t1 - t0);
    const localT = Math.max(0, t - t0);
    const age = cl(localT / dur, 0, 1);

    const isPaper = !!(d.paper_mode != null ? d.paper_mode : D.paperMode);
    const P = isPaper ? PAPER_PAL : PAL;

    // 预加载当前卡片涉及的所有图片
    const keys = ['photo', 'photo2', 'fg_photo', 'bg_photo'];
    const imgs = {};
    const waits = [];
    for (const k of keys) {
      if (d[k]) {
        const e = getImg(d[k]);
        if (e.ready) imgs[k] = e.img;
        else if (!e.failed && e.promise) waits.push(e.promise);
      }
    }

    g.clearRect(0, 0, W, H);
    g.fillStyle = P.bg;
    g.fillRect(0, 0, W, H);

    // 切镜微淡入（首镜 t0===0 瞬间亮起，避免开场 0.2s 空屏拦截）
    const fadeIn = t0 <= 0.01 ? 1 : cl(localT / 0.14, 0, 1);
    g.save();
    g.globalAlpha = fadeIn;

    const kind = curCard.type;
    if (kind === 'truestory_doc_zoom') {
      drawTrueStoryDocZoom(g, d, age, localT, dur, imgs, P, isPaper);
    } else if (kind === 'truestory_callout') {
      drawTrueStoryCallout(g, d, age, localT, imgs, P, isPaper);
    } else if (kind === 'truestory_contrast') {
      drawSplitShot(g, d, age, localT, imgs, P, isPaper, true);
    } else if (kind === 'truestory_close') {
      drawTrueStoryClose(g, d, age, localT, imgs, P, isPaper);
    } else if (kind === 'cinemag_mask') {
      drawMaskShot(g, d, age, localT, imgs);
    } else if (kind === 'cinemag_spotlight') {
      drawSpotlightShot(g, d, age, localT, imgs);
    } else if (kind === 'cinemag_parallax') {
      drawParallaxShot(g, d, age, localT, imgs);
    } else if (kind === 'cinemag_flash') {
      drawFlashShot(g, d, age, localT, imgs);
    } else if (kind === 'cinemag_split') {
      drawSplitShot(g, d, age, localT, imgs, PAL, false, false);
    } else if (kind === 'cinemag_quote') {
      drawQuoteShot(g, d, age, localT, imgs);
    } else {
      drawParallaxShot(g, d, age, localT, imgs);
    }

    g.restore();
    return waits.length ? Promise.all(waits) : null;
  };
})();
