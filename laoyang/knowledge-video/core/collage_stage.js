/* =====================================================================
   老杨魔方 · Collage Track v1 纸艺拼贴舞台引擎 (collage_stage.js · 1080×1920)
   - 混合微定格时钟：纸片/胶带/手绘标注按 12fps 手作步进微抖，镜头慢推(~3%)与背景保持 30fps 丝滑
   - 纸艺质感锁：可见纸张纤维、锯齿撕边、多层柔和投影、半调网点照片剪贴、半透明美纹纸胶带、图钉/回形针、荧光笔划重点
   - 11 大原生原语（全部支持持续活度防冻结）：
     collage_cover / collage_clipping / collage_steps / collage_split /
     collage_chart / collage_cutout / collage_ledger / collage_close /
     collage_sankey / collage_tilemap / collage_iceberg
   严禁 Math.random()；所有动画均为 t 与 st[] 的纯确定性函数。
   ===================================================================== */
(function () {
  'use strict';

  const W = 1080, H = 1920;
  const SANS = '"NSC",-apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif';
  const MONO = '"SF Mono","Menlo","JetBrains Mono","Consolas",ui-monospace,monospace';

  const DEFAULT_PRESET = {
    id: 'newsprint_red',
    light: true,
    bg: '#F3EDE2',
    paper: '#FAF6EE',
    paper2: '#EAE1D1',
    kraft: '#DFD2BC',
    ink: '#1B1917',
    ink2: '#4A453E',
    muted: '#7A7267',
    accent: '#D13B24',
    accent2: '#245580',
    highlight: '#F7D959',
    tape: 'rgba(235,222,192,0.74)',
    paper_ink: '#1B1917',
    bg_rgb: '243,237,226',
    paper_rgb: '250,246,238',
    kraft_rgb: '223,210,188',
    ink_rgb: '27,25,23',
    accent_rgb: '209,59,36',
    accent2_rgb: '36,85,128',
    highlight_rgb: '247,217,89',
  };

  // ---------- 确定性数学与随机工具 ----------
  const cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, u) => a + (b - a) * u;
  const eOut = u => 1 - Math.pow(1 - cl(u), 3);
  const eBack = u => {
    const x = cl(u);
    const c1 = 1.55, c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  };
  const seg = (t, a, d, fn) => (fn || eOut)(cl((t - a) / Math.max(0.001, d)));

  function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function hashVal(n) {
    let x = (n | 0) ^ 0x9e3779b9;
    x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
    x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
    return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
  }

  function wiggle(step12, id, amp = 1.0) {
    const h = hashVal(step12 * 37 + id * 131);
    return (h - 0.5) * 2 * amp;
  }

  function isDarkHex(col) {
    if (typeof col !== 'string') return false;
    const s = col.trim().replace(/^#/, '');
    if (!/^[0-9a-fA-F]{6}$/.test(s)) return false;
    const r = parseInt(s.slice(0, 2), 16);
    const g = parseInt(s.slice(2, 4), 16);
    const b = parseInt(s.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) < 138;
  }

  function inkOn(fill, P) {
    if (isDarkHex(fill)) {
      return { pri: '#F4EFE6', sec: '#D4CEC3', muted: '#A39C90' };
    }
    return { pri: P.paperInk || '#1B1917', sec: '#4A453E', muted: '#7A7267' };
  }

  function getTheme(D) {
    const raw = (D && D.collagePreset) || (window.DATA && window.DATA.collagePreset) || {};
    const p = Object.assign({}, DEFAULT_PRESET, raw);
    p.light = p.light !== false;
    p.paperInk = p.paper_ink || '#1B1917';
    p.paperInk2 = '#4A453E';
    p.shadowCol = p.light ? 'rgba(28,22,16,0.19)' : 'rgba(0,0,0,0.52)';
    p.hardShadowCol = p.light ? 'rgba(28,22,16,0.12)' : 'rgba(0,0,0,0.42)';
    return p;
  }

  function cueLocal(card, idx, fallbackFrac) {
    const t0 = card.t0 || 0;
    const dur = Math.max(1.0, (card.t1 || t0 + 6) - t0);
    const st = card.st || [];
    if (idx < st.length && Number.isFinite(st[idx])) {
      return Math.max(0.05, st[idx] - t0);
    }
    return dur * cl(fallbackFrac, 0.05, 0.90);
  }

  // ---------- 文本排版工具 ----------
  function fitText(g, text, maxW, maxFs, minFs, weight = '900', family = SANS) {
    let fs = maxFs;
    g.font = `${weight} ${fs}px ${family}`;
    while (fs > minFs && g.measureText(text).width > maxW) {
      fs -= 2;
      g.font = `${weight} ${fs}px ${family}`;
    }
    return fs;
  }

  function wrapLines(g, text, maxW, maxLines = 3) {
    const str = String(text || '').trim();
    if (!str) return [];
    const out = [];
    let cur = '';
    for (const ch of str) {
      if (ch === '\n') {
        out.push(cur);
        cur = '';
        if (out.length >= maxLines) break;
        continue;
      }
      if (g.measureText(cur + ch).width > maxW && cur.length > 0) {
        out.push(cur);
        cur = ch;
        if (out.length >= maxLines) break;
      } else {
        cur += ch;
      }
    }
    if (cur && out.length < maxLines) out.push(cur);
    return out;
  }

  // ---------- 预生成纸张纤维、飘落碎纸片与半调网点图案 ----------
  const PAPER_FIBERS = (() => {
    const r = makeRng(20261209);
    const arr = [];
    for (let i = 0; i < 160; i++) {
      arr.push({
        x: r() * W,
        y: r() * H,
        len: 8 + r() * 24,
        ang: r() * Math.PI,
        w: 0.6 + r() * 1.1,
        a: 0.05 + r() * 0.09,
        dark: r() < 0.65,
      });
    }
    return arr;
  })();

  const FLOAT_SCRAPS = (() => {
    const r = makeRng(771209);
    const arr = [];
    for (let i = 0; i < 14; i++) {
      arr.push({
        x: 70 + r() * (W - 140),
        y: 260 + r() * 1120,
        w: 18 + r() * 34,
        h: 12 + r() * 22,
        rot: (r() - 0.5) * 1.4,
        vx: (r() - 0.5) * 10,
        vy: -6 - r() * 10,
        phase: r() * Math.PI * 2,
        tone: i % 3,
      });
    }
    return arr;
  })();

  let HALFTONE_PAT = null;
  function getHalftonePattern(g) {
    if (HALFTONE_PAT) return HALFTONE_PAT;
    const c = document.createElement('canvas');
    c.width = 8;
    c.height = 8;
    const cx = c.getContext('2d');
    cx.fillStyle = 'rgba(20,16,12,0.20)';
    cx.beginPath();
    cx.arc(2, 2, 1.35, 0, Math.PI * 2);
    cx.arc(6, 6, 1.35, 0, Math.PI * 2);
    cx.fill();
    HALFTONE_PAT = g.createPattern(c, 'repeat');
    return HALFTONE_PAT;
  }

  // 图片缓存（供 collage_cutout 加载 Flowith/本地纸艺图）
  const IMG_CACHE = {};
  function getCollageImage(src) {
    if (!src || typeof src !== 'string') return { img: null, ready: true, promise: null };
    let entry = IMG_CACHE[src];
    if (!entry) {
      const im = new Image();
      entry = { img: im, ready: false, failed: false, promise: null };
      entry.promise = new Promise(resolve => {
        im.onload = () => { entry.ready = true; resolve(); };
        im.onerror = () => { entry.ready = true; entry.failed = true; resolve(); };
      });
      im.src = src;
      IMG_CACHE[src] = entry;
    }
    return entry;
  }

  // 中国 34 省方块坐标（9 列 × 8 行）
  const CN_TILES = {
    黑龙江: [8, 0], 新疆: [1, 1], 内蒙古: [5, 1], 吉林: [8, 1],
    甘肃: [3, 2], 宁夏: [4, 2], 北京: [6, 2], 天津: [7, 2], 辽宁: [8, 2],
    青海: [2, 3], 陕西: [4, 3], 山西: [5, 3], 河北: [6, 3], 山东: [7, 3],
    西藏: [1, 4], 四川: [3, 4], 重庆: [4, 4], 河南: [5, 4], 安徽: [6, 4], 江苏: [7, 4], 上海: [8, 4],
    云南: [3, 5], 贵州: [4, 5], 湖北: [5, 5], 江西: [6, 5], 浙江: [7, 5],
    广西: [4, 6], 湖南: [5, 6], 广东: [6, 6], 福建: [7, 6], 台湾: [8, 6],
    海南: [4, 7], 澳门: [5, 7], 香港: [6, 7],
  };
  const CN_SHORT = { 黑龙江: '黑', 内蒙古: '蒙', 新疆: '新', 西藏: '藏', 宁夏: '宁', 广西: '桂' };
  const cnName = k => (k.length <= 2 ? k : (CN_SHORT[k] || k.slice(0, 2)));

  // ---------- 纸艺核心图形原语（锯齿撕边 / 美纹纸胶带 / 图钉 / 回形针 / 荧光笔 / 手绘箭头） ----------
  function buildTornRectPath(g, x, y, w, h, seed, edges) {
    const ed = edges || { t: true, r: true, b: true, l: true };
    const step = 14;
    const amp = 3.2;
    g.beginPath();
    g.moveTo(x, y);
    if (ed.t) {
      for (let px = x + step; px < x + w; px += step) {
        const j = (hashVal(seed * 17 + Math.round(px)) - 0.5) * 2 * amp;
        g.lineTo(px, y + j);
      }
    }
    g.lineTo(x + w, y);
    if (ed.r) {
      for (let py = y + step; py < y + h; py += step) {
        const j = (hashVal(seed * 31 + Math.round(py)) - 0.5) * 2 * amp;
        g.lineTo(x + w + j, py);
      }
    }
    g.lineTo(x + w, y + h);
    if (ed.b) {
      for (let px = x + w - step; px > x; px -= step) {
        const j = (hashVal(seed * 47 + Math.round(px)) - 0.5) * 2 * amp;
        g.lineTo(px, y + h + j);
      }
    }
    g.lineTo(x, y + h);
    if (ed.l) {
      for (let py = y + h - step; py > y; py -= step) {
        const j = (hashVal(seed * 61 + Math.round(py)) - 0.5) * 2 * amp;
        g.lineTo(x + j, py);
      }
    }
    g.closePath();
  }

  function drawTornPaper(g, x, y, w, h, opts = {}) {
    const fill = opts.fill || '#FAF6EE';
    const seed = opts.seed || 11;
    const angle = opts.angle || 0;
    const shadow = opts.shadow !== false;
    const border = opts.border || 'rgba(27,25,23,0.14)';
    const edges = opts.edges || { t: true, r: true, b: true, l: true };
    const cx = x + w / 2, cy = y + h / 2;

    g.save();
    g.translate(cx, cy);
    if (angle) g.rotate(angle);
    g.translate(-w / 2, -h / 2);

    if (shadow) {
      // 平顶俯拍柔和纸层投影 + 轻微实边叠影
      g.save();
      g.shadowColor = opts.shadowCol || 'rgba(28,22,16,0.20)';
      g.shadowBlur = opts.shadowBlur || 24;
      g.shadowOffsetX = opts.shadowX || 7;
      g.shadowOffsetY = opts.shadowY || 11;
      buildTornRectPath(g, 0, 0, w, h, seed, edges);
      g.fillStyle = fill;
      g.fill();
      g.restore();
    } else {
      buildTornRectPath(g, 0, 0, w, h, seed, edges);
      g.fillStyle = fill;
      g.fill();
    }

    // 纸面内部细微纤维纹
    g.save();
    buildTornRectPath(g, 0, 0, w, h, seed, edges);
    g.clip();
    g.strokeStyle = 'rgba(110,92,70,0.06)';
    g.lineWidth = 1;
    const nFib = Math.min(36, Math.max(10, Math.floor((w * h) / 14000)));
    for (let i = 0; i < nFib; i++) {
      const fx = hashVal(seed * 73 + i * 11) * w;
      const fy = hashVal(seed * 89 + i * 13) * h;
      const fl = 10 + hashVal(seed * 97 + i * 17) * 20;
      const fa = hashVal(seed * 101 + i * 19) * Math.PI;
      g.beginPath();
      g.moveTo(fx, fy);
      g.lineTo(fx + Math.cos(fa) * fl, fy + Math.sin(fa) * fl);
      g.stroke();
    }
    if (opts.ruled) {
      g.strokeStyle = 'rgba(36,85,128,0.10)';
      g.lineWidth = 1.2;
      for (let ry = 46; ry < h - 14; ry += 38) {
        g.beginPath();
        g.moveTo(16, ry);
        g.lineTo(w - 16, ry);
        g.stroke();
      }
    }
    if (opts.grid) {
      g.strokeStyle = 'rgba(27,25,23,0.065)';
      g.lineWidth = 1;
      for (let gx = 28; gx < w; gx += 28) {
        g.beginPath(); g.moveTo(gx, 0); g.lineTo(gx, h); g.stroke();
      }
      for (let gy = 28; gy < h; gy += 28) {
        g.beginPath(); g.moveTo(0, gy); g.lineTo(w, gy); g.stroke();
      }
    }
    g.restore();

    if (border) {
      buildTornRectPath(g, 0, 0, w, h, seed, edges);
      g.strokeStyle = border;
      g.lineWidth = 1.5;
      g.stroke();
    }
    g.restore();
  }

  function drawMaskingTape(g, cx, cy, w, h, angle, color, seed = 5) {
    g.save();
    g.translate(cx, cy);
    g.rotate(angle);
    g.shadowColor = 'rgba(20,16,10,0.12)';
    g.shadowBlur = 6;
    g.shadowOffsetY = 3;

    const hw = w / 2, hh = h / 2;
    g.beginPath();
    g.moveTo(-hw, -hh);
    g.lineTo(hw, -hh);
    for (let y = -hh + 6; y <= hh; y += 6) {
      g.lineTo(hw + (hashVal(seed * 19 + Math.round(y)) - 0.5) * 6, y);
    }
    g.lineTo(-hw, hh);
    for (let y = hh - 6; y >= -hh; y -= 6) {
      g.lineTo(-hw + (hashVal(seed * 29 + Math.round(y)) - 0.5) * 6, y);
    }
    g.closePath();
    g.fillStyle = color || 'rgba(235,222,192,0.74)';
    g.fill();

    // 胶带纹理细斜线
    g.shadowBlur = 0;
    g.strokeStyle = 'rgba(255,255,255,0.22)';
    g.lineWidth = 1;
    for (let x = -hw + 8; x < hw - 8; x += 12) {
      g.beginPath();
      g.moveTo(x, -hh + 2);
      g.lineTo(x + 4, hh - 2);
      g.stroke();
    }
    g.restore();
  }

  function drawPushpin(g, x, y, color = '#D13B24') {
    g.save();
    g.shadowColor = 'rgba(0,0,0,0.32)';
    g.shadowBlur = 8;
    g.shadowOffsetX = 4;
    g.shadowOffsetY = 6;
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y, 13, 0, Math.PI * 2);
    g.fill();
    g.shadowBlur = 0;
    g.fillStyle = 'rgba(255,255,255,0.36)';
    g.beginPath();
    g.arc(x - 4, y - 4, 4.5, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.22)';
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(x, y, 13, 0, Math.PI * 2);
    g.stroke();
    g.restore();
  }

  function drawPaperclip(g, x, y, angle = -0.15) {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.strokeStyle = '#5D6670';
    g.lineWidth = 4;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-10, -24);
    g.lineTo(-10, 18);
    g.arc(0, 18, 10, Math.PI, 0, true);
    g.lineTo(10, -18);
    g.arc(2, -18, 8, 0, Math.PI, true);
    g.lineTo(-6, 12);
    g.stroke();
    g.restore();
  }

  function drawHighlighter(g, x, y, w, h, p, color, step12 = 0) {
    const prog = cl(p);
    if (prog <= 0.01) return;
    const curW = w * prog;
    const j = wiggle(step12, Math.round(x + y), 0.9);
    g.save();
    g.globalAlpha = 0.56;
    g.fillStyle = color || '#F7D959';
    g.beginPath();
    g.moveTo(x - 4, y + 3 + j);
    g.lineTo(x + curW + 4, y - 1 - j);
    g.lineTo(x + curW, y + h + 2 + j);
    g.lineTo(x - 6, y + h - 1 - j);
    g.closePath();
    g.fill();
    g.restore();
  }

  function drawHandArrow(g, x1, y1, x2, y2, p, color, step12 = 0, bend = -28) {
    const prog = cl(p);
    if (prog <= 0.02) return;
    const mx = (x1 + x2) / 2 + wiggle(step12, 71, 1.8);
    const my = (y1 + y2) / 2 + bend + wiggle(step12, 73, 1.8);

    g.save();
    g.strokeStyle = color || '#D13B24';
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.beginPath();
    const steps = 20;
    const maxI = Math.max(1, Math.floor(steps * prog));
    let lx = x1, ly = y1, px = x1, py = y1;
    for (let i = 0; i <= maxI; i++) {
      const u = (i / steps);
      const qx = (1 - u) * (1 - u) * x1 + 2 * (1 - u) * u * mx + u * u * x2;
      const qy = (1 - u) * (1 - u) * y1 + 2 * (1 - u) * u * my + u * u * y2;
      if (i === 0) g.moveTo(qx, qy);
      else g.lineTo(qx, qy);
      px = lx; py = ly; lx = qx; ly = qy;
    }
    g.stroke();

    if (prog > 0.72) {
      const ha = cl((prog - 0.72) / 0.28);
      const ang = Math.atan2(ly - py, lx - px);
      const sz = 16 * ha;
      g.beginPath();
      g.moveTo(lx - sz * Math.cos(ang - 0.55), ly - sz * Math.sin(ang - 0.55));
      g.lineTo(lx, ly);
      g.lineTo(lx - sz * Math.cos(ang + 0.55), ly - sz * Math.sin(ang + 0.55));
      g.stroke();
    }
    g.restore();
  }

  function drawStampBadge(g, x, y, text, color, angle = -0.06) {
    if (!text) return;
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.font = `900 22px ${MONO}`;
    const tw = g.measureText(text).width;
    const padX = 16, h = 38, w = tw + padX * 2;
    g.strokeStyle = color;
    g.lineWidth = 3;
    g.strokeRect(-w / 2, -h / 2, w, h);
    g.fillStyle = color;
    g.globalAlpha = 0.10;
    g.fillRect(-w / 2, -h / 2, w, h);
    g.globalAlpha = 1;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, 0, 1);
    g.restore();
  }

  function drawSceneHeader(g, data, P, age, step12) {
    const a = eOut(cl(age / 0.24));
    if (a <= 0.01) return;
    const kicker = String(data.kicker || '').trim();
    const title = String(data.title || '').trim();
    const dy = (1 - a) * 14;
    g.save();
    g.globalAlpha = a;
    let cy = 216 + dy;
    if (kicker) {
      g.font = `800 22px ${MONO}`;
      g.fillStyle = P.accent;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText('■ ' + kicker.toUpperCase(), 74, cy);
      cy += 48;
    }
    if (title) {
      const fs = fitText(g, title, 920, 56, 34, '900', SANS);
      const tw = Math.min(920, g.measureText(title).width);
      drawHighlighter(g, 74, cy + fs * 0.14, tw, 18, seg(age, 0.08, 0.35), P.highlight, step12);
      g.fillStyle = P.ink;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(title, 74, cy);
    }
    g.restore();
  }

  // ---------- 30fps 背景纸面纤维与缓慢漂浮碎纸层 ----------
  function drawAmbient(g, t, step12, curCard, P) {
    g.clearRect(0, 0, W, H);
    g.fillStyle = P.bg;
    g.fillRect(0, 0, W, H);

    // 俯拍平光柔和纸面色温渐变
    const gx = W * (0.48 + 0.06 * Math.sin(t * 0.35));
    const gy = H * (0.44 + 0.05 * Math.cos(t * 0.28));
    const rad = g.createRadialGradient(gx, gy, 40, gx, gy, 980);
    rad.addColorStop(0, P.light ? 'rgba(255,252,244,0.36)' : 'rgba(255,245,230,0.06)');
    rad.addColorStop(1, P.light ? 'rgba(130,112,86,0.08)' : 'rgba(0,0,0,0.28)');
    g.fillStyle = rad;
    g.fillRect(0, 0, W, H);

    // 极淡编辑部网格参考线（随时间微动保持活度）
    g.save();
    g.strokeStyle = P.light ? 'rgba(27,25,23,0.035)' : 'rgba(244,239,230,0.045)';
    g.lineWidth = 1;
    const offY = (t * 8) % 64;
    for (let y = 180 + offY; y < 1460; y += 64) {
      g.beginPath(); g.moveTo(56, y); g.lineTo(W - 56, y); g.stroke();
    }
    g.restore();

    // 可见纸张纤维（12fps 轻微呼吸位移）
    const fxOff = wiggle(step12, 3, 1.2);
    const fyOff = wiggle(step12, 5, 1.2);
    g.save();
    for (let i = 0; i < PAPER_FIBERS.length; i++) {
      const f = PAPER_FIBERS[i];
      g.strokeStyle = f.dark
        ? (P.light ? `rgba(72,58,42,${f.a})` : `rgba(240,232,216,${f.a * 0.8})`)
        : (P.light ? `rgba(255,255,255,${f.a * 1.4})` : `rgba(180,165,145,${f.a * 0.7})`);
      g.lineWidth = f.w;
      g.beginPath();
      g.moveTo(f.x + fxOff, f.y + fyOff);
      g.lineTo(f.x + fxOff + Math.cos(f.ang) * f.len, f.y + fyOff + Math.sin(f.ang) * f.len);
      g.stroke();
    }
    g.restore();

    // 柔和漂浮的剪纸碎屑（保证全片 0%–100% 持续活度，不喧宾夺主）
    const isBreak = curCard && curCard.type === 'collage_ledger';
    g.save();
    g.globalAlpha = isBreak ? 0.34 : 0.48;
    for (let i = 0; i < FLOAT_SCRAPS.length; i++) {
      const s = FLOAT_SCRAPS[i];
      const sx = ((s.x + t * s.vx + W) % W);
      const sy = 240 + ((s.y + t * s.vy - 240 + 1160) % 1160);
      const rot = s.rot + Math.sin(t * 0.8 + s.phase) * 0.14 + wiggle(step12, 200 + i, 0.04);
      g.save();
      g.translate(sx, sy);
      g.rotate(rot);
      g.fillStyle = s.tone === 0 ? P.kraft : (s.tone === 1 ? P.paper2 : `rgba(${P.accent_rgb},0.22)`);
      g.fillRect(-s.w / 2, -s.h / 2, s.w, s.h);
      g.restore();
    }
    g.restore();
  }

  // =========================================================================
  // 11 大原生 Collage 视觉原语
  // =========================================================================

  // 1. collage_cover：手撕报头封面 / 巨数暴击 / 剪报摘录
  function drawCover(g, card, age, dur, t, step12, P) {
    const d = card.data || {};
    const title = d.title || '宏观硬账本';
    const bigNum = d.big_num || d.stat || '1.16 万亿';
    const bigLabel = d.big_label || d.sub_note || '';
    const subNote = d.sub_note || d.note || '';
    const badge = d.badge || d.source || '专题拆解';
    const kicker = d.kicker || 'EDITORIAL COLLAGE BRIEF';

    // 底层牛皮纸衬垫
    const pBg = eOut(cl(age / 0.30));
    drawTornPaper(g, 82, 310 + (1 - pBg) * 40, 916, 890, {
      fill: P.kraft, seed: 101, angle: -0.022 + wiggle(step12, 11, 0.004), shadowCol: P.shadowCol,
    });

    // 主新闻纸报头卡（12fps 弹落）
    const pMain = eBack(cl((age - 0.04) / 0.36));
    const mainY = lerp(420, 348, pMain);
    drawTornPaper(g, 108, mainY, 864, 790, {
      fill: P.paper, seed: 103, angle: 0.012 + wiggle(step12, 12, 0.003), shadowCol: P.shadowCol, ruled: true,
    });

    // 顶部两条美纹纸胶带
    const pTape = eOut(cl((age - 0.14) / 0.22));
    if (pTape > 0.01) {
      g.save(); g.globalAlpha = pTape;
      drawMaskingTape(g, 240, mainY + 6, 178, 42, -0.14 + wiggle(step12, 13, 0.01), P.tape, 11);
      drawMaskingTape(g, 835, mainY + 12, 168, 42, 0.11 + wiggle(step12, 14, 0.01), P.tape, 17);
      g.restore();
    }

    // 报头分类标与印章
    g.save();
    g.globalAlpha = eOut(cl(age / 0.25));
    g.font = `800 22px ${MONO}`;
    g.fillStyle = P.accent2;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(kicker.toUpperCase(), 156, mainY + 68);
    drawStampBadge(g, 826, mainY + 72, badge, P.accent, -0.07 + wiggle(step12, 15, 0.008));

    // 双报刊分割线
    g.strokeStyle = P.paperInk;
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(156, mainY + 104); g.lineTo(924, mainY + 104); g.stroke();
    g.lineWidth = 1;
    g.beginPath(); g.moveTo(156, mainY + 112); g.lineTo(924, mainY + 112); g.stroke();

    // 报刊主标题
    fitText(g, title, 760, 66, 40, '900', SANS);
    g.fillStyle = P.paperInk;
    g.textAlign = 'center';
    g.fillText(title, W / 2, mainY + 188);
    g.restore();

    // 巨数暴击撕纸贴片（焦点 12fps 呼吸弹动）
    const tCue1 = cueLocal(card, 0, 0.12);
    const pNum = eBack(cl((age - tCue1 * 0.4) / 0.34));
    const numSc = lerp(0.84, 1.0, pNum) + Math.sin(t * 2.2) * 0.008;
    g.save();
    g.translate(W / 2, mainY + 410);
    g.rotate(-0.025 + wiggle(step12, 16, 0.006));
    g.scale(numSc, numSc);
    drawTornPaper(g, -370, -118, 740, 236, {
      fill: P.accent, seed: 109, shadowCol: P.shadowCol, border: 'rgba(255,255,255,0.22)',
    });
    fitText(g, String(bigNum), 670, 128, 62, '900', SANS);
    g.fillStyle = '#FAF6EE';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(bigNum), 0, -14);
    if (bigLabel) {
      fitText(g, String(bigLabel), 660, 32, 22, '800', SANS);
      g.fillStyle = 'rgba(250,246,238,0.92)';
      g.fillText(String(bigLabel), 0, 74);
    }
    g.restore();

    // 底部剪报荧光笔摘录条
    if (subNote && subNote !== bigLabel) {
      const pSub = seg(age, cueLocal(card, 1, 0.35) * 0.6, 0.38);
      g.save();
      g.globalAlpha = pSub;
      fitText(g, subNote, 720, 36, 24, '900', SANS);
      const sw = Math.min(720, g.measureText(subNote).width);
      drawHighlighter(g, W / 2 - sw / 2 - 10, mainY + 604, sw + 20, 34, pSub, P.highlight, step12);
      g.fillStyle = P.paperInk;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(subNote, W / 2, mainY + 622);
      g.restore();
    }

    // 右下角手绘箭头与图钉点缀
    drawPushpin(g, 152, mainY + 695, P.accent2);
    drawHandArrow(g, 190, mainY + 698, 300, mainY + 654, seg(age, 0.25, 0.45), P.accent, step12, -16);
  }

  // 2. collage_clipping：智库研报剪报原件 + 荧光笔逐行划重点
  function drawClipping(g, card, age, dur, t, step12, P) {
    const d = card.data || {};
    drawSceneHeader(g, d, P, age, step12);

    const source = d.source || d.badge || 'INTERNATIONAL REPORT';
    const date = d.date || '2026';
    const lines = Array.isArray(d.lines) && d.lines.length
      ? d.lines
      : [d.big_num ? `${d.big_num} · ${d.big_label || ''}` : (d.title || '核心研报原文摘录'), d.sub_note || '关键数据传导出现显著背离'];
    const hiIdx = Number.isFinite(d.highlight_idx) ? d.highlight_idx : Math.min(1, lines.length - 1);
    const note = d.note || d.footer || d.sub_note || '';

    const pPaper = eOut(cl(age / 0.32));
    const cardY = lerp(420, 366, pPaper);
    // 底层斜铺剪报背景
    drawTornPaper(g, 92, cardY + 26, 896, 760, {
      fill: P.kraft, seed: 201, angle: 0.025 + wiggle(step12, 21, 0.004), shadowCol: P.shadowCol,
    });
    // 前景研报剪报页
    drawTornPaper(g, 102, cardY, 876, 740, {
      fill: P.paper, seed: 205, angle: -0.014 + wiggle(step12, 22, 0.003), shadowCol: P.shadowCol, ruled: true,
    });
    drawMaskingTape(g, 540, cardY + 6, 220, 44, -0.03 + wiggle(step12, 23, 0.008), P.tape, 29);
    drawPaperclip(g, 916, cardY + 42, 0.14);

    // 报刊来源抬头
    g.save();
    g.globalAlpha = pPaper;
    g.font = `900 24px ${MONO}`;
    g.fillStyle = P.accent2;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(`${source}  ·  ${date}`, 152, cardY + 72);
    g.strokeStyle = 'rgba(27,25,23,0.22)';
    g.lineWidth = 2;
    g.beginPath(); g.moveTo(152, cardY + 102); g.lineTo(926, cardY + 102); g.stroke();

    // 逐行剪报文字 + 荧光笔动画划重点
    const rowGap = lines.length <= 3 ? 136 : 108;
    lines.slice(0, 4).forEach((ln, idx) => {
      const rowY = cardY + 190 + idx * rowGap;
      const lp = seg(age, idx * 0.25 + 0.10, 0.34);
      if (lp <= 0.01) return;
      g.save();
      g.globalAlpha = lp;
      const fs = fitText(g, String(ln), 740, idx === hiIdx ? 42 : 34, 24, idx === hiIdx ? '900' : '700', SANS);
      const tw = Math.min(740, g.measureText(String(ln)).width);
      if (idx === hiIdx) {
        const hp = seg(age, cueLocal(card, 0, 0.25), 0.45);
        drawHighlighter(g, 148, rowY - fs * 0.56, tw + 24, fs * 1.18, hp, P.highlight, step12);
      }
      g.fillStyle = idx === hiIdx ? P.paperInk : P.paperInk2;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(String(ln), 156, rowY);
      g.restore();
    });

    // 右下角手写便签批注
    if (note) {
      const pNote = eBack(cl((age - cueLocal(card, 1, 0.45) * 0.7) / 0.34));
      if (pNote > 0.01) {
        g.save();
        g.translate(710, cardY + 676);
        g.rotate(-0.045 + wiggle(step12, 24, 0.008));
        g.scale(pNote, pNote);
        drawTornPaper(g, -225, -62, 450, 124, {
          fill: P.highlight, seed: 211, shadowCol: P.shadowCol,
        });
        fitText(g, note, 400, 30, 20, '900', SANS);
        g.fillStyle = '#1B1917';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(note, 0, 2);
        g.restore();
      }
    }
    g.restore();
  }

  // 3. collage_steps：分阶段便签递进拆解（呼应 Staged Explainer 核心语法）
  function drawSteps(g, card, age, dur, t, step12, P) {
    const d = card.data || {};
    drawSceneHeader(g, d, P, age, step12);

    const rawSteps = Array.isArray(d.stages) && d.stages.length ? d.stages
      : (Array.isArray(d.steps_list) && d.steps_list.length ? d.steps_list
        : (Array.isArray(d.items) && d.items.length ? d.items
          : [
              { label: '阶段 01', val: d.big_num || '源头触发', desc: d.big_label || '表层数字创出新高' },
              { label: '阶段 02', val: '传导阻滞', desc: d.sub_note || '资金在中间环节滞留' },
              { label: '阶段 03', val: '终端体感', desc: '微观现金流依然偏紧' },
            ]));
    const items = rawSteps.slice(0, 4);
    const n = items.length;
    const startY = 368;
    const cardH = n <= 3 ? 236 : 196;
    const gap = n <= 3 ? 48 : 34;
    const tones = [P.paper, P.kraft, P.paper, P.paper2];

    for (let i = 0; i < n; i++) {
      const it = items[i];
      const lbl = typeof it === 'string' ? `阶段 0${i + 1}` : (it.label || `阶段 0${i + 1}`);
      const val = typeof it === 'string' ? it : (it.val || it.title || '');
      const desc = typeof it === 'string' ? '' : (it.desc || it.sub || '');

      const tAppear = i === 0 ? 0.05 : cueLocal(card, i - 1, i / (n + 0.4));
      const p = eBack(cl((age - tAppear * 0.72) / 0.34));
      if (p <= 0.01) continue;

      const xShift = (i % 2 === 0 ? 0 : 28);
      const y = startY + i * (cardH + gap);
      const tilt = (i % 2 === 0 ? -0.014 : 0.014) + wiggle(step12, 30 + i, 0.004);
      const isLast = i === n - 1;

      g.save();
      g.translate(540 + xShift, y + cardH / 2);
      g.rotate(tilt);
      g.scale(lerp(0.86, 1.0, p), lerp(0.86, 1.0, p));
      g.globalAlpha = cl(p * 1.4);

      const cardFill = isLast ? P.paper : tones[i % tones.length];
      const inkC = inkOn(cardFill, P);
      drawTornPaper(g, -430, -cardH / 2, 860, cardH, {
        fill: cardFill,
        seed: 301 + i * 7,
        shadowCol: P.shadowCol,
      });

      // 左侧阶段编号色块贴片
      g.fillStyle = isLast ? P.accent : P.accent2;
      g.fillRect(-404, -cardH / 2 + 24, 108, cardH - 48);
      g.font = `900 38px ${MONO}`;
      g.fillStyle = '#FAF6EE';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(`0${i + 1}`, -350, -14);
      fitText(g, lbl, 96, 20, 14, '800', SANS);
      g.fillText(lbl, -350, 28);

      // 右侧标题与说明
      if (val) {
        fitText(g, val, 640, 42, 26, '900', SANS);
        if (isLast) {
          const vw = Math.min(640, g.measureText(val).width);
          drawHighlighter(g, -270, -cardH / 2 + 34, vw + 16, 44, p, P.highlight, step12);
        }
        g.fillStyle = inkC.pri;
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.fillText(val, -264, desc ? -24 : 4);
      }
      if (desc) {
        fitText(g, desc, 640, 28, 20, '700', SANS);
        g.fillStyle = inkC.sec;
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.fillText(desc, -264, 34);
      }

      // 顶部小胶带
      drawMaskingTape(g, 330, -cardH / 2 + 4, 120, 30, 0.14, P.tape, 31 + i);
      g.restore();

      // 阶段间手绘连接箭头
      if (i < n - 1) {
        const aP = seg(age, tAppear * 0.72 + 0.18, 0.28);
        drawHandArrow(g, 210 + xShift, y + cardH - 6, 236 + (i % 2 === 0 ? 28 : 0), y + cardH + gap + 8, aP, P.accent, step12, 0);
      }
    }
  }

  // 4. collage_split：撕纸双栏对比 + 手绘箭头落差
  function drawSplit(g, card, age, dur, t, step12, P) {
    const d = card.data || {};
    drawSceneHeader(g, d, P, age, step12);

    const left = d.left || { tag: '表面账面', val: d.big_num || '+30.2%', label: d.big_label || '名义数字大涨', desc: '订单与出口规模创新高' };
    const right = d.right || { tag: '一线体感', val: '现金流紧', label: d.sub_note || '钱没进老板口袋', desc: '账期拉长、利润摊薄' };
    const gapLabel = d.bridge_label || d.gap_label || '结构落差';

    const pL = eOut(cl(age / 0.34));
    const pR = eOut(cl((age - 0.14) / 0.34));

    // 左侧撕纸栏
    const lx = lerp(-120, 74, pL);
    drawTornPaper(g, lx, 386, 434, 720, {
      fill: P.paper, seed: 401, angle: -0.016 + wiggle(step12, 41, 0.004), shadowCol: P.shadowCol, ruled: true,
    });
    drawMaskingTape(g, lx + 217, 392, 166, 38, -0.08, P.tape, 41);

    // 右侧牛皮纸栏
    const rx = lerp(W + 40, 572, pR);
    drawTornPaper(g, rx, 414, 434, 720, {
      fill: P.kraft, seed: 409, angle: 0.018 + wiggle(step12, 42, 0.004), shadowCol: P.shadowCol,
    });
    drawMaskingTape(g, rx + 217, 420, 166, 38, 0.09, P.tape, 43);

    function drawColContent(obj, cx, topY, accentCol, alpha, bgFill) {
      if (alpha <= 0.01) return;
      const inkC = inkOn(bgFill, P);
      g.save();
      g.globalAlpha = alpha;
      drawStampBadge(g, cx, topY + 76, String(obj.tag || ''), accentCol, -0.03);
      fitText(g, String(obj.val || ''), 360, 82, 38, '900', SANS);
      g.fillStyle = accentCol;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(obj.val || ''), cx, topY + 230);

      fitText(g, String(obj.label || ''), 360, 34, 22, '900', SANS);
      g.fillStyle = inkC.pri;
      g.fillText(String(obj.label || ''), cx, topY + 340);

      if (obj.desc) {
        g.font = `700 26px ${SANS}`;
        const lns = wrapLines(g, obj.desc, 340, 3);
        g.fillStyle = inkC.sec;
        lns.forEach((ln, idx) => g.fillText(ln, cx, topY + 430 + idx * 42));
      }
      g.restore();
    }

    drawColContent(left, lx + 217, 386, P.accent2, pL, P.paper);
    drawColContent(right, rx + 217, 414, P.accent, pR, P.kraft);

    // 中央手绘跨栏箭头与落差印章贴纸（避开大数字区域）
    const pMid = seg(age, cueLocal(card, 0, 0.28), 0.36);
    if (pMid > 0.01) {
      drawHandArrow(g, 480, 526, 598, 534, pMid, P.accent, step12, -26);
      g.save();
      g.translate(W / 2, 1218);
      g.rotate(-0.02 + wiggle(step12, 45, 0.008));
      const sc = lerp(0.85, 1.0, eBack(pMid));
      g.scale(sc, sc);
      drawTornPaper(g, -280, -54, 560, 108, {
        fill: P.highlight, seed: 419, shadowCol: P.shadowCol,
      });
      fitText(g, gapLabel, 500, 36, 24, '900', SANS);
      g.fillStyle = '#1B1917';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(gapLabel, 0, 2);
      g.restore();
    }
  }

  // 5. collage_chart：折纸柱状图 或 手绘折线趋势图
  function drawChart(g, card, age, dur, t, step12, P) {
    const d = card.data || {};
    drawSceneHeader(g, d, P, age, step12);

    const hasLine = (Array.isArray(d.points) && d.points.length >= 2) || d.chart_type === 'line';
    const pBoard = eOut(cl(age / 0.30));
    const by = lerp(420, 366, pBoard);

    // 方格纸底板 + 四角美纹纸胶带
    drawTornPaper(g, 76, by, 928, 860, {
      fill: P.paper, seed: 501, angle: wiggle(step12, 51, 0.003), shadowCol: P.shadowCol, grid: true,
    });
    drawMaskingTape(g, 134, by + 18, 138, 34, -0.45, P.tape, 51);
    drawMaskingTape(g, 946, by + 18, 138, 34, 0.45, P.tape, 53);

    const plotX = 148, plotY = by + 110, plotW = 784, plotH = 510;

    if (hasLine) {
      const pts = (d.points || [12, 18, 15, 24, 30.2]).map(Number);
      const xLabels = d.x_labels || pts.map((_, i) => `T${i + 1}`);
      const minV = Math.min(...pts) * 0.82;
      const maxV = Math.max(...pts) * 1.12 || 1;
      const tIdx = Number.isFinite(d.target_idx) ? cl(d.target_idx, 0, pts.length - 1) : pts.length - 1;

      // 坐标轴
      g.save();
      g.strokeStyle = 'rgba(27,25,23,0.38)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(plotX, plotY);
      g.lineTo(plotX, plotY + plotH);
      g.lineTo(plotX + plotW, plotY + plotH);
      g.stroke();

      const coords = pts.map((v, i) => ({
        x: plotX + (i / Math.max(1, pts.length - 1)) * plotW,
        y: plotY + plotH - ((v - minV) / Math.max(0.001, maxV - minV)) * (plotH - 40) - 20,
        v,
      }));

      // 手绘折线渐进绘制
      const drawP = seg(age, 0.10, Math.min(1.4, dur * 0.45));
      const totalSegs = coords.length - 1;
      const fSeg = drawP * totalSegs;
      g.strokeStyle = P.accent;
      g.lineWidth = 7;
      g.lineCap = 'round';
      g.lineJoin = 'round';
      g.beginPath();
      g.moveTo(coords[0].x, coords[0].y + wiggle(step12, 55, 1.2));
      for (let i = 0; i < totalSegs; i++) {
        const u = cl(fSeg - i);
        if (u <= 0) break;
        const nx = lerp(coords[i].x, coords[i + 1].x, u);
        const ny = lerp(coords[i].y, coords[i + 1].y, u) + wiggle(step12, 56 + i, 1.2);
        g.lineTo(nx, ny);
      }
      g.stroke();

      // 数据点与标签
      coords.forEach((pt, i) => {
        if (fSeg < i - 0.1) return;
        g.fillStyle = i === tIdx ? P.accent : P.accent2;
        g.beginPath(); g.arc(pt.x, pt.y, i === tIdx ? 11 : 7, 0, Math.PI * 2); g.fill();
        g.font = `800 22px ${MONO}`;
        g.fillStyle = P.paperInk2;
        g.textAlign = 'center';
        g.fillText(String(xLabels[i] || ''), pt.x, plotY + plotH + 34);
      });

      // 手绘靶心红圈标出高点
      if (drawP > 0.85) {
        const tp = coords[tIdx];
        const ringR = 28 + Math.sin(t * 3.5) * 3;
        g.strokeStyle = P.accent;
        g.lineWidth = 4;
        g.beginPath();
        g.ellipse(tp.x, tp.y, ringR, ringR * 0.82, -0.2 + wiggle(step12, 59, 0.04), 0, Math.PI * 2);
        g.stroke();
      }
      g.restore();
    } else {
      // 折纸柱状图
      const bars = (Array.isArray(d.bars) && d.bars.length ? d.bars : (Array.isArray(d.items) && d.items.length ? d.items : [
        { label: '传统出口', val: 42, text: '42%' },
        { label: '机电整机', val: 68, text: '68%' },
        { label: '集成电路', val: 100, text: d.big_num || '+112%', highlight: true },
      ])).slice(0, 5);
      const maxVal = Math.max(...bars.map(b => Math.abs(Number(b.val) || 1)), 1);
      const bw = Math.min(130, (plotW - 40) / bars.length - 32);
      const stepX = plotW / bars.length;

      g.save();
      g.strokeStyle = 'rgba(27,25,23,0.34)';
      g.lineWidth = 3;
      g.beginPath(); g.moveTo(plotX, plotY + plotH); g.lineTo(plotX + plotW, plotY + plotH); g.stroke();

      bars.forEach((b, i) => {
        const bp = eBack(cl((age - 0.10 - i * 0.14) / 0.36));
        const hFull = (Math.abs(Number(b.val) || 1) / maxVal) * (plotH - 70);
        const hCur = Math.max(8, hFull * bp);
        const bx = plotX + stepX * i + (stepX - bw) / 2;
        const barY = plotY + plotH - hCur;
        const isHi = !!b.highlight || i === bars.length - 1;

        drawTornPaper(g, bx, barY, bw, hCur, {
          fill: isHi ? P.accent : P.accent2,
          seed: 520 + i * 9,
          edges: { t: true, r: false, b: false, l: false },
          shadowCol: P.shadowCol,
        });
        // 柱顶胶带纸标签
        g.font = `900 28px ${MONO}`;
        g.fillStyle = isHi ? P.accent : P.paperInk;
        g.textAlign = 'center';
        g.fillText(String(b.text || b.val), bx + bw / 2, barY - 22);
        fitText(g, String(b.label || ''), stepX - 10, 24, 16, '800', SANS);
        g.fillStyle = P.paperInk;
        g.fillText(String(b.label || ''), bx + bw / 2, plotY + plotH + 36);
      });
      g.restore();
    }

    // 底部结论便签条
    const footText = d.big_stat || d.sub_note || d.bottom_note || d.big_label || '';
    if (footText) {
      const fp = seg(age, cueLocal(card, 0, 0.35), 0.35);
      g.save();
      g.globalAlpha = fp;
      fitText(g, footText, 820, 34, 22, '900', SANS);
      const fw = Math.min(820, g.measureText(footText).width);
      drawHighlighter(g, W / 2 - fw / 2 - 12, by + 742, fw + 24, 34, fp, P.highlight, step12);
      g.fillStyle = P.paperInk;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(footText, W / 2, by + 760);
      g.restore();
    }
  }

  // 6. collage_cutout：支持 Flowith/本地纸艺剪贴图（半调网点+白撕边+胶带+批注），无图时降级为程序化纸艺插画
  function drawCutout(g, card, age, dur, t, step12, P) {
    const d = card.data || {};
    drawSceneHeader(g, d, P, age, step12);

    const imgSrc = d.collage_img || d.img || d.photo || '';
    const imgEntry = getCollageImage(imgSrc);
    const caption = d.caption || d.big_label || d.sub_note || '';
    const badge = d.badge || d.source || '拼贴特写';
    const callouts = Array.isArray(d.callouts) && d.callouts.length
      ? d.callouts
      : [d.big_num || '关键切片', d.sub_note || '现场证据'];

    const pFrame = eBack(cl(age / 0.36));
    const frameW = 820, frameH = 660;
    const fx = (W - frameW) / 2, fy = 390;

    g.save();
    g.translate(W / 2, fy + frameH / 2);
    g.rotate(-0.015 + wiggle(step12, 61, 0.005));
    const sc = lerp(0.88, 1.0, pFrame);
    g.scale(sc, sc);

    // 白色撕边相纸底框（真实俯拍阴影）
    drawTornPaper(g, -frameW / 2, -frameH / 2, frameW, frameH, {
      fill: '#FCF9F2', seed: 601, shadowCol: P.shadowCol, shadowBlur: 28, shadowY: 14,
    });

    // 内画框（支持真实剪贴图 + 半调网点覆盖，或程序化纸艺插画降级）
    const pad = 28, innerW = frameW - pad * 2, innerH = frameH - pad * 2 - 74;
    const ix = -frameW / 2 + pad, iy = -frameH / 2 + pad;
    g.save();
    g.beginPath();
    g.rect(ix, iy, innerW, innerH);
    g.clip();

    if (imgEntry.img && imgEntry.ready && !imgEntry.failed && imgEntry.img.naturalWidth > 0) {
      const im = imgEntry.img;
      const zoom = 1.0 + 0.04 * cl(age / Math.max(1, dur));
      const scaleCover = Math.max(innerW / im.naturalWidth, innerH / im.naturalHeight) * zoom;
      const dw = im.naturalWidth * scaleCover;
      const dh = im.naturalHeight * scaleCover;
      g.drawImage(im, ix + (innerW - dw) / 2, iy + (innerH - dh) / 2, dw, dh);
      // 半调网点印刷质感叠加（Flowith staged-explainer 风格锁）
      const pat = getHalftonePattern(g);
      if (pat) {
        g.fillStyle = pat;
        g.fillRect(ix, iy, innerW, innerH);
      }
    } else {
      // 优雅降级：程序化多层财经纸艺拼贴插画（牛皮纸山峦 + 剪纸硬币/单据 + 动态手绘箭簇）
      g.fillStyle = P.paper2;
      g.fillRect(ix, iy, innerW, innerH);
      // 远景撕纸色块
      drawTornPaper(g, ix - 20, iy + innerH * 0.56, innerW + 40, innerH * 0.5, {
        fill: P.kraft, seed: 613, shadow: false,
      });
      // 中景拼贴几何单据与圆片（12fps 微动）
      drawTornPaper(g, ix + 64, iy + 96 + wiggle(step12, 62, 3), 290, 320, {
        fill: P.paper, seed: 617, angle: -0.06, ruled: true, shadowCol: P.shadowCol,
      });
      // 剪纸大圆章（象征资金/贸易体量）
      const pulseR = 112 + Math.sin(t * 2.4) * 5;
      g.save();
      g.shadowColor = P.shadowCol; g.shadowBlur = 18; g.shadowOffsetY = 8;
      g.fillStyle = P.accent;
      g.beginPath(); g.arc(ix + innerW * 0.66, iy + innerH * 0.46, pulseR, 0, Math.PI * 2); g.fill();
      g.restore();
      g.font = `900 44px ${SANS}`;
      g.fillStyle = '#FAF6EE';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      fitText(g, String(d.big_num || badge), 190, 44, 24, '900', SANS);
      g.fillText(String(d.big_num || badge), ix + innerW * 0.66, iy + innerH * 0.46);
      // 半调网点叠层
      const pat = getHalftonePattern(g);
      if (pat) { g.fillStyle = pat; g.fillRect(ix, iy, innerW, innerH); }
    }
    g.restore();

    // 相纸底部手写图注
    if (caption) {
      fitText(g, caption, innerW - 20, 30, 20, '800', SANS);
      g.fillStyle = P.paperInk;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(caption, 0, frameH / 2 - 42);
    }

    // 顶角美纹纸胶带装裱
    drawMaskingTape(g, -frameW / 2 + 54, -frameH / 2 + 16, 152, 38, -0.52 + wiggle(step12, 64, 0.01), P.tape, 61);
    drawMaskingTape(g, frameW / 2 - 54, -frameH / 2 + 16, 152, 38, 0.48 + wiggle(step12, 65, 0.01), P.tape, 67);
    g.restore();

    // 底部悬浮手绘批注便签
    callouts.slice(0, 2).forEach((co, i) => {
      const cp = eBack(cl((age - (0.28 + i * 0.22)) / 0.32));
      if (cp <= 0.01 || !co) return;
      const cx = i === 0 ? 290 : 790;
      const cy = 1170 + (i === 0 ? -12 : 16);
      g.save();
      g.translate(cx, cy);
      g.rotate((i === 0 ? -0.04 : 0.035) + wiggle(step12, 68 + i, 0.008));
      g.scale(cp, cp);
      drawTornPaper(g, -210, -54, 420, 108, {
        fill: i === 0 ? P.highlight : P.paper, seed: 631 + i * 5, shadowCol: P.shadowCol,
      });
      fitText(g, String(co), 380, 30, 20, '900', SANS);
      g.fillStyle = '#1B1917';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(String(co), 0, 2);
      g.restore();
      drawHandArrow(g, cx, cy - 58, cx + (i === 0 ? 36 : -36), fy + frameH + 8, cp, P.accent, step12, 0);
    });

    return imgEntry.ready ? null : imgEntry.promise;
  }

  // 7. collage_ledger：2×2 牛皮纸硬核账本矩阵（音频静音留白幕，画面保持细腻活度）
  function drawLedger(g, card, age, dur, t, step12, P) {
    const d = card.data || {};
    drawSceneHeader(g, d, P, age, step12);

    const rawItems = Array.isArray(d.items) && d.items.length ? d.items : [
      { val: d.big_num || '1.16 万亿', label: d.big_label || '名义总规模', sub: '账面统计口径', accent: true },
      { val: '8 万多亿', label: '折合人民币', sub: '未全部转为内需' },
      { val: '35 亿美元', label: '日均顺差额', sub: '持续创历史新高' },
      { val: '留存境外', label: '企业结汇意愿', sub: d.sub_note || '息差与避险考量', accent: true },
    ];
    const items = rawItems.slice(0, 4);
    const cols = 2, cardW = 446, cardH = 356, gapX = 36, gapY = 40;
    const startX = (W - (cardW * 2 + gapX)) / 2;
    const startY = 382;

    items.forEach((it, idx) => {
      const col = idx % cols, row = Math.floor(idx / cols);
      const x = startX + col * (cardW + gapX);
      const y = startY + row * (cardH + gapY);
      const p = eBack(cl((age - idx * 0.12) / 0.34));
      if (p <= 0.01) return;

      const isAcc = !!it.accent;
      const tilt = ((idx % 2 === 0 ? -0.012 : 0.012) + wiggle(step12, 70 + idx, 0.004));
      const breathe = 1 + Math.sin(t * 1.9 + idx * 1.1) * 0.006;

      g.save();
      g.translate(x + cardW / 2, y + cardH / 2);
      g.rotate(tilt);
      g.scale(p * breathe, p * breathe);
      const cardFill = isAcc ? P.kraft : P.paper;
      const inkC = inkOn(cardFill, P);
      const isDarkCard = isDarkHex(cardFill);
      drawTornPaper(g, -cardW / 2, -cardH / 2, cardW, cardH, {
        fill: cardFill, seed: 701 + idx * 11, shadowCol: P.shadowCol, ruled: !isAcc,
      });
      drawMaskingTape(g, 0, -cardH / 2 + 4, 132, 32, (idx % 2 === 0 ? -0.06 : 0.06), P.tape, 71 + idx);

      // 右上角索引号
      g.font = `800 20px ${MONO}`;
      g.fillStyle = inkC.muted;
      g.textAlign = 'right';
      g.fillText(`#0${idx + 1}`, cardW / 2 - 24, -cardH / 2 + 44);

      // 核心大数字
      const vStr = String(it.val || '');
      fitText(g, vStr, cardW - 52, 68, 34, '900', SANS);
      if (isAcc && !isDarkCard) {
        const vw = Math.min(cardW - 52, g.measureText(vStr).width);
        drawHighlighter(g, -vw / 2 - 8, -32, vw + 16, 48, seg(age, 0.22 + idx * 0.12, 0.35), P.highlight, step12);
      }
      g.fillStyle = isAcc ? P.accent : inkC.pri;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(vStr, 0, -14);

      // 标签与副注
      fitText(g, String(it.label || ''), cardW - 48, 30, 20, '900', SANS);
      g.fillStyle = inkC.pri;
      g.fillText(String(it.label || ''), 0, 68);

      if (it.sub) {
        fitText(g, String(it.sub), cardW - 48, 24, 17, '700', SANS);
        g.fillStyle = inkC.sec;
        g.fillText(String(it.sub), 0, 118);
      }
      g.restore();
    });

    // 底部动态账本核验游标条（确保静音留白幕像素持续运动通过 liveness）
    const barY = 1218;
    const scanX = 110 + ((t * 140) % 860);
    g.save();
    g.strokeStyle = `rgba(${P.accent_rgb},0.30)`;
    g.lineWidth = 2;
    g.setLineDash([8, 6]);
    g.beginPath(); g.moveTo(96, barY); g.lineTo(W - 96, barY); g.stroke();
    g.setLineDash([]);
    g.fillStyle = P.accent;
    g.fillRect(scanX - 28, barY - 4, 56, 8);
    g.restore();
  }

  // 8. collage_close：胶带收口卡 + 3 条核心便签 + A/B/C 投票选票条
  function drawClose(g, card, age, dur, t, step12, P) {
    const d = card.data || {};
    drawSceneHeader(g, d, P, age, step12);

    const takeaways = (Array.isArray(d.takeaways) && d.takeaways.length
      ? d.takeaways
      : ['核心趋势已经明朗', '结构落差才是真实痛点', '评论区写下你的判断']).slice(0, 3);
    const question = d.question || '你怎么看？评论区聊聊';
    const options = (Array.isArray(d.options) && d.options.length
      ? d.options
      : ['A. 持续观察', 'B. 顺势调整', 'C. 另有看法']).slice(0, 3);

    // 3 条递进便签
    const noteY0 = 360, noteH = 148, noteGap = 28;
    takeaways.forEach((txt, i) => {
      const p = eBack(cl((age - i * 0.16) / 0.32));
      if (p <= 0.01) return;
      const y = noteY0 + i * (noteH + noteGap);
      g.save();
      g.translate(W / 2, y + noteH / 2);
      g.rotate((i % 2 === 0 ? -0.012 : 0.012) + wiggle(step12, 80 + i, 0.004));
      g.scale(p, p);
      const noteFill = i === 2 ? P.kraft : P.paper;
      const noteInk = inkOn(noteFill, P);
      drawTornPaper(g, -445, -noteH / 2, 890, noteH, {
        fill: noteFill, seed: 801 + i * 7, shadowCol: P.shadowCol,
      });
      drawPushpin(g, -402, 0, i === 2 ? P.accent : P.accent2);
      fitText(g, String(txt), 760, 34, 22, '900', SANS);
      g.fillStyle = noteInk.pri;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(String(txt), -362, 2);
      g.restore();
    });

    // 底部 A/B/C 互动投票剪贴板
    const pVote = eOut(cl((age - 0.42) / 0.34));
    if (pVote > 0.01) {
      const vy = lerp(1040, 932, pVote);
      drawTornPaper(g, 84, vy, 912, 356, {
        fill: P.paper, seed: 823, angle: wiggle(step12, 85, 0.003), shadowCol: P.shadowCol,
      });
      drawMaskingTape(g, W / 2, vy + 4, 190, 38, -0.03, P.tape, 89);

      fitText(g, question, 840, 38, 24, '900', SANS);
      const qw = Math.min(840, g.measureText(question).width);
      drawHighlighter(g, W / 2 - qw / 2 - 10, vy + 74, qw + 20, 36, pVote, P.highlight, step12);
      g.fillStyle = P.paperInk;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(question, W / 2, vy + 92);

      // A/B/C 选票胶囊
      const optW = 264, optGap = 24;
      const ox0 = (W - (optW * options.length + optGap * (options.length - 1))) / 2;
      options.forEach((opt, oi) => {
        const ox = ox0 + oi * (optW + optGap);
        const oy = vy + 184;
        const activePulse = Math.floor(t * 1.4) % options.length === oi;
        const optFill = activePulse ? P.accent : P.paper2;
        drawTornPaper(g, ox, oy, optW, 114, {
          fill: optFill,
          seed: 831 + oi * 5,
          angle: (oi - 1) * 0.018 + wiggle(step12, 88 + oi, 0.005),
          shadowCol: P.shadowCol,
        });
        fitText(g, String(opt), optW - 28, 28, 18, '900', SANS);
        g.fillStyle = activePulse ? '#FAF6EE' : inkOn(optFill, P).pri;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(String(opt), ox + optW / 2, oy + 58);
      });
    }
  }

  // 9. collage_sankey：纸艺化三层资金流向桑基图
  function drawSankey(g, card, age, dur, t, step12, P) {
    const d = card.data || {};
    drawSceneHeader(g, d, P, age, step12);

    const leftNodes = Array.isArray(d.left) && d.left.length ? d.left : [
      { label: '出口创汇', val: '1.16万亿' },
      { label: '机电与芯片', val: '高增长' },
    ];
    const midNode = d.mid || { label: '结汇关口', val: '分流枢纽' };
    const rightNodes = Array.isArray(d.right) && d.right.length ? d.right : [
      { label: '留存境外', val: '息差套利', accent: true },
      { label: '回流国内', val: '部分结汇' },
      { label: '对冲账期', val: '财务缓冲' },
    ];

    // 底层拼贴工作板
    drawTornPaper(g, 68, 366, 944, 860, {
      fill: P.paper, seed: 901, shadowCol: P.shadowCol, grid: true,
    });
    drawMaskingTape(g, 540, 372, 180, 36, 0.02, P.tape, 91);

    const pFlow = seg(age, 0.12, 0.85);
    const colX = [120, 444, 742];
    const boxW = 216;
    const midY = 740, midH = 190;

    // 绘制左→中、中→右剪纸流带（带 30fps 动态虚线缝纫线）
    const dashOff = -(t * 36) % 24;

    leftNodes.slice(0, 3).forEach((ln, i) => {
      const n = Math.min(3, leftNodes.length);
      const bh = 136, gap = 42;
      const y = 780 - ((n * bh + (n - 1) * gap) / 2) + i * (bh + gap);
      // 丝带
      g.save();
      g.strokeStyle = `rgba(${P.accent2_rgb},0.28)`;
      g.lineWidth = 42;
      g.beginPath();
      g.moveTo(colX[0] + boxW - 4, y + bh / 2);
      g.bezierCurveTo(colX[0] + boxW + 58, y + bh / 2, colX[1] - 58, midY + midH / 2, colX[1] + 4, midY + midH / 2);
      g.stroke();
      g.strokeStyle = P.accent2;
      g.lineWidth = 3;
      g.setLineDash([10, 14]);
      g.lineDashOffset = dashOff;
      g.stroke();
      g.restore();

      const lInk = inkOn(P.kraft, P);
      drawTornPaper(g, colX[0], y, boxW, bh, {
        fill: P.kraft, seed: 910 + i * 3, angle: wiggle(step12, 91 + i, 0.005), shadowCol: P.shadowCol,
      });
      fitText(g, String(ln.label || ''), boxW - 24, 26, 18, '900', SANS);
      g.fillStyle = lInk.pri; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(ln.label || ''), colX[0] + boxW / 2, y + bh / 2 - 16);
      fitText(g, String(ln.val || ''), boxW - 24, 24, 16, '800', MONO);
      g.fillStyle = P.accent2;
      g.fillText(String(ln.val || ''), colX[0] + boxW / 2, y + bh / 2 + 24);
    });

    rightNodes.slice(0, 3).forEach((rn, i) => {
      const n = Math.min(3, rightNodes.length);
      const bh = 136, gap = 36;
      const y = 780 - ((n * bh + (n - 1) * gap) / 2) + i * (bh + gap);
      const isAcc = !!rn.accent || i === 0;
      const rgb = isAcc ? P.accent_rgb : P.accent2_rgb;

      if (pFlow > 0.05) {
        g.save();
        g.globalAlpha = pFlow;
        g.strokeStyle = `rgba(${rgb},0.30)`;
        g.lineWidth = isAcc ? 52 : 34;
        g.beginPath();
        g.moveTo(colX[1] + boxW - 4, midY + midH / 2);
        g.bezierCurveTo(colX[1] + boxW + 50, midY + midH / 2, colX[2] - 50, y + bh / 2, colX[2] + 4, y + bh / 2);
        g.stroke();
        g.strokeStyle = isAcc ? P.accent : P.accent2;
        g.lineWidth = 3;
        g.setLineDash([10, 14]);
        g.lineDashOffset = dashOff;
        g.stroke();
        g.restore();
      }

      const rFill = isAcc ? P.accent : P.paper2;
      const rInk = inkOn(rFill, P);
      drawTornPaper(g, colX[2], y, boxW, bh, {
        fill: rFill, seed: 930 + i * 5, angle: wiggle(step12, 95 + i, 0.005), shadowCol: P.shadowCol,
      });
      fitText(g, String(rn.label || ''), boxW - 24, 26, 18, '900', SANS);
      g.fillStyle = isAcc ? '#FAF6EE' : rInk.pri; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(rn.label || ''), colX[2] + boxW / 2, y + bh / 2 - 16);
      fitText(g, String(rn.val || ''), boxW - 24, 22, 16, '800', MONO);
      g.fillStyle = isAcc ? 'rgba(250,246,238,0.9)' : rInk.sec;
      g.fillText(String(rn.val || ''), colX[2] + boxW / 2, y + bh / 2 + 24);
    });

    // 中央枢纽卡
    drawTornPaper(g, colX[1], midY, boxW, midH, {
      fill: P.highlight, seed: 955, angle: -0.015 + wiggle(step12, 99, 0.004), shadowCol: P.shadowCol,
    });
    drawPushpin(g, colX[1] + boxW / 2, midY + 20, P.accent);
    fitText(g, String(midNode.label || '枢纽'), boxW - 24, 30, 20, '900', SANS);
    g.fillStyle = '#1B1917'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(midNode.label || '枢纽'), colX[1] + boxW / 2, midY + midH / 2 + 2);
    if (midNode.val) {
      fitText(g, String(midNode.val), boxW - 24, 22, 16, '800', SANS);
      g.fillText(String(midNode.val), colX[1] + boxW / 2, midY + midH / 2 + 44);
    }
  }

  // 10. collage_tilemap：纸艺化中国 34 省方块热力图
  function drawTilemap(g, card, age, dur, t, step12, P) {
    const d = card.data || {};
    drawSceneHeader(g, d, P, age, step12);

    const vals = d.values || d.provinces || { 广东: 95, 江苏: 90, 浙江: 88, 山东: 72, 上海: 84, 福建: 76, 四川: 52 };
    const hiList = new Set(d.highlight || Object.keys(vals).slice(0, 4));

    drawTornPaper(g, 68, 366, 944, 880, {
      fill: P.paper, seed: 1001, shadowCol: P.shadowCol, grid: true,
    });
    drawMaskingTape(g, 164, 376, 150, 34, -0.35, P.tape, 101);
    drawMaskingTape(g, 916, 376, 150, 34, 0.35, P.tape, 103);

    const cell = 84, gap = 8;
    const mapW = 9 * cell + 8 * gap;
    const x0 = (W - mapW) / 2;
    const y0 = 436;
    const keys = Object.keys(CN_TILES);

    keys.forEach((prov, idx) => {
      const [gx, gy] = CN_TILES[prov];
      const p = eBack(cl((age - idx * 0.014) / 0.28));
      if (p <= 0.01) return;
      const v = Number(vals[prov] || 0);
      const isHi = hiList.has(prov) || v >= 75;
      const isMid = !isHi && v >= 40;
      const cx = x0 + gx * (cell + gap) + cell / 2;
      const cy = y0 + gy * (cell + gap) + cell / 2;
      const rot = (hashVal(idx * 23) - 0.5) * 0.08 + wiggle(step12, 1000 + idx, isHi ? 0.012 : 0.003);
      const pulse = isHi ? (1 + Math.sin(t * 2.8 + idx) * 0.035) : 1;

      g.save();
      g.translate(cx, cy);
      g.rotate(rot);
      g.scale(p * pulse, p * pulse);
      g.shadowColor = P.shadowCol;
      g.shadowBlur = isHi ? 12 : 6;
      g.shadowOffsetY = isHi ? 5 : 3;
      const tileFill = isHi ? P.accent : (isMid ? P.accent2 : P.kraft);
      g.fillStyle = tileFill;
      g.fillRect(-cell / 2, -cell / 2, cell, cell);
      g.shadowBlur = 0;
      g.strokeStyle = 'rgba(27,25,23,0.16)';
      g.lineWidth = 1.2;
      g.strokeRect(-cell / 2, -cell / 2, cell, cell);
      g.font = `900 24px ${SANS}`;
      g.fillStyle = (isHi || isMid) ? '#FAF6EE' : inkOn(tileFill, P).pri;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(cnName(prov), 0, 1);
      g.restore();
    });

    // 底部图例便签
    const note = d.note || d.sub_note || '高亮省市为核心聚集区';
    fitText(g, note, 840, 28, 20, '800', SANS);
    g.fillStyle = P.paperInk;
    g.textAlign = 'center';
    g.fillText(note, W / 2, 1200);
  }

  // 11. collage_iceberg：纸艺化显隐账本冰山图
  function drawIceberg(g, card, age, dur, t, step12, P) {
    const d = card.data || {};
    drawSceneHeader(g, d, P, age, step12);

    const topItems = (Array.isArray(d.above) && d.above.length ? d.above : [d.big_num || '水面之上：表层顺差新高']).slice(0, 2);
    const botItems = (Array.isArray(d.below) && d.below.length ? d.below : ['水面之下：企业未结汇美元留存境外', d.sub_note || '外贸账期拉长、利润摊薄']).slice(0, 3);

    // 纸艺天空底板
    drawTornPaper(g, 74, 366, 932, 874, {
      fill: P.paper, seed: 1101, shadowCol: P.shadowCol,
    });

    const waterY = 676;
    // 水下深色撕纸海面层
    drawTornPaper(g, 74, waterY, 932, 564, {
      fill: P.accent2, seed: 1109, edges: { t: true, r: false, b: false, l: false }, shadow: false,
    });

    // 冰山剪纸（水上白纸尖顶 + 水下牛皮/浅蓝巨体，带 12fps 轻浮摇曳）
    const bobY = Math.sin(t * 1.6) * 6;
    const rot = Math.sin(t * 1.1) * 0.012 + wiggle(step12, 111, 0.004);
    g.save();
    g.translate(W / 2, waterY + bobY);
    g.rotate(rot);

    // 水下冰山巨体
    g.fillStyle = 'rgba(250,246,238,0.82)';
    g.beginPath();
    g.moveTo(-165, 2);
    g.lineTo(-275, 195);
    g.lineTo(-140, 448);
    g.lineTo(130, 468);
    g.lineTo(285, 210);
    g.lineTo(168, 2);
    g.closePath();
    g.fill();
    g.strokeStyle = 'rgba(27,25,23,0.18)';
    g.lineWidth = 2;
    g.stroke();

    // 水上冰山尖顶
    g.fillStyle = '#FFFFFF';
    g.beginPath();
    g.moveTo(-145, 0);
    g.lineTo(-32, -238);
    g.lineTo(68, -198);
    g.lineTo(148, 0);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();

    // 撕纸水线波纹提示（实底便签保证高对比度）
    g.save();
    g.translate(188, waterY);
    g.rotate(-0.02);
    drawTornPaper(g, -92, -22, 184, 44, { fill: P.highlight, seed: 1117, shadowCol: P.shadowCol });
    g.font = `900 22px ${MONO}`;
    g.fillStyle = '#1B1917';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('表面 / 冰下', 0, 1);
    g.restore();

    // 水上显性便签
    topItems.forEach((txt, i) => {
      const p = eBack(cl((age - 0.10 - i * 0.14) / 0.30));
      if (p <= 0.01) return;
      g.save();
      g.translate(W / 2, 460 + i * 96);
      g.scale(p, p);
      drawTornPaper(g, -340, -38, 680, 76, {
        fill: P.highlight, seed: 1121 + i, angle: -0.01, shadowCol: P.shadowCol,
      });
      fitText(g, String(txt), 630, 30, 20, '900', SANS);
      g.fillStyle = '#1B1917'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(txt), 0, 2);
      g.restore();
    });

    // 水下隐性便签
    botItems.forEach((txt, i) => {
      const p = eBack(cl((age - 0.30 - i * 0.18) / 0.32));
      if (p <= 0.01) return;
      const y = 786 + i * 138;
      g.save();
      g.translate(W / 2, y);
      g.rotate((i % 2 === 0 ? -0.014 : 0.014) + wiggle(step12, 115 + i, 0.004));
      g.scale(p, p);
      drawTornPaper(g, -390, -48, 780, 96, {
        fill: i === 0 ? P.accent : P.paper, seed: 1141 + i * 5, shadowCol: P.shadowCol,
      });
      fitText(g, String(txt), 720, 30, 20, '900', SANS);
      g.fillStyle = i === 0 ? '#FAF6EE' : P.paperInk;
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(String(txt), 0, 2);
      g.restore();
    });
  }

  // ---------- 路由分发器与 30fps 慢推镜头 ----------
  const RENDERERS = {
    collage_cover: drawCover,
    collage_clipping: drawClipping,
    collage_steps: drawSteps,
    collage_split: drawSplit,
    collage_chart: drawChart,
    collage_cutout: drawCutout,
    collage_ledger: drawLedger,
    collage_close: drawClose,
    collage_sankey: drawSankey,
    collage_tilemap: drawTilemap,
    collage_iceberg: drawIceberg,
  };

  window.renderCollage = function renderCollage(t, D, curCard, curSecIdx) {
    const ambC = document.getElementById('col-ambient');
    const stgC = document.getElementById('col-stage');
    if (!ambC || !stgC) return null;
    const ambG = ambC.getContext('2d');
    const g = stgC.getContext('2d');
    const P = getTheme(D);

    const step12 = Math.floor(t * 12);
    drawAmbient(ambG, t, step12, curCard, P);

    g.clearRect(0, 0, W, H);
    if (!curCard) return null;

    const t0 = curCard.t0 || 0;
    const t1 = curCard.t1 || (D && D.dur) || (t0 + 6);
    const dur = Math.max(0.6, t1 - t0);
    const age = Math.max(0, t - t0);
    const frac = cl(age / dur);

    // 30fps 极慢俯拍推镜（单镜约 3% 缩放，保证克制平稳且每帧都有自然像素变化）
    const camScale = 1.0 + 0.032 * frac;
    const camDx = Math.sin(t * 0.45) * 3.5;
    const camDy = Math.cos(t * 0.35) * 2.5;

    let waitPromise = null;
    g.save();
    g.translate(W / 2 + camDx, H * 0.45 + camDy);
    g.scale(camScale, camScale);
    g.translate(-W / 2, -H * 0.45);

    const fn = RENDERERS[curCard.type] || drawClipping;
    waitPromise = fn(g, curCard, age, dur, t, step12, P) || null;
    g.restore();

    return waitPromise;
  };
})();
