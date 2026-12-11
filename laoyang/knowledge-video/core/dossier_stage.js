/* =====================================================================
   老杨魔方 · Dossier Track v2 纯时间函数渲染引擎 (dossier_stage.js)
   - 5 套三维题材色板与专属动态 Canvas 底纹（含 paper_special 浅纸特刊）
   - dossier_cover 支持 3 种开场变体：photo / shock / excerpt
   - 11 大原生视觉原语：
     dossier_cover / dossier_doc / dossier_ruler / dossier_profile /
     dossier_footage / dossier_ledger / dossier_close /
     dossier_sankey / dossier_tilemap / dossier_iceberg / dossier_actors
   严禁 Math.random() 与依赖真实时钟的 CSS transition；所有动画均为 t 与 st[] 的纯函数。
   ===================================================================== */
(function () {
  'use strict';

  const W = 1080, H = 1920;

  const DEFAULT_PRESET = {
    id: 'seismic_alert',
    light: false,
    bg: '#0E0F12',
    surface: '#16181F',
    surface2: '#1D202A',
    ink: '#F2EFE9',
    ink2: '#CFCBC2',
    muted: '#8E94A3',
    accent: '#E0532C',
    accent2: '#4A8FE7',
    amber: '#F2A83B',
    border: 'rgba(242,239,233,0.14)',
    paper: '#F3EEE4',
    paper_ink: '#18191D',
    pattern: 'seismic_grid',
    bg_rgb: '14,15,18',
    surface_rgb: '22,24,31',
    ink_rgb: '242,239,233',
    accent_rgb: '224,83,44',
    accent2_rgb: '74,143,231',
    amber_rgb: '242,168,59',
  };

  function hexToRgbStr(hex) {
    if (!hex || typeof hex !== 'string') return '242,239,233';
    let s = hex.trim().replace('#', '');
    if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
    if (s.length !== 6) return '242,239,233';
    return `${parseInt(s.slice(0, 2), 16)},${parseInt(s.slice(2, 4), 16)},${parseInt(s.slice(4, 6), 16)}`;
  }

  function rgba(rgbStr, a) {
    return `rgba(${rgbStr},${clamp(a, 0, 1).toFixed(3)})`;
  }

  function mixHex(c1, c2, p) {
    const t = clamp(p, 0, 1);
    const parse = h => {
      let s = String(h || '#888888').replace('#', '');
      if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
      return [parseInt(s.slice(0, 2), 16) || 0, parseInt(s.slice(2, 4), 16) || 0, parseInt(s.slice(4, 6), 16) || 0];
    };
    const A = parse(c1), B = parse(c2);
    return '#' + [0, 1, 2].map(i => Math.round(A[i] + (B[i] - A[i]) * t).toString(16).padStart(2, '0')).join('');
  }

  function getTheme(D) {
    const raw = (D && D.dossierPreset) || (window.DATA && window.DATA.dossierPreset) || {};
    const p = Object.assign({}, DEFAULT_PRESET, raw);
    p.light = Boolean(p.light);
    p.bgRgb = p.bg_rgb || hexToRgbStr(p.bg);
    p.surfaceRgb = p.surface_rgb || hexToRgbStr(p.surface);
    p.inkRgb = p.ink_rgb || hexToRgbStr(p.ink);
    p.accentRgb = p.accent_rgb || hexToRgbStr(p.accent);
    p.accent2Rgb = p.accent2_rgb || hexToRgbStr(p.accent2);
    p.amberRgb = p.amber_rgb || hexToRgbStr(p.amber);
    p.paperInk = p.paper_ink || '#18191D';
    p.cardBg = p.light ? 'rgba(250,247,240,0.92)' : rgba(p.surfaceRgb, 0.88);
    p.cardBgStrong = p.light ? '#FAF7F0' : rgba(p.surfaceRgb, 0.94);
    p.panelBorder = p.light ? 'rgba(26,24,21,0.18)' : rgba(p.inkRgb, 0.15);
    p.shadow = p.light ? '0 10px 28px rgba(26,24,21,0.12)' : '0 18px 44px rgba(0,0,0,0.52)';
    p.sheetShadow = p.light ? '10px 12px 0 rgba(26,24,21,0.16),0 0 0 1px rgba(26,24,21,0.16)' : '14px 18px 0 rgba(0,0,0,0.58),0 0 0 1px rgba(242,239,233,0.22)';
    p.accentTextOnFill = '#FFFFFF';
    return p;
  }

  // ---------- 纯数学缓动与工具函数 ----------
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, p) => a + (b - a) * p;
  const outCubic = p => 1 - Math.pow(1 - clamp(p), 3);
  const inOutCubic = p => {
    const x = clamp(p);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  };
  const seg = (t, a, d, fn) => (fn || outCubic)(clamp((t - a) / Math.max(0.001, d)));

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function formatNum(val, decimals, prefix, suffix, group) {
    const dec = Number.isFinite(decimals) ? Math.max(0, decimals) : 0;
    let s = Number(val).toFixed(dec);
    if (group !== false) {
      const parts = s.split('.');
      parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
      s = parts.join('.');
    }
    return (prefix || '') + s + (suffix || '');
  }

  function cueLocal(card, idx, fallbackFrac) {
    const t0 = card.t0 || 0;
    const dur = Math.max(1.0, (card.t1 || t0 + 6) - t0);
    const st = card.st || [];
    if (idx < st.length && Number.isFinite(st[idx])) {
      return Math.max(0.05, st[idx] - t0);
    }
    return dur * clamp(fallbackFrac, 0.05, 0.92);
  }

  // ---------- 确定性粒子与底纹数据 ----------
  const DUST = [];
  (function initDust() {
    let s = 202604;
    const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    for (let i = 0; i < 48; i++) {
      DUST.push({
        x: rnd() * W,
        y: 160 + rnd() * 1340,
        r: 1.5 + rnd() * 2.8,
        vx: (rnd() - 0.5) * 26,
        vy: -12 - rnd() * 26,
        a: 0.16 + rnd() * 0.30,
        ph: rnd() * Math.PI * 2,
        hot: i % 4 === 0,
      });
    }
  })();

  // 中国 34 个省级行政区方块网格坐标（9 列 × 8 行）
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

  // ---------- 5 套专属动态 Canvas 底纹渲染器 ----------
  function drawAmbient(canvas, t, card, P) {
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = P.bg;
    ctx.fillRect(0, 0, W, H);

    const isBreak = card && card.type === 'dossier_ledger';
    const pat = P.pattern || 'seismic_grid';
    ctx.save();

    if (pat === 'blueprint_grid') {
      // 政策研报：工程蓝图双层网格 + 细标尺游标 + 柔和冷光晕
      const gx = (t * 14) % 120;
      const gy = (t * 9) % 120;
      ctx.strokeStyle = rgba(P.accent2Rgb, isBreak ? 0.045 : 0.075);
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = -120 + gx; x <= W; x += 30) { ctx.moveTo(x, 120); ctx.lineTo(x, 1480); }
      for (let y = 120 + gy; y <= 1480; y += 30) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
      ctx.stroke();

      ctx.strokeStyle = rgba(P.accent2Rgb, isBreak ? 0.10 : 0.16);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let x = -120 + gx; x <= W; x += 120) { ctx.moveTo(x, 120); ctx.lineTo(x, 1480); }
      for (let y = 120 + gy; y <= 1480; y += 120) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
      ctx.stroke();

      // 柔和双极冷蓝/琥珀光晕
      const rx = 300 + Math.sin(t * 0.45) * 180;
      const ry = 660 + Math.cos(t * 0.34) * 140;
      const g1 = ctx.createRadialGradient(rx, ry, 20, rx, ry, 520);
      g1.addColorStop(0, rgba(P.accent2Rgb, isBreak ? 0.10 : 0.17));
      g1.addColorStop(1, rgba(P.accent2Rgb, 0));
      ctx.fillStyle = g1; ctx.fillRect(0, 0, W, H);

      const bx = 780 + Math.cos(t * 0.38) * 160;
      const by = 1020 + Math.sin(t * 0.31) * 130;
      const g2 = ctx.createRadialGradient(bx, by, 20, bx, by, 460);
      g2.addColorStop(0, rgba(P.accentRgb, isBreak ? 0.07 : 0.12));
      g2.addColorStop(1, rgba(P.accentRgb, 0));
      ctx.fillStyle = g2; ctx.fillRect(0, 0, W, H);

      // 动态工程游标标尺（水平 + 垂直交汇游标，保证持续活度）
      const vy = 480 + ((t * 135) % 760);
      const vx = 140 + ((t * 92) % 800);
      ctx.strokeStyle = rgba(P.accentRgb, isBreak ? 0.18 : 0.28);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(64, vy); ctx.lineTo(W - 64, vy);
      ctx.moveTo(vx, 200); ctx.lineTo(vx, 1400);
      ctx.stroke();
      ctx.fillStyle = rgba(P.accentRgb, 0.45);
      ctx.beginPath(); ctx.arc(vx, vy, 5, 0, Math.PI * 2); ctx.fill();

    } else if (pat === 'radar_rings') {
      // 产业资本：雷达同心弧线 + 缓慢扫频扇面 + 节点微闪
      const cx = 540, cy = 840;
      const g1 = ctx.createRadialGradient(cx, cy, 30, cx, cy, 620);
      g1.addColorStop(0, rgba(P.accentRgb, isBreak ? 0.08 : 0.15));
      g1.addColorStop(0.65, rgba(P.accentRgb, 0.03));
      g1.addColorStop(1, rgba(P.accentRgb, 0));
      ctx.fillStyle = g1; ctx.fillRect(0, 0, W, H);

      // 同心圆与十字轴
      ctx.strokeStyle = rgba(P.accentRgb, isBreak ? 0.09 : 0.15);
      ctx.lineWidth = 1.4;
      [130, 250, 370, 490, 610].forEach(r => {
        ctx.beginPath();
        ctx.arc(cx, cy, r + Math.sin(t * 0.9 + r * 0.01) * 4, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.strokeStyle = rgba(P.inkRgb, 0.07);
      ctx.beginPath();
      ctx.moveTo(64, cy); ctx.lineTo(W - 64, cy);
      ctx.moveTo(cx, 180); ctx.lineTo(cx, 1460);
      ctx.stroke();

      // 旋转扫频扇面（持续顺时针扫过，确保极佳视觉辨识度与帧间活度）
      const ang = (t * 0.58) % (Math.PI * 2);
      const span = 0.72;
      const steps = 14;
      for (let i = 0; i < steps; i++) {
        const a0 = ang - (i / steps) * span;
        const a1 = ang - ((i + 1) / steps) * span;
        const alpha = (1 - i / steps) * (isBreak ? 0.09 : 0.15);
        ctx.fillStyle = rgba(P.accentRgb, alpha);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, 580, a1, a0);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = rgba(P.accentRgb, isBreak ? 0.25 : 0.48);
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * 580, cy + Math.sin(ang) * 580);
      ctx.stroke();

      // 信号节点微闪
      for (let i = 0; i < 16; i++) {
        const p = DUST[i];
        const a = p.ph + t * 0.14;
        const r = 140 + (i % 4) * 115;
        const px = cx + Math.cos(a) * r;
        const py = cy + Math.sin(a) * r;
        const pulse = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(t * 2.4 + i), 2);
        ctx.fillStyle = i % 3 === 0 ? rgba(P.accent2Rgb, pulse * 0.6) : rgba(P.accentRgb, pulse * 0.55);
        ctx.beginPath(); ctx.arc(px, py, 3.2 + pulse * 2.2, 0, Math.PI * 2); ctx.fill();
      }

    } else if (pat === 'film_grain_beams') {
      // 历史周期：胶片刻痕竖线 + 缓慢呼吸暖光斑 + 电影微粒
      // 暖古铜对角光束缓慢摆动
      const bx1 = 220 + Math.sin(t * 0.42) * 240;
      const g1 = ctx.createLinearGradient(bx1, 140, bx1 + 420, 1480);
      g1.addColorStop(0, rgba(P.accentRgb, 0));
      g1.addColorStop(0.5, rgba(P.accentRgb, isBreak ? 0.09 : 0.16));
      g1.addColorStop(1, rgba(P.accentRgb, 0));
      ctx.fillStyle = g1;
      ctx.fillRect(0, 120, W, 1380);

      const rx = 740 + Math.cos(t * 0.36) * 200;
      const ry = 820 + Math.sin(t * 0.30) * 160;
      const g2 = ctx.createRadialGradient(rx, ry, 30, rx, ry, 540);
      g2.addColorStop(0, rgba(P.accent2Rgb, isBreak ? 0.08 : 0.14));
      g2.addColorStop(1, rgba(P.accent2Rgb, 0));
      ctx.fillStyle = g2; ctx.fillRect(0, 0, W, H);

      // 胶片竖向刻痕线与齿孔标尺
      ctx.strokeStyle = rgba(P.accentRgb, isBreak ? 0.07 : 0.12);
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 8; i++) {
        const sx = ((i * 157 + t * (28 + (i % 3) * 16)) % (W - 120)) + 60;
        ctx.beginPath();
        ctx.moveTo(sx, 140); ctx.lineTo(sx, 1460);
        ctx.stroke();
      }
      // 漂浮暖金微粒
      for (let i = 0; i < DUST.length; i++) {
        const p = DUST[i];
        const px = ((p.x + p.vx * t * 1.2) % W + W) % W;
        const py = 160 + (((p.y - 160 + p.vy * t * 0.9) % 1320) + 1320) % 1320;
        const alpha = p.a * (0.5 + 0.5 * Math.sin(t * 2.1 + p.ph)) * (isBreak ? 0.7 : 1.0);
        ctx.fillStyle = p.hot ? rgba(P.accentRgb, alpha * 1.2) : rgba(P.inkRgb, alpha * 0.8);
        ctx.beginPath(); ctx.arc(px, py, p.r, 0, Math.PI * 2); ctx.fill();
      }

    } else if (pat === 'paper_lines') {
      // USGS 原味浅色印刷纸面特刊：印刷纸横纹 + 极淡双极暖冷晕染 + 移动阅读游标带 + 纸纤维
      const gx = (t * 8) % 64;
      ctx.strokeStyle = 'rgba(26,24,21,0.065)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let y = 140 + (gx % 44); y <= 1460; y += 44) {
        ctx.moveTo(64, y); ctx.lineTo(W - 64, y);
      }
      ctx.stroke();

      // 双极柔和暖红/档案蓝晕染（高雅印刷水彩底晕，持续缓移）
      const rx = 280 + Math.sin(t * 0.48) * 220;
      const ry = 640 + Math.cos(t * 0.36) * 180;
      const g1 = ctx.createRadialGradient(rx, ry, 20, rx, ry, 520);
      g1.addColorStop(0, rgba(P.accentRgb, isBreak ? 0.08 : 0.12));
      g1.addColorStop(1, rgba(P.accentRgb, 0));
      ctx.fillStyle = g1; ctx.fillRect(0, 0, W, H);

      const bx = 800 + Math.cos(t * 0.42) * 210;
      const by = 1040 + Math.sin(t * 0.34) * 160;
      const g2 = ctx.createRadialGradient(bx, by, 20, bx, by, 520);
      g2.addColorStop(0, rgba(P.accent2Rgb, isBreak ? 0.07 : 0.11));
      g2.addColorStop(1, rgba(P.accent2Rgb, 0));
      ctx.fillStyle = g2; ctx.fillRect(0, 0, W, H);

      // 移动印刷校对基准线与纸纤维微动（保障浅纸模式 --strict-liveness 像素活度）
      const scanY = 480 + ((t * 145) % 740);
      const sg = ctx.createLinearGradient(0, scanY - 38, 0, scanY + 38);
      sg.addColorStop(0, rgba(P.accentRgb, 0));
      sg.addColorStop(0.5, rgba(P.accentRgb, isBreak ? 0.095 : 0.125));
      sg.addColorStop(1, rgba(P.accentRgb, 0));
      ctx.fillStyle = sg;
      ctx.fillRect(64, scanY - 38, W - 128, 76);

      ctx.strokeStyle = rgba(P.inkRgb, 0.13);
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 26; i++) {
        const p = DUST[i];
        const px = ((p.x + p.vx * t * 0.8) % (W - 128) + (W - 128)) % (W - 128) + 64;
        const py = 460 + (((p.y - 460 + p.vy * t * 0.9) % 780) + 780) % 780;
        const len = 10 + (i % 5) * 4;
        const ang = p.ph + Math.sin(t * 0.7 + i) * 0.4;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(px + Math.cos(ang) * len, py + Math.sin(ang) * len);
        ctx.stroke();
      }

    } else {
      // seismic_grid（默认）：慢漂坐标网格 + 双极暗调光晕 + 红色微尘 + 垂直扫描线
      const gx = (t * 12) % 90;
      const gy = (t * 7) % 90;
      ctx.strokeStyle = rgba(P.inkRgb, isBreak ? 0.04 : 0.06);
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = -90 + gx; x <= W; x += 90) { ctx.moveTo(x, 120); ctx.lineTo(x, 1480); }
      for (let y = 120 + gy; y <= 1480; y += 90) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
      ctx.stroke();

      const rx = 240 + Math.sin(t * 0.44) * 160;
      const ry = 560 + Math.cos(t * 0.33) * 140;
      const g1 = ctx.createRadialGradient(rx, ry, 20, rx, ry, 540);
      g1.addColorStop(0, rgba(P.accentRgb, isBreak ? 0.075 : 0.13));
      g1.addColorStop(1, rgba(P.accentRgb, 0));
      ctx.fillStyle = g1; ctx.fillRect(0, 0, W, H);

      const bx = 840 + Math.cos(t * 0.38) * 150;
      const by = 1040 + Math.sin(t * 0.30) * 130;
      const g2 = ctx.createRadialGradient(bx, by, 20, bx, by, 520);
      g2.addColorStop(0, rgba(P.accent2Rgb, isBreak ? 0.065 : 0.12));
      g2.addColorStop(1, rgba(P.accent2Rgb, 0));
      ctx.fillStyle = g2; ctx.fillRect(0, 0, W, H);

      for (let i = 0; i < DUST.length; i++) {
        const p = DUST[i];
        const px = ((p.x + p.vx * t) % W + W) % W;
        const py = 160 + (((p.y - 160 + p.vy * t) % 1320) + 1320) % 1320;
        const alpha = p.a * (0.55 + 0.45 * Math.sin(t * 1.9 + p.ph)) * (isBreak ? 0.65 : 1.0);
        ctx.fillStyle = p.hot ? rgba(P.accentRgb, alpha) : rgba(P.inkRgb, alpha);
        ctx.beginPath(); ctx.arc(px, py, p.r, 0, Math.PI * 2); ctx.fill();
      }

      const scanY = 200 + ((t * 125) % 1240);
      const sg = ctx.createLinearGradient(0, scanY - 32, 0, scanY + 32);
      sg.addColorStop(0, rgba(P.inkRgb, 0));
      sg.addColorStop(0.5, isBreak ? rgba(P.accentRgb, 0.075) : rgba(P.accentRgb, 0.095));
      sg.addColorStop(1, rgba(P.inkRgb, 0));
      ctx.fillStyle = sg;
      ctx.fillRect(64, scanY - 32, W - 128, 64);
    }

    ctx.restore();
  }

  function waitImages(root) {
    const imgs = root ? [...root.querySelectorAll('img')] : [];
    const pending = imgs.filter(img => img.getAttribute('src') && !img.complete);
    if (!pending.length) return null;
    return Promise.all(pending.map(img => new Promise(res => {
      const done = () => res();
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
      setTimeout(done, 1200);
    })));
  }

  // ---------- 1. dossier_cover：支持 photo / shock / excerpt 3 种开场变体 ----------
  function mountCover(root, card, P) {
    const d = card.data || {};
    const variant = String(d.variant || 'photo').toLowerCase();

    if (variant === 'shock') {
      // 巨数暴击开场：无照片干扰，巨幅高反差核心数字/符号第 0 帧定焦冲击 + 上下细线 + 机构编号
      const shockNum = String(d.shock_num || d.big_num || d.num || '85%');
      const effLen = [...shockNum].reduce((a, ch) => a + (ch.charCodeAt(0) > 127 ? 1.15 : 0.62), 0);
      const numFs = effLen > 6.5 ? 136 : effLen > 4.8 ? 168 : effLen > 3.2 ? 210 : 246;
      root.innerHTML = `
        <div class="ds-cover ds-cov-shock" style="position:absolute;inset:0;overflow:hidden;">
          <svg class="ds-shk-rings" viewBox="0 0 1080 1920" style="position:absolute;inset:0;width:1080px;height:1920px;pointer-events:none;">
            <circle class="ds-shk-r1" cx="540" cy="690" r="260" fill="none" stroke="${rgba(P.accentRgb, P.light ? 0.22 : 0.28)}" stroke-width="2" stroke-dasharray="10 12"/>
            <circle class="ds-shk-r2" cx="540" cy="690" r="360" fill="none" stroke="${rgba(P.accent2Rgb, P.light ? 0.16 : 0.20)}" stroke-width="1.5"/>
          </svg>
          <div class="ds-shk-cam" style="position:absolute;inset:0;transform-origin:50% 45%;">
            <div style="position:absolute;left:72px;right:72px;top:240px;display:flex;justify-content:space-between;align-items:center;">
              <div class="ds-kicker" style="color:${P.light ? P.accent : P.amber};font-size:24px;"><i></i>${esc(d.kicker || d.org || 'INSTITUTIONAL DOSSIER')}</div>
              <div style="font-family:var(--mono);font-size:21px;font-weight:700;color:${P.muted};letter-spacing:0.08em;">${esc(d.doc_code || 'ALERT · 00')}</div>
            </div>
            <div class="ds-shk-rule-top" style="position:absolute;left:72px;right:72px;top:314px;height:3px;background:${P.accent};transform-origin:left center;"></div>

            <div style="position:absolute;left:64px;right:64px;top:410px;text-align:center;">
              <div class="ds-shk-num" style="font-family:var(--sans);font-size:${numFs}px;font-weight:900;line-height:0.98;letter-spacing:-0.04em;color:${P.accent};font-variant-numeric:tabular-nums;text-shadow:${P.light ? '0 8px 24px rgba(199,65,26,0.16)' : `0 12px 44px ${rgba(P.accentRgb, 0.36)}`};">${esc(shockNum)}</div>
              ${d.shock_unit ? `<div style="margin-top:20px;font-family:var(--mono);font-size:28px;font-weight:800;letter-spacing:0.14em;color:${P.ink2};text-transform:uppercase;">${esc(d.shock_unit)}</div>` : ''}
            </div>

            <div class="ds-shk-rule-bot" style="position:absolute;left:72px;right:72px;top:830px;height:2px;background:${P.panelBorder};transform-origin:right center;"></div>

            <div class="ds-cov-copy" style="position:absolute;left:72px;right:72px;top:886px;">
              <h1 style="font-size:${d.title && d.title.length > 14 ? 68 : 80}px;font-weight:900;line-height:1.12;letter-spacing:-0.02em;color:${P.ink};">${esc(d.title || '')}</h1>
              ${d.sub ? `<p class="ds-cov-sub" style="margin-top:26px;font-size:34px;font-weight:700;line-height:1.40;color:${P.ink2};">${esc(d.sub)}</p>` : ''}
              ${d.meta ? `<div class="ds-cov-meta" style="margin-top:30px;display:inline-flex;align-items:center;gap:14px;padding:12px 20px;background:${P.cardBg};border:1.5px solid ${P.panelBorder};border-radius:6px;font-family:var(--mono);font-size:21px;color:${P.ink2};letter-spacing:0.06em;">${esc(d.meta)}</div>` : ''}
            </div>
          </div>
        </div>
      `;
      return {
        variant: 'shock',
        cam: root.querySelector('.ds-shk-cam'),
        r1: root.querySelector('.ds-shk-r1'),
        r2: root.querySelector('.ds-shk-r2'),
        numEl: root.querySelector('.ds-shk-num'),
        ruleTop: root.querySelector('.ds-shk-rule-top'),
        ruleBot: root.querySelector('.ds-shk-rule-bot'),
        copy: root.querySelector('.ds-cov-copy'),
      };
    }

    if (variant === 'excerpt') {
      // 原件特写开场：智库报告原件大特写倾斜慢推 + 荧光笔实时划重点
      const lines = Array.isArray(d.lines) && d.lines.length
        ? d.lines.slice(0, 4)
        : [
            d.excerpt_pre || '2026 年度国别风险与财政可持续性联合磋商报告摘录：',
            d.highlight_text || d.sub || '广义财政缺口持续扩大，地方现金流承压进入关键拐点。',
            d.excerpt_post || '建议企业与机构重新校准未来 36 个月的回款与资本开支假设。',
          ];
      const hiIdx = clamp(Number(d.highlight_idx != null ? d.highlight_idx : 1), 0, lines.length - 1);
      root.innerHTML = `
        <div class="ds-cover ds-cov-excerpt" style="position:absolute;inset:0;overflow:hidden;">
          <div style="position:absolute;left:64px;right:64px;top:164px;z-index:4;">
            <div class="ds-kicker" style="color:${P.light ? P.accent : P.amber};font-size:24px;"><i></i>${esc(d.kicker || d.org || 'PRIMARY SOURCE EXCERPT')}</div>
            <h1 style="margin-top:16px;font-size:${d.title && d.title.length > 14 ? 62 : 74}px;font-weight:900;line-height:1.12;color:${P.ink};">${esc(d.title || '')}</h1>
          </div>

          <div class="ds-exc-stage" style="position:absolute;left:46px;right:46px;top:430px;height:860px;perspective:1200px;">
            <div class="ds-exc-sheet" style="position:relative;width:100%;min-height:760px;background:${P.paper};color:${P.paperInk};border-radius:12px;padding:44px 48px 46px;box-shadow:${P.sheetShadow};transform-origin:50% 42%;">
              <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid ${P.paperInk};padding-bottom:16px;font-family:var(--mono);font-size:22px;font-weight:800;letter-spacing:0.08em;color:#555047;">
                <span>${esc(d.org || 'OFFICIAL REPORT · ORIGINAL')}</span>
                <span style="color:${P.accent};">${esc(d.doc_code || 'PAGE 01 · VERIFIED')}</span>
              </div>
              <div style="margin-top:26px;font-size:40px;font-weight:900;line-height:1.24;color:${P.paperInk};">${esc(d.doc_title || d.title || '官方原件核心警示')}</div>
              <div style="margin-top:30px;display:flex;flex-direction:column;gap:24px;">
                ${lines.map((ln, idx) => `
                  <div style="position:relative;font-size:${idx === hiIdx ? 34 : 29}px;font-weight:${idx === hiIdx ? 900 : 700};line-height:1.45;color:${idx === hiIdx ? P.paperInk : '#49453D'};padding:10px 14px;">
                    ${idx === hiIdx ? `<div class="ds-exc-hi" style="position:absolute;inset:0;background:${rgba(P.accentRgb, 0.24)};border-left:8px solid ${P.accent};border-radius:4px;transform-origin:left center;transform:scaleX(0.12);z-index:0;"></div>` : ''}
                    <span style="position:relative;z-index:1;">${esc(ln)}</span>
                  </div>
                `).join('')}
              </div>
              ${d.meta ? `<div style="margin-top:34px;padding-top:18px;border-top:1.5px dashed rgba(24,25,29,0.28);font-family:var(--mono);font-size:21px;font-weight:700;color:${P.accent};">${esc(d.meta)}</div>` : ''}
            </div>
          </div>
        </div>
      `;
      return {
        variant: 'excerpt',
        sheet: root.querySelector('.ds-exc-sheet'),
        hi: root.querySelector('.ds-exc-hi'),
      };
    }

    // 默认 variant === 'photo'
    const hasPhoto = Boolean(d.photo);
    const scrimGrad = P.light
      ? `linear-gradient(180deg,rgba(244,239,230,0.68) 0%,rgba(244,239,230,0.16) 28%,rgba(244,239,230,0.78) 60%,rgba(244,239,230,0.97) 90%)`
      : `linear-gradient(180deg,${rgba(P.bgRgb, 0.58)} 0%,${rgba(P.bgRgb, 0.20)} 28%,${rgba(P.bgRgb, 0.70)} 62%,${rgba(P.bgRgb, 0.96)} 92%)`;
    const fallbackGrad = P.light
      ? `radial-gradient(circle at 68% 36%,${rgba(P.accentRgb, 0.16)},transparent 54%),radial-gradient(circle at 26% 68%,${rgba(P.accent2Rgb, 0.14)},transparent 55%),linear-gradient(155deg,${P.surface},${P.bg})`
      : `radial-gradient(circle at 68% 36%,${rgba(P.accentRgb, 0.30)},transparent 54%),radial-gradient(circle at 26% 68%,${rgba(P.accent2Rgb, 0.22)},transparent 55%),linear-gradient(155deg,${P.surface2},${P.bg})`;
    const titleShadow = P.light ? '0 2px 12px rgba(244,239,230,0.9)' : '0 8px 34px rgba(0,0,0,0.75)';
    const subShadow = P.light ? '0 1px 8px rgba(244,239,230,0.9)' : '0 4px 18px rgba(0,0,0,0.85)';

    root.innerHTML = `
      <div class="ds-cover" style="position:absolute;inset:0;overflow:hidden;">
        <div class="ds-cov-media" style="position:absolute;inset:-40px;overflow:hidden;">
          ${hasPhoto
            ? `<img class="ds-cov-img" src="${esc(d.photo)}" style="width:100%;height:100%;object-fit:cover;filter:${P.light ? 'saturate(0.58) contrast(1.04) brightness(0.92)' : 'saturate(0.68) contrast(1.12) brightness(0.76)'};transform-origin:50% 45%;">`
            : `<div class="ds-cov-fallback" style="position:absolute;inset:0;background:${fallbackGrad};"></div>`
          }
        </div>
        <div style="position:absolute;inset:0;background:${scrimGrad};"></div>
        <svg class="ds-cov-reticle" viewBox="0 0 1080 1920" style="position:absolute;inset:0;width:1080px;height:1920px;pointer-events:none;">
          <g stroke="${rgba(P.inkRgb, P.light ? 0.32 : 0.26)}" stroke-width="2" fill="none">
            <path d="M72 220 V172 H120"/>
            <path d="M1008 220 V172 H960"/>
            <path d="M72 1340 V1388 H120"/>
            <path d="M1008 1340 V1388 H960"/>
          </g>
          <circle class="ds-cov-ring" cx="790" cy="480" r="110" fill="none" stroke="${rgba(P.accentRgb, 0.50)}" stroke-width="2" stroke-dasharray="8 10"/>
          <circle cx="790" cy="480" r="7" fill="${P.accent}"/>
          <line x1="740" y1="480" x2="840" y2="480" stroke="${rgba(P.accentRgb, 0.45)}" stroke-width="1.5"/>
          <line x1="790" y1="430" x2="790" y2="530" stroke="${rgba(P.accentRgb, 0.45)}" stroke-width="1.5"/>
        </svg>
        <div class="ds-cov-copy" style="position:absolute;left:72px;right:72px;bottom:520px;">
          <div class="ds-kicker" style="color:${P.light ? P.accent : P.amber};font-size:25px;"><i></i>${esc(d.kicker || d.org || 'INSTITUTIONAL DOSSIER')}</div>
          <div style="display:flex;gap:24px;margin-top:26px;align-items:stretch;">
            <div class="ds-cov-bar" style="width:10px;border-radius:4px;background:${P.accent};flex:none;transform-origin:top center;"></div>
            <h1 style="font-size:${d.title && d.title.length > 14 ? 76 : 92}px;font-weight:900;line-height:1.08;letter-spacing:-0.025em;color:${P.ink};text-shadow:${titleShadow};">${esc(d.title || '')}</h1>
          </div>
          ${d.sub ? `<p class="ds-cov-sub" style="margin-top:28px;font-size:36px;font-weight:700;line-height:1.38;color:${P.ink2};max-width:880px;text-shadow:${subShadow};">${esc(d.sub)}</p>` : ''}
          ${d.meta ? `<div class="ds-cov-meta" style="margin-top:34px;display:inline-flex;align-items:center;gap:14px;padding:12px 20px;background:${P.cardBg};border:1px solid ${P.panelBorder};border-radius:6px;font-family:var(--mono);font-size:22px;color:${P.ink2};letter-spacing:0.06em;">${esc(d.meta)}</div>` : ''}
        </div>
      </div>
    `;
    return {
      variant: 'photo',
      img: root.querySelector('.ds-cov-img') || root.querySelector('.ds-cov-fallback'),
      ring: root.querySelector('.ds-cov-ring'),
      copy: root.querySelector('.ds-cov-copy'),
      bar: root.querySelector('.ds-cov-bar'),
      sub: root.querySelector('.ds-cov-sub'),
      meta: root.querySelector('.ds-cov-meta'),
    };
  }

  function updateCover(st, card, lt, dur) {
    const p = clamp(lt / Math.max(1, dur));
    if (st.variant === 'shock') {
      if (st.cam) st.cam.style.transform = `scale(${(1.0 + 0.045 * p).toFixed(5)})`;
      if (st.r1) {
        st.r1.setAttribute('transform', `rotate(${(lt * 16).toFixed(2)} 540 690)`);
        st.r1.setAttribute('r', (252 + Math.sin(lt * 2.1) * 16).toFixed(1));
      }
      if (st.r2) {
        st.r2.setAttribute('r', (350 + Math.cos(lt * 1.5) * 18).toFixed(1));
      }
      if (st.numEl) {
        const sc = 1.08 - 0.08 * seg(lt, 0, 0.35, outCubic);
        st.numEl.style.transform = `scale(${sc.toFixed(4)})`;
      }
      if (st.ruleTop) st.ruleTop.style.transform = `scaleX(${(0.35 + 0.65 * seg(lt, 0, 0.45)).toFixed(4)})`;
      if (st.ruleBot) st.ruleBot.style.transform = `scaleX(${(0.35 + 0.65 * seg(lt, 0.08, 0.50)).toFixed(4)})`;
      return;
    }
    if (st.variant === 'excerpt') {
      if (st.sheet) {
        const sc = 1.01 + 0.075 * p;
        const rot = lerp(-2.6, -1.0, p) + Math.sin(lt * 0.9) * 0.25;
        const ty = lerp(12, -16, p);
        st.sheet.style.transform = `translateY(${ty.toFixed(1)}px) rotate(${rot.toFixed(3)}deg) scale(${sc.toFixed(5)})`;
      }
      if (st.hi) {
        const cHi = Math.min(0.45, cueLocal(card, 0, 0.14));
        const hp = 0.14 + 0.86 * seg(lt, cHi, 0.95, inOutCubic);
        st.hi.style.transform = `scaleX(${hp.toFixed(4)})`;
      }
      return;
    }
    if (st.img) {
      const sc = 1.04 + 0.11 * p;
      const tx = -18 * p, ty = -14 * p;
      st.img.style.transform = `translate(${tx.toFixed(2)}px,${ty.toFixed(2)}px) scale(${sc.toFixed(5)})`;
    }
    if (st.ring) {
      st.ring.setAttribute('transform', `rotate(${(lt * 14).toFixed(2)} 790 480)`);
      st.ring.setAttribute('r', (105 + Math.sin(lt * 2.2) * 14).toFixed(1));
    }
    if (st.copy) st.copy.style.transform = `translateY(${((1 - seg(lt, 0, 0.35)) * 18).toFixed(2)}px)`;
    if (st.bar) st.bar.style.transform = `scaleY(${(0.35 + 0.65 * seg(lt, 0, 0.45)).toFixed(4)})`;
    if (st.sub) st.sub.style.opacity = (0.72 + 0.28 * seg(lt, 0.05, 0.45)).toFixed(3);
    if (st.meta) st.meta.style.opacity = (0.55 + 0.45 * seg(lt, 0.12, 0.50)).toFixed(3);
  }

  // ---------- 2. dossier_doc：上半屏矢量地图缩放打点 + 报告原件页倾斜滑入 + 荧光划线 ----------
  function mountDoc(root, card, P) {
    const d = card.data || {};
    const loc = d.location || {};
    const lines = Array.isArray(d.lines) && d.lines.length ? d.lines : [d.excerpt || '核心摘录数据与机构判断'];
    const hiIdx = clamp(Number(d.highlight_idx != null ? d.highlight_idx : 1), 0, Math.max(0, lines.length - 1));
    const mx = Number.isFinite(loc.mx) ? loc.mx : 635;
    const my = Number.isFinite(loc.my) ? loc.my : 238;

    const mapBg = P.light ? '#E5DEC9' : P.surface;
    const landFill = P.light ? '#D6CCB6' : P.surface2;
    const landFocus = P.light ? '#C5B89E' : mixHex(P.surface2, P.accent2, 0.22);
    const gridStroke = P.light ? 'rgba(26,24,21,0.12)' : rgba(P.inkRgb, 0.12);
    const lblBg = P.light ? 'rgba(250,247,240,0.94)' : rgba(P.bgRgb, 0.90);

    root.innerHTML = `
      <div class="ds-doc-wrap" style="position:absolute;inset:0;">
        <div class="ds-doc-cam" style="position:absolute;inset:0;transform-origin:50% 45%;">
          <div style="position:absolute;left:64px;right:64px;top:154px;">
            <div class="ds-kicker"><i></i>${esc(d.kicker || 'SOURCE BRIEF & GEOLOCATION')}</div>
            <div class="ds-h2" style="font-size:48px;">${esc(d.title || '一手报告定位')}</div>
          </div>

          <div class="ds-map-box" style="position:absolute;left:64px;right:64px;top:292px;height:430px;border-radius:14px;overflow:hidden;background:${mapBg};border:1.5px solid ${P.panelBorder};box-shadow:${P.shadow};">
            <svg viewBox="0 0 952 430" style="width:100%;height:100%;display:block;">
              <defs>
                <radialGradient id="dsMapGlow" cx="50%" cy="50%" r="60%">
                  <stop offset="0%" stop-color="${rgba(P.accent2Rgb, P.light ? 0.16 : 0.22)}"/>
                  <stop offset="100%" stop-color="${rgba(P.bgRgb, 0)}"/>
                </radialGradient>
              </defs>
              <rect width="952" height="430" fill="${mapBg}"/>
              <rect width="952" height="430" fill="url(#dsMapGlow)"/>
              <g class="ds-map-cam">
                <g stroke="${gridStroke}" stroke-width="1">
                  ${[120,240,360,480,600,720,840].map(x => `<line x1="${x}" y1="0" x2="${x}" y2="430"/>`).join('')}
                  ${[86,172,258,344].map(y => `<line x1="0" y1="${y}" x2="952" y2="${y}"/>`).join('')}
                </g>
                <g fill="${landFill}" stroke="${rgba(P.inkRgb, 0.22)}" stroke-width="1.4" stroke-linejoin="round">
                  <path d="M90,95 L180,75 L295,62 L440,56 L585,68 L710,92 L785,128 L770,175 L735,212 L718,262 L668,296 L612,302 L565,274 L520,290 L470,260 L418,248 L368,278 L315,245 L260,210 L210,198 L155,175 L105,148 Z"/>
                  <path d="M518,140 L578,128 L645,118 L702,132 L726,162 L715,204 L696,248 L662,282 L614,290 L566,266 L528,246 L500,206 L502,166 Z" fill="${landFocus}" stroke="${rgba(P.accent2Rgb, 0.65)}" stroke-width="2"/>
                  <path d="M756,160 L780,172 L772,210 L748,200 Z"/>
                  <path d="M680,318 L735,326 L776,356 L732,374 L676,354 Z"/>
                  <path d="M120,255 L205,245 L245,295 L220,375 L155,368 L112,312 Z"/>
                </g>
                <circle class="ds-map-ring1" cx="${mx}" cy="${my}" r="14" fill="none" stroke="${P.accent}" stroke-width="2.5" opacity="0"/>
                <circle class="ds-map-ring2" cx="${mx}" cy="${my}" r="14" fill="none" stroke="${P.accent}" stroke-width="1.8" opacity="0"/>
                <circle class="ds-map-dot" cx="${mx}" cy="${my}" r="8" fill="${P.accent}" stroke="${P.light ? '#FAF7F0' : P.ink}" stroke-width="2.5" opacity="0"/>
                <g class="ds-map-lbl" opacity="0">
                  <line x1="${mx}" y1="${my}" x2="${mx + 26}" y2="${my - 28}" stroke="${P.accent}" stroke-width="2"/>
                  <rect x="${mx + 26}" y="${my - 54}" width="218" height="36" rx="4" fill="${lblBg}" stroke="${P.accent}" stroke-width="1.5"/>
                  <text x="${mx + 38}" y="${my - 30}" fill="${P.ink}" font-family="NSC,sans-serif" font-size="20" font-weight="800">${esc(loc.label || d.org || '重点监测区')}</text>
                </g>
              </g>
            </svg>
            <div style="position:absolute;left:18px;bottom:14px;padding:6px 12px;background:${lblBg};border:1px solid ${P.panelBorder};border-radius:4px;font-family:var(--mono);font-size:18px;color:${P.ink2};">
              ${esc(loc.coords || '39.90° N · 116.40° E')} · ZOOM <span class="ds-map-z">1.00×</span>
            </div>
          </div>

          <div class="ds-doc-sheet" style="position:absolute;left:74px;right:74px;top:768px;min-height:480px;max-height:610px;overflow:hidden;background:${P.paper};color:${P.paperInk};border-radius:10px;padding:34px 40px 36px;box-shadow:${P.sheetShadow};transform-origin:50% 40%;">
            <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:2px solid ${P.paperInk};padding-bottom:14px;font-family:var(--mono);font-size:20px;font-weight:700;letter-spacing:0.08em;color:#555966;">
              <span>${esc(d.org || 'THINK-TANK REPORT')}</span>
              <span style="color:${P.accent};">${esc(d.doc_code || d.date || 'OFFICIAL BRIEF')}</span>
            </div>
            <div style="margin-top:22px;font-size:38px;font-weight:900;line-height:1.22;color:${P.paperInk};">${esc(d.doc_title || d.title || '官方报告原件摘录')}</div>
            <div class="ds-doc-lines" style="margin-top:26px;display:flex;flex-direction:column;gap:20px;">
              ${lines.map((ln, idx) => `
                <div class="ds-doc-ln" data-hi="${idx === hiIdx ? '1' : '0'}" style="position:relative;font-size:30px;font-weight:${idx === hiIdx ? 900 : 700};line-height:1.42;color:${idx === hiIdx ? P.paperInk : '#3C404D'};padding:6px 10px;">
                  ${idx === hiIdx ? `<div class="ds-hi-bar" style="position:absolute;left:0;top:2px;bottom:2px;width:100%;background:${rgba(P.accentRgb, 0.22)};border-left:6px solid ${P.accent};transform-origin:left center;transform:scaleX(0);z-index:0;"></div>` : ''}
                  <span style="position:relative;z-index:1;">${esc(ln)}</span>
                </div>
              `).join('')}
            </div>
            ${d.note ? `
              <div class="ds-doc-note" style="margin-top:26px;display:flex;align-items:center;gap:14px;padding-top:16px;border-top:1px dashed rgba(24,25,29,0.25);font-size:25px;font-weight:900;color:${P.accent};">
                <svg width="36" height="22" viewBox="0 0 36 22" style="flex:none;"><path d="M2 11 H30 M22 4 L31 11 L22 18" fill="none" stroke="${P.accent}" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
                <span>${esc(d.note)}</span>
              </div>
            ` : ''}
          </div>
        </div>
      </div>
    `;

    return {
      cam: root.querySelector('.ds-doc-cam'),
      mapCam: root.querySelector('.ds-map-cam'),
      mapZ: root.querySelector('.ds-map-z'),
      dot: root.querySelector('.ds-map-dot'),
      r1: root.querySelector('.ds-map-ring1'),
      r2: root.querySelector('.ds-map-ring2'),
      lbl: root.querySelector('.ds-map-lbl'),
      sheet: root.querySelector('.ds-doc-sheet'),
      hiBar: root.querySelector('.ds-hi-bar'),
      note: root.querySelector('.ds-doc-note'),
      mx, my,
    };
  }

  function updateDoc(st, card, lt, dur) {
    const p = clamp(lt / Math.max(1, dur));
    if (st.cam) st.cam.style.transform = `scale(${(1 + 0.032 * p).toFixed(5)}) translateY(${(-8 * p).toFixed(2)}px)`;
    const zP = seg(lt, 0.10, 1.55, inOutCubic);
    const zoom = Math.exp(lerp(Math.log(1.0), Math.log(1.78), zP)) * (1 + 0.04 * p);
    const cx = lerp(st.mx, 476, zP), cy = lerp(st.my, 215, zP);
    if (st.mapCam) st.mapCam.setAttribute('transform', `translate(${cx.toFixed(1)},${cy.toFixed(1)}) scale(${zoom.toFixed(4)}) translate(${(-st.mx).toFixed(1)},${(-st.my).toFixed(1)})`);
    if (st.mapZ) st.mapZ.textContent = zoom.toFixed(2) + '×';
    if (st.dot) st.dot.setAttribute('opacity', seg(lt, 0.55, 0.35).toFixed(3));
    if (st.lbl) st.lbl.setAttribute('opacity', seg(lt, 0.78, 0.40).toFixed(3));
    if (st.r1) {
      if (lt >= 0.55) {
        const rp = ((lt - 0.55) % 1.4) / 1.4;
        st.r1.setAttribute('r', (10 + rp * 48).toFixed(1));
        st.r1.setAttribute('opacity', ((1 - rp) * 0.85).toFixed(3));
      } else st.r1.setAttribute('opacity', '0');
    }
    if (st.r2) {
      if (lt >= 1.25) {
        const rp2 = ((lt - 1.25) % 1.4) / 1.4;
        st.r2.setAttribute('r', (10 + rp2 * 48).toFixed(1));
        st.r2.setAttribute('opacity', ((1 - rp2) * 0.65).toFixed(3));
      } else st.r2.setAttribute('opacity', '0');
    }
    const cDoc = cueLocal(card, 0, 0.24);
    const pDoc = seg(lt, cDoc, 0.68, outCubic);
    if (st.sheet) {
      const tx = lerp(620, 0, pDoc);
      const rot = lerp(5.5, -1.8, pDoc) + Math.sin(lt * 0.8) * 0.22;
      st.sheet.style.opacity = clamp(pDoc * 1.4).toFixed(3);
      st.sheet.style.transform = `translateX(${tx.toFixed(1)}px) rotate(${rot.toFixed(3)}deg)`;
    }
    const cHi = Math.max(cDoc + 0.45, cueLocal(card, 1, 0.52));
    if (st.hiBar) st.hiBar.style.transform = `scaleX(${seg(lt, cHi, 0.58, inOutCubic).toFixed(4)})`;
    if (st.note) st.note.style.opacity = seg(lt, cHi + 0.30, 0.40).toFixed(3);
  }

  // ---------- 3. dossier_ruler：顶部标尺脊柱 + 传导链路弧线 + 脉冲环 + 0.9s 阻尼微震 ----------
  function mountRuler(root, card, P) {
    const d = card.data || {};
    const ticks = Array.isArray(d.ticks) && d.ticks.length
      ? d.ticks : [{ label: '阶段一', pos: 0.05 }, { label: '阶段二', pos: 0.48 }, { label: '阶段三', pos: 0.92 }];
    const nodes = Array.isArray(d.nodes) && d.nodes.length
      ? d.nodes.slice(0, 3) : [{ label: '源头冲击', sub: '起点' }, { label: '链式传导', sub: '放大' }, { label: '终端外溢', sub: '临界' }];
    const steps = Array.isArray(d.steps_text) && d.steps_text.length
      ? d.steps_text.slice(0, 3) : nodes.map((n, i) => ({ tag: (ticks[i] && ticks[i].label) || `0${i + 1}`, text: `${n.label} · ${n.sub || ''}` }));

    const nx = nodes.length === 2 ? [220, 732] : (nodes.length === 1 ? [476] : [130, 476, 822]);
    const ny = nodes.length === 2 ? [156, 156] : (nodes.length === 1 ? [156] : [168, 128, 168]);
    const flowPathD = nodes.length === 2
      ? `M${nx[0]} ${ny[0]} Q 476 92, ${nx[1]} ${ny[1]}`
      : (nodes.length === 1 ? `M${nx[0] - 120} ${ny[0]} H${nx[0] + 120}` : `M${nx[0]} ${ny[0]} C 260 ${ny[0]}, 350 ${ny[1]}, ${nx[1]} ${ny[1]} S 690 ${ny[2]}, ${nx[2]} ${ny[2]}`);

    root.innerHTML = `
      <div class="ds-ruler-wrap" style="position:absolute;inset:0;">
        <div class="ds-ruler-cam" style="position:absolute;inset:0;transform-origin:50% 48%;">
          <div style="position:absolute;left:64px;right:64px;top:154px;">
            <div class="ds-kicker"><i></i>${esc(d.kicker || 'CHRONOLOGY & TRANSMISSION')}</div>
            <div class="ds-h2" style="font-size:48px;">${esc(d.title || '传导链路与时间进程')}</div>
          </div>

          <div style="position:absolute;left:64px;right:64px;top:308px;height:110px;">
            <div style="position:absolute;left:0;right:0;top:52px;height:6px;border-radius:3px;background:${rgba(P.inkRgb, 0.16)};"></div>
            <div class="ds-r-fill" style="position:absolute;left:0;top:52px;width:100%;height:6px;border-radius:3px;background:${P.accent};transform-origin:left center;transform:scaleX(0);"></div>
            ${ticks.map((tk, i) => `
              <div class="ds-r-tick" data-idx="${i}" data-pos="${clamp(Number(tk.pos != null ? tk.pos : i / Math.max(1, ticks.length - 1)))}" style="position:absolute;left:${(clamp(Number(tk.pos != null ? tk.pos : i / Math.max(1, ticks.length - 1))) * 100).toFixed(2)}%;top:55px;transform:translate(-50%,-50%);width:18px;height:18px;border-radius:50%;background:${P.bg};border:3.5px solid ${rgba(P.inkRgb, 0.45)};"></div>
              <div style="position:absolute;left:${(clamp(Number(tk.pos != null ? tk.pos : i / Math.max(1, ticks.length - 1))) * 100).toFixed(2)}%;top:76px;transform:translateX(${i === 0 ? '0%' : i === ticks.length - 1 ? '-100%' : '-50%'});font-family:var(--mono);font-size:21px;font-weight:700;color:${P.muted};white-space:nowrap;">${esc(tk.label || '')}</div>
            `).join('')}
            <div class="ds-r-head" style="position:absolute;left:0%;top:55px;transform:translate(-50%,-50%);width:24px;height:24px;border-radius:50%;background:${P.accent};box-shadow:0 0 0 6px ${P.bg},0 0 0 10px ${rgba(P.accentRgb, 0.36)};"></div>
            <div class="ds-r-hlab" style="position:absolute;left:0%;top:8px;transform:translateX(-50%);font-family:var(--mono);font-size:22px;font-weight:800;color:${P.light ? P.accent : P.amber};white-space:nowrap;">${esc(ticks[0].label || '')}</div>
          </div>

          <div class="ds-rift-box" style="position:absolute;left:64px;right:64px;top:450px;height:340px;background:${P.cardBg};border:1.5px solid ${P.panelBorder};border-radius:16px;padding:10px;box-shadow:${P.shadow};">
            <svg viewBox="0 0 952 320" style="width:100%;height:100%;overflow:visible;">
              <path d="${flowPathD}" fill="none" stroke="${rgba(P.inkRgb, 0.22)}" stroke-width="5" stroke-dasharray="3 12" stroke-linecap="round"/>
              <path class="ds-r-flow" d="${flowPathD}" fill="none" stroke="${P.accent}" stroke-width="7" stroke-linecap="round" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1"/>
              ${nodes.map((nd, i) => `
                <circle class="ds-r-ring" data-i="${i}" cx="${nx[i]}" cy="${ny[i]}" r="18" fill="none" stroke="${P.accent}" stroke-width="3.5" opacity="0"/>
                <circle class="ds-r-node" data-i="${i}" cx="${nx[i]}" cy="${ny[i]}" r="17" fill="${P.bg}" stroke="${P.ink}" stroke-width="4"/>
                <text x="${nx[i]}" y="${ny[i] - 40}" text-anchor="middle" fill="${P.ink}" font-family="NSC,sans-serif" font-size="30" font-weight="900">${esc(nd.label || '')}</text>
                <text x="${nx[i]}" y="${ny[i] + 56}" text-anchor="middle" fill="${P.muted}" font-family="SF Mono,Menlo,monospace" font-size="22" font-weight="700">${esc(nd.sub || '')}</text>
              `).join('')}
              <text class="ds-r-cap" x="476" y="290" text-anchor="middle" fill="${P.light ? P.accent : P.amber}" font-family="SF Mono,Menlo,monospace" font-size="21" font-weight="700" opacity="0">${esc(d.flow_label || 'TRANSMISSION ACTIVE')}</text>
            </svg>
          </div>

          <div style="position:absolute;left:64px;right:64px;top:836px;display:flex;flex-direction:column;gap:22px;">
            ${steps.map((stItem, i) => `
              <div class="ds-r-step" data-i="${i}" style="display:flex;align-items:center;gap:22px;padding:24px 28px;background:${P.cardBgStrong};border:1.5px solid ${P.panelBorder};border-left:6px solid ${rgba(P.inkRgb, 0.22)};border-radius:10px;">
                <div style="font-family:var(--mono);font-size:24px;font-weight:800;color:${P.accent};min-width:136px;flex:none;">${esc(stItem.tag || `0${i + 1}`)}</div>
                <div style="font-size:32px;font-weight:800;color:${P.ink};line-height:1.28;">${esc(stItem.text || stItem)}</div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;

    return {
      P,
      cam: root.querySelector('.ds-ruler-cam'),
      fill: root.querySelector('.ds-r-fill'),
      head: root.querySelector('.ds-r-head'),
      hlab: root.querySelector('.ds-r-hlab'),
      ticks: [...root.querySelectorAll('.ds-r-tick')],
      tickLabels: ticks.map(t => t.label || ''),
      flow: root.querySelector('.ds-r-flow'),
      nodes: [...root.querySelectorAll('.ds-r-node')],
      rings: [...root.querySelectorAll('.ds-r-ring')],
      cap: root.querySelector('.ds-r-cap'),
      rift: root.querySelector('.ds-rift-box'),
      steps: [...root.querySelectorAll('.ds-r-step')],
      shakeStep: Number.isFinite(d.shake_step) ? d.shake_step : 2,
    };
  }

  function updateRuler(st, card, lt, dur) {
    const P = st.P;
    const p = clamp(lt / Math.max(1, dur));
    if (st.cam) st.cam.style.transform = `scale(${(1 + 0.028 * p).toFixed(5)})`;
    const c0 = cueLocal(card, 0, 0.12);
    const c1 = cueLocal(card, 1, 0.44);
    const c2 = cueLocal(card, 2, 0.72);
    const cues = [c0, c1, c2];

    const prog = 0.08 * seg(lt, 0, 0.4) + 0.42 * seg(lt, c0, Math.max(0.5, c1 - c0), inOutCubic) + 0.46 * seg(lt, c1, Math.max(0.5, c2 - c1 + 0.4), inOutCubic);
    const clampedProg = clamp(prog, 0.02, 0.98);
    if (st.fill) st.fill.style.transform = `scaleX(${clampedProg.toFixed(4)})`;
    const pctStr = (clampedProg * 100).toFixed(2) + '%';
    if (st.head) st.head.style.left = pctStr;
    if (st.hlab) {
      st.hlab.style.left = clamp(clampedProg * 100, 10, 90).toFixed(2) + '%';
      const activeIdx = lt >= c2 ? 2 : (lt >= c1 ? 1 : 0);
      st.hlab.textContent = st.tickLabels[Math.min(activeIdx, st.tickLabels.length - 1)] || '';
    }
    st.ticks.forEach((tk, i) => {
      const pos = parseFloat(tk.dataset.pos || '0');
      const on = clampedProg >= pos - 0.01 || lt >= (cues[i] || 0);
      tk.style.background = on ? P.accent : P.bg;
      tk.style.borderColor = on ? P.accent : rgba(P.inkRgb, 0.45);
    });

    const fProg = 0.5 * seg(lt, c0, Math.max(0.6, c1 - c0), inOutCubic) + 0.5 * seg(lt, c1, Math.max(0.6, c2 - c1 + 0.35), inOutCubic);
    if (st.flow) st.flow.setAttribute('stroke-dashoffset', (1 - clamp(fProg)).toFixed(4));
    if (st.cap) st.cap.setAttribute('opacity', seg(lt, c0 + 0.2, 0.45).toFixed(3));

    st.nodes.forEach((nd, i) => {
      const hot = lt >= (cues[i] || 0);
      nd.setAttribute('fill', hot ? P.accent : P.bg);
      nd.setAttribute('stroke', hot ? P.ink : rgba(P.inkRgb, 0.55));
      const rg = st.rings[i];
      if (rg) {
        const dt = lt - (cues[i] || 0);
        if (dt >= 0) {
          const rp = (dt % 1.35) / 1.35;
          rg.setAttribute('r', (18 + rp * 44).toFixed(1));
          rg.setAttribute('opacity', ((1 - rp) * 0.85).toFixed(3));
        } else rg.setAttribute('opacity', '0');
      }
    });

    if (st.rift) {
      const cShake = cues[clamp(st.shakeStep, 0, cues.length - 1)];
      const dt = lt - cShake;
      if (dt >= 0 && dt < 0.9) {
        const amp = (1 - dt / 0.9) * 11;
        st.rift.style.transform = `translate(${(Math.sin(dt * 55) * amp).toFixed(2)}px,${(Math.cos(dt * 43) * amp * 0.6).toFixed(2)}px)`;
      } else st.rift.style.transform = '';
    }

    st.steps.forEach((el, i) => {
      const sp = seg(lt, cues[i] - 0.1, 0.42);
      const isCur = (i === 0 && lt < c1) || (i === 1 && lt >= c1 && lt < c2) || (i === 2 && lt >= c2);
      el.style.opacity = (0.22 + 0.78 * sp).toFixed(3);
      el.style.transform = `translateY(${((1 - sp) * 18).toFixed(1)}px)`;
      el.style.borderLeftColor = isCur ? P.accent : (sp > 0.5 ? P.accent2 : rgba(P.inkRgb, 0.22));
    });
  }

  // ---------- 4. dossier_profile：前后对比剖面/折线曲线 + 差值阴影 + 垂直落差箭头与大字读数 ----------
  function mountProfile(root, card, P) {
    const d = card.data || {};
    const basePts = Array.isArray(d.base_pts) && d.base_pts.length >= 2 ? d.base_pts : [82, 80, 79, 78, 77, 76, 75];
    const currPts = Array.isArray(d.curr_pts) && d.curr_pts.length >= 2 ? d.curr_pts : [82, 79, 71, 56, 44, 48, 51];
    const xLabels = Array.isArray(d.x_labels) && d.x_labels.length ? d.x_labels : basePts.map((_, i) => `T${i + 1}`);
    const facts = Array.isArray(d.facts) ? d.facts.slice(0, 3) : [];

    const allV = basePts.concat(currPts);
    const rawMin = Math.min(...allV), rawMax = Math.max(...allV);
    const rawSpan = rawMax - rawMin;
    const vpad = rawSpan > 1e-6 ? rawSpan * 0.16 : Math.max(1, Math.abs(rawMax) * 0.15);
    const vmin = Number.isFinite(d.ymin) ? d.ymin : (rawMin >= 0 ? Math.max(0, rawMin - vpad) : rawMin - vpad);
    const vmax = Number.isFinite(d.ymax) ? d.ymax : rawMax + vpad;
    const vspan = Math.max(1e-3, vmax - vmin);

    const X0 = 96, X1 = 908, Y0 = 46, Y1 = 490;
    const sx = (i, len) => X0 + (i / Math.max(1, len - 1)) * (X1 - X0);
    const sy = v => Y0 + (1 - (v - vmin) / vspan) * (Y1 - Y0);

    const baseCoords = basePts.map((v, i) => [sx(i, basePts.length), sy(v)]);
    const currCoords = currPts.map((v, i) => [sx(i, currPts.length), sy(v)]);
    const ptsStr = arr => arr.map(p => `${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(' ');
    const polyPts = ptsStr(baseCoords) + ' ' + ptsStr(currCoords.slice().reverse());

    const nMin = Math.min(basePts.length, currPts.length);
    let maxIdx = Math.floor(nMin * 0.6), maxDiff = -1;
    for (let i = 0; i < nMin; i++) {
      const df = Math.abs(basePts[i] - currPts[i]);
      if (df > maxDiff) { maxDiff = df; maxIdx = i; }
    }
    const arrowIdxs = [Math.max(1, maxIdx - 1), maxIdx, Math.min(nMin - 1, maxIdx + 1)]
      .filter((v, idx, arr) => arr.indexOf(v) === idx && Math.abs(basePts[v] - currPts[v]) > vspan * 0.08);
    if (!arrowIdxs.length) arrowIdxs.push(maxIdx);

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map(f => vmin + f * vspan);
    const dBoxX = Math.min(540, Math.max(X0 + 18, baseCoords[maxIdx][0] - 120));
    const dBoxY = Math.min(Y1 - 122, Math.max(Y0 + 12, (baseCoords[maxIdx][1] + currCoords[maxIdx][1]) / 2 - 48));

    root.innerHTML = `
      <div class="ds-prof-wrap" style="position:absolute;inset:0;">
        <div class="ds-prof-cam" style="position:absolute;inset:0;transform-origin:50% 46%;">
          <div style="position:absolute;left:64px;right:64px;top:154px;">
            <div class="ds-kicker"><i></i>${esc(d.kicker || 'CROSS-SECTION & DELTA PROFILE')}</div>
            <div class="ds-h2" style="font-size:48px;">${esc(d.title || '前后对比剖面落差')}</div>
            <div style="margin-top:18px;display:flex;gap:28px;font-family:var(--mono);font-size:22px;font-weight:700;">
              <span style="color:${P.accent2};">━━ ${esc(d.base_label || '基准线')}</span>
              <span style="color:${P.accent};">━━ ${esc(d.curr_label || '现状线')}</span>
              ${d.unit ? `<span style="color:${P.muted};margin-left:auto;">${esc(d.unit)}</span>` : ''}
            </div>
          </div>

          <div style="position:absolute;left:64px;right:64px;top:338px;height:600px;background:${P.cardBg};border:1.5px solid ${P.panelBorder};border-radius:16px;padding:18px 12px;box-shadow:${P.shadow};">
            <svg viewBox="0 0 952 560" style="width:100%;height:100%;overflow:visible;">
              <g>
                ${yTicks.map(v => `
                  <line x1="${X0}" x2="${X1}" y1="${sy(v).toFixed(1)}" y2="${sy(v).toFixed(1)}" stroke="${rgba(P.inkRgb, 0.11)}" stroke-width="1.5"/>
                  <text x="${X0 - 14}" y="${(sy(v) + 7).toFixed(1)}" text-anchor="end" fill="${P.muted}" font-family="SF Mono,Menlo,monospace" font-size="21">${Number(v).toFixed(vspan < 10 ? 1 : 0)}</text>
                `).join('')}
                ${vmin < 0 && vmax > 0 ? `<line x1="${X0}" x2="${X1}" y1="${sy(0).toFixed(1)}" y2="${sy(0).toFixed(1)}" stroke="${rgba(P.inkRgb, 0.42)}" stroke-width="2" stroke-dasharray="6 6"/>` : ''}
                <path d="M${X0} ${Y0} V${Y1} H${X1}" fill="none" stroke="${rgba(P.inkRgb, 0.38)}" stroke-width="2"/>
                ${xLabels.map((xl, i) => `
                  <text x="${sx(i, xLabels.length).toFixed(1)}" y="${Y1 + 36}" text-anchor="middle" fill="${P.muted}" font-family="SF Mono,Menlo,monospace" font-size="21">${esc(xl)}</text>
                `).join('')}
              </g>
              <polygon class="ds-pr-gone" points="${polyPts}" fill="${rgba(P.accentRgb, 0.22)}" opacity="0"/>
              <polyline class="ds-pr-base" points="${ptsStr(baseCoords)}" fill="none" stroke="${P.accent2}" stroke-width="6.5" stroke-linejoin="round" stroke-linecap="round" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1"/>
              <polyline class="ds-pr-curr" points="${ptsStr(currCoords)}" fill="none" stroke="${P.accent}" stroke-width="7.5" stroke-linejoin="round" stroke-linecap="round" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1"/>
              ${arrowIdxs.map((idx, ai) => {
                const ax = baseCoords[idx][0], ay0 = baseCoords[idx][1], ay1 = currCoords[idx][1];
                const dir = ay1 > ay0 ? 1 : -1;
                const top = ay0 + dir * 10, bot = ay1 - dir * 12;
                return `<path class="ds-pr-arr" data-i="${ai}" d="M${ax.toFixed(1)} ${top.toFixed(1)} V${bot.toFixed(1)} M${(ax - 9).toFixed(1)} ${(bot - dir * 13).toFixed(1)} L${ax.toFixed(1)} ${bot.toFixed(1)} L${(ax + 9).toFixed(1)} ${(bot - dir * 13).toFixed(1)}" fill="none" stroke="${P.ink}" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" opacity="0"/>`;
              }).join('')}
              <g class="ds-pr-delta" opacity="0">
                <rect x="${dBoxX.toFixed(1)}" y="${dBoxY.toFixed(1)}" width="356" height="106" rx="10" fill="${P.light ? 'rgba(250,247,240,0.95)' : rgba(P.bgRgb, 0.92)}" stroke="${P.accent}" stroke-width="2.5"/>
                <text x="${(dBoxX + 22).toFixed(1)}" y="${(dBoxY + 52).toFixed(1)}" fill="${P.light ? P.accent : P.amber}" font-family="NSC,sans-serif" font-size="42" font-weight="900">${esc(d.delta_text || '显著落差')}</text>
                <text x="${(dBoxX + 22).toFixed(1)}" y="${(dBoxY + 86).toFixed(1)}" fill="${P.ink2}" font-family="SF Mono,Menlo,monospace" font-size="21" font-weight="700">${esc(d.delta_sub || 'BASELINE VS CURRENT')}</text>
              </g>
            </svg>
          </div>

          <div style="position:absolute;left:64px;right:64px;top:984px;display:grid;grid-template-columns:repeat(${Math.max(1, facts.length)},1fr);gap:18px;">
            ${facts.map((f, i) => `
              <div class="ds-pr-fact" data-i="${i}" style="padding:24px 22px;background:${P.cardBgStrong};border:1.5px solid ${P.panelBorder};border-top:4px solid ${i === 1 ? P.accent : P.accent2};border-radius:10px;">
                <div style="font-family:var(--mono);font-size:20px;font-weight:700;color:${P.light ? P.accent : P.amber};letter-spacing:0.06em;">${esc(f.k || '')}</div>
                <div style="margin-top:10px;font-size:32px;font-weight:900;color:${P.ink};line-height:1.22;">${esc(f.v || '')}</div>
              </div>
            `).join('')}
          </div>

          ${d.source ? `<div class="ds-src" style="position:absolute;left:64px;right:64px;top:1340px;">● ${esc(d.source)}</div>` : ''}
        </div>
      </div>
    `;

    return {
      cam: root.querySelector('.ds-prof-cam'),
      base: root.querySelector('.ds-pr-base'),
      curr: root.querySelector('.ds-pr-curr'),
      gone: root.querySelector('.ds-pr-gone'),
      arrs: [...root.querySelectorAll('.ds-pr-arr')],
      delta: root.querySelector('.ds-pr-delta'),
      facts: [...root.querySelectorAll('.ds-pr-fact')],
    };
  }

  function updateProfile(st, card, lt, dur) {
    const p = clamp(lt / Math.max(1, dur));
    if (st.cam) st.cam.style.transform = `scale(${(1 + 0.03 * p).toFixed(5)})`;
    if (st.base) st.base.setAttribute('stroke-dashoffset', (1 - seg(lt, 0.12, 1.05, inOutCubic)).toFixed(4));
    const cCurr = cueLocal(card, 0, 0.22);
    if (st.curr) st.curr.setAttribute('stroke-dashoffset', (1 - seg(lt, cCurr, 1.45, inOutCubic)).toFixed(4));
    if (st.gone) st.gone.setAttribute('opacity', seg(lt, cCurr + 0.95, 0.65).toFixed(3));
    st.arrs.forEach((a, i) => a.setAttribute('opacity', seg(lt, cCurr + 1.25 + i * 0.12, 0.35).toFixed(3)));
    if (st.delta) st.delta.setAttribute('opacity', seg(lt, cCurr + 1.45, 0.45).toFixed(3));
    st.facts.forEach((el, i) => {
      const cf = cueLocal(card, i + 1, 0.48 + i * 0.18);
      const fp = seg(lt, cf, 0.42);
      el.style.opacity = fp.toFixed(3);
      el.style.transform = `translateY(${((1 - fp) * 20).toFixed(1)}px)`;
    });
  }

  // ---------- 5. dossier_footage：全屏/宽幅实景持续慢推 + 悬浮高对比档案事实卡 + 时间戳 ----------
  function mountFootage(root, card, P) {
    const d = card.data || {};
    const fcards = Array.isArray(d.cards) && d.cards.length
      ? d.cards.slice(0, 3)
      : [{ tag: d.tag || 'FIELD RECORD', text: d.fact || d.title || '现场实证记录', detail: d.detail || '' }];
    const scrimGrad = P.light
      ? `linear-gradient(180deg,rgba(244,239,230,0.86) 0%,rgba(244,239,230,0.34) 28%,rgba(244,239,230,0.42) 58%,rgba(244,239,230,0.96) 90%)`
      : `linear-gradient(180deg,${rgba(P.bgRgb, 0.74)} 0%,${rgba(P.bgRgb, 0.20)} 28%,${rgba(P.bgRgb, 0.30)} 58%,${rgba(P.bgRgb, 0.94)} 90%)`;

    root.innerHTML = `
      <div class="ds-foot-wrap" style="position:absolute;inset:0;overflow:hidden;">
        <div class="ds-foot-bg1" style="position:absolute;inset:-40px;overflow:hidden;">
          ${d.photo
            ? `<img src="${esc(d.photo)}" style="width:100%;height:100%;object-fit:cover;filter:${P.light ? 'saturate(0.62) contrast(1.05) brightness(0.92)' : 'saturate(0.76) contrast(1.10) brightness(0.80)'};transform-origin:50% 45%;">`
            : `<div style="position:absolute;inset:0;background:radial-gradient(circle at 35% 40%,${rgba(P.amberRgb, 0.20)},transparent 52%),linear-gradient(160deg,${P.surface2},${P.bg});"></div>`
          }
        </div>
        ${d.photo2 ? `
          <div class="ds-foot-bg2" style="position:absolute;inset:-40px;overflow:hidden;opacity:0;">
            <img src="${esc(d.photo2)}" style="width:100%;height:100%;object-fit:cover;filter:${P.light ? 'saturate(0.62) contrast(1.05) brightness(0.92)' : 'saturate(0.76) contrast(1.10) brightness(0.80)'};transform-origin:50% 45%;">
          </div>
        ` : ''}
        <div style="position:absolute;inset:0;background:${scrimGrad};"></div>

        <div style="position:absolute;left:64px;right:64px;top:164px;">
          <div class="ds-kicker" style="color:${P.light ? P.accent : P.amber};"><i></i>${esc(d.kicker || 'ARCHIVE FOOTAGE')}</div>
          <div style="margin-top:14px;font-size:66px;font-weight:900;line-height:1.10;color:${P.ink};text-shadow:${P.light ? '0 2px 10px rgba(244,239,230,0.9)' : '0 6px 26px rgba(0,0,0,0.8)'};">${esc(d.title || '')}</div>
        </div>

        <div style="position:absolute;left:64px;right:64px;top:${fcards.length >= 3 ? 580 : (fcards.length === 2 ? 690 : 790)}px;display:flex;flex-direction:column;gap:${fcards.length >= 3 ? 18 : 24}px;">
          ${fcards.map((fc, i) => `
            <div class="ds-f-card" data-i="${i}" style="padding:${fcards.length >= 3 ? '20px 28px' : '28px 34px'};background:${P.paper};color:${P.paperInk};border-radius:10px;border-left:8px solid ${P.accent};box-shadow:${P.light ? '8px 10px 0 rgba(26,24,21,0.16),0 0 0 1px rgba(26,24,21,0.12)' : '10px 14px 0 rgba(0,0,0,0.62)'};opacity:0;">
              <div style="font-family:var(--mono);font-size:21px;font-weight:800;color:${P.accent};letter-spacing:0.08em;">${esc(fc.tag || `RECORD 0${i + 1}`)}</div>
              <div style="margin-top:8px;font-size:${fcards.length >= 3 ? 34 : 40}px;font-weight:900;line-height:1.22;color:${P.paperInk};">${esc(fc.text || '')}</div>
              ${fc.detail ? `<div style="margin-top:8px;font-size:${fcards.length >= 3 ? 23 : 25}px;font-weight:700;color:#454957;line-height:1.32;">${esc(fc.detail)}</div>` : ''}
            </div>
          `).join('')}
        </div>

        <div style="position:absolute;right:64px;top:1342px;display:inline-flex;align-items:center;gap:10px;padding:10px 18px;background:${P.cardBg};border:1px solid ${P.panelBorder};border-radius:6px;font-family:var(--mono);font-size:20px;font-weight:700;color:${P.ink2};">
          <span style="width:9px;height:9px;border-radius:50%;background:${P.accent};display:inline-block;"></span>
          <span>${esc(d.timestamp || 'ARCHIVE · LIVE RECORD')}</span>
        </div>
      </div>
    `;

    return {
      bg1: root.querySelector('.ds-foot-bg1'),
      bg2: root.querySelector('.ds-foot-bg2'),
      cards: [...root.querySelectorAll('.ds-f-card')],
    };
  }

  function updateFootage(st, card, lt, dur) {
    const p = clamp(lt / Math.max(1, dur));
    if (st.bg1) st.bg1.style.transform = `translate(${(-16 * p).toFixed(2)}px,${(-10 * p).toFixed(2)}px) scale(${(1.04 + 0.12 * p).toFixed(5)})`;
    if (st.bg2) {
      const cCut = cueLocal(card, 1, 0.50);
      st.bg2.style.opacity = seg(lt, cCut, 0.35).toFixed(3);
      st.bg2.style.transform = `scale(${(1.16 - 0.10 * clamp((lt - cCut) / Math.max(1, dur - cCut))).toFixed(5)})`;
    }
    st.cards.forEach((el, i) => {
      const cAt = i === 0 ? Math.min(0.35, cueLocal(card, 0, 0.10)) : cueLocal(card, i, 0.18 + i * 0.30);
      const cp = seg(lt, cAt, 0.45);
      el.style.opacity = cp.toFixed(3);
      el.style.transform = `translateY(${((1 - cp) * 28).toFixed(1)}px) scale(${(0.96 + 0.04 * cp).toFixed(4)})`;
    });
  }

  // ---------- 6. dossier_ledger：2×2 或 3 行高反差大数字矩阵 + count-up + 克制留白 ----------
  function mountLedger(root, card, P) {
    const d = card.data || {};
    const items = Array.isArray(d.items) && d.items.length
      ? d.items.slice(0, 4) : [{ value: 100, suffix: '%', label: '关键指标', unit: '' }];
    const isGrid = items.length === 4;

    root.innerHTML = `
      <div class="ds-led-wrap" style="position:absolute;inset:0;">
        <div class="ds-led-cam" style="position:absolute;inset:0;transform-origin:50% 48%;">
          <div style="position:absolute;left:64px;right:64px;top:164px;">
            <div class="ds-kicker"><i></i>${esc(d.kicker || 'KEY FIGURES · HARD LEDGER')}</div>
            <div class="ds-h2" style="font-size:50px;">${esc(d.title || '核心硬账本')}</div>
          </div>

          <div style="position:absolute;left:64px;right:64px;top:350px;${isGrid
            ? 'display:grid;grid-template-columns:1fr 1fr;column-gap:44px;row-gap:56px;'
            : 'display:flex;flex-direction:column;gap:48px;'}">
            ${items.map((it, i) => {
              const finStr = formatNum(it.value || 0, it.decimals, it.prefix, it.suffix, it.group);
              const effLen = [...finStr].reduce((acc, ch) => acc + (ch.charCodeAt(0) > 127 ? 1.15 : 0.62), 0);
              const baseFs = isGrid ? 96 : 112;
              const numFs = isGrid
                ? (effLen > 6.8 ? 58 : effLen > 5.4 ? 70 : effLen > 4.2 ? 82 : baseFs)
                : (effLen > 9.0 ? 74 : effLen > 7.2 ? 92 : baseFs);
              return `
              <div class="ds-led-cell" data-i="${i}" style="position:relative;padding-top:26px;min-width:0;">
                <div class="ds-led-rule" style="position:absolute;left:0;right:0;top:0;height:4px;background:${it.highlight ? P.accent : P.ink};transform-origin:left center;transform:scaleX(0);"></div>
                <div class="ds-led-num" style="font-family:var(--sans);font-size:${numFs}px;font-weight:900;line-height:1.05;letter-spacing:-0.03em;font-variant-numeric:tabular-nums;white-space:nowrap;color:${it.highlight ? P.accent : P.ink};">${esc(formatNum(0, it.decimals, it.prefix, it.suffix, it.group))}</div>
                <div style="margin-top:16px;font-size:${isGrid ? 32 : 36}px;font-weight:800;line-height:1.28;color:${P.ink2};">${esc(it.label || '')}</div>
                ${it.unit ? `<div class="ds-led-unit" style="margin-top:10px;font-family:var(--mono);font-size:22px;font-weight:600;color:${P.muted};opacity:0;">${esc(it.unit)}</div>` : ''}
              </div>
            `;
            }).join('')}
          </div>

          <div class="ds-src" style="position:absolute;left:64px;right:64px;top:1346px;display:flex;align-items:center;gap:12px;">
            <span style="width:10px;height:10px;border-radius:50%;background:${P.accent};display:inline-block;"></span>
            <span>${esc(d.source || 'PRELIMINARY FIGURES · OFFICIAL ARCHIVE')}</span>
          </div>
        </div>
      </div>
    `;

    const cells = [...root.querySelectorAll('.ds-led-cell')];
    return {
      cam: root.querySelector('.ds-led-cam'),
      cells,
      rules: cells.map(c => c.querySelector('.ds-led-rule')),
      nums: cells.map(c => c.querySelector('.ds-led-num')),
      units: cells.map(c => c.querySelector('.ds-led-unit')),
      items,
    };
  }

  function updateLedger(st, card, lt, dur) {
    const p = clamp(lt / Math.max(1, dur));
    if (st.cam) st.cam.style.transform = `scale(${(1 + 0.035 * p).toFixed(5)})`;
    const n = st.items.length;
    st.items.forEach((it, i) => {
      const cAt = i === 0 ? Math.min(0.25, cueLocal(card, 0, 0.06)) : cueLocal(card, i, (i / Math.max(1, n)) * 0.72);
      const rp = seg(lt, cAt, 0.45);
      const cp = seg(lt, cAt + 0.05, 1.15, outCubic);
      if (st.cells[i]) {
        st.cells[i].style.opacity = (0.15 + 0.85 * rp).toFixed(3);
        st.cells[i].style.transform = `translateY(${((1 - rp) * 16).toFixed(1)}px)`;
      }
      if (st.rules[i]) st.rules[i].style.transform = `scaleX(${rp.toFixed(4)})`;
      if (st.nums[i]) st.nums[i].textContent = formatNum(Number(it.value || 0) * cp, it.decimals, it.prefix, it.suffix, it.group);
      if (st.units[i]) st.units[i].style.opacity = seg(lt, cAt + 0.35, 0.35).toFixed(3);
    });
  }

  // ---------- 7. dossier_close：终局标尺滑向终点 + 扩散脉冲环 + 3 条结论锚点 + 提问 + 出处铭牌 ----------
  function mountClose(root, card, P) {
    const d = card.data || {};
    const anchors = Array.isArray(d.anchors) && d.anchors.length ? d.anchors.slice(0, 3) : [d.conclusion || '把账本算清，比情绪判断更重要'];
    const ticks = Array.isArray(d.ticks) && d.ticks.length ? d.ticks : [{ label: '起点', pos: 0 }, { label: '拐点', pos: 0.55 }, { label: d.end_label || '终局', pos: 1 }];

    root.innerHTML = `
      <div class="ds-close-wrap" style="position:absolute;inset:0;">
        <div class="ds-close-cam" style="position:absolute;inset:0;transform-origin:50% 48%;">
          <div style="position:absolute;left:64px;right:64px;top:154px;">
            <div class="ds-kicker"><i></i>${esc(d.kicker || 'RESOLUTION & CONCLUSION')}</div>
            <div class="ds-h2" style="font-size:48px;">${esc(d.title || '终局研判与三条锚点')}</div>
          </div>

          <div style="position:absolute;left:64px;right:64px;top:308px;height:106px;">
            <div style="position:absolute;left:0;right:0;top:48px;height:6px;border-radius:3px;background:${rgba(P.inkRgb, 0.16)};"></div>
            <div class="ds-cl-fill" style="position:absolute;left:0;top:48px;width:100%;height:6px;border-radius:3px;background:${P.accent};transform-origin:left center;transform:scaleX(0);"></div>
            ${ticks.map((tk, i) => `
              <div class="ds-cl-tick" data-pos="${clamp(Number(tk.pos != null ? tk.pos : i / Math.max(1, ticks.length - 1)))}" style="position:absolute;left:${(clamp(Number(tk.pos != null ? tk.pos : i / Math.max(1, ticks.length - 1))) * 100).toFixed(2)}%;top:51px;transform:translate(-50%,-50%);width:18px;height:18px;border-radius:50%;background:${P.bg};border:3.5px solid ${rgba(P.inkRgb, 0.45)};"></div>
              <div style="position:absolute;left:${(clamp(Number(tk.pos != null ? tk.pos : i / Math.max(1, ticks.length - 1))) * 100).toFixed(2)}%;top:72px;transform:translateX(${i === 0 ? '0%' : i === ticks.length - 1 ? '-100%' : '-50%'});font-family:var(--mono);font-size:21px;font-weight:700;color:${P.muted};white-space:nowrap;">${esc(tk.label || '')}</div>
            `).join('')}
            <div class="ds-cl-pulse" style="position:absolute;left:100%;top:51px;width:24px;height:24px;margin:-12px 0 0 -12px;border-radius:50%;border:3.5px solid ${P.accent};opacity:0;"></div>
            <div class="ds-cl-head" style="position:absolute;left:0%;top:51px;transform:translate(-50%,-50%);width:22px;height:22px;border-radius:50%;background:${P.accent};box-shadow:0 0 0 6px ${P.bg};"></div>
          </div>

          <div style="position:absolute;left:64px;right:64px;top:440px;bottom:520px;display:flex;flex-direction:column;gap:20px;">
            ${anchors.map((anc, i) => `
              <div class="ds-cl-anc" data-i="${i}" style="display:flex;align-items:flex-start;gap:20px;padding:22px 26px;background:${P.cardBgStrong};border:1.5px solid ${P.panelBorder};border-left:6px solid ${i === 2 ? P.accent : (P.light ? P.accent2 : P.amber)};border-radius:10px;opacity:0;">
                <div style="font-family:var(--mono);font-size:26px;font-weight:900;color:${i === 2 ? P.accent : (P.light ? P.accent2 : P.amber)};line-height:1.15;">0${i + 1}</div>
                <div style="font-size:31px;font-weight:800;line-height:1.32;color:${P.ink};">${esc(anc)}</div>
              </div>
            `).join('')}

            ${d.question ? `
              <div class="ds-cl-q" style="margin-top:8px;padding:24px 30px;background:linear-gradient(135deg,${rgba(P.accentRgb, P.light ? 0.12 : 0.16)},${P.cardBgStrong});border:1.5px solid ${rgba(P.accentRgb, 0.55)};border-radius:12px;opacity:0;">
                <div style="font-family:var(--mono);font-size:20px;font-weight:800;color:${P.light ? P.accent : P.amber};letter-spacing:0.10em;">OPEN QUESTION · 评论区留白</div>
                <div style="margin-top:10px;font-size:33px;font-weight:900;line-height:1.32;color:${P.ink};">${esc(d.question)}</div>
              </div>
            ` : ''}

            <div class="ds-cl-credit" style="margin-top:auto;padding-top:16px;border-top:1.5px solid ${P.panelBorder};font-size:22px;font-weight:600;line-height:1.42;color:${P.muted};opacity:0;">
              <b style="color:${P.ink};font-family:var(--mono);margin-right:8px;">SOURCE:</b>${esc(d.credit || d.source || '老杨魔方 · 国际智库硬账本档案库')}
            </div>
          </div>
        </div>
      </div>
    `;

    return {
      P,
      cam: root.querySelector('.ds-close-cam'),
      fill: root.querySelector('.ds-cl-fill'),
      head: root.querySelector('.ds-cl-head'),
      pulse: root.querySelector('.ds-cl-pulse'),
      ticks: [...root.querySelectorAll('.ds-cl-tick')],
      ancs: [...root.querySelectorAll('.ds-cl-anc')],
      q: root.querySelector('.ds-cl-q'),
      credit: root.querySelector('.ds-cl-credit'),
    };
  }

  function updateClose(st, card, lt, dur) {
    const P = st.P;
    const p = clamp(lt / Math.max(1, dur));
    if (st.cam) st.cam.style.transform = `scale(${(1 + 0.03 * p).toFixed(5)})`;
    const rEnd = Math.min(dur * 0.55, 2.8);
    const rp = seg(lt, 0.08, Math.max(0.8, rEnd), inOutCubic);
    if (st.fill) st.fill.style.transform = `scaleX(${rp.toFixed(4)})`;
    if (st.head) st.head.style.left = (rp * 100).toFixed(2) + '%';
    st.ticks.forEach(tk => {
      const pos = parseFloat(tk.dataset.pos || '0');
      const on = rp >= pos - 0.01;
      tk.style.background = on ? P.accent : P.bg;
      tk.style.borderColor = on ? P.accent : rgba(P.inkRgb, 0.45);
    });
    if (st.pulse) {
      const qp = lt - rEnd * 0.85;
      if (qp >= 0) {
        const pp = (qp % 1.45) / 1.45;
        st.pulse.style.opacity = ((1 - pp) * 0.92).toFixed(3);
        st.pulse.style.transform = `scale(${(1 + pp * 4.2).toFixed(3)})`;
      } else st.pulse.style.opacity = '0';
    }
    st.ancs.forEach((el, i) => {
      const ap = seg(lt, cueLocal(card, i, 0.10 + i * 0.20), 0.42);
      el.style.opacity = ap.toFixed(3);
      el.style.transform = `translateX(${((1 - ap) * -28).toFixed(1)}px)`;
    });
    if (st.q) {
      const qp2 = seg(lt, cueLocal(card, st.ancs.length, 0.65), 0.45);
      st.q.style.opacity = qp2.toFixed(3);
      st.q.style.transform = `translateY(${((1 - qp2) * 18).toFixed(1)}px)`;
    }
    if (st.credit) st.credit.style.opacity = seg(lt, 0.25, 0.55).toFixed(3);
  }

  // ---------- 8. dossier_sankey：资金/财权三层分流桑基图 ----------
  function mountSankey(root, card, P) {
    const d = card.data || {};
    const sources = Array.isArray(d.sources) && d.sources.length
      ? d.sources
      : [{ id: 'src', label: d.source_label || '广义财政盘子', value: d.source_val || '100%' }];
    const mids = Array.isArray(d.mids) && d.mids.length
      ? d.mids
      : [
          { id: 'm1', label: '中央统筹', value: '46%', ratio: 0.46 },
          { id: 'm2', label: '地方留存', value: '54%', ratio: 0.54, highlight: true },
        ];
    const targets = Array.isArray(d.targets) && d.targets.length
      ? d.targets
      : (Array.isArray(d.outs) && d.outs.length
        ? d.outs.map((o, i) => ({ id: 't' + i, label: o.label, value: o.value || o.pct || '', ratio: o.ratio || o.v || 1, highlight: o.highlight }))
        : [
            { id: 't1', label: '转移支付', value: '35%', ratio: 0.35 },
            { id: 't2', label: '公共刚性支出', value: '42%', ratio: 0.42, highlight: true },
            { id: 't3', label: '化债付息', value: '23%', ratio: 0.23, highlight: true },
          ]);

    const SVG_W = 952, SVG_H = 740;
    const colX = [36, 366, 696];
    const boxW = 220;

    function layoutCol(list, x) {
      const n = list.length;
      const gap = n >= 5 ? 16 : 28;
      const topPad = 40, botPad = 36;
      const avail = SVG_H - topPad - botPad - gap * Math.max(0, n - 1);
      const weights = list.map(it => Math.max(0.18, Number(it.ratio || it.w || 1)));
      const wSum = weights.reduce((a, b) => a + b, 0);
      const minH = n >= 5 ? Math.max(66, Math.floor(avail / n)) : 96;
      const maxH = n >= 5 ? Math.max(minH + 12, Math.floor(avail / Math.max(1, n - 1))) : 240;
      const rawHs = list.map((_, i) => Math.max(minH, Math.min(maxH, (weights[i] / wSum) * avail)));
      const totH = rawHs.reduce((a, b) => a + b, 0);
      const scaleH = totH > avail ? (avail / totH) : 1;
      let curY = topPad + Math.max(0, (avail - totH * scaleH) * 0.5);
      return list.map((it, i) => {
        const h = rawHs[i] * scaleH;
        const obj = Object.assign({}, it, { x, y: curY, w: boxW, h, cy: curY + h / 2, idx: i });
        curY += h + gap;
        return obj;
      });
    }

    const col0 = layoutCol(sources, colX[0]);
    const col1 = layoutCol(mids, colX[1]);
    const col2 = layoutCol(targets, colX[2]);
    const byId = {};
    col0.concat(col1, col2).forEach(n => { byId[n.id] = n; });

    // 生成默认或显式连线
    let links = Array.isArray(d.links) && d.links.length ? d.links : [];
    if (!links.length) {
      col0.forEach(s => col1.forEach(m => links.push({ from: s.id, to: m.id, w: m.ratio || 0.4, highlight: m.highlight, stage: 0 })));
      col1.forEach((m, mi) => col2.forEach((t, ti) => {
        if ((mi === 0 && ti <= 1) || (mi >= 1 && ti >= 1) || col1.length === 1) {
          links.push({ from: m.id, to: t.id, w: t.ratio || 0.35, highlight: t.highlight, stage: 1 });
        }
      }));
    }

    const linkObjs = links.map((lk, i) => {
      const A = byId[lk.from], B = byId[lk.to];
      if (!A || !B) return null;
      const x1 = A.x + A.w, y1 = A.cy;
      const x2 = B.x, y2 = B.cy;
      const cx = (x1 + x2) / 2;
      const dPath = `M${x1.toFixed(1)},${y1.toFixed(1)} C${cx.toFixed(1)},${y1.toFixed(1)} ${cx.toFixed(1)},${y2.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)}`;
      const sw = clamp(Number(lk.w || 0.35) * 34, 8, 28);
      const stage = lk.stage != null ? lk.stage : (col0.some(n => n.id === lk.from) ? 0 : 1);
      return { i, dPath, sw, highlight: Boolean(lk.highlight || B.highlight), stage };
    }).filter(Boolean);

    const renderNode = (n, tier) => {
      const borderCol = n.highlight ? P.accent : (tier === 0 ? P.accent2 : P.panelBorder);
      const lbl = String(n.label || '');
      const lblLen = [...lbl].reduce((a, ch) => a + (ch.charCodeAt(0) > 127 ? 1.0 : 0.58), 0);
      const lblFs = Math.max(17, Math.min(26, Math.floor(184 / Math.max(1, lblLen))));
      const valStr = String(n.value || '');
      const valLen = [...valStr].reduce((a, ch) => a + (ch.charCodeAt(0) > 127 ? 1.0 : 0.62), 0);
      const valFs = Math.max(18, Math.min(28, Math.floor(184 / Math.max(1, valLen))));
      const dy = n.h < 82 ? 12 : 18;
      return `
        <g class="ds-sk-node" data-tier="${tier}" data-i="${n.idx}" opacity="0">
          <rect x="${n.x}" y="${n.y.toFixed(1)}" width="${n.w}" height="${n.h.toFixed(1)}" rx="12" fill="${P.cardBgStrong}" stroke="${borderCol}" stroke-width="${n.highlight ? 3 : 2}"/>
          <rect x="${n.x}" y="${n.y.toFixed(1)}" width="8" height="${n.h.toFixed(1)}" rx="4" fill="${n.highlight ? P.accent : P.accent2}"/>
          <text x="${n.x + 20}" y="${(n.cy - dy * 0.45).toFixed(1)}" fill="${P.ink}" font-family="NSC,sans-serif" font-size="${lblFs}" font-weight="900">${esc(lbl)}</text>
          <text x="${n.x + 20}" y="${(n.cy + dy * 1.45).toFixed(1)}" fill="${n.highlight ? P.accent : (P.light ? P.accent2 : P.amber)}" font-family="SF Mono,Menlo,monospace" font-size="${valFs}" font-weight="900">${esc(valStr)}</text>
        </g>
      `;
    };

    root.innerHTML = `
      <div class="ds-sk-wrap" style="position:absolute;inset:0;">
        <div class="ds-sk-cam" style="position:absolute;inset:0;transform-origin:50% 48%;">
          <div style="position:absolute;left:64px;right:64px;top:154px;">
            <div class="ds-kicker"><i></i>${esc(d.kicker || 'FLOW & ALLOCATION SANKEY')}</div>
            <div class="ds-h2" style="font-size:48px;">${esc(d.title || '资金与财权三层分流')}</div>
          </div>

          <div style="position:absolute;left:64px;right:64px;top:314px;height:780px;background:${P.cardBg};border:1.5px solid ${P.panelBorder};border-radius:16px;padding:18px 10px;box-shadow:${P.shadow};">
            <svg viewBox="0 0 ${SVG_W} ${SVG_H}" style="width:100%;height:100%;overflow:visible;">
              <g>
                <text x="${colX[0] + boxW / 2}" y="22" text-anchor="middle" fill="${P.muted}" font-family="SF Mono,Menlo,monospace" font-size="19" font-weight="700">${esc((d.col_labels && d.col_labels[0]) || '01 · 源头')}</text>
                <text x="${colX[1] + boxW / 2}" y="22" text-anchor="middle" fill="${P.muted}" font-family="SF Mono,Menlo,monospace" font-size="19" font-weight="700">${esc((d.col_labels && d.col_labels[1]) || '02 · 枢纽分流')}</text>
                <text x="${colX[2] + boxW / 2}" y="22" text-anchor="middle" fill="${P.muted}" font-family="SF Mono,Menlo,monospace" font-size="19" font-weight="700">${esc((d.col_labels && d.col_labels[2]) || '03 · 终端去向')}</text>
              </g>
              ${linkObjs.map(lk => `
                <path class="ds-sk-bg" d="${lk.dPath}" fill="none" stroke="${rgba(lk.highlight ? P.accentRgb : P.accent2Rgb, P.light ? 0.14 : 0.16)}" stroke-width="${lk.sw.toFixed(1)}" stroke-linecap="round"/>
                <path class="ds-sk-flow" data-stage="${lk.stage}" d="${lk.dPath}" fill="none" stroke="${lk.highlight ? P.accent : P.accent2}" stroke-width="${(lk.sw * 0.55).toFixed(1)}" stroke-opacity="0.82" stroke-linecap="round" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="1"/>
                <circle class="ds-sk-dot" data-li="${lk.i}" data-stage="${lk.stage}" r="6" fill="${lk.highlight ? P.accent : P.amber}" opacity="0"/>
              `).join('')}
              ${col0.map(n => renderNode(n, 0)).join('')}
              ${col1.map(n => renderNode(n, 1)).join('')}
              ${col2.map(n => renderNode(n, 2)).join('')}
            </svg>
          </div>

          ${d.note ? `
            <div class="ds-sk-note" style="position:absolute;left:64px;right:64px;top:1130px;padding:24px 30px;background:${P.cardBgStrong};border:1.5px solid ${P.panelBorder};border-left:6px solid ${P.accent};border-radius:10px;font-size:31px;font-weight:800;color:${P.ink};line-height:1.35;opacity:0;">
              ${esc(d.note)}
            </div>
          ` : ''}
          ${d.source ? `<div class="ds-src" style="position:absolute;left:64px;right:64px;top:1342px;">● ${esc(d.source)}</div>` : ''}
        </div>
      </div>
    `;

    const flows = [...root.querySelectorAll('.ds-sk-flow')];
    const dots = [...root.querySelectorAll('.ds-sk-dot')];
    const flowLens = flows.map(el => (typeof el.getTotalLength === 'function' ? el.getTotalLength() : 200));

    return {
      cam: root.querySelector('.ds-sk-cam'),
      nodes: [...root.querySelectorAll('.ds-sk-node')],
      flows,
      flowLens,
      dots,
      note: root.querySelector('.ds-sk-note'),
    };
  }

  function updateSankey(st, card, lt, dur) {
    const p = clamp(lt / Math.max(1, dur));
    if (st.cam) st.cam.style.transform = `scale(${(1 + 0.03 * p).toFixed(5)})`;
    const c0 = Math.min(0.35, cueLocal(card, 0, 0.08));
    const c1 = cueLocal(card, 1, 0.36);
    const c2 = cueLocal(card, 2, 0.64);
    const tierCues = [0.02, c0, c1];

    st.nodes.forEach(nd => {
      const tier = Number(nd.dataset.tier || 0);
      const idx = Number(nd.dataset.i || 0);
      const op = seg(lt, tierCues[tier] + idx * 0.08, 0.38);
      nd.setAttribute('opacity', op.toFixed(3));
    });

    st.flows.forEach((fl, i) => {
      const stage = Number(fl.dataset.stage || 0);
      const tStart = stage === 0 ? c0 : c1;
      const fp = seg(lt, tStart, 0.85, inOutCubic);
      fl.setAttribute('stroke-dashoffset', (1 - fp).toFixed(4));
      const dot = st.dots[i];
      if (dot && fp > 0.25 && typeof fl.getPointAtLength === 'function') {
        const u = ((lt * 0.42 + i * 0.23) % 1);
        const pt = fl.getPointAtLength(u * st.flowLens[i]);
        dot.setAttribute('cx', pt.x.toFixed(1));
        dot.setAttribute('cy', pt.y.toFixed(1));
        dot.setAttribute('opacity', (Math.sin(u * Math.PI) * fp).toFixed(3));
      } else if (dot) {
        dot.setAttribute('opacity', '0');
      }
    });

    if (st.note) {
      const np = seg(lt, c2, 0.45);
      st.note.style.opacity = np.toFixed(3);
      st.note.style.transform = `translateY(${((1 - np) * 16).toFixed(1)}px)`;
    }
  }

  // ---------- 9. dossier_tilemap：中国 34 省方块财政/经济地图 ----------
  function mountTilemap(root, card, P) {
    const d = card.data || {};
    const vals = d.vals || { 广东: 9.2, 江苏: 8.6, 浙江: 8.1, 山东: 7.4, 四川: 6.5, 贵州: 9.6, 云南: 8.4, 河南: 6.1, 湖北: 6.8, 上海: 7.9, 北京: 7.5 };
    const vList = Object.values(vals).map(Number).filter(Number.isFinite);
    const mx = Number.isFinite(d.max) ? d.max : Math.max(1, ...vList);
    const hlGroups = Array.isArray(d.hl) && d.hl.length
      ? d.hl
      : (Array.isArray(d.highlights) && d.highlights.length
        ? [{ ids: d.highlights, label: d.hl_label || '重点预警省份' }]
        : [{ ids: ['贵州', '云南', '广东', '江苏'], label: d.hl_label || '重点监测区域' }]);
    const legend = Array.isArray(d.legend) && d.legend.length >= 2 ? d.legend : ['低', '高'];

    const cell = 94, gap = 7, SVG_W = 920, ox = (SVG_W - 9 * cell) / 2, SVG_H = 8 * cell + 80;
    const baseEmpty = P.light ? '#DFD6C3' : P.surface2;
    const baseLo = P.light ? '#D4C7AF' : mixHex(P.surface2, P.accent2, 0.25);

    const tilesHtml = Object.entries(CN_TILES).map(([prov, [c, r]], idx) => {
      const v = vals[prov];
      const has = v != null && Number.isFinite(Number(v));
      const ratio = has ? clamp(Number(v) / mx, 0, 1) : 0;
      const fill = has ? mixHex(baseLo, P.accent, ratio) : baseEmpty;
      const txtCol = has && ratio > 0.52 ? '#FFFFFF' : (has ? P.ink : P.muted);
      const x = ox + c * cell;
      const y = r * cell;
      const inHls = hlGroups.map((g, gi) => (g.ids || []).includes(prov) ? gi : -1).filter(gi => gi >= 0);
      return `
        <g class="ds-tm-tile" data-prov="${esc(prov)}" data-r="${r}" data-hl="${inHls.join(',')}" data-idx="${idx}">
          <rect class="ds-tm-box" x="${(x + gap / 2).toFixed(1)}" y="${(y + gap / 2).toFixed(1)}" width="${cell - gap}" height="${cell - gap}" rx="10" fill="${fill}" stroke="${has ? rgba(P.inkRgb, 0.16) : rgba(P.inkRgb, 0.08)}" stroke-width="1.5"/>
          <rect class="ds-tm-pulse" x="${(x + gap / 2 - 3).toFixed(1)}" y="${(y + gap / 2 - 3).toFixed(1)}" width="${cell - gap + 6}" height="${cell - gap + 6}" rx="12" fill="none" stroke="${P.light ? P.ink : P.amber}" stroke-width="3.5" opacity="0"/>
          <text x="${(x + cell / 2).toFixed(1)}" y="${(y + cell / 2 + (has ? -5 : 9)).toFixed(1)}" text-anchor="middle" fill="${txtCol}" font-family="NSC,sans-serif" font-size="25" font-weight="900">${esc(cnName(prov))}</text>
          ${has ? `<text x="${(x + cell / 2).toFixed(1)}" y="${(y + cell / 2 + 24).toFixed(1)}" text-anchor="middle" fill="${txtCol}" opacity="0.88" font-family="SF Mono,Menlo,monospace" font-size="19" font-weight="700">${esc(String(v))}</text>` : ''}
        </g>
      `;
    }).join('');

    root.innerHTML = `
      <div class="ds-tm-wrap" style="position:absolute;inset:0;">
        <div class="ds-tm-cam" style="position:absolute;inset:0;transform-origin:50% 48%;">
          <div style="position:absolute;left:64px;right:64px;top:154px;">
            <div class="ds-kicker"><i></i>${esc(d.kicker || 'REGIONAL MATRIX · 34 PROVINCES')}</div>
            <div class="ds-h2" style="font-size:48px;">${esc(d.title || '全国 34 省区域热力矩阵')}</div>
          </div>

          <div style="position:absolute;left:64px;right:64px;top:308px;height:860px;background:${P.cardBg};border:1.5px solid ${P.panelBorder};border-radius:16px;padding:18px 16px;box-shadow:${P.shadow};">
            <svg viewBox="0 0 ${SVG_W} ${SVG_H}" style="width:100%;height:100%;overflow:visible;">
              <defs>
                <linearGradient id="dsTmGrad">
                  <stop offset="0%" stop-color="${baseLo}"/>
                  <stop offset="100%" stop-color="${P.accent}"/>
                </linearGradient>
              </defs>
              ${tilesHtml}
              <g transform="translate(${ox}, ${8 * cell + 24})">
                <text x="0" y="18" fill="${P.muted}" font-family="NSC,sans-serif" font-size="22" font-weight="700">${esc(legend[0])}</text>
                <rect x="${Math.max(48, legend[0].length * 24 + 16)}" y="2" width="210" height="20" rx="10" fill="url(#dsTmGrad)"/>
                <text x="${Math.max(48, legend[0].length * 24 + 16) + 226}" y="18" fill="${P.muted}" font-family="NSC,sans-serif" font-size="22" font-weight="700">${esc(legend[1])}${d.unit ? `（${esc(d.unit)}）` : ''}</text>
              </g>
            </svg>
          </div>

          <div class="ds-tm-callout" style="position:absolute;left:64px;right:64px;top:1202px;display:flex;align-items:center;justify-content:space-between;padding:22px 28px;background:${P.cardBgStrong};border:1.5px solid ${P.panelBorder};border-left:6px solid ${P.accent};border-radius:10px;">
            <div class="ds-tm-clab" style="font-size:31px;font-weight:900;color:${P.ink};">${esc(hlGroups[0].label || '重点省份分布')}</div>
            <div style="font-family:var(--mono);font-size:21px;font-weight:700;color:${P.accent};">34 PROVINCES</div>
          </div>

          ${d.source ? `<div class="ds-src" style="position:absolute;left:64px;right:64px;top:1346px;">● ${esc(d.source)}</div>` : ''}
        </div>
      </div>
    `;

    return {
      cam: root.querySelector('.ds-tm-cam'),
      tiles: [...root.querySelectorAll('.ds-tm-tile')],
      clab: root.querySelector('.ds-tm-clab'),
      hlGroups,
    };
  }

  function updateTilemap(st, card, lt, dur) {
    const p = clamp(lt / Math.max(1, dur));
    if (st.cam) st.cam.style.transform = `scale(${(1 + 0.028 * p).toFixed(5)})`;

    // 确定当前高亮组
    let activeGroup = -1;
    for (let gi = 0; gi < st.hlGroups.length; gi++) {
      const cg = cueLocal(card, gi, 0.25 + gi * 0.30);
      if (lt >= cg) activeGroup = gi;
    }
    if (st.clab && activeGroup >= 0 && st.hlGroups[activeGroup] && st.hlGroups[activeGroup].label) {
      st.clab.textContent = st.hlGroups[activeGroup].label;
    }

    const pulseWave = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(lt * 5.2));
    st.tiles.forEach(tl => {
      const r = Number(tl.dataset.r || 0);
      const ap = seg(lt, 0.04 + r * 0.055, 0.35);
      const hls = tl.dataset.hl ? tl.dataset.hl.split(',').filter(Boolean).map(Number) : [];
      const isHot = activeGroup >= 0 && hls.includes(activeGroup);
      const dim = activeGroup >= 0 && !isHot ? 0.42 : 1.0;
      tl.setAttribute('opacity', (ap * dim).toFixed(3));
      const pr = tl.querySelector('.ds-tm-pulse');
      if (pr) pr.setAttribute('opacity', isHot ? pulseWave.toFixed(3) : '0');
    });
  }

  // ---------- 10. dossier_iceberg：显隐账本冰山剖面 ----------
  function mountIceberg(root, card, P) {
    const d = card.data || {};
    const above = Array.isArray(d.above) && d.above.length
      ? d.above.slice(0, 2)
      : [{ label: d.above_label || '显性表内债务', value: d.above_val || '40 万亿', pct: '表内可见' }];
    const below = Array.isArray(d.below) && d.below.length
      ? d.below.slice(0, 3)
      : [
          { label: '城投隐性兜底', value: '38 万亿', pct: '水下主力', highlight: true },
          { label: '应付工程款与拖欠', value: '12 万亿', pct: '供应链承压' },
          { label: '表外担保与融资租赁', value: '8 万亿', pct: '隐性杠杆' },
        ];

    const waterY = 290;
    const seaTop = P.light ? rgba(P.accent2Rgb, 0.14) : rgba(P.accent2Rgb, 0.16);
    const seaBot = P.light ? rgba(P.accent2Rgb, 0.30) : rgba(P.bgRgb, 0.85);
    const iceTopFill = P.light ? '#FFFFFF' : '#DDE8F7';
    const iceBotFill = P.light ? mixHex(P.accent2, '#FFFFFF', 0.55) : mixHex(P.accent2, P.bg, 0.42);
    const iceBotDark = P.light ? mixHex(P.accent2, '#1A1815', 0.20) : mixHex(P.accent2, P.bg, 0.62);

    root.innerHTML = `
      <div class="ds-ice-wrap" style="position:absolute;inset:0;">
        <div class="ds-ice-cam" style="position:absolute;inset:0;transform-origin:50% 48%;">
          <div style="position:absolute;left:64px;right:64px;top:154px;">
            <div class="ds-kicker"><i></i>${esc(d.kicker || 'EXPLICIT VS HIDDEN LEDGER')}</div>
            <div class="ds-h2" style="font-size:48px;">${esc(d.title || '显隐账本冰山剖面')}</div>
          </div>

          <div style="position:absolute;left:64px;right:64px;top:308px;height:950px;background:${P.cardBg};border:1.5px solid ${P.panelBorder};border-radius:16px;overflow:hidden;box-shadow:${P.shadow};">
            <svg viewBox="0 0 952 950" style="width:100%;height:100%;display:block;">
              <defs>
                <linearGradient id="dsSeaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="${seaTop}"/>
                  <stop offset="100%" stop-color="${seaBot}"/>
                </linearGradient>
              </defs>
              <!-- 深水区背景 -->
              <rect x="0" y="${waterY}" width="952" height="${950 - waterY}" fill="url(#dsSeaGrad)"/>
              <!-- 深度刻度 -->
              ${[440, 600, 760].map((yy, i) => `
                <line x1="24" y1="${yy}" x2="928" y2="${yy}" stroke="${rgba(P.inkRgb, 0.08)}" stroke-dasharray="6 8" stroke-width="1.5"/>
                <text x="34" y="${yy - 8}" fill="${P.muted}" font-family="SF Mono,Menlo,monospace" font-size="18">DEPTH -0${i + 1}</text>
              `).join('')}

              <!-- 冰山本体 -->
              <g class="ds-ice-body">
                <!-- 水上尖顶 -->
                <polygon points="270,84 366,290 176,290" fill="${iceTopFill}" stroke="${rgba(P.inkRgb, 0.25)}" stroke-width="1.5"/>
                <polygon points="270,84 366,290 278,290" fill="${P.light ? '#EAE3D5' : '#B9CCE4'}" opacity="0.65"/>
                <!-- 水下庞大基座 -->
                <polygon points="176,290 366,290 420,490 356,730 264,875 148,710 112,480" fill="${iceBotFill}" stroke="${rgba(P.accent2Rgb, 0.55)}" stroke-width="2"/>
                <polygon points="278,290 366,290 420,490 356,730 264,875 268,540" fill="${iceBotDark}" opacity="0.62"/>
              </g>

              <!-- 动态水面波浪线 -->
              <path class="ds-ice-wave" d="" fill="none" stroke="${P.accent2}" stroke-width="4.5" stroke-linecap="round"/>
              <text x="920" y="${waterY - 14}" text-anchor="end" fill="${P.accent2}" font-family="SF Mono,Menlo,monospace" font-size="20" font-weight="800">${esc(d.waterline_label || 'WATERLINE · 表内 / 表外分界')}</text>

              <!-- 水下微泡（持续漂浮保证活度） -->
              ${[0,1,2,3,4,5].map(i => `<circle class="ds-ice-bub" data-i="${i}" cx="${150 + i * 52}" cy="${500 + (i % 3) * 110}" r="${4 + (i % 3) * 2}" fill="${rgba(P.accent2Rgb, 0.45)}"/>`).join('')}

              <!-- 水上显性条目（右侧） -->
              ${above.map((it, i) => {
                const yy = 110 + i * 96;
                return `
                  <g class="ds-ice-ab" data-i="${i}" opacity="0">
                    <line x1="330" y1="${yy + 24}" x2="454" y2="${yy + 24}" stroke="${P.accent2}" stroke-width="2.5" stroke-dasharray="5 5"/>
                    <rect x="454" y="${yy - 16}" width="466" height="82" rx="10" fill="${P.cardBgStrong}" stroke="${P.accent2}" stroke-width="2"/>
                    <text x="476" y="${yy + 20}" fill="${P.ink}" font-family="NSC,sans-serif" font-size="26" font-weight="900">${esc(it.label || '')}</text>
                    <text x="476" y="${yy + 52}" fill="${P.muted}" font-family="SF Mono,Menlo,monospace" font-size="20" font-weight="700">${esc(it.pct || it.sub || '')}</text>
                    <text x="900" y="${yy + 36}" text-anchor="end" fill="${P.accent2}" font-family="NSC,sans-serif" font-size="34" font-weight="900">${esc(it.value || '')}</text>
                  </g>
                `;
              }).join('')}

              <!-- 水下隐性条目（右侧逐条浮现） -->
              ${below.map((it, i) => {
                const yy = 370 + i * 172;
                const col = it.highlight ? P.accent : (P.light ? P.accent2 : P.amber);
                return `
                  <g class="ds-ice-bl" data-i="${i}" opacity="0">
                    <line x1="378" y1="${yy + 46}" x2="454" y2="${yy + 46}" stroke="${col}" stroke-width="3"/>
                    <circle cx="378" cy="${yy + 46}" r="6" fill="${col}"/>
                    <rect x="454" y="${yy}" width="466" height="128" rx="12" fill="${P.cardBgStrong}" stroke="${col}" stroke-width="${it.highlight ? 3 : 2}"/>
                    <text x="478" y="${yy + 44}" fill="${P.ink}" font-family="NSC,sans-serif" font-size="29" font-weight="900">${esc(it.label || '')}</text>
                    <text x="478" y="${yy + 86}" fill="${col}" font-family="NSC,sans-serif" font-size="38" font-weight="900">${esc(it.value || '')}</text>
                    ${it.pct || it.sub ? `<text x="900" y="${yy + 86}" text-anchor="end" fill="${P.muted}" font-family="SF Mono,Menlo,monospace" font-size="21" font-weight="700">${esc(it.pct || it.sub || '')}</text>` : ''}
                  </g>
                `;
              }).join('')}
            </svg>
          </div>

          ${d.source ? `<div class="ds-src" style="position:absolute;left:64px;right:64px;top:1342px;">● ${esc(d.source)}</div>` : ''}
        </div>
      </div>
    `;

    return {
      cam: root.querySelector('.ds-ice-cam'),
      body: root.querySelector('.ds-ice-body'),
      wave: root.querySelector('.ds-ice-wave'),
      bubs: [...root.querySelectorAll('.ds-ice-bub')],
      aboves: [...root.querySelectorAll('.ds-ice-ab')],
      belows: [...root.querySelectorAll('.ds-ice-bl')],
      waterY,
    };
  }

  function updateIceberg(st, card, lt, dur) {
    const p = clamp(lt / Math.max(1, dur));
    if (st.cam) st.cam.style.transform = `scale(${(1 + 0.028 * p).toFixed(5)})`;
    // 冰山轻柔上下浮沉
    if (st.body) {
      const bob = Math.sin(lt * 1.4) * 6;
      st.body.setAttribute('transform', `translate(0,${bob.toFixed(2)})`);
    }
    // 动态水面波浪
    if (st.wave) {
      let dStr = `M 0 ${st.waterY}`;
      for (let x = 0; x <= 952; x += 28) {
        const y = st.waterY + Math.sin(x * 0.022 + lt * 2.8) * 7 + Math.cos(x * 0.011 - lt * 1.6) * 4;
        dStr += ` L ${x} ${y.toFixed(1)}`;
      }
      st.wave.setAttribute('d', dStr);
    }
    // 水下微泡上升
    st.bubs.forEach((b, i) => {
      const baseY = 860 - ((lt * (38 + i * 9) + i * 95) % 520);
      const bx = 135 + i * 48 + Math.sin(lt * 2 + i) * 12;
      b.setAttribute('cx', bx.toFixed(1));
      b.setAttribute('cy', baseY.toFixed(1));
    });

    st.aboves.forEach((el, i) => {
      const ap = seg(lt, 0.08 + i * 0.22, 0.40);
      el.setAttribute('opacity', ap.toFixed(3));
      el.setAttribute('transform', `translate(${((1 - ap) * 24).toFixed(1)},0)`);
    });
    st.belows.forEach((el, i) => {
      const cb = cueLocal(card, i, 0.14 + i * 0.20);
      const bp = seg(lt, cb, 0.45);
      el.setAttribute('opacity', bp.toFixed(3));
      el.setAttribute('transform', `translate(0,${((1 - bp) * 26).toFixed(1)})`);
    });
  }

  // ---------- 11. dossier_actors：多方博弈棋盘矩阵 ----------
  function mountActors(root, card, P) {
    const d = card.data || {};
    const actors = Array.isArray(d.actors) && d.actors.length
      ? d.actors.slice(0, 4)
      : [
          { id: 'a1', name: '中央财政', role: '统筹与化债', stance: '控风险·守底线', chip: '10万亿置换额度' },
          { id: 'a2', name: '地方政府', role: '基建与保运转', stance: '保现金流', chip: '85%刚性支出', highlight: true },
          { id: 'a3', name: '城投平台', role: '融资承压层', stance: '借新还旧', chip: '38万亿存量债', highlight: true },
          { id: 'a4', name: '民营企业', role: '终端收款方', stance: '严控应收账款', chip: '优先现金回款' },
        ];

    const pos4 = [
      { x: 24, y: 30, w: 380, h: 266 },
      { x: 548, y: 30, w: 380, h: 266 },
      { x: 24, y: 474, w: 380, h: 266 },
      { x: 548, y: 474, w: 380, h: 266 },
    ];
    const pos3 = [
      { x: 286, y: 30, w: 380, h: 266 },
      { x: 24, y: 474, w: 380, h: 266 },
      { x: 548, y: 474, w: 380, h: 266 },
    ];
    const pos2 = [
      { x: 24, y: 248, w: 380, h: 280 },
      { x: 548, y: 248, w: 380, h: 280 },
    ];
    const layout = actors.length === 2 ? pos2 : (actors.length === 3 ? pos3 : pos4);
    const placed = actors.map((ac, i) => Object.assign({}, ac, layout[i], {
      cx: layout[i].x + layout[i].w / 2,
      cy: layout[i].y + layout[i].h / 2,
      idx: i,
    }));
    const byId = {};
    placed.forEach(a => { byId[a.id || ('a' + (a.idx + 1))] = a; });

    let links = Array.isArray(d.links) && d.links.length ? d.links : [];
    if (!links.length && placed.length >= 2) {
      for (let i = 0; i < placed.length; i++) {
        const j = (i + 1) % placed.length;
        links.push({ from: placed[i].id || ('a' + (i + 1)), to: placed[j].id || ('a' + (j + 1)), label: i % 2 === 0 ? '博弈传导' : '压力外溢', highlight: i % 2 === 1 });
      }
    }

    const linkObjs = links.map((lk, i) => {
      const A = byId[lk.from], B = byId[lk.to];
      if (!A || !B) return null;
      const isDiag = Math.abs(A.cx - B.cx) > 100 && Math.abs(A.cy - B.cy) > 100;
      let mx = (A.cx + B.cx) / 2;
      let my = (A.cy + B.cy) / 2;
      let lx = mx, ly = my;
      if (isDiag) {
        const dir = A.cx < B.cx ? 1 : -1;
        mx += dir * 92;
        my += dir * -38;
        lx = 476 + dir * 108;
        ly = 385 + dir * -30;
      }
      const dPath = `M${A.cx.toFixed(1)},${A.cy.toFixed(1)} Q${mx.toFixed(1)},${my.toFixed(1)} ${B.cx.toFixed(1)},${B.cy.toFixed(1)}`;
      return { i, dPath, lx, ly, label: lk.label || '', highlight: Boolean(lk.highlight) };
    }).filter(Boolean);

    root.innerHTML = `
      <div class="ds-ac-wrap" style="position:absolute;inset:0;">
        <div class="ds-ac-cam" style="position:absolute;inset:0;transform-origin:50% 48%;">
          <div style="position:absolute;left:64px;right:64px;top:154px;">
            <div class="ds-kicker"><i></i>${esc(d.kicker || 'MULTI-ACTOR GAME MATRIX')}</div>
            <div class="ds-h2" style="font-size:48px;">${esc(d.title || '多方博弈棋盘矩阵')}</div>
          </div>

          <div style="position:absolute;left:64px;right:64px;top:308px;height:820px;background:${P.cardBg};border:1.5px solid ${P.panelBorder};border-radius:16px;padding:14px;box-shadow:${P.shadow};">
            <svg viewBox="0 0 952 780" style="width:100%;height:100%;overflow:visible;">
              <!-- 中央博弈连线与动态流向光点 -->
              ${linkObjs.map(lk => `
                <path class="ds-ac-link" data-i="${lk.i}" d="${lk.dPath}" fill="none" stroke="${lk.highlight ? P.accent : P.accent2}" stroke-width="4" stroke-dasharray="10 8" opacity="0"/>
                <circle class="ds-ac-dot" data-i="${lk.i}" r="7" fill="${lk.highlight ? P.accent : P.amber}" opacity="0"/>
              `).join('')}

              <!-- 角色棋盘卡片 -->
              ${placed.map((ac, i) => {
                const effW = s => [...String(s || '')].reduce((a, ch) => a + (ch.charCodeAt(0) > 127 ? 1.0 : 0.58), 0);
                const nameFs = Math.max(26, Math.min(40, Math.floor((ac.w - 48) / Math.max(1, effW(ac.name)))));
                const stanceTxt = '立场：' + (ac.stance || '');
                const stanceFs = Math.max(19, Math.min(25, Math.floor((ac.w - 48) / Math.max(1, effW(stanceTxt)))));
                const chipTxt = ac.chip || '核心筹码';
                const chipFs = Math.max(18, Math.min(24, Math.floor((ac.w - 76) / Math.max(1, effW(chipTxt)))));
                const baseStroke = ac.highlight ? P.accent : P.panelBorder;
                const baseSw = ac.highlight ? '3' : '2';
                return `
                <g class="ds-ac-card" data-i="${i}" opacity="0">
                  <rect class="ds-ac-box" data-base-stroke="${baseStroke}" data-base-sw="${baseSw}" x="${ac.x}" y="${ac.y}" width="${ac.w}" height="${ac.h}" rx="14" fill="${P.cardBgStrong}" stroke="${baseStroke}" stroke-width="${baseSw}"/>
                  <rect x="${ac.x}" y="${ac.y}" width="${ac.w}" height="8" rx="4" fill="${ac.highlight ? P.accent : P.accent2}"/>
                  <text x="${ac.x + 24}" y="${ac.y + 54}" fill="${ac.highlight ? P.accent : P.accent2}" font-family="SF Mono,Menlo,monospace" font-size="19" font-weight="800">ACTOR 0${i + 1} · ${esc(ac.role || '')}</text>
                  <text x="${ac.x + 24}" y="${ac.y + 114}" fill="${P.ink}" font-family="NSC,sans-serif" font-size="${nameFs}" font-weight="900">${esc(ac.name || '')}</text>
                  <text x="${ac.x + 24}" y="${ac.y + 168}" fill="${P.ink2}" font-family="NSC,sans-serif" font-size="${stanceFs}" font-weight="700">${esc(stanceTxt)}</text>
                  <rect x="${ac.x + 22}" y="${ac.y + 196}" width="${ac.w - 44}" height="52" rx="8" fill="${rgba(ac.highlight ? P.accentRgb : P.accent2Rgb, P.light ? 0.12 : 0.18)}" stroke="${rgba(ac.highlight ? P.accentRgb : P.accent2Rgb, 0.45)}" stroke-width="1.5"/>
                  <text x="${ac.x + 38}" y="${ac.y + 230}" fill="${ac.highlight ? P.accent : (P.light ? P.accent2 : P.amber)}" font-family="NSC,sans-serif" font-size="${chipFs}" font-weight="900">${esc(chipTxt)}</text>
                </g>
              `;
              }).join('')}

              <!-- 连线关系胶囊（置顶渲染，避免被相邻角色卡片裁切） -->
              ${linkObjs.map(lk => {
                if (!lk.label) return '';
                const lw = [...lk.label].reduce((a, ch) => a + (ch.charCodeAt(0) > 127 ? 1.0 : 0.58), 0);
                const pillW = Math.max(102, Math.min(168, Math.round(lw * 20 + 34)));
                return `
                  <g class="ds-ac-ltag" data-i="${lk.i}" opacity="0">
                    <rect x="${(lk.lx - pillW / 2).toFixed(1)}" y="${(lk.ly - 17).toFixed(1)}" width="${pillW}" height="34" rx="17" fill="${P.cardBgStrong}" stroke="${lk.highlight ? P.accent : P.accent2}" stroke-width="1.8"/>
                    <text x="${lk.lx.toFixed(1)}" y="${(lk.ly + 6).toFixed(1)}" text-anchor="middle" fill="${P.ink}" font-family="NSC,sans-serif" font-size="18" font-weight="800">${esc(lk.label)}</text>
                  </g>
                `;
              }).join('')}
            </svg>
          </div>

          ${d.verdict ? `
            <div class="ds-ac-verdict" style="position:absolute;left:64px;right:64px;top:1164px;padding:22px 28px;background:${P.cardBgStrong};border:1.5px solid ${P.panelBorder};border-left:6px solid ${P.accent};border-radius:10px;font-size:30px;font-weight:900;color:${P.ink};line-height:1.35;opacity:0;">
              ${esc(d.verdict)}
            </div>
          ` : ''}
          ${d.source ? `<div class="ds-src" style="position:absolute;left:64px;right:64px;top:1346px;">● ${esc(d.source)}</div>` : ''}
        </div>
      </div>
    `;

    const linkEls = [...root.querySelectorAll('.ds-ac-link')];
    const linkLens = linkEls.map(el => (typeof el.getTotalLength === 'function' ? el.getTotalLength() : 200));

    return {
      P,
      cam: root.querySelector('.ds-ac-cam'),
      cards: [...root.querySelectorAll('.ds-ac-card')],
      boxes: [...root.querySelectorAll('.ds-ac-box')],
      links: linkEls,
      linkLens,
      dots: [...root.querySelectorAll('.ds-ac-dot')],
      ltags: [...root.querySelectorAll('.ds-ac-ltag')],
      verdict: root.querySelector('.ds-ac-verdict'),
    };
  }

  function updateActors(st, card, lt, dur) {
    const P = st.P;
    const p = clamp(lt / Math.max(1, dur));
    if (st.cam) {
      const driftY = Math.sin(lt * 0.65) * 4.5;
      st.cam.style.transform = `scale(${(1 + 0.048 * p).toFixed(5)}) translateY(${driftY.toFixed(2)}px)`;
    }

    let activeActor = 0;
    st.cards.forEach((el, i) => {
      const ca = i === 0 ? 0.04 : cueLocal(card, i - 1, i * 0.20);
      if (lt >= ca) activeActor = i;
      const ap = seg(lt, ca, 0.42);
      el.setAttribute('opacity', ap.toFixed(3));
      el.setAttribute('transform', `translate(0,${((1 - ap) * 20).toFixed(1)})`);
    });
    st.boxes.forEach((bx, i) => {
      const isAct = i === activeActor;
      const baseStroke = bx.dataset.baseStroke || P.panelBorder;
      const baseSw = bx.dataset.baseSw || '2';
      const pulseSw = (3.6 + 1.2 * Math.sin(lt * 3.2)).toFixed(2);
      bx.setAttribute('stroke-width', isAct ? pulseSw : baseSw);
      bx.setAttribute('stroke', isAct ? P.accent : baseStroke);
    });

    st.links.forEach((lk, i) => {
      const rawCl = cueLocal(card, Math.min(i, 2), 0.18 + i * 0.15);
      const cl = i === 0 ? Math.min(rawCl, 1.2) : rawCl;
      const lp = seg(lt, cl, 0.45);
      lk.setAttribute('opacity', (lp * 0.85).toFixed(3));
      lk.setAttribute('stroke-dashoffset', (-lt * 48).toFixed(1));
      const dot = st.dots[i];
      if (dot && lp > 0.2 && typeof lk.getPointAtLength === 'function') {
        const u = ((lt * 0.52 + i * 0.27) % 1);
        const pt = lk.getPointAtLength(u * st.linkLens[i]);
        dot.setAttribute('cx', pt.x.toFixed(1));
        dot.setAttribute('cy', pt.y.toFixed(1));
        dot.setAttribute('opacity', (Math.sin(u * Math.PI) * lp).toFixed(3));
      } else if (dot) dot.setAttribute('opacity', '0');
    });

    st.ltags.forEach((tg, i) => {
      tg.setAttribute('opacity', seg(lt, 0.35 + i * 0.16, 0.38).toFixed(3));
    });
    if (st.verdict) {
      const vp = seg(lt, cueLocal(card, 3, 0.55), 0.45);
      st.verdict.style.opacity = vp.toFixed(3);
      st.verdict.style.transform = `translateY(${((1 - vp) * 16).toFixed(1)}px)`;
    }
  }

  // ---------- 12. dossier_nyt_chart：NYT 编辑部动态数据图（line / bar / band + 联动计数器 + 错峰引线批注） ----------
  function mountNytChart(root, card, P) {
    const d = card.data || {};
    const mode = String(d.mode || 'line').toLowerCase();
    const series = Array.isArray(d.series) && d.series.length ? d.series.map(Number) : [4.2, 5.1, 6.8, 8.9, 10.7, 12.6];
    const seriesB = Array.isArray(d.series_b) && d.series_b.length ? d.series_b.map(Number) : null;
    const bandHi = Array.isArray(d.band_high) && d.band_high.length === series.length ? d.band_high.map(Number) : null;
    const bandLo = Array.isArray(d.band_low) && d.band_low.length === series.length ? d.band_low.map(Number) : null;
    const xLabels = Array.isArray(d.x_labels) && d.x_labels.length ? d.x_labels : series.map((_, i) => `T${i + 1}`);
    const n = series.length;
    const hiIdx = Number.isFinite(d.highlight_idx) ? clamp(Number(d.highlight_idx), 0, n - 1) : (n - 1);
    const anns = Array.isArray(d.annotations) ? d.annotations.slice(0, 3) : [];
    const counter = d.counter || null;

    const allVals = series.slice();
    if (seriesB) allVals.push(...seriesB);
    if (bandHi) allVals.push(...bandHi);
    if (bandLo) allVals.push(...bandLo);
    const rawMin = Math.min(...allVals);
    const rawMax = Math.max(...allVals);
    const rawSpan = Math.max(1e-6, rawMax - rawMin);
    const vmin = mode === 'bar'
      ? Math.min(0, rawMin < 0 ? rawMin - rawSpan * 0.12 : 0)
      : (rawMin >= 0 && rawMin < rawMax * 0.25 ? 0 : rawMin - rawSpan * 0.14);
    const vmax = rawMax + rawSpan * 0.18;
    const vspan = Math.max(1e-6, vmax - vmin);

    const X0 = 86, X1 = 892, Y0 = 42, Y1 = 532;
    const xOf = i => (mode === 'bar'
      ? X0 + ((i + 0.5) / Math.max(1, n)) * (X1 - X0)
      : X0 + (i / Math.max(1, n - 1)) * (X1 - X0));
    const yOf = v => Y0 + (1 - (v - vmin) / vspan) * (Y1 - Y0);

    const yTicks = [0, 0.25, 0.5, 0.75, 1].map(f => vmin + f * vspan);
    const tDec = vspan < 8 ? 1 : 0;
    const stepX = n > 7 ? Math.ceil(n / 6) : 1;

    const ptsPrimary = series.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ');
    const areaPrimary = `${ptsPrimary} ${xOf(n - 1).toFixed(1)},${Y1} ${xOf(0).toFixed(1)},${Y1}`;
    const ptsSecondary = seriesB
      ? seriesB.slice(0, n).map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ')
      : '';
    const bandPoly = (mode === 'band' && bandHi && bandLo)
      ? bandHi.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ')
        + ' ' + bandLo.slice().reverse().map((v, ri) => `${xOf(n - 1 - ri).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ')
      : '';
    const bandHiLine = (mode === 'band' && bandHi) ? bandHi.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ') : '';
    const bandLoLine = (mode === 'band' && bandLo) ? bandLo.map((v, i) => `${xOf(i).toFixed(1)},${yOf(v).toFixed(1)}`).join(' ') : '';

    const gridStroke = P.light ? 'rgba(26,24,21,0.12)' : rgba(P.inkRgb, 0.12);
    const axisStroke = P.light ? 'rgba(26,24,21,0.48)' : rgba(P.inkRgb, 0.38);
    const barMuted = P.light ? 'rgba(26,24,21,0.22)' : rgba(P.inkRgb, 0.22);
    const annBg = P.light ? 'rgba(250,247,240,0.96)' : rgba(P.bgRgb, 0.92);
    const cardStyle = P.light
      ? `background:${P.cardBg};border-top:3px solid ${P.ink};border-bottom:1.5px solid ${P.panelBorder};border-left:none;border-right:none;border-radius:0;`
      : `background:${P.cardBg};border:1.5px solid ${P.panelBorder};border-top:3px solid ${P.accent};border-radius:14px;box-shadow:${P.shadow};`;

    const slotW = (X1 - X0) / Math.max(1, n);
    const barW = Math.min(82, slotW * 0.56);
    const baseY = yOf(Math.max(vmin, 0));

    const barsSvg = mode === 'bar' ? series.map((v, i) => {
      const cx = xOf(i);
      const vy = yOf(v);
      const bh = Math.max(4, Math.abs(baseY - vy));
      const by = v >= 0 ? baseY - bh : baseY;
      const isHi = i === hiIdx;
      const lbl = `${Number(v).toFixed(tDec)}${d.val_suffix || ''}`;
      return `
        <g class="ds-nyt-bar" data-i="${i}" style="transform-origin:${cx.toFixed(1)}px ${baseY.toFixed(1)}px;transform:scaleY(0);">
          <rect x="${(cx - barW / 2).toFixed(1)}" y="${by.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="4" fill="${isHi ? P.accent : barMuted}"/>
          <text x="${cx.toFixed(1)}" y="${(v >= 0 ? by - 12 : by + bh + 24).toFixed(1)}" text-anchor="middle" fill="${isHi ? P.accent : P.ink}" font-family="SF Mono,Menlo,monospace" font-size="${isHi ? 25 : 21}" font-weight="${isHi ? 900 : 700}">${esc(lbl)}</text>
        </g>
      `;
    }).join('') : '';

    const placedAnns = [];
    const annsOverlap = (a, b) => !(a.x2 + 12 < b.x1 || a.x1 - 12 > b.x2 || a.y2 + 10 < b.y1 || a.y1 - 10 > b.y2);
    const annsSvg = anns.map((an, ai) => {
      const idx = clamp(Number(an.idx != null ? an.idx : hiIdx), 0, n - 1);
      const ax = xOf(idx), ay = yOf(series[idx]);
      const prefDown = ay < Y0 + (Y1 - Y0) * 0.40;
      const prefLeft = ax > X0 + (X1 - X0) * 0.54;
      const isHot = Boolean(an.hot || idx === hiIdx);
      const col = isHot ? P.accent : P.ink;
      const tagStr = String(an.tag || '');
      const noteStr = String(an.note || '');
      const bw = Math.min(280, Math.max(tagStr.length * 14, noteStr.length * 22, 140) + 32);
      const bh = noteStr ? 66 : 40;
      const makePos = (down, left, extraY = 0) => {
        const sy = down
          ? Math.min(Y1 - bh / 2 - 12, ay + 62 + extraY)
          : Math.max(Y0 + bh / 2 + 12, ay - 62 - extraY);
        const bx = clamp(left ? (ax - 18 - bw) : (ax + 18), X0 + 4, X1 - bw - 4);
        const by = clamp(sy - bh / 2, Y0 + 6, Y1 - bh - 6);
        return { sy, bx, by, x1: bx, y1: by, x2: bx + bw, y2: by + bh, down, left };
      };
      const cands = [
        makePos(prefDown, prefLeft, 0),
        makePos(!prefDown, prefLeft, 0),
        makePos(prefDown, !prefLeft, 0),
        makePos(!prefDown, !prefLeft, 0),
        makePos(prefDown, prefLeft, bh + 18),
        makePos(!prefDown, prefLeft, bh + 18),
      ];
      const chosen = cands.find(c => !placedAnns.some(b => annsOverlap(c, b))) || cands[0];
      placedAnns.push(chosen);
      const { sy: stemY, bx, by, down: goDown, left: goLeft } = chosen;
      return `
        <g class="ds-nyt-ann" data-i="${ai}" opacity="0">
          <path d="M${ax.toFixed(1)} ${(ay + (goDown ? 8 : -8)).toFixed(1)} V${stemY.toFixed(1)} H${(goLeft ? (bx + bw) : bx).toFixed(1)}" fill="none" stroke="${col}" stroke-width="1.8" opacity="0.82"/>
          <rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh}" rx="6" fill="${annBg}" stroke="${isHot ? P.accent : P.panelBorder}" stroke-width="1.6"/>
          ${tagStr ? `<text x="${(bx + 14).toFixed(1)}" y="${(noteStr ? by + 25 : by + 27).toFixed(1)}" fill="${col}" font-family="SF Mono,Menlo,monospace" font-size="20" font-weight="800">${esc(tagStr)}</text>` : ''}
          ${noteStr ? `<text x="${(bx + 14).toFixed(1)}" y="${(by + 53).toFixed(1)}" fill="${P.ink2}" font-family="NSC,sans-serif" font-size="21" font-weight="700">${esc(noteStr)}</text>` : ''}
        </g>
      `;
    }).join('');

    const clipId = `dsNytClip_${String(card.id || '0').replace(/[^a-zA-Z0-9_]/g, '')}`;
    const gradId = `dsNytGrad_${String(card.id || '0').replace(/[^a-zA-Z0-9_]/g, '')}`;
    const cInit = counter ? formatNum(counter.from != null ? counter.from : 0, counter.decimals, counter.prefix, counter.suffix, counter.group) : '';

    root.innerHTML = `
      <div class="ds-nyt-wrap" style="position:absolute;inset:0;">
        <div class="ds-nyt-cam" style="position:absolute;inset:0;transform-origin:50% 46%;">
          <div style="position:absolute;left:64px;right:64px;top:154px;">
            <div class="ds-kicker" style="color:${P.light ? P.accent : P.amber};"><i></i>${esc(d.kicker || 'NYT EDITORIAL DATA · LIVE CHART')}</div>
            <div class="ds-h2" style="font-size:48px;">${esc(d.title || '核心数据趋势')}</div>
            ${d.subtitle ? `<div style="margin-top:10px;font-size:27px;font-weight:700;color:${P.ink2};line-height:1.3;">${esc(d.subtitle)}</div>` : ''}
          </div>

          <div style="position:absolute;left:64px;right:64px;top:${d.subtitle ? 344 : 316}px;height:${d.takeaway ? 820 : 890}px;padding:26px 24px 20px;${cardStyle}">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding-bottom:16px;border-bottom:1px solid ${P.panelBorder};">
              <div style="display:flex;flex-direction:column;gap:8px;">
                <div style="display:flex;align-items:center;gap:22px;flex-wrap:wrap;font-size:23px;font-weight:800;">
                  ${d.series_label ? `<span style="color:${P.ink};display:inline-flex;align-items:center;gap:10px;"><i style="width:24px;height:5px;background:${P.accent};display:inline-block;"></i>${esc(d.series_label)}</span>` : ''}
                  ${seriesB && d.series_b_label ? `<span style="color:${P.muted};display:inline-flex;align-items:center;gap:10px;"><i style="width:24px;height:0;border-top:3px dashed ${P.accent2};display:inline-block;"></i>${esc(d.series_b_label)}</span>` : ''}
                </div>
                ${d.unit ? `<div style="font-family:var(--mono);font-size:19px;font-weight:700;color:${P.muted};">${esc(d.unit)}</div>` : ''}
              </div>
              ${counter ? `
                <div style="text-align:right;flex:none;">
                  <div class="ds-nyt-cnt" style="font-family:var(--sans);font-size:66px;font-weight:900;line-height:0.98;letter-spacing:-0.03em;font-variant-numeric:tabular-nums;color:${P.accent};">${esc(cInit)}</div>
                  ${counter.label ? `<div style="margin-top:6px;font-family:var(--mono);font-size:19px;font-weight:700;color:${P.muted};">${esc(counter.label)}</div>` : ''}
                </div>
              ` : ''}
            </div>

            <div style="width:100%;height:calc(100% - 108px);margin-top:12px;">
              <svg viewBox="0 0 920 600" style="width:100%;height:100%;overflow:visible;">
                <defs>
                  <clipPath id="${clipId}">
                    <rect class="ds-nyt-clip" x="${X0 - 10}" y="${Y0 - 24}" width="0" height="${Y1 - Y0 + 48}"/>
                  </clipPath>
                  <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="${rgba(P.accentRgb, P.light ? 0.18 : 0.22)}"/>
                    <stop offset="100%" stop-color="${rgba(P.accentRgb, 0)}"/>
                  </linearGradient>
                </defs>

                <!-- NYT 水平细线与 Y 轴刻度 -->
                <g>
                  ${yTicks.map((tv, ki) => `
                    <line x1="${X0}" x2="${X1}" y1="${yOf(tv).toFixed(1)}" y2="${yOf(tv).toFixed(1)}" stroke="${ki === 0 ? axisStroke : gridStroke}" stroke-width="${ki === 0 ? 2 : 1.2}"/>
                    <text x="${X0 - 14}" y="${(yOf(tv) + 6).toFixed(1)}" text-anchor="end" fill="${P.muted}" font-family="SF Mono,Menlo,monospace" font-size="20" font-weight="700">${tv.toFixed(tDec)}</text>
                  `).join('')}
                  ${vmin < 0 && vmax > 0 ? `<line x1="${X0}" x2="${X1}" y1="${yOf(0).toFixed(1)}" y2="${yOf(0).toFixed(1)}" stroke="${axisStroke}" stroke-width="1.8" stroke-dasharray="5 5"/>` : ''}
                  ${xLabels.map((xl, i) => {
                    if (i >= n) return '';
                    if (i !== 0 && i !== n - 1 && i !== hiIdx && i % stepX !== 0) return '';
                    return `<text x="${xOf(i).toFixed(1)}" y="${Y1 + 38}" text-anchor="middle" fill="${i === hiIdx ? P.ink : P.muted}" font-family="SF Mono,Menlo,monospace" font-size="${i === hiIdx ? 22 : 20}" font-weight="${i === hiIdx ? 800 : 700}">${esc(xl)}</text>`;
                  }).join('')}
                </g>

                ${mode === 'bar' ? barsSvg : `
                  <g clip-path="url(#${clipId})">
                    ${mode === 'band' && bandPoly ? `
                      <polygon points="${bandPoly}" fill="${rgba(P.accent2Rgb, P.light ? 0.16 : 0.20)}"/>
                      <polyline points="${bandHiLine}" fill="none" stroke="${P.accent2}" stroke-width="1.8" stroke-dasharray="6 5" opacity="0.65"/>
                      <polyline points="${bandLoLine}" fill="none" stroke="${P.accent2}" stroke-width="1.8" stroke-dasharray="6 5" opacity="0.65"/>
                    ` : `
                      <polygon points="${areaPrimary}" fill="url(#${gradId})"/>
                    `}
                    ${ptsSecondary ? `<polyline points="${ptsSecondary}" fill="none" stroke="${P.accent2}" stroke-width="3.2" stroke-dasharray="8 6" stroke-linejoin="round"/>` : ''}
                    <polyline points="${ptsPrimary}" fill="none" stroke="${P.accent}" stroke-width="5.8" stroke-linecap="round" stroke-linejoin="round"/>
                    ${series.map((v, i) => `
                      <circle cx="${xOf(i).toFixed(1)}" cy="${yOf(v).toFixed(1)}" r="${i === hiIdx ? 7.5 : 5.5}" fill="${i === hiIdx ? P.accent : P.ink}" stroke="${P.light ? '#FAF7F0' : P.bg}" stroke-width="2.5"/>
                    `).join('')}
                  </g>
                  <circle class="ds-nyt-pulse" cx="${xOf(hiIdx).toFixed(1)}" cy="${yOf(series[hiIdx]).toFixed(1)}" r="12" fill="none" stroke="${P.accent}" stroke-width="2.8" opacity="0"/>
                `}

                ${annsSvg}
              </svg>
            </div>
          </div>

          ${d.takeaway ? `
            <div class="ds-nyt-take" style="position:absolute;left:64px;right:64px;top:1192px;padding:22px 28px;background:${P.cardBgStrong};border:1.5px solid ${P.panelBorder};border-left:6px solid ${P.accent};border-radius:10px;font-size:30px;font-weight:900;color:${P.ink};line-height:1.34;opacity:0;">
              ${esc(d.takeaway)}
            </div>
          ` : ''}

          <div class="ds-src" style="position:absolute;left:64px;right:64px;top:1346px;">
            ${esc(d.source || 'SOURCE: INSTITUTIONAL ARCHIVE · NYT EDITORIAL FORMAT')}
          </div>
        </div>
      </div>
    `;

    return {
      mode,
      cam: root.querySelector('.ds-nyt-cam'),
      clip: root.querySelector('.ds-nyt-clip'),
      clipMaxW: (X1 - X0) + 28,
      bars: [...root.querySelectorAll('.ds-nyt-bar')],
      pulse: root.querySelector('.ds-nyt-pulse'),
      anns: [...root.querySelectorAll('.ds-nyt-ann')],
      cntEl: root.querySelector('.ds-nyt-cnt'),
      takeEl: root.querySelector('.ds-nyt-take'),
      counter,
      hiVal: series[hiIdx],
    };
  }

  function updateNytChart(st, card, lt, dur) {
    const p = clamp(lt / Math.max(1, dur));
    if (st.cam) st.cam.style.transform = `scale(${(1 + 0.032 * p).toFixed(5)})`;

    const drawDur = Math.min(Math.max(1.2, dur * 0.52), 2.8);
    const drawP = seg(lt, 0.08, drawDur, inOutCubic);

    if (st.cntEl && st.counter) {
      const c = st.counter;
      const cFrom = Number.isFinite(c.from) ? Number(c.from) : 0;
      const cTo = Number.isFinite(c.to) ? Number(c.to) : st.hiVal;
      const cur = lerp(cFrom, cTo, drawP);
      st.cntEl.textContent = formatNum(cur, c.decimals, c.prefix, c.suffix, c.group);
    }

    if (st.mode === 'bar') {
      st.bars.forEach((b, i) => {
        const bp = seg(lt, 0.08 + i * 0.09, 0.48, outCubic);
        b.style.transform = `scaleY(${bp.toFixed(4)})`;
      });
    } else {
      if (st.clip) st.clip.setAttribute('width', (st.clipMaxW * drawP).toFixed(1));
      if (st.pulse) {
        if (drawP >= 0.85) {
          const rp = ((lt * 0.9) % 1);
          st.pulse.setAttribute('r', (10 + rp * 24).toFixed(1));
          st.pulse.setAttribute('opacity', ((1 - rp) * 0.88).toFixed(3));
        } else {
          st.pulse.setAttribute('opacity', '0');
        }
      }
    }

    st.anns.forEach((an, i) => {
      const ca = cueLocal(card, i, 0.34 + i * 0.22);
      const ap = seg(lt, ca, 0.40);
      an.setAttribute('opacity', ap.toFixed(3));
      an.setAttribute('transform', `translate(0,${((1 - ap) * 12).toFixed(1)})`);
    });

    if (st.takeEl) {
      const ct = cueLocal(card, st.anns.length, 0.68);
      const tp = seg(lt, ct, 0.42);
      st.takeEl.style.opacity = tp.toFixed(3);
      st.takeEl.style.transform = `translateY(${((1 - tp) * 14).toFixed(1)}px)`;
    }
  }

  // ---------- 路由表与主入口 ----------
  const MOUNTERS = {
    dossier_cover: [mountCover, updateCover],
    dossier_doc: [mountDoc, updateDoc],
    dossier_ruler: [mountRuler, updateRuler],
    dossier_profile: [mountProfile, updateProfile],
    dossier_footage: [mountFootage, updateFootage],
    dossier_ledger: [mountLedger, updateLedger],
    dossier_close: [mountClose, updateClose],
    dossier_sankey: [mountSankey, updateSankey],
    dossier_tilemap: [mountTilemap, updateTilemap],
    dossier_iceberg: [mountIceberg, updateIceberg],
    dossier_actors: [mountActors, updateActors],
    dossier_nyt_chart: [mountNytChart, updateNytChart],
  };

  let mountedKey = null;
  let mountedState = null;

  function renderDossier(t, D) {
    const cards = (D && D.cards) || [];
    const amb = document.getElementById('ds-ambient');
    const stage = document.getElementById('ds-scene');
    if (!stage || !cards.length) return null;

    const P = getTheme(D);
    let cur = cards[0];
    for (let i = 0; i < cards.length; i++) {
      if (t >= (cards[i].t0 || 0) - 0.01) cur = cards[i];
    }

    drawAmbient(amb, t, cur, P);

    const cid = cur.id || ('c_' + cards.indexOf(cur));
    const mKey = `${P.id}::${cid}::${cur.type}`;
    const pair = MOUNTERS[cur.type] || MOUNTERS.dossier_cover;
    if (mountedKey !== mKey) {
      mountedKey = mKey;
      mountedState = pair[0](stage, cur, P);
    }

    const lt = Math.max(0, t - (cur.t0 || 0));
    const dur = Math.max(0.5, (cur.t1 || D.dur || 10) - (cur.t0 || 0));
    pair[1](mountedState, cur, lt, dur);

    const fadeIn = cur.first ? 1.0 : seg(lt, 0, 0.22);
    stage.style.opacity = fadeIn.toFixed(3);

    return waitImages(stage);
  }

  window.renderDossier = renderDossier;
})();
