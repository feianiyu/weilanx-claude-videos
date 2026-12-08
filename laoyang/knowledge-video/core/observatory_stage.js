// 老杨魔方 · Observatory Track v1 纯代码光学舞台引擎 (1080×1920)
// 100% 确定性渲染（无 Math.random），8 大原生光学可视化原语 + 永动切伦科夫微粒子底景
(function () {
  const W = 1080, H = 1920;
  const C = {
    bg: '#071219',
    bg2: '#0A1B26',
    cyan: '#38D9FF',
    cyanRgb: '56,217,255',
    coral: '#FF7854',
    coralRgb: '255,120,84',
    gold: '#FFD166',
    goldRgb: '255,209,102',
    ink: '#F0F6FA',
    inkRgb: '240,246,250',
    muted: '#7FA3B8',
  };
  const SANS = '"NSC",-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif';
  const MONO = '"SF Mono","Menlo","JetBrains Mono","Consolas",ui-monospace,monospace';

  const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, u) => a + (b - a) * u;
  const eOut = u => 1 - Math.pow(1 - cl(u), 3);
  const eInOut = u => { const x = cl(u); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const eBack = u => { const x = cl(u); const c1 = 1.45, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };

  // 确定性伪随机（LCG）
  function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  // 预生成 110 颗永动背景光学微粒（零每帧分配）
  const AMB_PARTICLES = (() => {
    const r = makeRng(20261207);
    const arr = [];
    for (let i = 0; i < 110; i++) {
      const isCoral = r() < 0.16;
      arr.push({
        x: r() * W,
        y: r() * H,
        vx: (r() - 0.5) * 18,
        vy: -(16 + r() * 44),
        r: 1.2 + r() * 2.8,
        a: 0.22 + r() * 0.55,
        phase: r() * Math.PI * 2,
        coral: isCoral,
      });
    }
    return arr;
  })();

  // 预生成 150 束开场高速粒子流
  const STREAM_PARTICLES = (() => {
    const r = makeRng(90421);
    const arr = [];
    for (let i = 0; i < 150; i++) {
      const isCoral = r() < 0.22;
      arr.push({
        x0: r() * (W + 300) - 150,
        y0: 260 + r() * 1180,
        speed: 280 + r() * 520,
        len: 36 + r() * 110,
        angle: -0.22 + (r() - 0.5) * 0.08,
        w: 1.0 + r() * 2.2,
        a: 0.24 + r() * 0.62,
        coral: isCoral,
      });
    }
    return arr;
  })();

  // 预生成 3D 光学观测阵列（5x5x5 = 125 节点）
  const ARRAY_NODES = (() => {
    const nodes = [];
    let id = 0;
    for (let gx = -2; gx <= 2; gx++) {
      for (let gy = -2; gy <= 2; gy++) {
        for (let gz = -2; gz <= 2; gz++) {
          nodes.push({ id: id++, gx, gy, gz });
        }
      }
    }
    return nodes;
  })();

  // ---------- 公共光学绘图工具 ----------
  function fitText(g, text, maxW, maxFs, minFs, weight = '900', family = SANS) {
    let fs = maxFs;
    g.font = `${weight} ${fs}px ${family}`;
    while (fs > minFs && g.measureText(text).width > maxW) {
      fs -= 2;
      g.font = `${weight} ${fs}px ${family}`;
    }
    return fs;
  }

  function drawGlowDot(g, x, y, r, rgb, alpha = 1) {
    if (alpha <= 0.005 || r <= 0) return;
    g.save();
    const gr = g.createRadialGradient(x, y, 0, x, y, r * 4.2);
    gr.addColorStop(0, `rgba(${rgb},${cl(alpha)})`);
    gr.addColorStop(0.28, `rgba(${rgb},${cl(alpha * 0.52)})`);
    gr.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = gr;
    g.beginPath();
    g.arc(x, y, r * 4.2, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = `rgba(240,250,255,${cl(alpha * 0.95)})`;
    g.beginPath();
    g.arc(x, y, r * 0.65, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  function drawPill(g, x, y, text, opts = {}) {
    const rgb = opts.rgb || C.cyanRgb;
    const textCol = opts.textCol || C.ink;
    const fs = opts.fs || 24;
    const align = opts.align || 'center';
    const alpha = opts.alpha !== undefined ? opts.alpha : 1;
    const solid = !!opts.solid;
    if (alpha <= 0.01) return;
    g.save();
    g.globalAlpha = cl(alpha);
    g.font = `800 ${fs}px ${SANS}`;
    const tw = g.measureText(text).width;
    const padX = opts.padX || 22;
    const h = opts.h || (fs + 20);
    const w = tw + padX * 2;
    let rx = x - w / 2;
    if (align === 'left') rx = x;
    else if (align === 'right') rx = x - w;
    const ry = y - h / 2;

    g.beginPath();
    g.roundRect(rx, ry, w, h, h / 2);
    if (solid) {
      g.fillStyle = `rgba(${rgb},0.96)`;
      g.shadowColor = `rgba(${rgb},0.55)`;
      g.shadowBlur = 20;
      g.fill();
    } else {
      g.fillStyle = `rgba(${rgb},0.12)`;
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = `rgba(${rgb},0.55)`;
      g.stroke();
    }
    g.shadowBlur = 0;
    g.fillStyle = solid ? '#071219' : textCol;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, rx + w / 2, y + 1);
    g.restore();
  }

  function drawHeader(g, data, p) {
    const a = eOut(cl(p / 0.22));
    if (a <= 0.01) return;
    const dy = (1 - a) * 16;
    g.save();
    g.globalAlpha = a;
    const kicker = String(data.kicker || '').trim();
    const title = String(data.title || '').trim();
    let curY = 172 + dy;
    if (kicker) {
      g.font = `700 23px ${MONO}`;
      g.fillStyle = `rgba(${C.cyanRgb},0.86)`;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(kicker.toUpperCase(), 72, curY);
      curY += 54;
    }
    if (title) {
      fitText(g, title, 936, 56, 34, '900', SANS);
      g.fillStyle = C.ink;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(title, 72, curY);
    }
    g.restore();
  }

  function drawFooterNote(g, text, p, y = 1330) {
    if (!text) return;
    const a = eOut(cl((p - 0.35) / 0.28));
    if (a <= 0.01) return;
    g.save();
    g.globalAlpha = a;
    fitText(g, text, 920, 28, 20, '700', SANS);
    g.fillStyle = `rgba(${C.inkRgb},0.68)`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, W / 2, y);
    g.restore();
  }

  // ---------- 永动深渊背景微粒子层（保证全片 0%–100% 永不静止） ----------
  function drawAmbient(g, t, curCard) {
    g.clearRect(0, 0, W, H);
    const ctype = curCard ? curCard.type : '';
    const speedMult = ctype === 'obs_stream' ? 2.1 : (ctype === 'obs_close' ? 0.55 : (ctype === 'obs_ledger' ? 0.72 : 1.0));

    // 深渊径向光晕缓慢呼吸
    const breath = 0.5 + 0.5 * Math.sin(t * 0.75);
    const gx = W * (0.50 + 0.08 * Math.sin(t * 0.28));
    const gy = H * (0.43 + 0.04 * Math.cos(t * 0.34));
    const rad = g.createRadialGradient(gx, gy, 20, gx, gy, 760);
    rad.addColorStop(0, `rgba(${C.cyanRgb},${(0.085 + 0.03 * breath).toFixed(4)})`);
    rad.addColorStop(0.52, `rgba(14,42,60,${(0.06 + 0.02 * breath).toFixed(4)})`);
    rad.addColorStop(1, 'rgba(7,18,25,0)');
    g.fillStyle = rad;
    g.fillRect(0, 0, W, H);

    // 极微弱斜向切伦科夫光束（缓慢扫过主视区 y:480..1240）
    g.save();
    const beamX = ((t * 52) % (W + 640)) - 320;
    const beam = g.createLinearGradient(beamX - 180, 320, beamX + 180, 1420);
    beam.addColorStop(0, 'rgba(56,217,255,0)');
    beam.addColorStop(0.5, 'rgba(56,217,255,0.032)');
    beam.addColorStop(1, 'rgba(56,217,255,0)');
    g.fillStyle = beam;
    g.beginPath();
    g.moveTo(beamX - 120, 260);
    g.lineTo(beamX + 120, 260);
    g.lineTo(beamX + 340, 1460);
    g.lineTo(beamX + 100, 1460);
    g.closePath();
    g.fill();
    g.restore();

    // 左右边缘极细光学深度刻度（无边框、极低透明）
    g.save();
    g.strokeStyle = `rgba(${C.cyanRgb},0.11)`;
    g.lineWidth = 1;
    const scrollTick = (t * 16 * speedMult) % 48;
    for (let y = 260; y < 1420; y += 48) {
      const yy = y - scrollTick;
      if (yy < 240 || yy > 1430) continue;
      const major = Math.round(y / 48) % 4 === 0;
      const len = major ? 16 : 8;
      g.beginPath();
      g.moveTo(28, yy); g.lineTo(28 + len, yy);
      g.moveTo(W - 28, yy); g.lineTo(W - 28 - len, yy);
      g.stroke();
    }
    g.restore();

    // 110 颗连续飘动的切伦科夫微粒子
    for (let i = 0; i < AMB_PARTICLES.length; i++) {
      const pt = AMB_PARTICLES[i];
      const px = ((pt.x + pt.vx * t * speedMult) % W + W) % W;
      const py = ((pt.y + pt.vy * t * speedMult) % H + H) % H;
      const tw = 0.55 + 0.45 * Math.sin(t * 2.2 + pt.phase);
      const a = pt.a * tw;
      const rgb = pt.coral ? C.coralRgb : C.cyanRgb;
      g.fillStyle = `rgba(${rgb},${a.toFixed(3)})`;
      g.beginPath();
      g.arc(px, py, pt.r, 0, Math.PI * 2);
      g.fill();
      if (pt.r > 2.6) {
        g.fillStyle = `rgba(${rgb},${(a * 0.24).toFixed(3)})`;
        g.beginPath();
        g.arc(px, py, pt.r * 3.1, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  // =========================================================================
  // 1. obs_stream：开场钩子 —— 高速切伦科夫粒子流穿透 3D 细线线框轮廓 + 巨字暴击
  // =========================================================================
  function drawObsStream(g, data, p, localT, globalT) {
    drawHeader(g, data, p);

    const cx = W / 2, cy = 790;
    // 1. 高速穿透粒子流（在 t=0.0 立即满场流动，确保 t=0.2s 高亮活度）
    g.save();
    for (let i = 0; i < STREAM_PARTICLES.length; i++) {
      const sp = STREAM_PARTICLES[i];
      const dist = (sp.x0 + globalT * sp.speed) % (W + 460) - 230;
      const dx = Math.cos(sp.angle);
      const dy = Math.sin(sp.angle);
      const x1 = dist;
      const y1 = sp.y0 + (dist - W / 2) * dy;
      const x0 = x1 - dx * sp.len;
      const y0 = y1 - dy * sp.len;
      const rgb = sp.coral ? C.coralRgb : C.cyanRgb;
      const grad = g.createLinearGradient(x0, y0, x1, y1);
      grad.addColorStop(0, `rgba(${rgb},0)`);
      grad.addColorStop(0.7, `rgba(${rgb},${(sp.a * 0.65).toFixed(3)})`);
      grad.addColorStop(1, `rgba(240,250,255,${sp.a.toFixed(3)})`);
      g.strokeStyle = grad;
      g.lineWidth = sp.w;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    }
    g.restore();

    // 2. 中心 3D 细线几何线框轮廓（旋转的双层八面体/国库棱柱，无边框纯线框）
    g.save();
    const rotY = globalT * 0.45;
    const rotX = 0.32 + Math.sin(globalT * 0.6) * 0.08;
    const cosY = Math.cos(rotY), sinY = Math.sin(rotY);
    const cosX = Math.cos(rotX), sinX = Math.sin(rotX);

    function proj(x, y, z, scale = 250) {
      const x1 = x * cosY - z * sinY;
      const z1 = x * sinY + z * cosY;
      const y2 = y * cosX - z1 * sinX;
      const z2 = y * sinX + z1 * cosX;
      const f = 820 / (820 + z2 * scale);
      return [cx + x1 * scale * f, cy + y2 * scale * f, z2];
    }

    // 外层细线立方棱柱 + 内层珊瑚橙预警线框
    const cubeVerts = [
      [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
      [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1],
    ];
    const edges = [
      [0, 1], [1, 2], [2, 3], [3, 0],
      [4, 5], [5, 6], [6, 7], [7, 4],
      [0, 4], [1, 5], [2, 6], [3, 7],
    ];
    const pOuter = cubeVerts.map(v => proj(v[0], v[1] * 1.15, v[2], 215));
    const pInner = cubeVerts.map(v => proj(v[0] * 0.56, v[1] * 0.64, v[2] * 0.56, 215));

    // 外层冰蓝发光细线
    g.strokeStyle = `rgba(${C.cyanRgb},0.55)`;
    g.lineWidth = 2;
    g.shadowColor = `rgba(${C.cyanRgb},0.65)`;
    g.shadowBlur = 14;
    for (const [a, b] of edges) {
      g.beginPath();
      g.moveTo(pOuter[a][0], pOuter[a][1]);
      g.lineTo(pOuter[b][0], pOuter[b][1]);
      g.stroke();
    }
    // 内层珊瑚橙脉冲细线
    g.strokeStyle = `rgba(${C.coralRgb},0.72)`;
    g.lineWidth = 1.8;
    g.shadowColor = `rgba(${C.coralRgb},0.75)`;
    g.shadowBlur = 16;
    for (const [a, b] of edges) {
      g.beginPath();
      g.moveTo(pInner[a][0], pInner[a][1]);
      g.lineTo(pInner[b][0], pInner[b][1]);
      g.stroke();
    }
    g.shadowBlur = 0;

    // 顶点光学粒子
    for (const pt of pOuter) drawGlowDot(g, pt[0], pt[1], 3.2, C.cyanRgb, 0.85);
    for (const pt of pInner) drawGlowDot(g, pt[0], pt[1], 2.8, C.coralRgb, 0.90);

    // 中心径向暗晕托住巨字（无边框）
    const halo = g.createRadialGradient(cx, cy, 10, cx, cy, 290);
    halo.addColorStop(0, 'rgba(7,18,25,0.82)');
    halo.addColorStop(0.7, 'rgba(7,18,25,0.35)');
    halo.addColorStop(1, 'rgba(7,18,25,0)');
    g.fillStyle = halo;
    g.beginPath();
    g.arc(cx, cy, 290, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // 3. 巨数暴击 + 标签
    const bigNum = String(data.big_num || data.val || '5000亿');
    const bigLabel = String(data.big_label || data.label || '');
    const subNote = String(data.sub_note || data.note || '');
    const badge = String(data.badge || '');

    const pNum = eBack(cl(p / 0.25));
    g.save();
    g.translate(cx, cy - 18);
    g.scale(0.86 + 0.14 * pNum, 0.86 + 0.14 * pNum);
    g.globalAlpha = cl(p / 0.14 + 0.35);
    fitText(g, bigNum, 860, 146, 72, '900', SANS);
    g.fillStyle = C.coral;
    g.shadowColor = `rgba(${C.coralRgb},0.55)`;
    g.shadowBlur = 32;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(bigNum, 0, 0);
    g.restore();

    if (bigLabel) {
      g.save();
      g.globalAlpha = eOut(cl((p - 0.08) / 0.22 + 0.2));
      fitText(g, bigLabel, 880, 42, 26, '800', SANS);
      g.fillStyle = C.ink;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(bigLabel, cx, cy + 94);
      g.restore();
    }

    if (subNote) {
      drawPill(g, cx, 1185, subNote, {
        rgb: C.cyanRgb,
        fs: 30,
        h: 58,
        padX: 30,
        alpha: eOut(cl((p - 0.18) / 0.24)),
      });
    }
    if (badge) {
      drawPill(g, cx, 420, badge, {
        rgb: C.coralRgb,
        fs: 22,
        h: 44,
        padX: 22,
        alpha: eOut(cl((p - 0.05) / 0.20)),
      });
    }
    drawFooterNote(g, data.footer, p);
  }

  // =========================================================================
  // 2. obs_curve：发光切伦科夫曲线动态绘制 + 珊瑚橙靶心环 + 垂直虚线 + 巨数结论
  // =========================================================================
  function drawObsCurve(g, data, p, localT, globalT) {
    drawHeader(g, data, p);

    const x0 = 112, y0 = 610, cw = 856, ch = 430;
    const rawPts = Array.isArray(data.points) && data.points.length >= 2
      ? data.points
      : [0.92, 0.72, 0.56, 0.36, 0.24, 0.18];
    const rawYs = rawPts.map(pt => Number(Array.isArray(pt) ? pt[1] : pt)).map(v => Number.isFinite(v) ? v : 0);
    const maxY = Math.max(...rawYs), minY = Math.min(...rawYs);
    const needNorm = maxY > 1.0 || minY < 0.0;
    const normPts = rawPts.map((pt, i) => {
      const yVal = rawYs[i];
      const ny = needNorm
        ? (maxY > minY ? 0.12 + 0.80 * ((yVal - minY) / (maxY - minY)) : 0.5)
        : cl(yVal);
      if (Array.isArray(pt)) return [cl(Number(pt[0]) || 0), ny];
      return [i / Math.max(1, rawPts.length - 1), ny];
    });
    const xLabels = Array.isArray(data.x_labels) ? data.x_labels : ['2021', '2022', '2023', '2024', '2025', '2026E'];
    const rawTgt = Number(data.target_idx);
    const targetIdx = (data.target_idx !== undefined && Number.isFinite(rawTgt))
      ? Math.min(normPts.length - 1, Math.max(0, Math.round(rawTgt)))
      : normPts.length - 1;

    // 极简无边框水平参考丝线
    g.save();
    g.strokeStyle = `rgba(${C.cyanRgb},0.14)`;
    g.lineWidth = 1;
    for (let k = 0; k <= 4; k++) {
      const yy = y0 + (ch * k) / 4;
      g.beginPath();
      g.moveTo(x0, yy);
      g.lineTo(x0 + cw, yy);
      g.stroke();
    }
    // 底部 X 轴发光基线
    g.strokeStyle = `rgba(${C.cyanRgb},0.42)`;
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(x0, y0 + ch);
    g.lineTo(x0 + cw, y0 + ch);
    g.stroke();

    // X 轴标签
    g.font = `700 22px ${MONO}`;
    g.fillStyle = `rgba(${C.inkRgb},0.58)`;
    g.textAlign = 'center';
    g.textBaseline = 'top';
    xLabels.forEach((lbl, idx) => {
      const lx = x0 + (cw * idx) / Math.max(1, xLabels.length - 1);
      g.fillText(String(lbl), lx, y0 + ch + 18);
    });
    if (data.y_label) {
      g.textAlign = 'left';
      g.textBaseline = 'bottom';
      g.fillStyle = `rgba(${C.cyanRgb},0.72)`;
      g.font = `700 21px ${MONO}`;
      g.fillText(String(data.y_label), x0, y0 - 16);
    }
    g.restore();

    // 将点映射到画布坐标并做平滑折线插值
    const screenPts = normPts.map(([nx, ny]) => [x0 + nx * cw, y0 + (1 - ny) * ch]);
    const drawP = eInOut(cl(p / 0.56));

    // 曲线下方柔和渐隐光幕
    g.save();
    const maxSeg = (screenPts.length - 1) * drawP;
    const whole = Math.floor(maxSeg);
    const frac = maxSeg - whole;
    const activePts = screenPts.slice(0, whole + 1);
    if (whole < screenPts.length - 1) {
      const a = screenPts[whole], b = screenPts[whole + 1];
      activePts.push([lerp(a[0], b[0], frac), lerp(a[1], b[1], frac)]);
    }

    if (activePts.length >= 2) {
      const areaGrad = g.createLinearGradient(0, y0, 0, y0 + ch);
      areaGrad.addColorStop(0, `rgba(${C.cyanRgb},0.22)`);
      areaGrad.addColorStop(1, `rgba(${C.cyanRgb},0.0)`);
      g.fillStyle = areaGrad;
      g.beginPath();
      g.moveTo(activePts[0][0], y0 + ch);
      for (const [px, py] of activePts) g.lineTo(px, py);
      g.lineTo(activePts[activePts.length - 1][0], y0 + ch);
      g.closePath();
      g.fill();

      // 发光切伦科夫主曲线
      g.strokeStyle = C.cyan;
      g.lineWidth = 5;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.shadowColor = `rgba(${C.cyanRgb},0.85)`;
      g.shadowBlur = 22;
      g.beginPath();
      g.moveTo(activePts[0][0], activePts[0][1]);
      for (let i = 1; i < activePts.length; i++) g.lineTo(activePts[i][0], activePts[i][1]);
      g.stroke();
      g.shadowBlur = 0;

      // 曲线前沿游走光珠
      const tip = activePts[activePts.length - 1];
      drawGlowDot(g, tip[0], tip[1], 6, C.cyanRgb, 0.95);
    }
    g.restore();

    // 拐点珊瑚橙靶心环 + 垂直虚线
    const tgt = screenPts[targetIdx];
    const tgtP = eOut(cl((p - 0.36) / 0.24));
    if (tgtP > 0.01) {
      g.save();
      g.globalAlpha = tgtP;
      // 垂直虚线落向 X 轴
      g.setLineDash([8, 8]);
      g.strokeStyle = `rgba(${C.coralRgb},0.78)`;
      g.lineWidth = 2.4;
      g.beginPath();
      g.moveTo(tgt[0], tgt[1]);
      g.lineTo(tgt[0], lerp(tgt[1], y0 + ch, tgtP));
      g.stroke();
      g.setLineDash([]);

      // 动态呼吸靶心环
      const pulse = 1 + 0.22 * Math.sin(globalT * 4.2);
      g.strokeStyle = `rgba(${C.coralRgb},0.45)`;
      g.lineWidth = 2.2;
      g.beginPath();
      g.arc(tgt[0], tgt[1], 34 * pulse, 0, Math.PI * 2);
      g.stroke();
      g.strokeStyle = C.coral;
      g.lineWidth = 3;
      g.beginPath();
      g.arc(tgt[0], tgt[1], 16, 0, Math.PI * 2);
      g.stroke();
      drawGlowDot(g, tgt[0], tgt[1], 7, C.coralRgb, 1);
      g.restore();

      if (data.target_label) {
        const pillX = Math.min(W - 210, Math.max(210, tgt[0] - 40));
        const pillY = Math.max(y0 + 36, tgt[1] - 66);
        drawPill(g, pillX, pillY, String(data.target_label), {
          rgb: C.coralRgb,
          solid: true,
          fs: 24,
          h: 48,
          padX: 22,
          alpha: tgtP,
        });
      }
    }

    // 上方巨数核心结论（无边框高留白）
    const bigStat = String(data.big_stat || '');
    const bigDesc = String(data.big_desc || '');
    const pStat = eOut(cl((p - 0.14) / 0.25));
    if (bigStat) {
      g.save();
      g.globalAlpha = pStat;
      fitText(g, bigStat, 880, 128, 64, '900', SANS);
      g.fillStyle = C.coral;
      g.shadowColor = `rgba(${C.coralRgb},0.45)`;
      g.shadowBlur = 26;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(bigStat, 72, 412);
      g.shadowBlur = 0;
      if (bigDesc) {
        fitText(g, bigDesc, 920, 32, 22, '700', SANS);
        g.fillStyle = `rgba(${C.inkRgb},0.84)`;
        g.fillText(bigDesc, 74, 496);
      }
      g.restore();
    }

    // 下方补充对比指标
    if (data.bottom_note) {
      drawPill(g, W / 2, 1220, String(data.bottom_note), {
        rgb: C.cyanRgb,
        fs: 26,
        h: 52,
        padX: 28,
        alpha: eOut(cl((p - 0.45) / 0.24)),
      });
    }
    drawFooterNote(g, data.footer, p);
  }

  // =========================================================================
  // 3. obs_array：3D 透视传感器点阵缓慢旋转 + 金色/珊瑚橙体积辉光脉冲（致敬 Toy Shower）
  // =========================================================================
  function drawObsArray(g, data, p, localT, globalT) {
    drawHeader(g, data, p);

    const cx = W / 2, cy = 800;
    const yaw = 0.55 + globalT * 0.36;
    const pitch = 0.42 + Math.sin(globalT * 0.55) * 0.08;
    const cosY = Math.cos(yaw), sinY = Math.sin(yaw);
    const cosP = Math.cos(pitch), sinP = Math.sin(pitch);

    // 脉冲源点（3D 网格坐标）
    const pulses = Array.isArray(data.pulses) && data.pulses.length
      ? data.pulses
      : [
        { label: '税务大数据穿透', sub: '金税四期交叉比对' },
        { label: '社保追缴传导', sub: '中小民企现金流承压' },
        { label: '预期与信心收缩', sub: '投资意愿边际走弱' },
      ];
    const pulseCoords = [
      [-1.1, -0.8, 0.6],
      [1.0, 0.2, -0.5],
      [0.1, 1.1, 0.9],
      [-0.8, 0.9, -1.0],
    ];

    function proj3(gx, gy, gz) {
      const s = 92;
      const x0 = gx * s, y0 = gy * s, z0 = gz * s;
      const x1 = x0 * cosY - z0 * sinY;
      const z1 = x0 * sinY + z0 * cosY;
      const y2 = y0 * cosP - z1 * sinP;
      const z2 = y0 * sinP + z1 * cosP;
      const k = 1080 / (1080 + z2);
      return { x: cx + x1 * k, y: cy + y2 * k, z: z2, k };
    }

    // 1. 垂直细丝连接线（IceCube 冰下光电倍增管阵列特征）
    g.save();
    g.strokeStyle = `rgba(${C.cyanRgb},0.14)`;
    g.lineWidth = 1.2;
    for (let gx = -2; gx <= 2; gx++) {
      for (let gz = -2; gz <= 2; gz++) {
        const top = proj3(gx, -2, gz);
        const bot = proj3(gx, 2, gz);
        g.beginPath();
        g.moveTo(top.x, top.y);
        g.lineTo(bot.x, bot.y);
        g.stroke();
      }
    }
    g.restore();

    // 计算当前激活的脉冲波前
    const activePulseCenters = pulses.map((pl, idx) => {
      const startP = idx * 0.24;
      const age = cl((p - startP) / 0.34);
      const coord = pulseCoords[idx % pulseCoords.length];
      const sc = proj3(coord[0], coord[1], coord[2]);
      const waveR = 0.6 + ((globalT * 0.9 + idx * 1.1) % 2.4);
      return { coord, sc, age, waveR, pl, idx };
    });

    // 2. 3D 节点按深度排序渲染（远处暗淡，受脉冲波照亮的节点发金/珊瑚辉光）
    const projected = ARRAY_NODES.map(n => {
      const pr = proj3(n.gx, n.gy, n.gz);
      let excite = 0;
      let isCoral = false;
      for (const ap of activePulseCenters) {
        if (ap.age <= 0.02) continue;
        const d = Math.hypot(n.gx - ap.coord[0], n.gy - ap.coord[1], n.gz - ap.coord[2]);
        const shell = Math.exp(-Math.pow(d - ap.waveR * 0.95, 2) / 0.65) * ap.age;
        const core = Math.exp(-d * d / 1.45) * ap.age;
        const e = Math.max(core, shell * 0.85);
        if (e > excite) {
          excite = e;
          isCoral = (ap.idx % 2 === 1);
        }
      }
      return { ...pr, excite, isCoral };
    }).sort((a, b) => b.z - a.z);

    for (const nd of projected) {
      const depthA = cl(0.28 + (1 - (nd.z + 280) / 560) * 0.55);
      if (nd.excite > 0.14) {
        const rgb = nd.isCoral ? C.coralRgb : C.goldRgb;
        drawGlowDot(g, nd.x, nd.y, (3.2 + nd.excite * 5.2) * nd.k, rgb, cl(0.45 + nd.excite * 0.55));
      } else {
        g.fillStyle = `rgba(${C.cyanRgb},${(depthA * 0.78).toFixed(3)})`;
        g.beginPath();
        g.arc(nd.x, nd.y, 2.7 * nd.k, 0, Math.PI * 2);
        g.fill();
      }
    }

    // 3. 体积辉光冲击环 + 悬浮胶囊标签
    activePulseCenters.forEach((ap, idx) => {
      if (ap.age <= 0.02) return;
      const rgb = idx % 2 === 1 ? C.coralRgb : C.goldRgb;
      const rad = 28 + ap.waveR * 52;
      const ringA = ap.age * Math.max(0, 1 - ap.waveR / 2.5) * 0.68;
      g.save();
      const vol = g.createRadialGradient(ap.sc.x, ap.sc.y, 4, ap.sc.x, ap.sc.y, 130 * ap.age);
      vol.addColorStop(0, `rgba(${rgb},${(0.32 * ap.age).toFixed(3)})`);
      vol.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = vol;
      g.beginPath();
      g.arc(ap.sc.x, ap.sc.y, 130 * ap.age, 0, Math.PI * 2);
      g.fill();

      g.strokeStyle = `rgba(${rgb},${ringA.toFixed(3)})`;
      g.lineWidth = 2.2;
      g.beginPath();
      g.arc(ap.sc.x, ap.sc.y, rad, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    });

    // 底部/上方极简观测读数胶囊（零重叠，为底部声波条预留安全区）
    const pillY = 1195;
    const nP = Math.min(3, pulses.length);
    pulses.slice(0, 3).forEach((pl, i) => {
      const pp = eOut(cl((p - i * 0.18) / 0.24));
      if (pp <= 0.01) return;
      const px = nP === 1 ? W / 2 : (190 + (i * (W - 380)) / (nP - 1));
      const rgb = i % 2 === 1 ? C.coralRgb : C.cyanRgb;
      drawPill(g, px, pillY, String(pl.label || ''), { rgb, fs: 22, h: 46, padX: 18, alpha: pp });
      if (pl.sub) {
        g.save();
        g.globalAlpha = pp * 0.78;
        fitText(g, String(pl.sub), 290, 21, 16, '700', SANS);
        g.fillStyle = C.ink;
        g.textAlign = 'center';
        g.textBaseline = 'top';
        g.fillText(String(pl.sub), px, pillY + 34);
        g.restore();
      }
    });

    if (data.stat) {
      drawPill(g, W / 2, 410, String(data.stat), {
        rgb: C.coralRgb,
        fs: 26,
        h: 50,
        padX: 26,
        alpha: eOut(cl(p / 0.22)),
      });
    }
    drawFooterNote(g, data.footer, p);
  }

  // =========================================================================
  // 4. obs_wireframe：无边框细线几何剖析 / 比例拆解 + 胶囊标注标签
  // =========================================================================
  function drawObsWireframe(g, data, p, localT, globalT) {
    drawHeader(g, data, p);

    const totalVal = String(data.total_val || '2.8万亿');
    const totalLabel = String(data.total_label || '广义财政缺口');
    const parts = Array.isArray(data.parts) && data.parts.length
      ? data.parts
      : [
        { label: '税收严征管', val: '+3000亿', ratio: 0.107, color: 'cyan' },
        { label: '社保补缴', val: '+2000亿', ratio: 0.071, color: 'coral' },
      ];
    const gapTag = String(data.gap_tag || '剩余 >82% 缺口仍未覆盖');

    // 大型细线光学容器（象征总量，如 2.8 万亿缺口；纯线框无实心卡片底）
    const bx = 136, by = 445, bw = 808, bh = 640;
    const pBox = eOut(cl(p / 0.28));

    g.save();
    g.globalAlpha = pBox;
    // 透视偏移线（微弱 3D 纵深线框，带轻微呼吸位移）
    const dx3 = 28 + Math.sin(globalT * 0.9) * 6;
    const dy3 = -24 + Math.cos(globalT * 0.8) * 4;

    // 背面虚线轮廓
    g.strokeStyle = `rgba(${C.cyanRgb},0.22)`;
    g.lineWidth = 1.4;
    g.setLineDash([6, 8]);
    g.strokeRect(bx + dx3, by + dy3, bw, bh);
    g.setLineDash([]);

    // 四角景深连线
    g.strokeStyle = `rgba(${C.cyanRgb},0.26)`;
    [[bx, by], [bx + bw, by], [bx, by + bh], [bx + bw, by + bh]].forEach(([x, y]) => {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x + dx3, y + dy3);
      g.stroke();
    });

    // 前面细线主框架
    g.strokeStyle = `rgba(${C.cyanRgb},0.62)`;
    g.lineWidth = 2.2;
    g.shadowColor = `rgba(${C.cyanRgb},0.45)`;
    g.shadowBlur = 14;
    g.strokeRect(bx, by, bw, bh);
    g.shadowBlur = 0;

    // 内部细密光学刻度线
    g.strokeStyle = `rgba(${C.cyanRgb},0.08)`;
    g.lineWidth = 1;
    for (let k = 1; k < 10; k++) {
      const yy = by + (bh * k) / 10;
      g.beginPath(); g.moveTo(bx, yy); g.lineTo(bx + bw, yy); g.stroke();
    }
    g.restore();

    // 容器上部超大缺口字样
    g.save();
    g.globalAlpha = eOut(cl((p - 0.08) / 0.22));
    fitText(g, totalVal, 740, 118, 60, '900', SANS);
    g.fillStyle = `rgba(${C.inkRgb},0.94)`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(totalVal, bx + bw / 2, by + 170);

    fitText(g, totalLabel, 740, 32, 22, '700', SANS);
    g.fillStyle = `rgba(${C.cyanRgb},0.85)`;
    g.fillText(totalLabel, bx + bw / 2, by + 248);
    g.restore();

    // 底部按真实比例填充的子块（如 3000亿 + 2000亿 = 17.8% 高度；自动防溢出顶部大字区）
    const rawHeights = parts.map(pt => Math.max(54, bh * cl(Number(pt.ratio) || 0.12, 0.05, 0.45)));
    const totalReqH = rawHeights.reduce((a, b) => a + b, 0) + Math.max(0, parts.length - 1) * 4;
    const hScale = totalReqH > (bh - 300) ? (bh - 300) / totalReqH : 1.0;
    let curY = by + bh;
    parts.forEach((pt, idx) => {
      const pp = eOut(cl((p - 0.25 - idx * 0.16) / 0.26));
      if (pp <= 0.01) return;
      const ratio = cl(Number(pt.ratio) || 0.12, 0.05, 0.45);
      const sh = rawHeights[idx] * hScale * pp;
      const yTop = curY - sh;
      const rgb = pt.color === 'coral' ? C.coralRgb : C.cyanRgb;

      g.save();
      const fg = g.createLinearGradient(bx, yTop, bx + bw, curY);
      fg.addColorStop(0, `rgba(${rgb},0.28)`);
      fg.addColorStop(1, `rgba(${rgb},0.10)`);
      g.fillStyle = fg;
      g.fillRect(bx + 2, yTop, bw - 4, sh);

      g.strokeStyle = `rgba(${rgb},0.92)`;
      g.lineWidth = 2.4;
      g.shadowColor = `rgba(${rgb},0.70)`;
      g.shadowBlur = 16;
      g.strokeRect(bx + 2, yTop, bw - 4, sh);
      g.shadowBlur = 0;

      // 块内清晰读数
      g.font = `900 32px ${SANS}`;
      g.fillStyle = C.ink;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(`${pt.label}  ${pt.val}`, bx + 28, yTop + sh / 2);

      // 右侧占比读数
      g.font = `800 26px ${MONO}`;
      g.fillStyle = pt.color === 'coral' ? C.coral : C.cyan;
      g.textAlign = 'right';
      g.fillText(`${(ratio * 100).toFixed(1)}%`, bx + bw - 28, yTop + sh / 2);
      g.restore();

      curY = yTop - 4;
    });

    // 空白缺口区动态扫描光带 + 珊瑚橙警示胶囊
    const scanY = by + 40 + ((globalT * 95) % Math.max(120, curY - by - 80));
    g.save();
    const sg = g.createLinearGradient(bx, scanY - 18, bx, scanY + 18);
    sg.addColorStop(0, 'rgba(56,217,255,0)');
    sg.addColorStop(0.5, 'rgba(56,217,255,0.16)');
    sg.addColorStop(1, 'rgba(56,217,255,0)');
    g.fillStyle = sg;
    g.fillRect(bx + 2, scanY - 18, bw - 4, 36);
    g.restore();

    drawPill(g, W / 2, 1200, gapTag, {
      rgb: C.coralRgb,
      solid: true,
      fs: 28,
      h: 56,
      padX: 30,
      alpha: eOut(cl((p - 0.45) / 0.25)),
    });
    drawFooterNote(g, data.footer, p);
  }

  // =========================================================================
  // 5. obs_split：无边框双极光场对比 + 流动粒子桥
  // =========================================================================
  function drawObsSplit(g, data, p, localT, globalT) {
    drawHeader(g, data, p);

    const left = data.left || { tag: '账面增收', val: '+5000亿', label: '短期财政补水', desc: '税收 + 社保严格征管' };
    const right = data.right || { tag: '宏观代价', val: '信心承压', label: 'GDP 边际拖累', desc: '高盛估算冲击或超地产下行' };
    const bridgeLabel = String(data.bridge_label || '压力传导');

    const topY = 535, botY = 1065, cx = W / 2;
    const pTop = eOut(cl(p / 0.26));
    const pBot = eOut(cl((p - 0.22) / 0.28));

    // 上极：切伦科夫冰蓝光场（无边框）
    g.save();
    g.globalAlpha = pTop;
    const g1 = g.createRadialGradient(cx, topY, 20, cx, topY, 350);
    g1.addColorStop(0, `rgba(${C.cyanRgb},0.22)`);
    g1.addColorStop(0.55, `rgba(${C.cyanRgb},0.06)`);
    g1.addColorStop(1, 'rgba(56,217,255,0)');
    g.fillStyle = g1;
    g.beginPath(); g.arc(cx, topY, 350, 0, Math.PI * 2); g.fill();

    // 细线光环
    g.strokeStyle = `rgba(${C.cyanRgb},0.38)`;
    g.lineWidth = 1.6;
    g.beginPath(); g.arc(cx, topY, 170 + Math.sin(globalT * 2.0) * 6, 0, Math.PI * 2); g.stroke();

    drawPill(g, cx, topY - 122, String(left.tag || ''), { rgb: C.cyanRgb, fs: 22, h: 42, padX: 20, alpha: pTop });
    fitText(g, String(left.val || ''), 820, 96, 52, '900', SANS);
    g.fillStyle = C.cyan;
    g.shadowColor = `rgba(${C.cyanRgb},0.48)`; g.shadowBlur = 22;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(left.val || ''), cx, topY - 14);
    g.shadowBlur = 0;

    fitText(g, String(left.label || ''), 840, 34, 22, '800', SANS);
    g.fillStyle = C.ink;
    g.fillText(String(left.label || ''), cx, topY + 66);
    if (left.desc) {
      fitText(g, String(left.desc), 840, 25, 18, '700', SANS);
      g.fillStyle = `rgba(${C.inkRgb},0.66)`;
      g.fillText(String(left.desc), cx, topY + 110);
    }
    g.restore();

    // 中部流动粒子桥（从上极流向下极，冰蓝渐变为珊瑚橙）
    const pBridge = eOut(cl((p - 0.14) / 0.25));
    if (pBridge > 0.01) {
      g.save();
      g.globalAlpha = pBridge;
      const yA = topY + 152, yB = botY - 152;
      const lg = g.createLinearGradient(cx, yA, cx, yB);
      lg.addColorStop(0, `rgba(${C.cyanRgb},0.65)`);
      lg.addColorStop(1, `rgba(${C.coralRgb},0.85)`);
      g.strokeStyle = lg;
      g.lineWidth = 2.4;
      g.setLineDash([6, 8]);
      g.beginPath(); g.moveTo(cx, yA); g.lineTo(cx, yB); g.stroke();
      g.setLineDash([]);

      // 18 颗连续流动粒子
      for (let i = 0; i < 18; i++) {
        const u = ((globalT * 0.65 + i / 18) % 1);
        const py = lerp(yA, yB, u);
        const px = cx + Math.sin(u * Math.PI * 2 + i) * 34 * Math.sin(u * Math.PI);
        const rgb = u < 0.45 ? C.cyanRgb : C.coralRgb;
        drawGlowDot(g, px, py, 3.4, rgb, Math.sin(u * Math.PI) * 0.92);
      }
      drawPill(g, cx, (yA + yB) / 2, bridgeLabel, { rgb: C.coralRgb, fs: 22, h: 42, padX: 20, alpha: pBridge });
      g.restore();
    }

    // 下极：珊瑚橙预警光场（无边框）
    g.save();
    g.globalAlpha = pBot;
    const g2 = g.createRadialGradient(cx, botY, 20, cx, botY, 370);
    g2.addColorStop(0, `rgba(${C.coralRgb},0.25)`);
    g2.addColorStop(0.55, `rgba(${C.coralRgb},0.07)`);
    g2.addColorStop(1, 'rgba(255,120,84,0)');
    g.fillStyle = g2;
    g.beginPath(); g.arc(cx, botY, 370, 0, Math.PI * 2); g.fill();

    g.strokeStyle = `rgba(${C.coralRgb},0.46)`;
    g.lineWidth = 1.8;
    g.beginPath(); g.arc(cx, botY, 175 + Math.cos(globalT * 2.2) * 7, 0, Math.PI * 2); g.stroke();

    drawPill(g, cx, botY - 122, String(right.tag || ''), { rgb: C.coralRgb, solid: true, fs: 22, h: 42, padX: 20, alpha: pBot });
    fitText(g, String(right.val || ''), 820, 96, 52, '900', SANS);
    g.fillStyle = C.coral;
    g.shadowColor = `rgba(${C.coralRgb},0.52)`; g.shadowBlur = 24;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(right.val || ''), cx, botY - 14);
    g.shadowBlur = 0;

    fitText(g, String(right.label || ''), 840, 34, 22, '800', SANS);
    g.fillStyle = C.ink;
    g.fillText(String(right.label || ''), cx, botY + 66);
    if (right.desc) {
      fitText(g, String(right.desc), 840, 25, 18, '700', SANS);
      g.fillStyle = `rgba(${C.inkRgb},0.72)`;
      g.fillText(String(right.desc), cx, botY + 110);
    }
    g.restore();

    drawFooterNote(g, data.footer, p);
  }

  // =========================================================================
  // 6. obs_cascade：3–4 级光学脉冲传导链逐级点亮
  // =========================================================================
  function drawObsCascade(g, data, p, localT, globalT) {
    drawHeader(g, data, p);

    const stages = Array.isArray(data.stages) && data.stages.length
      ? data.stages.slice(0, 4)
      : [
        { label: '土地财政下行', val: '缺口扩大', desc: '地方广义财力收缩' },
        { label: '税费严征管', val: '+5000亿', desc: '税收与社保同步追缴' },
        { label: '民企现金流收紧', val: '预期转弱', desc: '扩张与招工趋于保守' },
        { label: '宏观边际拖累', val: '反噬税基', desc: '短期增收换长期放缓' },
      ];

    const n = stages.length;
    const nodeX = 188;
    const yStart = 425;
    const yEnd = 1185;
    const stepY = n > 1 ? (yEnd - yStart) / (n - 1) : 0;

    // 垂直光纤主干
    g.save();
    g.strokeStyle = `rgba(${C.cyanRgb},0.22)`;
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(nodeX, yStart);
    g.lineTo(nodeX, yEnd);
    g.stroke();

    // 动态向下传播的脉冲光束
    const beamU = cl(p / 0.78);
    const beamY = lerp(yStart, yEnd, eOut(beamU));
    const lg = g.createLinearGradient(nodeX, yStart, nodeX, beamY);
    lg.addColorStop(0, C.cyan);
    lg.addColorStop(1, C.coral);
    g.strokeStyle = lg;
    g.lineWidth = 4;
    g.shadowColor = `rgba(${C.cyanRgb},0.75)`;
    g.shadowBlur = 18;
    g.beginPath();
    g.moveTo(nodeX, yStart);
    g.lineTo(nodeX, beamY);
    g.stroke();
    g.shadowBlur = 0;

    // 持续循环沿光纤下行的光子包
    for (let k = 0; k < 3; k++) {
      const pu = ((globalT * 0.45 + k / 3) % 1);
      const py = lerp(yStart, yEnd, pu);
      drawGlowDot(g, nodeX, py, 4.2, pu > 0.65 ? C.coralRgb : C.cyanRgb, 0.9);
    }
    g.restore();

    // 各级光学节点逐级点亮
    stages.forEach((st, idx) => {
      const ny = yStart + idx * stepY;
      const sp = eOut(cl((p - idx * 0.16) / 0.24));
      const isLast = idx === n - 1;
      const rgb = isLast ? C.coralRgb : C.cyanRgb;
      const col = isLast ? C.coral : C.cyan;

      g.save();
      g.globalAlpha = cl(0.18 + sp * 0.82);

      // 节点脉冲共振环
      const pulse = 1 + 0.14 * Math.sin(globalT * 3.4 - idx * 0.9);
      g.strokeStyle = `rgba(${rgb},${(0.45 * sp).toFixed(3)})`;
      g.lineWidth = 2;
      g.beginPath();
      g.arc(nodeX, ny, 38 * pulse, 0, Math.PI * 2);
      g.stroke();

      g.fillStyle = '#071219';
      g.beginPath();
      g.arc(nodeX, ny, 24, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = col;
      g.lineWidth = 3;
      g.shadowColor = `rgba(${rgb},0.75)`;
      g.shadowBlur = 16;
      g.stroke();
      g.shadowBlur = 0;

      // 序号
      g.font = `800 20px ${MONO}`;
      g.fillStyle = C.ink;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(st.num || ('0' + (idx + 1))), nodeX, ny + 1);

      // 右侧无边框水平光纤引导线 + 文字
      const tx = nodeX + 74;
      g.strokeStyle = `rgba(${rgb},0.34)`;
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(nodeX + 34, ny);
      g.lineTo(tx - 16, ny);
      g.stroke();

      const dx = (1 - sp) * 24;
      fitText(g, String(st.label || ''), 480, 40, 26, '900', SANS);
      g.fillStyle = C.ink;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(String(st.label || ''), tx + dx, ny - 14);

      if (st.desc) {
        fitText(g, String(st.desc), 660, 25, 18, '700', SANS);
        g.fillStyle = `rgba(${C.inkRgb},0.65)`;
        g.fillText(String(st.desc), tx + dx, ny + 28);
      }
      if (st.val) {
        drawPill(g, W - 76, ny - 14, String(st.val), {
          rgb,
          solid: isLast,
          fs: 24,
          h: 44,
          padX: 18,
          align: 'right',
          alpha: sp,
        });
      }
      g.restore();
    });

    drawFooterNote(g, data.footer, p);
  }

  // =========================================================================
  // 7. obs_ledger：2×2 无边框等宽光学遥测矩阵（细冰蓝十字线 + 音频静音留白）
  // =========================================================================
  function drawObsLedger(g, data, p, localT, globalT) {
    drawHeader(g, data, p);

    const items = Array.isArray(data.items) && data.items.length
      ? data.items.slice(0, 4)
      : [
        { val: '+3000亿', label: '税收严征管增收', sub: '高盛测算口径', accent: 'cyan' },
        { val: '+2000亿', label: '社保补缴增收', sub: '同步加码征管', accent: 'cyan' },
        { val: '>2.8万亿', label: '广义财政缺口', sub: '相对 2021 年高点', accent: 'coral' },
        { val: '<18%', label: '实际补缺覆盖率', sub: '远不足以填平大坑', accent: 'coral' },
      ];

    const cx = W / 2, cy = 830;
    const halfW = 440, halfH = 350;
    const pCross = eOut(cl(p / 0.25));

    // 无边框极细发光十字分隔线（两端渐隐）
    g.save();
    g.globalAlpha = pCross;
    const hg = g.createLinearGradient(cx - halfW, cy, cx + halfW, cy);
    hg.addColorStop(0, 'rgba(56,217,255,0)');
    hg.addColorStop(0.5, `rgba(${C.cyanRgb},0.55)`);
    hg.addColorStop(1, 'rgba(56,217,255,0)');
    g.strokeStyle = hg;
    g.lineWidth = 1.6;
    g.beginPath();
    g.moveTo(cx - halfW * pCross, cy);
    g.lineTo(cx + halfW * pCross, cy);
    g.stroke();

    const vg = g.createLinearGradient(cx, cy - halfH, cx, cy + halfH);
    vg.addColorStop(0, 'rgba(56,217,255,0)');
    vg.addColorStop(0.5, `rgba(${C.cyanRgb},0.55)`);
    vg.addColorStop(1, 'rgba(56,217,255,0)');
    g.strokeStyle = vg;
    g.beginPath();
    g.moveTo(cx, cy - halfH * pCross);
    g.lineTo(cx, cy + halfH * pCross);
    g.stroke();

    // 十字中心微脉冲光点（确保静音幕仍保持高雅活度）
    const cPulse = 0.65 + 0.35 * Math.sin(globalT * 3.0);
    drawGlowDot(g, cx, cy, 4.5, C.cyanRgb, cPulse);
    g.restore();

    // 4 象限等宽读数
    const coords = [
      [cx - 230, cy - 175],
      [cx + 230, cy - 175],
      [cx - 230, cy + 175],
      [cx + 230, cy + 175],
    ];
    items.forEach((it, idx) => {
      const [qx, qy] = coords[idx];
      const ip = eOut(cl((p - idx * 0.12) / 0.24));
      if (ip <= 0.01) return;
      const isCoral = it.accent ? it.accent === 'coral' : idx >= 2;
      const col = isCoral ? C.coral : C.cyan;
      const rgb = isCoral ? C.coralRgb : C.cyanRgb;

      g.save();
      g.globalAlpha = ip;
      // 柔和象限微光（极淡，确保静音幕不枯燥且有轻微呼吸）
      const breath = 0.09 + 0.04 * Math.sin(globalT * 2.1 + idx * 1.4);
      const qg = g.createRadialGradient(qx, qy - 16, 10, qx, qy - 16, 195);
      qg.addColorStop(0, `rgba(${rgb},${breath.toFixed(3)})`);
      qg.addColorStop(1, `rgba(${rgb},0)`);
      g.fillStyle = qg;
      g.beginPath();
      g.arc(qx, qy - 16, 195, 0, Math.PI * 2);
      g.fill();

      const dy = (1 - ip) * 18;
      fitText(g, String(it.val || ''), 410, 76, 44, '900', MONO);
      g.fillStyle = col;
      g.shadowColor = `rgba(${rgb},0.42)`;
      g.shadowBlur = 20;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(it.val || ''), qx, qy - 26 + dy);
      g.shadowBlur = 0;

      fitText(g, String(it.label || ''), 410, 31, 20, '800', SANS);
      g.fillStyle = C.ink;
      g.fillText(String(it.label || ''), qx, qy + 42 + dy);

      if (it.sub) {
        fitText(g, String(it.sub), 410, 22, 16, '700', SANS);
        g.fillStyle = `rgba(${C.inkRgb},0.56)`;
        g.fillText(String(it.sub), qx, qy + 82 + dy);
      }
      g.restore();
    });

    drawFooterNote(g, data.footer, p, 1330);
  }

  // =========================================================================
  // 8. obs_close：粒子渐缓星尘 + 3 条克制结论 + A/B/C 留白互动提问
  // =========================================================================
  function drawObsClose(g, data, p, localT, globalT) {
    drawHeader(g, data, p);

    // 顶部柔和极地地平线光弧
    const arcY = 390;
    g.save();
    const ag = g.createLinearGradient(120, arcY, W - 120, arcY);
    ag.addColorStop(0, 'rgba(56,217,255,0)');
    ag.addColorStop(0.5, `rgba(${C.cyanRgb},0.55)`);
    ag.addColorStop(1, 'rgba(255,120,84,0)');
    g.strokeStyle = ag;
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(120, arcY);
    g.quadraticCurveTo(W / 2, arcY - 26 - Math.sin(globalT * 1.4) * 5, W - 120, arcY);
    g.stroke();
    g.restore();

    // 3 条克制无边框锚点结论
    const takeaways = Array.isArray(data.takeaways) && data.takeaways.length
      ? data.takeaways.slice(0, 3)
      : [
        '查税增收 5000 亿，补不上 2.8 万亿广义缺口',
        '存量挖潜越紧，民企投资与信心越容易收缩',
        '真正的破局在稳预期、清欠款与财税体制改革',
      ];

    takeaways.forEach((item, idx) => {
      const txt = typeof item === 'string' ? item : String(item.text || item.label || '');
      const tp = eOut(cl((p - idx * 0.14) / 0.24));
      if (tp <= 0.01) return;
      const y = 485 + idx * 142;
      const dx = (1 - tp) * 22;

      g.save();
      g.globalAlpha = tp;
      drawGlowDot(g, 108, y, 5, idx === 2 ? C.coralRgb : C.cyanRgb, 0.9);
      g.font = `800 24px ${MONO}`;
      g.fillStyle = idx === 2 ? C.coral : C.cyan;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(`0${idx + 1}`, 138, y);

      fitText(g, txt, 810, 38, 24, '800', SANS);
      g.fillStyle = C.ink;
      g.fillText(txt, 198 + dx, y);

      // 极淡底部分隔丝
      if (idx < takeaways.length - 1) {
        g.strokeStyle = `rgba(${C.cyanRgb},0.12)`;
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(108, y + 68);
        g.lineTo(W - 88, y + 68);
        g.stroke();
      }
      g.restore();
    });

    // A/B/C 评论区留白互动提问
    const q = String(data.question || '');
    const opts = Array.isArray(data.options) ? data.options.slice(0, 3) : [];
    const qp = eOut(cl((p - 0.30) / 0.22));
    if (qp > 0.01 && (q || opts.length)) {
      g.save();
      g.globalAlpha = qp;
      if (q) {
        fitText(g, q, 920, 38, 24, '900', SANS);
        g.fillStyle = C.coral;
        g.shadowColor = `rgba(${C.coralRgb},0.35)`;
        g.shadowBlur = 16;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(q, W / 2, 985);
        g.shadowBlur = 0;
      }
      opts.forEach((opt, oi) => {
        const op = eOut(cl((p - 0.36 - oi * 0.08) / 0.20));
        drawPill(g, W / 2, 1075 + oi * 78, String(opt), {
          rgb: oi === 0 ? C.coralRgb : C.cyanRgb,
          fs: 27,
          h: 54,
          padX: 30,
          alpha: op,
        });
      });
      g.restore();
    }
  }

  const RENDERERS = {
    obs_stream: drawObsStream,
    obs_curve: drawObsCurve,
    obs_array: drawObsArray,
    obs_wireframe: drawObsWireframe,
    obs_split: drawObsSplit,
    obs_cascade: drawObsCascade,
    obs_ledger: drawObsLedger,
    obs_close: drawObsClose,
  };

  function drawSceneCard(g, card, t) {
    if (!card) return;
    const dur = Math.max(0.5, (card.t1 || 0) - (card.t0 || 0));
    const localT = Math.max(0, t - (card.t0 || 0));
    const p = cl(localT / dur);
    const fn = RENDERERS[card.type] || drawObsStream;
    fn(g, card.data || {}, p, localT, t);
  }

  // ---------- 主入口：由 shell_observatory.html 每帧调用 ----------
  window.renderObservatory = function (t, D, curCard) {
    const ambCanvas = document.getElementById('obs-ambient');
    const stgCanvas = document.getElementById('obs-stage');
    if (!ambCanvas || !stgCanvas) return;
    const ag = ambCanvas.getContext('2d');
    const sg = stgCanvas.getContext('2d');

    drawAmbient(ag, t, curCard);

    sg.clearRect(0, 0, W, H);
    const cards = (D && D.cards) || [];
    if (!cards.length || !curCard) return;

    // 丝滑 0.26s 光学交叉淡入淡出
    const idx = cards.indexOf(curCard);
    const localT = t - curCard.t0;
    const xfade = 0.26;
    if (idx > 0 && localT >= 0 && localT < xfade) {
      const u = eInOut(localT / xfade);
      sg.save();
      sg.globalAlpha = 1 - u;
      drawSceneCard(sg, cards[idx - 1], t);
      sg.restore();

      sg.save();
      sg.globalAlpha = u;
      drawSceneCard(sg, curCard, t);
      sg.restore();
    } else {
      drawSceneCard(sg, curCard, t);
    }
  };
})();
