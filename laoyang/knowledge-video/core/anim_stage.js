// =====================================================================
// 老杨魔方 · 知识动画版（anim_v1）混合 2.5D/3D 动画底座（core/anim_stage.js）
// 设计铁律：
//   - 100% 沿用知识卡片版外框、Logo、标题、字幕、钛金魔方底图、4.1s 开场、火山原声
//   - 零外部 CDN 依赖，100% 离线确定性逐帧渲染，完全兼容 render.py --jobs 8
//   - 85/15 信息密度：85% 纯 2.5D/3D 具象物理与立体演化，15% 极简 2-4 字标尺标签 + 核心数字
//   - 全局黑曜石 × 拉丝钛银 × 香槟金（除 Logo 绿外零红零绿），幕间干脆直切（0 转场）
// =====================================================================
(function () {
  const W = 900, H = 1000, DPR = 2;
  const PAL = {
    gold: '#DFB668',
    goldBright: '#F5DFAA',
    goldDeep: '#9E7432',
    titanium: '#D8E0EB',
    slate: '#8C97A8',
    steel: '#3A4250',
    bronze: '#C08253',
    obsidian: '#0A0C10',
    obsidianMid: '#151922',
    ivory: '#F4F1EA',
    muted: '#9B978E',
  };

  const cl = x => (x < 0 ? 0 : x > 1 ? 1 : x);
  const eo = x => { x = cl(x); return 1 - Math.pow(1 - x, 3); };
  const io = x => { x = cl(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const bo = x => { x = cl(x); const t = x - 1; return 1 + 2.4 * t * t * t + 1.4 * t * t; };
  const lerp = (a, b, p) => a + (b - a) * p;
  const smoothstep = (a, b, x) => { const t = cl((x - a) / (b - a || 1)); return t * t * (3 - 2 * t); };
  const rnd = i => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
  const rgba = (hex, a) => {
    const n = parseInt(hex.replace('#', ''), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
  };

  let _cv = null, _g = null, _inited = false;

  function _init() {
    if (_inited) return;
    _inited = true;
    const vEl = document.getElementById('v');
    const cardsEl = document.getElementById('cards');
    if (cardsEl) cardsEl.style.display = 'none';
    _cv = document.getElementById('anim-stage');
    if (!_cv && vEl) {
      _cv = document.createElement('canvas');
      _cv.id = 'anim-stage';
      vEl.insertBefore(_cv, document.getElementById('fxo'));
    }
    if (_cv) {
      _cv.width = W * DPR;
      _cv.height = H * DPR;
      _cv.style.display = 'block';
      _g = _cv.getContext('2d');
    }
  }

  // ---------- 2.5D 极简标尺标注 & 光效工具 ----------
  function makeHud(g) {
    return {
      rgba,
      glow(x, y, r, color = PAL.gold, alpha = 0.28) {
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, rgba(color, alpha));
        gr.addColorStop(0.5, rgba(color, alpha * 0.35));
        gr.addColorStop(1, rgba(color, 0));
        g.fillStyle = gr;
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
      },
      badge(x, y, text, alpha = 1) {
        if (!text || alpha <= 0.01) return;
        g.save();
        g.globalAlpha = cl(alpha);
        g.font = '800 22px "NSC", sans-serif';
        const tw = g.measureText(text).width;
        const pw = tw + 34, ph = 40;
        g.fillStyle = rgba(PAL.obsidianMid, 0.86);
        g.strokeStyle = rgba(PAL.gold, 0.65);
        g.lineWidth = 1.5;
        g.beginPath();
        g.roundRect(x - pw / 2, y - ph / 2, pw, ph, 20);
        g.fill();
        g.stroke();
        g.fillStyle = PAL.goldBright;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(text, x, y + 1);
        g.restore();
      },
      label(x, y, text, opts = {}) {
        const {
          ax = null, ay = null, align = 'left',
          color = PAL.ivory, dotColor = PAL.gold, alpha = 1, size = 24, sub = '',
        } = opts;
        if (alpha <= 0.01) return;
        g.save();
        g.globalAlpha = cl(alpha);
        if (ax != null && ay != null) {
          g.strokeStyle = rgba(dotColor, 0.72);
          g.lineWidth = 1.8;
          g.beginPath();
          g.moveTo(ax, ay);
          g.lineTo(x, y);
          g.stroke();
          g.fillStyle = dotColor;
          g.beginPath();
          g.arc(ax, ay, 4.5, 0, Math.PI * 2);
          g.fill();
        }
        g.font = `900 ${size}px "NSC", sans-serif`;
        g.fillStyle = color;
        g.textAlign = align;
        g.textBaseline = 'middle';
        g.shadowColor = 'rgba(0,0,0,0.85)';
        g.shadowBlur = 10;
        const pad = align === 'left' ? 10 : (align === 'right' ? -10 : 0);
        g.fillText(text, x + pad, y);
        if (sub) {
          g.font = `700 ${Math.max(17, size - 7)}px "NSC", sans-serif`;
          g.fillStyle = PAL.slate;
          g.fillText(sub, x + pad, y + size + 4);
        }
        g.restore();
      },
      metric(x, y, valueText, unit = '', sub = '', opts = {}) {
        const { alpha = 1, size = 72, color = PAL.goldBright, align = 'center' } = opts;
        if (alpha <= 0.01) return;
        g.save();
        g.globalAlpha = cl(alpha);
        g.textAlign = align;
        g.textBaseline = 'alphabetic';
        g.shadowColor = rgba(PAL.gold, 0.35);
        g.shadowBlur = 20;
        g.font = `900 ${size}px "NSC", sans-serif`;
        g.fillStyle = color;
        const txt = String(valueText) + (unit ? ' ' + unit : '');
        g.fillText(txt, x, y);
        if (sub) {
          g.shadowBlur = 8;
          g.shadowColor = 'rgba(0,0,0,0.9)';
          g.font = '700 22px "NSC", sans-serif';
          g.fillStyle = PAL.titanium;
          g.fillText(sub, x, y + 32);
        }
        g.restore();
      },
      flowLine(pts, t, opts = {}) {
        const {
          color = PAL.gold, width = 3, count = 8, speed = 0.45,
          dotR = 4.2, alpha = 0.85,
        } = opts;
        if (!pts || pts.length < 2 || alpha <= 0.01) return;
        g.save();
        g.globalAlpha = cl(alpha);
        g.strokeStyle = rgba(color, 0.32);
        g.lineWidth = width;
        g.lineCap = 'round';
        g.lineJoin = 'round';
        g.beginPath();
        g.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
        g.stroke();

        // Compute cumulative lengths for uniform particle motion
        const segs = [];
        let total = 0;
        for (let i = 1; i < pts.length; i++) {
          const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
          segs.push([pts[i - 1], pts[i], total, total + d]);
          total += d;
        }
        if (total > 1) {
          g.fillStyle = PAL.goldBright;
          g.shadowColor = color;
          g.shadowBlur = 12;
          for (let k = 0; k < count; k++) {
            const u = ((t * speed + k / count) % 1 + 1) % 1;
            const dist = u * total;
            const s = segs.find(z => dist >= z[2] && dist <= z[3]) || segs[segs.length - 1];
            const f = (dist - s[2]) / Math.max(0.001, s[3] - s[2]);
            const px = lerp(s[0][0], s[1][0], f);
            const py = lerp(s[0][1], s[1][1], f);
            g.beginPath();
            g.arc(px, py, dotR, 0, Math.PI * 2);
            g.fill();
          }
        }
        g.restore();
      },
    };
  }

  // ---------- 内置 3D 透视金属渲染器（零外部依赖，确定性逐帧） ----------
  function make3D(g) {
    const rotPt = (p, r) => {
      let [x, y, z] = p;
      const { rx = 0, ry = 0, rz = 0 } = r || {};
      if (ry) { const c = Math.cos(ry), s = Math.sin(ry); [x, z] = [x * c + z * s, -x * s + z * c]; }
      if (rx) { const c = Math.cos(rx), s = Math.sin(rx); [y, z] = [y * c - z * s, y * s + z * c]; }
      if (rz) { const c = Math.cos(rz), s = Math.sin(rz); [x, y] = [x * c - y * s, x * s + y * c]; }
      return [x, y, z];
    };
    const proj = (p, cam = {}) => {
      const { cx = W / 2, cy = H / 2, fov = 820, dist = 760 } = cam;
      const z = p[2] + dist;
      const s = fov / Math.max(80, z);
      return { x: cx + p[0] * s, y: cy + p[1] * s, s, z };
    };
    const shadeFace = (baseHex, n, light = [-0.45, -0.75, 0.5]) => {
      const nl = Math.hypot(n[0], n[1], n[2]) || 1;
      const ll = Math.hypot(light[0], light[1], light[2]) || 1;
      const dot = (n[0] * light[0] + n[1] * light[1] + n[2] * light[2]) / (nl * ll);
      const k = 0.34 + 0.66 * Math.max(0, dot);
      const v = parseInt(baseHex.replace('#', ''), 16);
      const r = Math.min(255, Math.round(((v >> 16) & 255) * k));
      const gr = Math.min(255, Math.round(((v >> 8) & 255) * k));
      const b = Math.min(255, Math.round((v & 255) * k));
      return `rgb(${r},${gr},${b})`;
    };

    return {
      rotPt,
      proj,
      box(cx, cy, cz, sx, sy, sz, rot = {}, style = {}, cam = {}) {
        const {
          fill = '#252B36', edge = PAL.gold, edgeAlpha = 0.72,
          alpha = 1, lineWidth = 1.6, topFill = null,
        } = style;
        const hx = sx / 2, hy = sy / 2, hz = sz / 2;
        const raw = [
          [-hx, -hy, -hz], [hx, -hy, -hz], [hx, hy, -hz], [-hx, hy, -hz],
          [-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz],
        ];
        const world = raw.map(p => {
          const rp = rotPt(p, rot);
          return [rp[0] + cx, rp[1] + cy, rp[2] + cz];
        });
        const pv = world.map(p => proj(p, cam));
        const faces = [
          { idx: [0, 1, 2, 3], top: false },
          { idx: [4, 5, 6, 7], top: false },
          { idx: [0, 1, 5, 4], top: true },
          { idx: [2, 3, 7, 6], top: false },
          { idx: [0, 3, 7, 4], top: false },
          { idx: [1, 2, 6, 5], top: false },
        ].map(f => {
          const a = world[f.idx[0]], b = world[f.idx[1]], c = world[f.idx[2]];
          const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
          const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
          const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
          const zAvg = f.idx.reduce((s, i) => s + pv[i].z, 0) / 4;
          return { ...f, n, zAvg };
        }).sort((a, b) => b.zAvg - a.zAvg);

        g.save();
        g.globalAlpha = cl(alpha);
        for (const f of faces) {
          g.beginPath();
          g.moveTo(pv[f.idx[0]].x, pv[f.idx[0]].y);
          for (let i = 1; i < 4; i++) g.lineTo(pv[f.idx[i]].x, pv[f.idx[i]].y);
          g.closePath();
          g.fillStyle = shadeFace(f.top && topFill ? topFill : fill, f.n);
          g.fill();
          if (edgeAlpha > 0) {
            g.strokeStyle = rgba(edge, edgeAlpha);
            g.lineWidth = lineWidth;
            g.stroke();
          }
        }
        g.restore();
      },
      disc(cx, cy, cz, radius, thickness, rot = {}, style = {}, cam = {}) {
        const {
          fill = '#252B36', topFill = '#353E4E', edge = PAL.gold,
          segs = 36, alpha = 1, lineWidth = 1.8,
        } = style;
        const hy = thickness / 2;
        const topPts = [], botPts = [];
        for (let i = 0; i < segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const x = Math.cos(a) * radius, z = Math.sin(a) * radius;
          const tp = rotPt([x, -hy, z], rot);
          const bp = rotPt([x, hy, z], rot);
          topPts.push(proj([tp[0] + cx, tp[1] + cy, tp[2] + cz], cam));
          botPts.push(proj([bp[0] + cx, bp[1] + cy, bp[2] + cz], cam));
        }
        g.save();
        g.globalAlpha = cl(alpha);
        // Side bands (back to front)
        const quads = [];
        for (let i = 0; i < segs; i++) {
          const ni = (i + 1) % segs;
          const zAvg = (topPts[i].z + topPts[ni].z + botPts[i].z + botPts[ni].z) / 4;
          quads.push({ i, ni, zAvg });
        }
        quads.sort((a, b) => b.zAvg - a.zAvg);
        for (const q of quads) {
          g.beginPath();
          g.moveTo(topPts[q.i].x, topPts[q.i].y);
          g.lineTo(topPts[q.ni].x, topPts[q.ni].y);
          g.lineTo(botPts[q.ni].x, botPts[q.ni].y);
          g.lineTo(botPts[q.i].x, botPts[q.i].y);
          g.closePath();
          g.fillStyle = fill;
          g.fill();
        }
        // Top cap
        g.beginPath();
        g.moveTo(topPts[0].x, topPts[0].y);
        for (let i = 1; i < segs; i++) g.lineTo(topPts[i].x, topPts[i].y);
        g.closePath();
        g.fillStyle = topFill;
        g.fill();
        g.strokeStyle = rgba(edge, 0.85);
        g.lineWidth = lineWidth;
        g.stroke();
        g.restore();
      },
      grid(y = 220, size = 560, divs = 8, rot = { rx: 0.42 }, alpha = 0.18, cam = {}) {
        g.save();
        g.strokeStyle = rgba(PAL.gold, alpha);
        g.lineWidth = 1;
        const half = size / 2, step = size / divs;
        for (let i = 0; i <= divs; i++) {
          const v = -half + i * step;
          const a1 = proj(rotPt([-half, y, v], rot), cam);
          const a2 = proj(rotPt([half, y, v], rot), cam);
          g.beginPath(); g.moveTo(a1.x, a1.y); g.lineTo(a2.x, a2.y); g.stroke();
          const b1 = proj(rotPt([v, y, -half], rot), cam);
          const b2 = proj(rotPt([v, y, half], rot), cam);
          g.beginPath(); g.moveTo(b1.x, b1.y); g.lineTo(b2.x, b2.y); g.stroke();
        }
        g.restore();
      },
    };
  }

  // ---------- 逐帧调度 ----------
  window.ANIM_PAL = PAL;
  window.ANIM_FRAME = function (t) {
    _init();
    if (!_g) return;
    const D = window.DATA || {};
    const scenes = D.cards || [];
    if (!scenes.length) return;

    let idx = 0;
    for (let i = 0; i < scenes.length; i++) {
      if (t >= scenes[i].t0 - 0.01) idx = i;
    }
    const sc = scenes[idx];
    const dur = Math.max(0.2, sc.t1 - sc.t0);
    const localT = Math.max(0, t - sc.t0);
    const age = cl(localT / dur);
    const sts = sc.st || [];
    let step = 0, stepT0 = sc.t0;
    for (let i = 0; i < sts.length; i++) {
      if (t >= sts[i] - 0.01) { step = i + 1; stepT0 = sts[i]; }
    }
    const stepAge = cl((t - stepT0) / 0.65);

    _g.save();
    _g.setTransform(DPR, 0, 0, DPR, 0, 0);
    _g.clearRect(0, 0, W, H);

    const reg = window.ANIM_SCENES || {};
    const fn = reg[sc.id] || reg[sc.type] || (Array.isArray(reg) ? reg[idx] : null);
    const ctx = {
      W, H, t, localT, dur, age, idx, scene: sc, data: sc.data || {},
      step, stepAge, lv: window._LV || 0,
      pal: PAL, g: _g, hud: makeHud(_g), g3d: make3D(_g),
      ease: { cl, eo, io, bo, lerp, smoothstep, rnd, rgba },
    };

    if (typeof fn === 'function') {
      fn(ctx);
    } else {
      // Fallback: minimal geometric titanium emblem so frame is never blank
      ctx.hud.glow(W / 2, H / 2, 260, PAL.gold, 0.22 + 0.1 * ctx.lv);
      ctx.g3d.box(0, 0, 0, 220, 220, 220, { rx: 0.45 + t * 0.25, ry: t * 0.55 }, { fill: '#222834', edge: PAL.gold });
      ctx.hud.badge(W / 2, 110, (sc.data && sc.data.eyebrow) || sc.id || 'SCENE');
    }
    _g.restore();
  };
})();
