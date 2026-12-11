// =====================================================================
// 老杨魔方 · 知识动画版 v2（anim_v2）真 3D Three.js PBR + 2D HUD 双层引擎
// 设计铁律：
//   - 底层 #anim-gl：离线 Three.js WebGLRenderer（透明背景、preserveDrawingBuffer、PBR 钛金/黑曜石/香槟金材质）
//   - 顶层 #anim-stage：2x Retina 精密工程 HUD，通过 proj3D(x,y,z) 实时锁死在 3D 构件表面
//   - 100% 离线确定性逐帧渲染，完全兼容 render.py --jobs 8 与现有外框/配音/底图/开场片头
//   - 除品牌 Logo 绿外零红零绿；幕间干脆直切（0 转场）
// =====================================================================
(function () {
  const W = 900, H = 1000, DPR = 2;
  const SLOTS = {
    HEADER: { x: 0, y0: 14, y1: 128, w: W },
    HERO:   { x: 0, y0: 152, y1: 736, w: W, cy: 444, h: 584 },
    FOOTER: { x: 0, y0: 764, y1: 868, w: W, cy: 816, h: 104 },
  };

  const PAL = {
    gold: '#F59B23',
    goldBright: '#F59B23',
    goldDeep: '#C9760C',
    orange: '#F59B23',
    orangeBright: '#F59B23',
    accent: '#6CCAD8',
    accentBright: '#B6EBF2',
    accentRgb: '108,202,216',
    titanium: '#D8E0EB',
    silver: '#D8E0EB',
    slate: '#B8B8B4',
    steel: '#3A4250',
    bronze: '#C08253',
    obsidian: '#131210',
    obsidianMid: '#1C1B18',
    ivory: '#F3F2EE',
    muted: '#B8B8B4',
  };

  function _syncThemePal() {
    const th = window.DATA && window.DATA.theme;
    if (!th) return;
    PAL.orange = th.titleOrange || '#F59B23';
    PAL.orangeBright = th.titleOrange || '#F59B23';
    PAL.gold = th.titleOrange || '#F59B23';
    PAL.goldBright = th.titleOrange || '#F59B23';
    PAL.accent = th.accent || '#6CCAD8';
    PAL.accentBright = th.accentBright || '#B6EBF2';
    PAL.accentRgb = th.accentRgb || '108,202,216';
    PAL.obsidian = th.bg || '#0A0C10';
  }

  const cl = x => (x < 0 ? 0 : x > 1 ? 1 : x);
  const eo = x => { x = cl(x); return 1 - Math.pow(1 - x, 3); };
  const io = x => { x = cl(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const bo = x => { x = cl(x); const t = x - 1; return 1 + 2.4 * t * t * t + 1.4 * t * t; };
  // 快节奏动效曲线（Apple 发布会 / Vox 干脆利落节奏：0.18-0.32s 到位，绝不慢吞吞）
  const snap = x => { x = cl(x); return 1 - Math.pow(1 - x, 5); };
  const expo = x => { x = cl(x); return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x); };
  const spring = x => { x = cl(x); if (x <= 0) return 0; if (x >= 1) return 1; return 1 - Math.exp(-8 * x) * Math.cos(10.5 * x); };
  const exitEase = x => { x = cl(x); return x * x * x; };
  const lerp = (a, b, p) => a + (b - a) * p;
  const smoothstep = (a, b, x) => { const t = cl((x - a) / (b - a || 1)); return t * t * (3 - 2 * t); };
  const rnd = i => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };
  const rgba = (hex, a) => {
    const n = parseInt(hex.replace('#', ''), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, a)).toFixed(3)})`;
  };

  // ---------- 快节奏多态进出场编排工具箱（ctx.motion） ----------
  const motion = {
    // 局部时间窗 0..1（默认 0.26s 疾速到位）
    win(t, t0, dur = 0.26) {
      return cl((t - t0) / Math.max(0.04, dur));
    },
    // 级联错峰节奏（如列表/柱子/点阵：每项间隔 0.08s 依次弹出）
    stagger(t, t0, idx, gap = 0.08, dur = 0.24) {
      return cl((t - (t0 + idx * gap)) / Math.max(0.04, dur));
    },
    // 单次重音脉冲 0->1->0（配合口播重音/数据落地）
    pulse(t, t0, dur = 0.30) {
      const p = cl((t - t0) / Math.max(0.05, dur));
      return p <= 0 || p >= 1 ? 0 : Math.sin(p * Math.PI);
    },
    // 生命周期复合状态：入场(0..1) + 停留 + 退场(0..1)，返回 { alive, inP, outP, alpha }
    life(t, tIn, tOut, inDur = 0.26, outDur = 0.22) {
      if (t < tIn) return { alive: false, inP: 0, outP: 0, alpha: 0 };
      if (tOut != null && t > tOut + outDur) return { alive: false, inP: 1, outP: 1, alpha: 0 };
      const inP = cl((t - tIn) / Math.max(0.04, inDur));
      const outP = tOut != null ? cl((t - tOut) / Math.max(0.04, outDur)) : 0;
      const alpha = snap(inP) * (1 - exitEase(outP));
      return { alive: alpha > 0.01, inP, outP, alpha };
    },
    // 7 种快节奏入场动效：pop / slideUp / slideLeft / slideRight / drop / wipeX / wipeY / flipY / zoomPunch
    enter(g, p, style, cx, cy, drawFn, bounds = null) {
      p = cl(p);
      if (p <= 0.005) return;
      g.save();
      if (style === 'pop') {
        const s = lerp(0.72, 1.0, spring(p));
        g.globalAlpha *= snap(p);
        g.translate(cx, cy); g.scale(s, s); g.translate(-cx, -cy);
      } else if (style === 'zoomPunch') {
        const s = lerp(1.26, 1.0, expo(p));
        g.globalAlpha *= snap(p);
        g.translate(cx, cy); g.scale(s, s); g.translate(-cx, -cy);
      } else if (style === 'slideUp') {
        const k = expo(p);
        g.globalAlpha *= snap(p);
        g.translate(0, lerp(48, 0, k));
      } else if (style === 'drop') {
        const k = spring(p);
        g.globalAlpha *= snap(p);
        g.translate(0, lerp(-44, 0, k));
      } else if (style === 'slideLeft') {
        const k = expo(p);
        g.globalAlpha *= snap(p);
        g.translate(lerp(96, 0, k), 0);
      } else if (style === 'slideRight') {
        const k = expo(p);
        g.globalAlpha *= snap(p);
        g.translate(lerp(-96, 0, k), 0);
      } else if (style === 'flipY') {
        const sy = lerp(0.12, 1.0, expo(p));
        g.globalAlpha *= snap(p);
        g.translate(cx, cy); g.scale(1, sy); g.translate(-cx, -cy);
      } else if (style === 'wipeX') {
        const k = expo(p);
        const bx = bounds ? bounds[0] : 0, by = bounds ? bounds[1] : 0;
        const bw = bounds ? bounds[2] : W, bh = bounds ? bounds[3] : H;
        g.beginPath(); g.rect(bx, by, bw * k, bh); g.clip();
      } else if (style === 'wipeY') {
        const k = expo(p);
        const bx = bounds ? bounds[0] : 0, by = bounds ? bounds[1] : 0;
        const bw = bounds ? bounds[2] : W, bh = bounds ? bounds[3] : H;
        g.beginPath(); g.rect(bx, by, bw, bh * k); g.clip();
      } else {
        g.globalAlpha *= snap(p);
      }
      drawFn();
      g.restore();
    },
    // 5 种利落退场动效：shrink / swipeLeft / swipeRight / foldUp / dropOut / wipeOut
    exit(g, p, style, cx, cy, drawFn, bounds = null) {
      p = cl(p);
      if (p >= 0.995) return;
      g.save();
      const k = exitEase(p);
      if (style === 'shrink') {
        const s = lerp(1.0, 0.72, k);
        g.globalAlpha *= (1 - k);
        g.translate(cx, cy); g.scale(s, s); g.translate(-cx, -cy);
      } else if (style === 'swipeLeft') {
        g.globalAlpha *= (1 - k);
        g.translate(lerp(0, -110, k), 0);
      } else if (style === 'swipeRight') {
        g.globalAlpha *= (1 - k);
        g.translate(lerp(0, 110, k), 0);
      } else if (style === 'foldUp') {
        const sy = lerp(1.0, 0.06, k);
        g.globalAlpha *= (1 - k);
        g.translate(cx, cy); g.scale(1, sy); g.translate(-cx, -cy);
      } else if (style === 'dropOut') {
        g.globalAlpha *= (1 - k);
        g.translate(0, lerp(0, 64, k));
      } else if (style === 'wipeOut') {
        const bx = bounds ? bounds[0] : 0, by = bounds ? bounds[1] : 0;
        const bw = bounds ? bounds[2] : W, bh = bounds ? bounds[3] : H;
        g.beginPath(); g.rect(bx + bw * k, by, bw * (1 - k), bh); g.clip();
      } else {
        g.globalAlpha *= (1 - k);
      }
      drawFn();
      g.restore();
    },
  };

  let _cv = null, _g = null, _glCv = null, _inited = false;
  let _renderer = null, _scene = null, _camera = null, _keyLight = null, _accentLight = null;
  let _mats = null, _parts = null, _groups = {};

  function _initThree(vEl) {
    if (typeof window.THREE === 'undefined') return;
    const T = window.THREE;
    _glCv = document.getElementById('anim-gl');
    if (!_glCv && vEl) {
      _glCv = document.createElement('canvas');
      _glCv.id = 'anim-gl';
      vEl.insertBefore(_glCv, document.getElementById('fxo'));
    }
    if (!_glCv) return;
    _glCv.style.display = 'block';

    _renderer = new T.WebGLRenderer({
      canvas: _glCv,
      alpha: true,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    _renderer.setPixelRatio(DPR);
    _renderer.setSize(W, H, false);
    _renderer.setClearColor(0x000000, 0);
    if (_renderer.outputEncoding !== undefined) _renderer.outputEncoding = T.sRGBEncoding;
    _renderer.toneMapping = T.ACESFilmicToneMapping;
    _renderer.toneMappingExposure = 1.28;

    _scene = new T.Scene();
    _camera = new T.PerspectiveCamera(36, W / H, 0.1, 200);
    _camera.position.set(0, 2.2, 11.5);
    _camera.lookAt(0, 0, 0);

    // 影视三点金属布光（暖香槟金主光 + 冷钛银轮廓光 + 柔和补光）
    const amb = new T.AmbientLight(0xd8e0eb, 0.62);
    _scene.add(amb);
    const hemi = new T.HemisphereLight(0xf5dfaa, 0x161b26, 0.72);
    _scene.add(hemi);
    _keyLight = new T.DirectionalLight(0xf5dfaa, 2.1);
    _keyLight.position.set(6, 9, 8);
    _scene.add(_keyLight);
    const rim = new T.DirectionalLight(0xc8d8f0, 1.35);
    rim.position.set(-7, 4, -6);
    _scene.add(rim);
    _accentLight = new T.PointLight(0xdfb668, 1.6, 26);
    _accentLight.position.set(0, 1.5, 4.5);
    _scene.add(_accentLight);

    // PBR 统一材质库（黑曜石 × 拉丝钛银 × 香槟金 × 暗古铜 × 磨砂玻璃，零红零绿）
    _mats = {
      obsidian: new T.MeshStandardMaterial({ color: 0x131722, metalness: 0.75, roughness: 0.34 }),
      titanium: new T.MeshStandardMaterial({ color: 0x4b566a, metalness: 0.88, roughness: 0.24 }),
      titaniumBright: new T.MeshStandardMaterial({ color: 0x9aa8bf, metalness: 0.92, roughness: 0.18 }),
      gold: new T.MeshStandardMaterial({ color: 0xdfb668, metalness: 0.90, roughness: 0.22, emissive: 0x3a280a, emissiveIntensity: 0.45 }),
      goldGlow: new T.MeshStandardMaterial({ color: 0xf5dfaa, metalness: 0.45, roughness: 0.18, emissive: 0xdfb668, emissiveIntensity: 0.95 }),
      bronze: new T.MeshStandardMaterial({ color: 0xa86f44, metalness: 0.82, roughness: 0.28, emissive: 0x261508, emissiveIntensity: 0.28 }),
      glass: new T.MeshStandardMaterial({ color: 0x283244, metalness: 0.18, roughness: 0.12, transparent: true, opacity: 0.30, depthWrite: false }),
      glassGold: new T.MeshStandardMaterial({ color: 0xdfb668, metalness: 0.25, roughness: 0.15, transparent: true, opacity: 0.22, depthWrite: false }),
      edgeGold: new T.LineBasicMaterial({ color: 0xdfb668, transparent: true, opacity: 0.82 }),
      edgeGoldBright: new T.LineBasicMaterial({ color: 0xf5dfaa, transparent: true, opacity: 0.95 }),
      edgeTitanium: new T.LineBasicMaterial({ color: 0x9aa8bf, transparent: true, opacity: 0.65 }),
      edgeBronze: new T.LineBasicMaterial({ color: 0xc08253, transparent: true, opacity: 0.78 }),
    };

    // 精密 3D 工业构件工厂
    _parts = {
      edgedBox(w, h, d, mat, edgeMat) {
        const g = new T.Group();
        const geo = new T.BoxGeometry(w, h, d);
        const mesh = new T.Mesh(geo, mat || _mats.obsidian);
        g.add(mesh);
        if (edgeMat !== null) {
          const edges = new T.LineSegments(new T.EdgesGeometry(geo), edgeMat || _mats.edgeGold);
          g.add(edges);
        }
        return g;
      },
      gear(radius = 0.9, teeth = 12, depth = 0.22, mat) {
        const shape = new T.Shape();
        const inner = radius * 0.78;
        const step = (Math.PI * 2) / teeth;
        for (let i = 0; i < teeth; i++) {
          const a0 = i * step;
          const a1 = a0 + step * 0.22;
          const a2 = a0 + step * 0.48;
          const a3 = a0 + step * 0.70;
          const fn = i === 0 ? 'moveTo' : 'lineTo';
          shape[fn](Math.cos(a0) * inner, Math.sin(a0) * inner);
          shape.lineTo(Math.cos(a1) * radius, Math.sin(a1) * radius);
          shape.lineTo(Math.cos(a2) * radius, Math.sin(a2) * radius);
          shape.lineTo(Math.cos(a3) * inner, Math.sin(a3) * inner);
        }
        shape.closePath();
        const hole = new T.Path();
        hole.absarc(0, 0, radius * 0.34, 0, Math.PI * 2, false);
        shape.holes.push(hole);
        const geo = new T.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.025, bevelSegments: 2 });
        geo.center();
        const g = new T.Group();
        g.add(new T.Mesh(geo, mat || _mats.titanium));
        g.add(new T.LineSegments(new T.EdgesGeometry(geo, 24), _mats.edgeGold));
        return g;
      },
      dbCylinder(r = 0.65, h = 1.6, tiers = 3) {
        const g = new T.Group();
        const th = h / tiers;
        for (let i = 0; i < tiers; i++) {
          const y = -h / 2 + th * (i + 0.5);
          const cyl = new T.Mesh(new T.CylinderGeometry(r, r, th * 0.82, 28), _mats.titanium);
          cyl.position.y = y;
          g.add(cyl);
          const ring = new T.Mesh(new T.TorusGeometry(r * 1.01, 0.028, 10, 32), _mats.goldGlow);
          ring.rotation.x = Math.PI / 2;
          ring.position.y = y + th * 0.36;
          g.add(ring);
        }
        return g;
      },
      lockRing(r = 1.8, segs = 4) {
        const g = new T.Group();
        const arc = (Math.PI * 2) / segs * 0.72;
        for (let i = 0; i < segs; i++) {
          const tGeo = new T.TorusGeometry(r, 0.055, 10, 24, arc);
          const m = new T.Mesh(tGeo, _mats.gold);
          m.rotation.z = (i * Math.PI * 2) / segs;
          g.add(m);
        }
        return g;
      },
      terminal(w = 1.9, h = 1.28, kind = 'crm') {
        const g = new T.Group();
        // 外框与半透明玻璃屏
        const frame = _parts.edgedBox(w, h, 0.10, _mats.obsidian, _mats.edgeTitanium);
        g.add(frame);
        const screen = new T.Mesh(new T.PlaneGeometry(w * 0.90, h * 0.84), _mats.glass);
        screen.position.z = 0.055;
        g.add(screen);
        // 顶部状态条
        const topBar = new T.Mesh(new T.BoxGeometry(w * 0.86, 0.09, 0.03), _mats.gold);
        topBar.position.set(0, h * 0.34, 0.065);
        g.add(topBar);
        // 按系统类型放置截然不同的 3D 微缩界面几何体
        if (kind === 'crm') {
          for (let r = 0; r < 4; r++) {
            const row = new T.Mesh(new T.BoxGeometry(w * 0.74, 0.075, 0.03), r === 0 ? _mats.goldGlow : _mats.titaniumBright);
            row.position.set(0.06, 0.14 - r * 0.19, 0.07);
            g.add(row);
            const dot = new T.Mesh(new T.SphereGeometry(0.045, 10, 10), _mats.gold);
            dot.position.set(-w * 0.36, 0.14 - r * 0.19, 0.075);
            g.add(dot);
          }
        } else if (kind === 'gantt') {
          const specs = [[-0.25, 0.55], [-0.05, 0.65], [0.18, 0.50], [-0.15, 0.75]];
          specs.forEach(([ox, bw], r) => {
            const bar = new T.Mesh(new T.BoxGeometry(w * bw * 0.7, 0.09, 0.04), r % 2 === 0 ? _mats.gold : _mats.titaniumBright);
            bar.position.set(ox * w * 0.45, 0.14 - r * 0.19, 0.075);
            g.add(bar);
          });
        } else if (kind === 'finance') {
          const hs = [0.28, 0.52, 0.38, 0.68, 0.58];
          hs.forEach((bh, i) => {
            const bar = new T.Mesh(new T.BoxGeometry(0.16, bh, 0.05), i === 3 ? _mats.goldGlow : _mats.titaniumBright);
            bar.position.set(-0.56 + i * 0.28, -0.36 + bh / 2, 0.075);
            g.add(bar);
          });
        } else {
          for (let r = 0; r < 5; r++) {
            const lw = r === 4 ? 0.45 : (0.68 + (r % 2) * 0.14);
            const ln = new T.Mesh(new T.BoxGeometry(w * lw, 0.055, 0.025), r === 0 ? _mats.gold : _mats.titaniumBright);
            ln.position.set(-w * (0.42 - lw * 0.5), 0.16 - r * 0.15, 0.07);
            g.add(ln);
          }
        }
        return g;
      },
      makeGridFloor(size = 16, divs = 16, y = -2.8) {
        const gh = new T.GridHelper(size, divs, 0xdfb668, 0x2c3444);
        gh.position.y = y;
        if (Array.isArray(gh.material)) {
          gh.material.forEach(m => { m.transparent = true; m.opacity = 0.24; });
        } else {
          gh.material.transparent = true; gh.material.opacity = 0.24;
        }
        return gh;
      },
    };
  }

  function _init() {
    if (_inited) return;
    _inited = true;
    const vEl = document.getElementById('v');
    const cardsEl = document.getElementById('cards');
    if (cardsEl) cardsEl.style.display = 'none';
    _initThree(vEl);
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

  function _proj3D(x, y, z) {
    if (!_camera || typeof window.THREE === 'undefined') return { x: W / 2, y: H / 2, visible: false };
    const v = new window.THREE.Vector3(x, y, z);
    v.project(_camera);
    return {
      x: (v.x * 0.5 + 0.5) * W,
      y: (-v.y * 0.5 + 0.5) * H,
      z: v.z,
      visible: v.z >= -1 && v.z <= 1,
    };
  }

  // ---------- 2× Retina 精密工程标注 HUD ----------
  function makeHud(g) {
    return {
      rgba,
      glow(x, y, r, color = PAL.gold, alpha = 0.24) {
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, rgba(color, alpha));
        gr.addColorStop(0.55, rgba(color, alpha * 0.3));
        gr.addColorStop(1, rgba(color, 0));
        g.fillStyle = gr;
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
      },
      badge(x, y, text, alpha = 1) {
        if (!text || alpha <= 0.01) return;
        g.save();
        g.globalAlpha = cl(alpha);
        g.font = '800 22px "NSC", sans-serif';
        const tw = g.measureText(text).width;
        const pw = tw + 36, ph = 42;
        g.fillStyle = rgba(PAL.obsidianMid, 0.88);
        g.strokeStyle = rgba(PAL.gold, 0.72);
        g.lineWidth = 1.6;
        g.beginPath(); g.roundRect(x - pw / 2, y - ph / 2, pw, ph, 21); g.fill(); g.stroke();
        g.fillStyle = PAL.goldBright;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(text, x, y + 1);
        g.restore();
      },
      // 3D 构件实时追踪引线标注（自动画出拐折工程引线 + 发光锚点 + 清晰暗底胶囊）
      pin3D(wx, wy, wz, dx, dy, text, opts = {}) {
        const pt = _proj3D(wx, wy, wz);
        if (!pt.visible) return;
        const { sub = '', color = PAL.ivory, dotColor = PAL.goldBright, alpha = 1, align = dx >= 0 ? 'left' : 'right' } = opts;
        if (alpha <= 0.01) return;
        const tx = Math.max(46, Math.min(W - 46, pt.x + dx));
        const ty = Math.max(105, Math.min(H - 120, pt.y + dy));
        const mx = pt.x + dx * 0.48;
        g.save();
        g.globalAlpha = cl(alpha);
        // 锚点双环
        g.strokeStyle = rgba(dotColor, 0.85);
        g.lineWidth = 1.8;
        g.beginPath(); g.arc(pt.x, pt.y, 7.5, 0, Math.PI * 2); g.stroke();
        g.fillStyle = dotColor;
        g.beginPath(); g.arc(pt.x, pt.y, 3.6, 0, Math.PI * 2); g.fill();
        // 折线引线
        g.beginPath();
        g.moveTo(pt.x, pt.y);
        g.lineTo(mx, ty);
        g.lineTo(tx, ty);
        g.stroke();
        // 极简暗底背板，保证在任何 3D 模型前都锐利可读
        g.font = '900 24px "NSC", sans-serif';
        const w1 = g.measureText(text).width;
        g.font = '700 17px "NSC", sans-serif';
        const w2 = sub ? g.measureText(sub).width : 0;
        const bw = Math.max(w1, w2) + 26;
        const bh = sub ? 58 : 38;
        const bx = Math.max(12, Math.min(W - bw - 12, align === 'left' ? tx + 6 : tx - bw - 6));
        const by = ty - bh / 2;
        g.fillStyle = rgba(PAL.obsidian, 0.82);
        g.strokeStyle = rgba(dotColor, 0.45);
        g.lineWidth = 1.2;
        g.beginPath(); g.roundRect(bx, by, bw, bh, 8); g.fill(); g.stroke();
        g.textAlign = 'left'; g.textBaseline = 'middle';
        g.fillStyle = color;
        g.font = '900 24px "NSC", sans-serif';
        g.fillText(text, bx + 13, sub ? by + 20 : by + bh / 2 + 1);
        if (sub) {
          g.fillStyle = PAL.slate;
          g.font = '700 17px "NSC", sans-serif';
          g.fillText(sub, bx + 13, by + 44);
        }
        g.restore();
      },
      label(x, y, text, opts = {}) {
        const { ax = null, ay = null, align = 'left', color = PAL.ivory, dotColor = PAL.gold, alpha = 1, size = 24, sub = '' } = opts;
        if (alpha <= 0.01) return;
        g.save();
        g.globalAlpha = cl(alpha);
        if (ax != null && ay != null) {
          g.strokeStyle = rgba(dotColor, 0.75); g.lineWidth = 1.8;
          g.beginPath(); g.moveTo(ax, ay); g.lineTo(x, y); g.stroke();
          g.fillStyle = dotColor; g.beginPath(); g.arc(ax, ay, 4.5, 0, Math.PI * 2); g.fill();
        }
        g.font = `900 ${size}px "NSC", sans-serif`;
        g.fillStyle = color; g.textAlign = align; g.textBaseline = 'middle';
        g.shadowColor = 'rgba(0,0,0,0.9)'; g.shadowBlur = 10;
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
        const { alpha = 1, size = 64, color = PAL.goldBright, align = 'center' } = opts;
        if (alpha <= 0.01) return;
        g.save();
        g.globalAlpha = cl(alpha);
        g.textAlign = align; g.textBaseline = 'alphabetic';
        g.shadowColor = rgba(PAL.gold, 0.42); g.shadowBlur = 22;
        g.font = `900 ${size}px "NSC", sans-serif`;
        g.fillStyle = color;
        g.fillText(String(valueText) + (unit ? ' ' + unit : ''), x, y);
        if (sub) {
          g.shadowColor = 'rgba(0,0,0,0.95)'; g.shadowBlur = 10;
          g.font = '700 22px "NSC", sans-serif';
          g.fillStyle = PAL.titanium;
          g.fillText(sub, x, y + 32);
        }
        g.restore();
      },
      flowLine(pts, t, opts = {}) {
        const { color = PAL.gold, width = 3, count = 8, speed = 0.5, dotR = 4.2, alpha = 0.85 } = opts;
        if (!pts || pts.length < 2 || alpha <= 0.01) return;
        g.save();
        g.globalAlpha = cl(alpha);
        g.strokeStyle = rgba(color, 0.34); g.lineWidth = width; g.lineCap = 'round';
        g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
        g.stroke();
        const segs = []; let total = 0;
        for (let i = 1; i < pts.length; i++) {
          const d = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
          segs.push([pts[i - 1], pts[i], total, total + d]); total += d;
        }
        if (total > 1) {
          g.fillStyle = PAL.goldBright; g.shadowColor = color; g.shadowBlur = 12;
          for (let k = 0; k < count; k++) {
            const u = ((t * speed + k / count) % 1 + 1) % 1;
            const dist = u * total;
            const s = segs.find(z => dist >= z[2] && dist <= z[3]) || segs[segs.length - 1];
            const f = (dist - s[2]) / Math.max(0.001, s[3] - s[2]);
            g.beginPath(); g.arc(lerp(s[0][0], s[1][0], f), lerp(s[0][1], s[1][1], f), dotR, 0, Math.PI * 2); g.fill();
          }
        }
        g.restore();
      },
      // 右上角极简机位编号（增加精密纪录片感）
      shotTag(idx, total, name) {
        g.save();
        g.font = '700 24px "NSC", sans-serif';
        g.fillStyle = rgba(PAL.gold, 0.78);
        g.textAlign = 'right'; g.textBaseline = 'middle';
        const num = String(idx + 1).padStart(2, '0') + '/' + String(total).padStart(2, '0');
        g.fillText(`SHOT ${num}` + (name ? ` · ${name}` : ''), W - 24, 34);
        g.restore();
      },
    };
  }

  // ---------- anim_v2.2 富动效与物理图形共享库（移植自 fx.js & cards_vivid.js，三轨复用） ----------
  const _imgCache = {};
  const _pendingImgs = new Set();
  function getImg(src) {
    if (!src) return null;
    if (!_imgCache[src]) {
      const im = new Image();
      const pr = new Promise(res => {
        im.onload = () => { _pendingImgs.delete(pr); res(); };
        im.onerror = () => { _pendingImgs.delete(pr); res(); };
      });
      _pendingImgs.add(pr);
      im.src = src;
      _imgCache[src] = im;
    }
    const im = _imgCache[src];
    return (im && im.complete && im.naturalWidth > 0) ? im : null;
  }
  window.ANIM_IMG_WAIT = function () {
    if (!_pendingImgs.size) return null;
    return Promise.all([..._pendingImgs]).then(() => {
      if (typeof window._lastAnimT === 'number' && typeof window.ANIM_FRAME === 'function') {
        window.ANIM_FRAME(window._lastAnimT);
      }
    });
  };

  function makeFx(g) {
    return {
      gline(pts, col = PAL.goldBright, w = 3.2, a = 1, close = false) {
        if (a <= 0.005 || !pts || pts.length < 2) return;
        g.save();
        g.globalCompositeOperation = 'lighter';
        g.lineJoin = 'round'; g.lineCap = 'round';
        for (const [lw, al] of [[w * 4.2, 0.09], [w * 2.1, 0.22], [w, 0.92]]) {
          g.beginPath();
          g.moveTo(pts[0][0], pts[0][1]);
          for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
          if (close) g.closePath();
          g.strokeStyle = rgba(col, al * a);
          g.lineWidth = lw;
          g.stroke();
        }
        g.restore();
      },
      impactRing(t, t0, x, y, rx = 180, ry = 180, a = 0.85, col = PAL.goldBright) {
        const p = cl((t - t0) / 0.65);
        if (p <= 0 || p >= 1) return;
        g.save();
        g.globalCompositeOperation = 'lighter';
        for (let k = 0; k < 2; k++) {
          const pk = cl((p - k * 0.14) / 0.86);
          if (pk <= 0) continue;
          const e = eo(pk);
          g.strokeStyle = rgba(col, a * (1 - pk) * (k ? 0.5 : 0.95));
          g.lineWidth = (1 - pk) * 5 + 1.5;
          g.beginPath();
          g.ellipse(x, y, 22 + rx * e, 22 + ry * e, 0, 0, Math.PI * 2);
          g.stroke();
        }
        g.restore();
      },
      disperse(cx, cy, bw, bh, t, t0, n = 44, col = PAL.bronze, seed = 7) {
        const p = cl((t - t0) / 1.05);
        if (p <= 0 || p >= 1) return;
        g.save();
        g.globalCompositeOperation = 'lighter';
        const e = eo(p);
        for (let i = 0; i < n; i++) {
          const ox = (rnd(i * 3.1 + seed) - 0.5) * bw;
          const oy = (rnd(i * 5.7 + seed) - 0.5) * bh;
          const ang = Math.atan2(oy, ox) + (rnd(i * 7.3 + seed) - 0.5) * 0.8;
          const spd = 60 + rnd(i * 9.1 + seed) * 180;
          const px = cx + ox + Math.cos(ang) * spd * e;
          const py = cy + oy + Math.sin(ang) * spd * e - 38 * e;
          const rad = (2.5 + rnd(i * 2.3 + seed) * 4.5) * (1 - p * 0.7);
          g.fillStyle = rgba(col, (1 - p) * 0.85);
          g.beginPath();
          g.arc(px, py, Math.max(0.8, rad), 0, Math.PI * 2);
          g.fill();
        }
        g.restore();
      },
      sweep(t, t0, dur = 0.55, a = 0.28, col = PAL.goldBright) {
        const p = cl((t - t0) / Math.max(0.1, dur));
        if (p <= 0 || p >= 1) return;
        const x = lerp(-260, W + 260, io(p));
        g.save();
        g.globalCompositeOperation = 'lighter';
        const gr = g.createLinearGradient(x - 150, 0, x + 150, H * 0.45);
        gr.addColorStop(0, rgba(col, 0));
        gr.addColorStop(0.5, rgba(col, a * Math.sin(p * Math.PI)));
        gr.addColorStop(1, rgba(col, 0));
        g.fillStyle = gr;
        g.fillRect(0, 0, W, H);
        g.restore();
      },
      sparks(x1, y1, x2, y2, t, count = 4, col = PAL.goldBright) {
        g.save();
        g.globalCompositeOperation = 'lighter';
        for (let i = 0; i < count; i++) {
          const f = (t * 0.75 + i / count) % 1;
          const px = lerp(x1, x2, f), py = lerp(y1, y2, f);
          g.fillStyle = rgba(col, 0.9);
          g.beginPath(); g.arc(px, py, 5.2, 0, Math.PI * 2); g.fill();
          g.fillStyle = rgba(col, 0.28);
          g.beginPath(); g.arc(px, py, 12, 0, Math.PI * 2); g.fill();
        }
        g.restore();
      },
      shake(t, t0, amp = 7, dur = 0.24) {
        const p = cl((t - t0) / Math.max(0.05, dur));
        if (p <= 0 || p >= 1) return [0, 0];
        const decay = (1 - p) * (1 - p);
        return [Math.sin(t * 78) * amp * decay, Math.cos(t * 94) * amp * 0.7 * decay];
      },
    };
  }

  function makeTypo(g, fx) {
    // 手机竖屏大字号规范：最小辅助字 >= 28px，正文 34-44px，爆点关键词 64-112px
    return {
      slam(text, cx, cy, p, opts = {}) {
        p = cl(p);
        if (p <= 0.01) return;
        const { size = 84, color = PAL.goldBright, weight = 900, glow = true } = opts;
        const s = lerp(1.48, 1.0, expo(p));
        g.save();
        g.globalAlpha *= snap(p);
        g.translate(cx, cy); g.scale(s, s);
        g.font = `${weight} ${Math.max(28, size)}px "NSC", sans-serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        if (glow) { g.shadowColor = rgba(color, 0.55); g.shadowBlur = 24; }
        g.fillStyle = color;
        g.fillText(text, 0, 0);
        g.restore();
      },
      bounce(text, cx, cy, t, t0, opts = {}) {
        const p = cl((t - t0) / 0.30);
        if (p <= 0.01) return;
        const { size = 54, color = PAL.goldBright, amp = 8, freq = 5.2 } = opts;
        const enterS = lerp(0.55, 1.0, spring(p));
        const idleDy = p >= 1 ? -Math.abs(Math.sin((t - t0) * freq)) * amp : 0;
        const idleS = p >= 1 ? 1 + Math.sin((t - t0) * freq * 2) * 0.035 : 1;
        g.save();
        g.globalAlpha *= snap(p);
        g.translate(cx, cy + idleDy); g.scale(enterS * idleS, enterS * idleS);
        g.font = `900 ${Math.max(28, size)}px "NSC", sans-serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.shadowColor = rgba(color, 0.42); g.shadowBlur = 16;
        g.fillStyle = color;
        g.fillText(text, 0, 0);
        g.restore();
      },
      pulseScale(text, cx, cy, t, t0, opts = {}) {
        const p = cl((t - t0) / 0.26);
        if (p <= 0.01) return;
        const { size = 48, color = PAL.goldBright, amp = 0.09, freq = 3.8 } = opts;
        const sc = lerp(0.8, 1.0, spring(p)) * (1 + Math.sin((t - t0) * freq) * amp);
        g.save();
        g.globalAlpha *= snap(p);
        g.translate(cx, cy); g.scale(sc, sc);
        g.font = `900 ${Math.max(28, size)}px "NSC", sans-serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = color;
        g.fillText(text, 0, 0);
        g.restore();
      },
      highlightSweep(text, cx, cy, p, opts = {}) {
        p = cl(p);
        if (p <= 0.01) return;
        const { size = 42, color = PAL.obsidian, bg = PAL.goldBright, padX = 24, padY = 12 } = opts;
        const fs = Math.max(28, size);
        g.save();
        g.font = `900 ${fs}px "NSC", sans-serif`;
        const tw = g.measureText(text).width;
        const bw = tw + padX * 2, bh = fs + padY * 2;
        const k = expo(p);
        g.fillStyle = bg;
        g.beginPath();
        g.roundRect(cx - bw / 2, cy - bh / 2, bw * k, bh, 10);
        g.fill();
        g.globalAlpha *= snap(p);
        g.fillStyle = color;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(text, cx, cy + 2);
        g.restore();
      },
      strikeFlip(oldText, newText, cx, cy, p, opts = {}) {
        const { size = 44 } = opts;
        const fs = Math.max(28, size);
        g.save();
        g.font = `900 ${fs}px "NSC", sans-serif`;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        if (p < 0.5) {
          const pS = cl(p / 0.45);
          const tw = g.measureText(oldText).width;
          g.fillStyle = rgba(PAL.titanium, 0.72);
          g.fillText(oldText, cx, cy);
          g.strokeStyle = PAL.bronze;
          g.lineWidth = 6;
          g.beginPath();
          g.moveTo(cx - tw / 2 - 14, cy + 6);
          g.lineTo(cx - tw / 2 - 14 + (tw + 28) * expo(pS), cy - 6);
          g.stroke();
        } else {
          const pN = cl((p - 0.5) / 0.45);
          const sc = lerp(1.25, 1.0, spring(pN));
          g.translate(cx, cy); g.scale(sc, sc);
          g.fillStyle = PAL.goldBright;
          g.shadowColor = rgba(PAL.gold, 0.5); g.shadowBlur = 18;
          g.fillText(newText, 0, 0);
        }
        g.restore();
      },
    };
  }

  function makeViz(g) {
    return {
      drawPhotoCard(src, x, y, w, h, t, opts = {}) {
        const { r = 18, dim = 0.62, border = rgba(PAL.gold, 0.42), zoomAmp = 0.06 } = opts;
        g.save();
        g.beginPath(); g.roundRect(x, y, w, h, r); g.clip();
        const im = getImg(src);
        if (im) {
          const sc = 1 + Math.sin(t * 0.4) * zoomAmp * 0.5 + zoomAmp * 0.5;
          const ratio = Math.max(w / im.naturalWidth, h / im.naturalHeight) * sc;
          const dw = im.naturalWidth * ratio, dh = im.naturalHeight * ratio;
          g.drawImage(im, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
        } else {
          const bg = g.createLinearGradient(x, y, x, y + h);
          bg.addColorStop(0, '#161B26'); bg.addColorStop(1, '#0A0D13');
          g.fillStyle = bg; g.fillRect(x, y, w, h);
        }
        const ov = g.createLinearGradient(x, y, x, y + h);
        ov.addColorStop(0, `rgba(10,12,16,${Math.min(0.92, dim + 0.14)})`);
        ov.addColorStop(0.5, `rgba(10,12,16,${dim})`);
        ov.addColorStop(1, `rgba(10,12,16,${Math.min(0.95, dim + 0.22)})`);
        g.fillStyle = ov; g.fillRect(x, y, w, h);
        g.restore();
        g.save();
        g.strokeStyle = border; g.lineWidth = 2;
        g.beginPath(); g.roundRect(x, y, w, h, r); g.stroke();
        g.restore();
      },
      drawGauge(cx, cy, r, val01, opts = {}) {
        const { label = '', valText = '', warn = false } = opts;
        val01 = cl(val01);
        g.save();
        const a0 = Math.PI * 0.85, a1 = Math.PI * 2.15;
        // 背景弧
        g.strokeStyle = 'rgba(216,224,235,0.16)'; g.lineWidth = 20; g.lineCap = 'round';
        g.beginPath(); g.arc(cx, cy, r, a0, a1); g.stroke();
        // 警示低位区
        g.strokeStyle = rgba(PAL.bronze, 0.55); g.lineWidth = 20;
        g.beginPath(); g.arc(cx, cy, r, a0, a0 + (a1 - a0) * 0.30); g.stroke();
        // 当前值弧
        const curA = lerp(a0, a1, val01);
        g.strokeStyle = warn ? PAL.bronze : PAL.goldBright; g.lineWidth = 20;
        g.beginPath(); g.arc(cx, cy, r, a0, curA); g.stroke();
        // 指针
        g.strokeStyle = PAL.ivory; g.lineWidth = 6;
        g.beginPath();
        g.moveTo(cx, cy);
        g.lineTo(cx + Math.cos(curA) * (r - 22), cy + Math.sin(curA) * (r - 22));
        g.stroke();
        g.fillStyle = warn ? PAL.bronze : PAL.goldBright;
        g.beginPath(); g.arc(cx, cy, 12, 0, Math.PI * 2); g.fill();
        if (valText) {
          g.textAlign = 'center'; g.textBaseline = 'middle';
          g.font = '900 44px "NSC", sans-serif';
          g.fillStyle = warn ? PAL.bronze : PAL.goldBright;
          g.fillText(valText, cx, cy + r * 0.48);
        }
        if (label) {
          g.textAlign = 'center'; g.textBaseline = 'middle';
          g.font = '800 28px "NSC", sans-serif';
          g.fillStyle = PAL.ivory;
          g.fillText(label, cx, cy + r * 0.80);
        }
        g.restore();
      },
      drawReservoir(x, y, w, h, level01, t, opts = {}) {
        const { title = '', sub = '', warn = false } = opts;
        level01 = cl(level01);
        g.save();
        g.fillStyle = 'rgba(14,18,26,0.92)';
        g.strokeStyle = warn ? rgba(PAL.bronze, 0.78) : rgba(PAL.gold, 0.55);
        g.lineWidth = 2.5;
        g.beginPath(); g.roundRect(x, y, w, h, 16); g.fill(); g.stroke();
        // 液面裁切
        g.save();
        g.beginPath(); g.roundRect(x + 4, y + 4, w - 8, h - 8, 12); g.clip();
        const wy = y + h - h * level01;
        const gr = g.createLinearGradient(x, wy, x, y + h);
        gr.addColorStop(0, warn ? rgba(PAL.bronze, 0.62) : rgba(PAL.gold, 0.55));
        gr.addColorStop(1, warn ? rgba(PAL.bronze, 0.16) : rgba(PAL.goldDeep, 0.22));
        g.fillStyle = gr;
        g.beginPath();
        g.moveTo(x, y + h);
        for (let px = 0; px <= w; px += 12) {
          const wave = Math.sin(px * 0.035 + t * 4.2) * 7;
          g.lineTo(x + px, wy + wave);
        }
        g.lineTo(x + w, y + h);
        g.closePath();
        g.fill();
        g.restore();
        if (title) {
          g.textAlign = 'center'; g.textBaseline = 'middle';
          g.font = '900 34px "NSC", sans-serif'; g.fillStyle = PAL.ivory;
          g.fillText(title, x + w / 2, y + 44);
        }
        if (sub) {
          g.textAlign = 'center'; g.textBaseline = 'middle';
          g.font = '800 30px "NSC", sans-serif'; g.fillStyle = warn ? PAL.bronze : PAL.goldBright;
          g.fillText(sub, x + w / 2, y + h - 38);
        }
        g.restore();
      },
      drawScale(cx, cy, w, tiltRad, leftLabel, rightLabel, opts = {}) {
        g.save();
        // 底座与支柱
        g.strokeStyle = PAL.titanium; g.lineWidth = 6;
        g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx, cy + 128); g.stroke();
        g.fillStyle = PAL.gold;
        g.beginPath(); g.roundRect(cx - 70, cy + 124, 140, 14, 7); g.fill();
        // 旋转横梁
        const hw = w / 2;
        const lx = cx - Math.cos(tiltRad) * hw, ly = cy - Math.sin(tiltRad) * hw;
        const rx = cx + Math.cos(tiltRad) * hw, ry = cy + Math.sin(tiltRad) * hw;
        g.strokeStyle = PAL.goldBright; g.lineWidth = 8; g.lineCap = 'round';
        g.beginPath(); g.moveTo(lx, ly); g.lineTo(rx, ry); g.stroke();
        g.fillStyle = PAL.goldBright;
        g.beginPath(); g.arc(cx, cy, 12, 0, Math.PI * 2); g.fill();
        // 左右托盘
        for (const [px, py, lb, col] of [[lx, ly, leftLabel, PAL.goldBright], [rx, ry, rightLabel, PAL.titanium]]) {
          g.strokeStyle = rgba(col, 0.7); g.lineWidth = 3;
          g.beginPath(); g.moveTo(px, py); g.lineTo(px, py + 54); g.stroke();
          g.fillStyle = 'rgba(18,22,31,0.92)'; g.strokeStyle = col; g.lineWidth = 2.4;
          g.beginPath(); g.roundRect(px - 132, py + 54, 264, 72, 12); g.fill(); g.stroke();
          g.textAlign = 'center'; g.textBaseline = 'middle';
          g.font = '900 30px "NSC", sans-serif'; g.fillStyle = col;
          g.fillText(lb, px, py + 90);
        }
        g.restore();
      },
      drawFunnel(x, y, w, h, t, opts = {}) {
        const { passLabel = '真现金流', rejectLabel = '账面空转' } = opts;
        g.save();
        const cx = x + w / 2, midY = y + h * 0.45;
        // 漏斗滤网外形
        g.fillStyle = 'rgba(223,182,104,0.09)';
        g.strokeStyle = PAL.goldBright; g.lineWidth = 3;
        g.beginPath();
        g.moveTo(x + 40, y); g.lineTo(x + w - 40, y);
        g.lineTo(cx + 80, midY); g.lineTo(cx - 80, midY);
        g.closePath(); g.fill(); g.stroke();
        // 滤网栅格线
        g.strokeStyle = rgba(PAL.goldBright, 0.75); g.lineWidth = 4;
        g.setLineDash([12, 10]);
        g.beginPath(); g.moveTo(cx - 80, midY); g.lineTo(cx + 80, midY); g.stroke();
        g.setLineDash([]);
        // 动态落粒：金色真现金流过筛直落底部，暗铜空转泡沫弹向右侧
        for (let i = 0; i < 14; i++) {
          const f = (t * 0.55 + i / 14) % 1;
          const isGood = i % 2 === 0;
          if (f < 0.48) {
            const p = f / 0.48;
            const px = cx + (rnd(i * 4.3) - 0.5) * (w - 140) * (1 - p * 0.65);
            const py = lerp(y + 10, midY - 6, p);
            g.fillStyle = isGood ? PAL.goldBright : PAL.bronze;
            g.beginPath(); g.arc(px, py, isGood ? 8 : 7, 0, Math.PI * 2); g.fill();
          } else {
            const p = (f - 0.48) / 0.52;
            if (isGood) {
              const px = cx + (rnd(i * 2.1) - 0.5) * 60;
              const py = lerp(midY + 6, y + h - 42, p);
              g.fillStyle = rgba(PAL.goldBright, 1 - p * 0.35);
              g.beginPath(); g.arc(px, py, 9, 0, Math.PI * 2); g.fill();
            } else {
              const px = lerp(cx + 60, x + w - 24, p);
              const py = midY - Math.sin(p * Math.PI) * 70 + p * 35;
              g.fillStyle = rgba(PAL.bronze, 1 - p);
              g.beginPath(); g.arc(px, py, 7, 0, Math.PI * 2); g.fill();
            }
          }
        }
        // 标注（>= 28px 手机大字）
        g.textAlign = 'center'; g.font = '900 30px "NSC", sans-serif';
        g.fillStyle = PAL.goldBright; g.fillText(`↓ ${passLabel}`, cx, y + h - 10);
        g.textAlign = 'right'; g.fillStyle = PAL.bronze; g.fillText(`${rejectLabel} ↗`, x + w - 12, midY - 26);
        g.restore();
      },

      // ==================== Editorial v3.0 去框化国际视觉组件库 ====================

      // 1. 左对齐编辑级幕主标题（Zone 2: y 14..136，纯白 900 重黑单行大字，对标 @宏观棱镜 66px + 34px 副标题）
      drawEditorialHeader(title, sub = '', p = 1) {
        p = cl(p);
        if (p <= 0.01) return;
        const x0 = 14; // 90 + 14 = 104px，与 #brand / #series 精确铅垂左对齐
        const maxW = 872; // 严守视频号 104px 右安全边距，绝不被边界吃字
        g.save();
        g.globalAlpha = snap(p);
        const dx = x0 + lerp(-18, 0, snap(p));
        g.textAlign = 'left'; g.textBaseline = 'top';
        let fs = 66;
        g.font = `900 ${fs}px "NSC", sans-serif`;
        while (fs > 44 && g.measureText(title).width > maxW) {
          fs -= 2;
          g.font = `900 ${fs}px "NSC", sans-serif`;
        }
        g.fillStyle = PAL.ivory;
        g.shadowColor = 'rgba(0,0,0,0.84)'; g.shadowBlur = 16;
        g.fillText(title, dx, 12);
        if (sub) {
          g.shadowBlur = 10;
          let sfs = 34;
          g.font = `700 ${sfs}px "NSC", sans-serif`;
          while (sfs > 26 && g.measureText(sub).width > maxW) {
            sfs -= 1;
            g.font = `700 ${sfs}px "NSC", sans-serif`;
          }
          g.fillStyle = '#C8C6C0';
          g.fillText(sub, dx, 94);
        }
        g.restore();
      },

      // 2. 极简水平时间轴（对齐 f01：橘黄生长线 + 均匀节点 + 右上橘黄大读数）
      drawTimeline(milestones, p = 1, opts = {}) {
        const { y = 390, leftTag = '', rightBig = '', sub = '' } = opts;
        p = cl(p);
        if (p <= 0.01) return;
        g.save();
        g.textBaseline = 'alphabetic';
        if (leftTag) {
          g.textAlign = 'left'; g.font = '800 38px "NSC", sans-serif';
          g.fillStyle = PAL.ivory; g.fillText(leftTag, 0, y - 34);
        }
        if (rightBig) {
          g.textAlign = 'right'; g.font = '900 68px "DIN Alternate","NSC",sans-serif';
          g.fillStyle = PAL.orange; g.fillText(rightBig, W, y - 28);
        }
        // 基线与橘黄生长线
        g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke();
        g.strokeStyle = PAL.orange; g.lineWidth = 5;
        g.beginPath(); g.moveTo(0, y); g.lineTo(W * eo(p), y); g.stroke();
        const n = milestones.length;
        milestones.forEach((m, i) => {
          const frac = n <= 1 ? 0.5 : i / (n - 1);
          const x = frac * W;
          const mp = cl((p - frac * 0.65) / 0.28);
          if (mp <= 0) return;
          g.save();
          g.globalAlpha = snap(mp);
          g.fillStyle = PAL.orange;
          g.beginPath(); g.arc(x, y, 8, 0, Math.PI * 2); g.fill();
          g.font = '800 34px "NSC", sans-serif';
          g.fillStyle = PAL.ivory;
          g.textAlign = i === 0 ? 'left' : (i === n - 1 ? 'right' : 'center');
          g.fillText(m, x, y + 54);
          g.restore();
        });
        if (sub) {
          g.globalAlpha = cl((p - 0.5) / 0.3);
          g.textAlign = 'left'; g.font = '700 32px "NSC", sans-serif';
          g.fillStyle = PAL.slate; g.fillText(sub, 0, y + 122);
        }
        g.restore();
      },

      // 3. 开放式左右对峙（对齐 f05：无外框大字 + 居中动态橘黄双向/单向箭头，内置防重叠限宽）
      drawOpenVersus(leftItems, rightItems, p = 1, opts = {}) {
        const { y = 330, arrow = '⇄', centerLabel = '', leftColor = PAL.slate, rightColor = PAL.orange } = opts;
        p = cl(p);
        if (p <= 0.01) return;
        g.save();
        const lArr = Array.isArray(leftItems) ? leftItems : [leftItems];
        const rArr = Array.isArray(rightItems) ? rightItems : [rightItems];
        const xL = 14, xR = W - 14, colMaxW = 320;
        // 左列
        g.globalAlpha = snap(cl(p / 0.45));
        g.textAlign = 'left'; g.textBaseline = 'middle';
        lArr.forEach((txt, i) => {
          let fs = i === 0 ? 44 : 32;
          const wt = i === 0 ? '900' : '700';
          g.font = `${wt} ${fs}px "NSC", sans-serif`;
          while (fs > 24 && g.measureText(txt).width > colMaxW) { fs -= 2; g.font = `${wt} ${fs}px "NSC", sans-serif`; }
          g.fillStyle = i === 0 ? PAL.ivory : leftColor;
          g.fillText(txt, xL, y + i * 64);
        });
        // 右列
        const rp = cl((p - 0.25) / 0.45);
        if (rp > 0) {
          g.globalAlpha = snap(rp);
          g.textAlign = 'right';
          rArr.forEach((txt, i) => {
            let fs = i === 0 ? 44 : 32;
            const wt = i === 0 ? '900' : '700';
            g.font = `${wt} ${fs}px "NSC", sans-serif`;
            while (fs > 24 && g.measureText(txt).width > colMaxW) { fs -= 2; g.font = `${wt} ${fs}px "NSC", sans-serif`; }
            g.fillStyle = i === 0 ? rightColor : PAL.ivory;
            g.fillText(txt, xR, y + i * 64);
          });
        }
        // 中央动态能量线与箭头
        const ap = cl((p - 0.35) / 0.40);
        if (ap > 0) {
          g.globalAlpha = snap(ap);
          const cy = y + Math.max(lArr.length, rArr.length) * 32 - 32;
          g.strokeStyle = PAL.orange; g.lineWidth = 3.5;
          const half = 72 * eo(ap);
          g.beginPath(); g.moveTo(W / 2 - half, cy); g.lineTo(W / 2 + half, cy); g.stroke();
          g.textAlign = 'center'; g.font = '900 44px "NSC", sans-serif';
          g.fillStyle = PAL.orange; g.fillText(arrow, W / 2, cy - 34);
          if (centerLabel) {
            let cfs = 28;
            g.font = `800 ${cfs}px "NSC", sans-serif`;
            while (cfs > 22 && g.measureText(centerLabel).width > 168) { cfs -= 2; g.font = `800 ${cfs}px "NSC", sans-serif`; }
            g.fillStyle = PAL.accentBright; g.fillText(centerLabel, W / 2, cy + 38);
          }
        }
        g.restore();
      },

      // 4. 极简括弧约束聚焦（对齐 f08：上下细线 + 左右对称橘黄括弧锁定核心词）
      drawBracketFocus(coreText, subItems = [], p = 1, opts = {}) {
        const { y = 390, topNote = '' } = opts;
        p = cl(p);
        if (p <= 0.01) return;
        g.save();
        if (topNote) {
          g.globalAlpha = snap(cl(p / 0.3));
          g.textAlign = 'center'; g.font = '800 32px "NSC", sans-serif';
          g.fillStyle = PAL.accentBright; g.fillText(topNote, W / 2, y - 108);
        }
        // 括弧线（左右各一段 [ ] 极简高阶几何）
        const bp = eo(cl(p / 0.45));
        const hw = 430 * bp, hh = 56;
        g.strokeStyle = PAL.orange; g.lineWidth = 3.5;
        // 左括弧 + 底线
        g.beginPath();
        g.moveTo(W / 2 - hw + 28, y - hh); g.lineTo(W / 2 - hw, y - hh);
        g.lineTo(W / 2 - hw, y + hh); g.lineTo(W / 2 + hw, y + hh);
        g.lineTo(W / 2 + hw, y - hh); g.lineTo(W / 2 + hw - 28, y - hh);
        g.stroke();
        // 居中核心大字
        g.globalAlpha = snap(cl((p - 0.12) / 0.35));
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = '900 54px "NSC", sans-serif'; g.fillStyle = PAL.orange;
        g.fillText(coreText, W / 2, y);
        // 下方并列或逐行极简要点（同级严格统一 34px！）
        subItems.forEach((it, i) => {
          const sp = cl((p - 0.35 - i * 0.16) / 0.25);
          if (sp <= 0) return;
          g.save();
          g.globalAlpha = snap(sp);
          const sy = y + 128 + i * 68;
          g.textAlign = 'left'; g.textBaseline = 'middle';
          g.font = '900 34px "DIN Alternate","NSC",sans-serif'; g.fillStyle = PAL.orange;
          g.fillText(`0${i + 1}`, 24, sy);
          g.font = '800 36px "NSC", sans-serif'; g.fillStyle = PAL.ivory;
          g.fillText(it, 96, sy);
          g.restore();
        });
        g.restore();
      },

      // 5. 双列无框职责 + 垂直橘黄穿透因果箭头（对齐 f07）
      drawSplitCausal(leftLines, rightLines, midText, botText, p = 1, opts = {}) {
        const { y = 215 } = opts;
        p = cl(p);
        if (p <= 0.01) return;
        g.save();
        g.textBaseline = 'top';
        // 顶部左右两列无框粗体白字（字号严格统一 42px）
        g.globalAlpha = snap(cl(p / 0.32));
        g.font = '900 42px "NSC", sans-serif'; g.fillStyle = PAL.ivory;
        g.textAlign = 'left';
        leftLines.forEach((ln, i) => g.fillText(ln, 0, y + i * 56));
        g.textAlign = 'right';
        rightLines.forEach((ln, i) => g.fillText(ln, W, y + i * 56));

        // 水平细分隔线
        const sepY = y + Math.max(leftLines.length, rightLines.length) * 56 + 34;
        const lp = eo(cl((p - 0.20) / 0.30));
        g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 3;
        g.beginPath(); g.moveTo(0, sepY); g.lineTo(W * lp, sepY); g.stroke();

        // 中段因果词 + 垂直穿透橘黄箭头
        const mp = cl((p - 0.38) / 0.30);
        if (mp > 0) {
          g.globalAlpha = snap(mp);
          g.textAlign = 'left'; g.font = '800 38px "NSC", sans-serif'; g.fillStyle = PAL.slate;
          g.fillText(midText, 0, sepY + 46);

          const arrowLen = 185 * eo(mp);
          const ax = W * 0.56, ay0 = sepY + 12, ay1 = ay0 + arrowLen;
          g.strokeStyle = PAL.orange; g.lineWidth = 5;
          g.beginPath(); g.moveTo(ax, ay0); g.lineTo(ax, ay1); g.stroke();
          if (mp > 0.6) {
            g.fillStyle = PAL.orange;
            g.beginPath(); g.moveTo(ax, ay1 + 10); g.lineTo(ax - 12, ay1 - 10); g.lineTo(ax + 12, ay1 - 10); g.closePath(); g.fill();
          }
        }
        // 底部穿透结论（纯正橘黄 44px）
        const bp = cl((p - 0.62) / 0.30);
        if (bp > 0) {
          g.globalAlpha = snap(bp);
          g.textAlign = 'left'; g.font = '900 44px "NSC", sans-serif'; g.fillStyle = PAL.orange;
          g.fillText(botText, 0, sepY + 225);
        }
        g.restore();
      },

      // 6. 极简三档阶梯柱状图（无多余外框，严格统一标签字号）
      drawStepLadder(tiers, p = 1, opts = {}) {
        const { baseY = 580, maxH = 320 } = opts;
        p = cl(p);
        if (p <= 0.01) return;
        g.save();
        // 极简底轴线
        g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = 2.5;
        g.beginPath(); g.moveTo(0, baseY); g.lineTo(W, baseY); g.stroke();
        const gap = 42, bw = (W - gap * (tiers.length - 1)) / tiers.length;
        tiers.forEach((tr, i) => {
          const tp = eo(cl((p - i * 0.16) / 0.38));
          if (tp <= 0) return;
          const x = i * (bw + gap);
          const h = maxH * (tr.ratio || 0.5) * tp;
          const y = baseY - h;
          g.save();
          g.fillStyle = tr.highlight ? PAL.orange : `rgba(${PAL.accentRgb},0.82)`;
          g.beginPath(); g.roundRect(x, y, bw, h, [10, 10, 0, 0]); g.fill();
          // 柱顶统一 34px 标题
          g.textAlign = 'center'; g.textBaseline = 'bottom';
          g.font = '900 34px "NSC", sans-serif';
          g.fillStyle = tr.highlight ? PAL.orange : PAL.ivory;
          g.fillText(tr.top || '', x + bw / 2, y - 16);
          // 柱底统一 32px 标签
          g.textBaseline = 'top';
          g.font = '800 32px "NSC", sans-serif';
          g.fillStyle = PAL.slate;
          g.fillText(tr.label || '', x + bw / 2, baseY + 18);
          g.restore();
        });
        g.restore();
      },

      // 7. 极简三节点横向传导链路（无厚重实底盒，细线 + 流光粒子）
      drawFlowChain(nodes, p = 1, localT = 0, opts = {}) {
        const { y = 690 } = opts;
        p = cl(p);
        if (p <= 0.01) return;
        g.save();
        const n = nodes.length;
        const gap = 58, nw = (W - gap * (n - 1)) / n;
        nodes.forEach((txt, i) => {
          const np = cl((p - i * 0.18) / 0.32);
          if (np <= 0) return;
          const x = i * (nw + gap);
          const isLast = i === n - 1;
          g.save();
          g.globalAlpha = snap(np);
          g.strokeStyle = isLast ? PAL.orange : `rgba(${PAL.accentRgb},0.75)`;
          g.lineWidth = 2.5;
          g.beginPath(); g.roundRect(x, y - 40, nw, 80, 12); g.stroke();
          g.textAlign = 'center'; g.textBaseline = 'middle';
          g.font = '800 32px "NSC", sans-serif';
          g.fillStyle = isLast ? PAL.orange : PAL.ivory;
          g.fillText(txt, x + nw / 2, y);
          // 连接箭头与流光粒子
          if (i < n - 1) {
            const ax0 = x + nw + 8, ax1 = x + nw + gap - 8;
            g.strokeStyle = PAL.orange; g.lineWidth = 3;
            g.beginPath(); g.moveTo(ax0, y); g.lineTo(ax1, y); g.stroke();
            const dotX = lerp(ax0, ax1, (localT * 1.1 + i * 0.4) % 1);
            g.fillStyle = PAL.orange;
            g.beginPath(); g.arc(dotX, y, 5, 0, Math.PI * 2); g.fill();
          }
          g.restore();
        });
        g.restore();
      },

      // 8. 极简无框 3 锚点收口（01/02/03 橘黄序号 + 纯白大字 + 极细底线）
      drawAnchorList(items, p = 1, opts = {}) {
        const { startY = 210, rowGap = 154 } = opts;
        p = cl(p);
        if (p <= 0.01) return;
        items.forEach((it, i) => {
          const ap = cl((p - i * 0.20) / 0.30);
          if (ap <= 0) return;
          const y = startY + i * rowGap;
          g.save();
          g.globalAlpha = snap(ap);
          const dx = lerp(-24, 0, snap(ap));
          g.textAlign = 'left'; g.textBaseline = 'top';
          g.font = '900 46px "DIN Alternate","NSC",sans-serif'; g.fillStyle = PAL.orange;
          g.fillText(`0${i + 1}`, dx, y);
          this.fitText(it.title, 86 + dx, y, W - 96, 900, 44, PAL.ivory, { baseline: 'top' });
          if (it.sub) {
            this.fitText(it.sub, 86 + dx, y + 60, W - 96, 700, 30, PAL.slate, { baseline: 'top', minFs: 22 });
          }
          g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 1.5;
          g.beginPath(); g.moveTo(0, y + 114); g.lineTo(W, y + 114); g.stroke();
          g.restore();
        });
      },

      // ==================== 黄金前十秒三拍留存组件（Golden 10s 3-Beat） ====================
      // 铁律：t=0.0s 即有主视觉（绝不空屏）· 严密绑定口播词级 stepWin · 4 种开场变阵不重样
      drawOpeningBeat(mode, cfg, c) {
        const { localT, stepWin, stepT } = c;
        const t1 = Math.max(2.4, Math.min(4.2, stepT(1, 3.0)));
        const t2 = Math.max(t1 + 2.2, Math.min(8.6, stepT(3, 6.8)));

        // Beat 1 (0.0s 即刻在屏，0.22s 内定焦)
        const b1 = cl(0.72 + 0.28 * cl(localT / 0.22));
        // Beat 2 (约 2.8s–6.5s 具象证据展开)
        const b2 = motion.win(localT, t1, 0.55);
        // Beat 3 (约 6.5s–10.0s 反差锁死 + 悬念与收益预告)
        const b3 = motion.win(localT, t2, 0.50);

        if (mode === 'meter_surge') {
          // 第 0 帧即呈现强焦点主命题 + 动态基准横线
          this.drawEditorialHeader(cfg.title || '', cfg.sub || '', b1);
          const items = cfg.items || [];
          const baseY = 518, maxH = 260, gap = 34;
          const bw = (W - gap * (items.length - 1)) / Math.max(1, items.length);

          // 极简底轴线（t=0.0s 即刻在屏并带微脉冲）
          g.save();
          g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = 2.5;
          g.beginPath(); g.moveTo(0, baseY); g.lineTo(W, baseY); g.stroke();
          items.forEach((it, i) => {
            // 第 0 根在 0.0s 立刻起跳 45%，其余随口播节拍依次飙升
            const startT = i === 0 ? 0.0 : (t1 - 0.6 + i * 1.15);
            const rawP = i === 0 ? cl(0.45 + 0.55 * cl(localT / 0.85)) : motion.win(localT, startT, 0.75);
            const pBar = eo(rawP);
            if (pBar <= 0.01) return;
            const x = i * (bw + gap);
            const breathe = 1 + 0.018 * Math.sin(localT * 3.8 + i * 1.3);
            const h = maxH * (it.ratio || 0.7) * pBar * breathe;
            const y = baseY - h;
            const isHi = it.highlight !== false;
            g.fillStyle = isHi ? PAL.orange : `rgba(${PAL.accentRgb},0.78)`;
            g.beginPath(); g.roundRect(x, y, bw, h, [10, 10, 0, 0]); g.fill();
            g.textAlign = 'center'; g.textBaseline = 'bottom';
            g.font = '900 32px "NSC", sans-serif';
            g.fillStyle = isHi ? PAL.orange : PAL.ivory;
            g.fillText(it.val || '↑', x + bw / 2, y - 14);
            g.textBaseline = 'top';
            g.font = '800 32px "NSC", sans-serif';
            g.fillStyle = PAL.ivory;
            g.fillText(it.label || '', x + bw / 2, baseY + 18);
          });
          g.restore();

          // Beat 2→3：对比压降条（如整体物价低位）
          if (cfg.contrast && b2 > 0) {
            const cy = 626;
            g.save();
            g.globalAlpha = snap(b2);
            g.textAlign = 'left'; g.textBaseline = 'alphabetic';
            g.font = '800 34px "NSC", sans-serif'; g.fillStyle = PAL.slate;
            g.fillText(cfg.contrast.label, 0, cy);
            g.textAlign = 'right'; g.fillStyle = PAL.accentBright;
            g.fillText(cfg.contrast.val, W, cy);
            const barW = W * (cfg.contrast.ratio || 0.28) * eo(b2);
            g.fillStyle = 'rgba(255,255,255,0.12)';
            g.beginPath(); g.roundRect(0, cy + 16, W, 16, 8); g.fill();
            g.fillStyle = PAL.accent;
            g.beginPath(); g.roundRect(0, cy + 16, barW, 16, 8); g.fill();
            g.restore();
          }

          // Beat 3（6.5–10s）：悬念锁定 + 收益预告
          if (cfg.hookLine && b3 > 0) {
            g.save();
            g.globalAlpha = snap(b3);
            g.strokeStyle = `rgba(${PAL.accentRgb},0.42)`; g.lineWidth = 2;
            g.beginPath(); g.moveTo(0, 742); g.lineTo(W * eo(b3), 742); g.stroke();
            g.textAlign = 'left'; g.textBaseline = 'top';
            g.font = '900 40px "NSC", sans-serif'; g.fillStyle = PAL.orange;
            g.fillText(cfg.hookLine, 0, 764);
            if (cfg.payoff) {
              g.font = '800 30px "NSC", sans-serif'; g.fillStyle = PAL.ivory;
              g.fillText(cfg.payoff, 0, 820);
            }
            g.restore();
          }
        } else if (mode === 'number_shock') {
          this.drawEditorialHeader(cfg.title || '', cfg.sub || '', b1);
          // Beat 1: 巨型数字第 0 帧即出现并滚动到位，Beat 2 上移让位给拆解线
          const shiftY = lerp(360, 250, eo(b2));
          const scale = lerp(1.0, 0.76, eo(b2));
          g.save();
          g.translate(0, shiftY);
          g.scale(scale, scale);
          g.textAlign = 'left'; g.textBaseline = 'middle';
          g.font = '900 108px "DIN Alternate","NSC",sans-serif'; g.fillStyle = PAL.orange;
          g.fillText(cfg.bigNum || '', 0, 0);
          g.font = '800 36px "NSC", sans-serif'; g.fillStyle = PAL.slate;
          g.fillText(cfg.bigLabel || '', 0, 72);
          g.restore();
          if (b2 > 0 && cfg.branches) {
            this.drawOpenVersus(cfg.branches[0], cfg.branches[1], b2, { y: 470, arrow: '⇄', centerLabel: cfg.gapLabel || '' });
          }
          if (cfg.hookLine && b3 > 0) {
            g.save();
            g.globalAlpha = snap(b3);
            g.textAlign = 'left'; g.font = '900 40px "NSC", sans-serif'; g.fillStyle = PAL.orange;
            g.fillText(cfg.hookLine, 0, 780);
            g.restore();
          }
        } else if (mode === 'scissor_split') {
          this.drawEditorialHeader(cfg.title || '', cfg.sub || '', b1);
          const x0 = 0, x1 = W, midY = 440;
          const prog = cl(0.28 + 0.72 * cl(localT / 7.5));
          g.save();
          // 上扬橘黄线
          g.strokeStyle = PAL.orange; g.lineWidth = 6; g.lineCap = 'round';
          g.beginPath(); g.moveTo(x0, midY);
          g.quadraticCurveTo(x1 * 0.45 * prog, midY - 40 * prog, x1 * prog, midY - 190 * prog);
          g.stroke();
          // 下行主题辅色线
          g.strokeStyle = PAL.accent; g.lineWidth = 5;
          g.beginPath(); g.moveTo(x0, midY);
          g.quadraticCurveTo(x1 * 0.45 * prog, midY + 35 * prog, x1 * prog, midY + 170 * prog);
          g.stroke();
          // 末端呼吸点与标签
          const ex = x1 * prog, eyUp = midY - 190 * prog, eyDn = midY + 170 * prog;
          const pr = 9 + 3 * Math.sin(localT * 6);
          g.fillStyle = PAL.orange; g.beginPath(); g.arc(ex, eyUp, pr, 0, Math.PI * 2); g.fill();
          g.fillStyle = PAL.accent; g.beginPath(); g.arc(ex, eyDn, pr - 1, 0, Math.PI * 2); g.fill();
          g.textAlign = 'right'; g.font = '900 36px "NSC", sans-serif';
          g.fillStyle = PAL.orange; g.fillText(cfg.upLabel || '', Math.max(260, ex - 18), eyUp - 22);
          g.fillStyle = PAL.accentBright; g.fillText(cfg.downLabel || '', Math.max(260, ex - 18), eyDn + 44);
          if (cfg.hookLine && b3 > 0) {
            g.globalAlpha = snap(b3);
            g.textAlign = 'left'; g.font = '900 40px "NSC", sans-serif'; g.fillStyle = PAL.orange;
            g.fillText(cfg.hookLine, 0, 780);
          }
          g.restore();
        } else if (mode === 'myth_flip') {
          this.drawEditorialHeader(cfg.title || '', cfg.sub || '', b1);
          const strikeP = motion.win(localT, t1, 0.45);
          g.save();
          // 旧认知（t=0.0s 即刻在屏）
          g.globalAlpha = lerp(1, 0.38, strikeP);
          g.textAlign = 'left'; g.font = '900 46px "NSC", sans-serif'; g.fillStyle = PAL.ivory;
          g.fillText(cfg.myth || '', 0, 290);
          if (strikeP > 0) {
            g.globalAlpha = 1;
            g.strokeStyle = PAL.orange; g.lineWidth = 5;
            g.beginPath(); g.moveTo(0, 276); g.lineTo(W * 0.85 * eo(strikeP), 276); g.stroke();
          }
          // 真相翻转
          if (b2 > 0) {
            g.globalAlpha = snap(b2);
            g.font = '900 50px "NSC", sans-serif'; g.fillStyle = PAL.orange;
            g.fillText(cfg.truth || '', 0, 420);
          }
          if (cfg.hookLine && b3 > 0) {
            g.globalAlpha = snap(b3);
            g.font = '800 36px "NSC", sans-serif'; g.fillStyle = PAL.ivory;
            g.fillText(cfg.hookLine, 0, 560);
          }
          g.restore();
        }
      },

      // ==================== Editorial v3.1 扩展多样化视觉原语（图标/曲线/柱图/环形/瀑布/实景切片） ====================

      // 极简高阶矢量图标（线条风格，零廉价感）：bank / house / wallet / chart_down / chart_up / shield / gear / coin / person / arrow_loop
      drawIcon(name, cx, cy, size = 44, col = PAL.orange) {
        const s = size * 0.5;
        g.save();
        g.translate(cx, cy);
        g.strokeStyle = col; g.fillStyle = col;
        g.lineWidth = Math.max(2.6, size * 0.07);
        g.lineCap = 'round'; g.lineJoin = 'round';
        if (name === 'bank') {
          g.beginPath(); g.moveTo(-s, -s * 0.35); g.lineTo(0, -s); g.lineTo(s, -s * 0.35); g.closePath(); g.stroke();
          [-0.6, 0, 0.6].forEach(k => { g.beginPath(); g.moveTo(s * k, -s * 0.35); g.lineTo(s * k, s * 0.65); g.stroke(); });
          g.beginPath(); g.moveTo(-s, s * 0.65); g.lineTo(s, s * 0.65); g.stroke();
        } else if (name === 'house') {
          g.beginPath(); g.moveTo(-s, -s * 0.1); g.lineTo(0, -s); g.lineTo(s, -s * 0.1); g.stroke();
          g.beginPath(); g.moveTo(-s * 0.72, -s * 0.2); g.lineTo(-s * 0.72, s * 0.85); g.lineTo(s * 0.72, s * 0.85); g.lineTo(s * 0.72, -s * 0.2); g.stroke();
          g.beginPath(); g.rect(-s * 0.22, s * 0.2, s * 0.44, s * 0.65); g.stroke();
        } else if (name === 'wallet') {
          g.beginPath(); g.roundRect(-s, -s * 0.68, s * 2, s * 1.4, 8); g.stroke();
          g.beginPath(); g.roundRect(s * 0.2, -s * 0.16, s * 0.8, s * 0.42, 6); g.stroke();
          g.beginPath(); g.arc(s * 0.52, s * 0.05, 3.2, 0, Math.PI * 2); g.fill();
        } else if (name === 'shield') {
          g.beginPath(); g.moveTo(0, -s); g.lineTo(s * 0.85, -s * 0.6); g.lineTo(s * 0.72, s * 0.25); g.quadraticCurveTo(0, s, 0, s); g.quadraticCurveTo(0, s, -s * 0.72, s * 0.25); g.lineTo(-s * 0.85, -s * 0.6); g.closePath(); g.stroke();
        } else if (name === 'chart_down') {
          g.beginPath(); g.moveTo(-s, -s * 0.6); g.lineTo(-s * 0.2, -s * 0.1); g.lineTo(s * 0.2, -s * 0.35); g.lineTo(s, s * 0.65); g.stroke();
          g.beginPath(); g.moveTo(s * 0.45, s * 0.65); g.lineTo(s, s * 0.65); g.lineTo(s, s * 0.1); g.stroke();
        } else if (name === 'chart_up') {
          g.beginPath(); g.moveTo(-s, s * 0.6); g.lineTo(-s * 0.2, s * 0.1); g.lineTo(s * 0.2, s * 0.35); g.lineTo(s, -s * 0.65); g.stroke();
          g.beginPath(); g.moveTo(s * 0.45, -s * 0.65); g.lineTo(s, -s * 0.65); g.lineTo(s, -s * 0.1); g.stroke();
        } else if (name === 'coin') {
          g.beginPath(); g.arc(0, 0, s * 0.85, 0, Math.PI * 2); g.stroke();
          g.font = `900 ${Math.round(size * 0.55)}px "DIN Alternate","NSC",sans-serif`;
          g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('¥', 0, 2);
        } else if (name === 'person') {
          g.beginPath(); g.arc(0, -s * 0.45, s * 0.36, 0, Math.PI * 2); g.stroke();
          g.beginPath(); g.arc(0, s * 0.95, s * 0.78, Math.PI * 1.15, Math.PI * 1.85); g.stroke();
        } else {
          g.beginPath(); g.arc(0, 0, s * 0.72, 0, Math.PI * 2); g.stroke();
        }
        g.restore();
      },

      // 极简坐标趋势折线图（单轨/双轨，对齐 f03/f04，全无多余外框）
      drawTrendChart(seriesList, xLabels, p = 1, localT = 0, opts = {}) {
        const { y0 = 210, h = 360, unit = '' } = opts;
        p = cl(p);
        if (p <= 0.01) return;
        const n = Math.max(2, xLabels.length);
        g.save();
        if (unit) {
          g.textAlign = 'left'; g.font = '700 30px "NSC", sans-serif'; g.fillStyle = PAL.slate;
          g.fillText(unit, 0, y0 - 20);
        }
        // 极简竖向参考线与横轴
        g.strokeStyle = 'rgba(255,255,255,0.12)'; g.lineWidth = 1.5;
        for (let i = 0; i < n; i++) {
          const x = (i / (n - 1)) * W;
          g.beginPath(); g.moveTo(x, y0); g.lineTo(x, y0 + h); g.stroke();
          g.textAlign = i === 0 ? 'left' : (i === n - 1 ? 'right' : 'center');
          g.font = '800 30px "DIN Alternate","NSC",sans-serif'; g.fillStyle = PAL.slate;
          g.fillText(xLabels[i], x, y0 + h + 40);
        }
        g.strokeStyle = 'rgba(255,255,255,0.32)'; g.lineWidth = 2.5;
        g.beginPath(); g.moveTo(0, y0 + h); g.lineTo(W, y0 + h); g.stroke();

        // 绘制每条折线
        seriesList.forEach(sr => {
          const pts = sr.pts || [];
          const col = sr.color || PAL.orange;
          const maxI = eo(p) * (pts.length - 1);
          g.save();
          g.strokeStyle = col; g.lineWidth = sr.lw || 5.5; g.lineCap = 'round'; g.lineJoin = 'round';
          g.beginPath();
          let lx = 0, ly = y0 + (1 - pts[0]) * h;
          g.moveTo(lx, ly);
          for (let i = 1; i < pts.length; i++) {
            if (i <= maxI) {
              lx = (i / (pts.length - 1)) * W;
              ly = y0 + (1 - pts[i]) * h;
              g.lineTo(lx, ly);
            } else if (i - 1 < maxI) {
              const f = maxI - (i - 1);
              lx = ((i - 1 + f) / (pts.length - 1)) * W;
              ly = y0 + (1 - (pts[i - 1] + (pts[i] - pts[i - 1]) * f)) * h;
              g.lineTo(lx, ly);
              break;
            }
          }
          g.stroke();
          const pr = 8 + 2.8 * Math.sin(localT * 6);
          g.fillStyle = col; g.beginPath(); g.arc(lx, ly, pr, 0, Math.PI * 2); g.fill();
          if (sr.endLabel && p > 0.55) {
            g.textAlign = lx > W * 0.5 ? 'right' : 'left';
            g.font = '900 34px "NSC", sans-serif'; g.fillStyle = col;
            g.fillText(sr.endLabel, lx + (lx > W * 0.5 ? -18 : 18), ly - 18);
          }
          g.restore();
        });
        g.restore();
      },

      // 横向极简对比条形图（对齐 f02，无冗余边框）
      drawBarAxis(rows, p = 1, opts = {}) {
        const { startY = 225, rowGap = 132 } = opts;
        p = cl(p);
        if (p <= 0.01) return;
        rows.forEach((r, i) => {
          const rp = eo(cl((p - i * 0.16) / 0.42));
          if (rp <= 0.01) return;
          const y = startY + i * rowGap;
          g.save();
          g.textAlign = 'left'; g.textBaseline = 'alphabetic';
          g.font = '800 34px "NSC", sans-serif'; g.fillStyle = PAL.ivory;
          g.fillText(r.label, 0, y);
          g.textAlign = 'right'; g.font = '900 38px "DIN Alternate","NSC",sans-serif';
          g.fillStyle = r.highlight ? PAL.orange : PAL.accentBright;
          g.fillText(r.valText || '', W, y);
          g.fillStyle = 'rgba(255,255,255,0.12)';
          g.beginPath(); g.roundRect(0, y + 16, W, 28, 8); g.fill();
          g.fillStyle = r.highlight ? PAL.orange : `rgba(${PAL.accentRgb},0.82)`;
          g.beginPath(); g.roundRect(0, y + 16, W * (r.ratio || 0.5) * rp, 28, 8); g.fill();
          g.restore();
        });
      },

      // 极简环形占比图（无外框，大读数居中 + 右侧极简图例）
      drawDonut(slices, centerNum, centerSub, p = 1, opts = {}) {
        const { cx = 240, cy = 440, r = 165, lw = 34 } = opts;
        p = eo(cl(p));
        if (p <= 0.01) return;
        g.save();
        let ang = -Math.PI / 2;
        slices.forEach((sl, i) => {
          const sweep = Math.PI * 2 * (sl.ratio || 0) * p;
          g.strokeStyle = sl.highlight ? PAL.orange : (i === 1 ? PAL.accent : 'rgba(255,255,255,0.22)');
          g.lineWidth = lw; g.lineCap = 'butt';
          g.beginPath(); g.arc(cx, cy, r, ang, ang + Math.max(0.01, sweep - 0.04)); g.stroke();
          ang += sweep;
        });
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.font = '900 62px "DIN Alternate","NSC",sans-serif'; g.fillStyle = PAL.orange;
        g.fillText(centerNum, cx, cy - 14);
        g.font = '800 30px "NSC", sans-serif'; g.fillStyle = PAL.slate;
        g.fillText(centerSub, cx, cy + 44);
        // 右侧图例（严格统一 34px）
        slices.forEach((sl, i) => {
          const ly = cy - (slices.length - 1) * 44 + i * 88;
          g.fillStyle = sl.highlight ? PAL.orange : (i === 1 ? PAL.accent : 'rgba(255,255,255,0.32)');
          g.fillRect(480, ly - 12, 24, 24);
          g.textAlign = 'left'; g.font = '800 34px "NSC", sans-serif'; g.fillStyle = PAL.ivory;
          g.fillText(sl.label, 522, ly);
        });
        g.restore();
      },

      // 局部暗调实景视窗 + 极简数据叠加（带细边框、不遮文字）
      drawPhotoSlice(src, caption, bigStat, p = 1, localT = 0, opts = {}) {
        const { y = 185, h = 420 } = opts;
        p = cl(p);
        if (p <= 0.01) return;
        g.save();
        g.globalAlpha = snap(p);
        this.drawPhotoCard(src, 0, y, W, h, localT, {
          dim: 0.48, border: `rgba(${PAL.accentRgb},0.48)`, zoomAmp: 0.07,
        });
        if (bigStat) {
          g.textAlign = 'left'; g.textBaseline = 'bottom';
          g.font = '900 68px "DIN Alternate","NSC",sans-serif'; g.fillStyle = PAL.orange;
          g.shadowColor = 'rgba(0,0,0,0.85)'; g.shadowBlur = 18;
          g.fillText(bigStat, 36, y + h - 78);
        }
        if (caption) {
          g.textAlign = 'left'; g.textBaseline = 'bottom';
          this.fitText(caption, 36, y + h - 28, W - 72, 800, 34, PAL.ivory, { baseline: 'bottom' });
        }
        g.restore();
      },

      // 大数字 + 矢量图标焦点卡（无重框，极简高冲击）
      drawIconStat(iconName, bigNum, title, sub, p = 1, opts = {}) {
        const { y = 320 } = opts;
        p = cl(p);
        if (p <= 0.01) return;
        g.save();
        g.globalAlpha = snap(p);
        this.drawIcon(iconName, 44, y - 16, 76, PAL.orange);
        g.textAlign = 'left'; g.textBaseline = 'middle';
        g.font = '900 96px "DIN Alternate","NSC",sans-serif'; g.fillStyle = PAL.orange;
        g.fillText(bigNum, 120, y - 10);
        this.fitText(title, 0, y + 106, W - 12, 900, 44, PAL.ivory);
        if (sub) {
          this.fitText(sub, 0, y + 168, W - 12, 700, 32, PAL.slate, { minFs: 22 });
        }
        g.restore();
      },


      // 全局零切字自适应绘制助手（Editorial v4.1：超出 maxW 自动等比缩字，数学上杜绝越界切字）
      fitText(text, x, y, maxW, weight, startFs, fillStyle, opts = {}) {
        const { minFs = 24, align = 'left', baseline = 'middle', family = '"NSC", sans-serif' } = opts;
        if (!text) return;
        g.save();
        g.textAlign = align; g.textBaseline = baseline; g.fillStyle = fillStyle;
        let fs = startFs;
        g.font = `${weight} ${fs}px ${family}`;
        while (fs > minFs && g.measureText(String(text)).width > maxW) {
          fs -= 2; g.font = `${weight} ${fs}px ${family}`;
        }
        g.fillText(String(text), x, y);
        g.restore();
      },

      // ==================== Editorial v4.0 破局版式组件 ====================
      // 1. 全屏巨字/巨数暴击（彻底打破“顶标题+中图表+底线”三段式，极简高冲击）
      drawHeroSlam(bigText, subText, tagText, p = 1, localT = 0, opts = {}) {
        p = cl(p);
        if (p <= 0.01) return;
        const slam = bo(cl(p / 0.35));
        const subP = snap(cl((p - 0.25) / 0.45));
        const lineP = eo(cl((p - 0.12) / 0.42));
        g.save();
        // 上下极细建筑标尺线
        g.strokeStyle = `rgba(${PAL.accentRgb},0.42)`; g.lineWidth = 2;
        g.beginPath(); g.moveTo(0, 240); g.lineTo(W * lineP, 240); g.stroke();
        g.beginPath(); g.moveTo(W * (1 - lineP), 640); g.lineTo(W, 640); g.stroke();
        // 顶部极简徽标
        if (tagText) {
          g.globalAlpha = subP;
          g.textAlign = 'left'; g.textBaseline = 'middle';
          g.font = '800 30px "NSC", sans-serif'; g.fillStyle = PAL.accentBright;
          g.fillText(tagText.toUpperCase(), 0, 200);
        }
        // 中央巨型橘黄暴击字（自动缩放防越界）
        g.save();
        const scale = lerp(1.18, 1.0, cl(slam)) * (1 + 0.008 * Math.sin(localT * 2.4));
        let fs = 148;
        g.font = `900 ${fs}px "DIN Alternate","NSC",sans-serif`;
        while (fs > 72 && g.measureText(bigText).width > W - 20) {
          fs -= 6; g.font = `900 ${fs}px "DIN Alternate","NSC",sans-serif`;
        }
        g.globalAlpha = cl(p / 0.22);
        g.translate(W / 2, 415);
        g.scale(scale, scale);
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = PAL.orange;
        g.shadowColor = 'rgba(0,0,0,0.65)'; g.shadowBlur = 24;
        g.fillText(bigText, 0, 0);
        g.restore();
        // 下方留白金句副标题
        if (subText) {
          g.globalAlpha = subP;
          g.textAlign = 'center'; g.textBaseline = 'middle';
          this.fitText(subText, W / 2, 555, W - 24, 800, 38, PAL.ivory, { align: 'center' });
        }
        g.restore();
      },

      // 2. 国际智库/官方报告原文荧光笔划重点卡（Vox / 经济学人风）
      drawReportQuote(source, dateTag, lines, highlightIdx = 1, p = 1, localT = 0, opts = {}) {
        const { y = 165 } = opts;
        p = cl(p);
        if (p <= 0.01) return;
        const cardP = eo(cl(p / 0.25));
        const hiP = eo(cl((p - 0.30) / 0.48));
        const h = 490;
        g.save();
        g.globalAlpha = cardP;
        // 半透明浅烟雾文档纸底（透出底层质感）
        g.fillStyle = 'rgba(34,37,42,0.78)';
        g.strokeStyle = `rgba(${PAL.accentRgb},0.42)`; g.lineWidth = 2;
        g.beginPath(); g.roundRect(0, y, W, h, 14); g.fill(); g.stroke();
        // 顶部机构栏 + 橘黄左侧竖条
        g.fillStyle = PAL.orange;
        g.fillRect(36, y + 36, 8, 42);
        g.textAlign = 'left'; g.textBaseline = 'middle';
        g.font = '900 32px "NSC", sans-serif'; g.fillStyle = PAL.ivory;
        g.fillText(source || 'INTERNATIONAL REPORT', 60, y + 57);
        if (dateTag) {
          g.textAlign = 'right'; g.font = '700 28px "DIN Alternate","NSC",sans-serif'; g.fillStyle = PAL.accentBright;
          g.fillText(dateTag, W - 36, y + 57);
        }
        g.strokeStyle = 'rgba(255,255,255,0.14)'; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(36, y + 104); g.lineTo(W - 36, y + 104); g.stroke();
        // 正文行 + 橘黄荧光笔随口播划过 highlightIdx 行
        (lines || []).forEach((ln, i) => {
          const ly = y + 168 + i * 92;
          const lp = snap(cl((p - 0.10 - i * 0.12) / 0.28));
          if (lp <= 0) return;
          g.save();
          g.globalAlpha = cardP * lp;
          let rfs = i === highlightIdx ? 38 : 34;
          const wt = i === highlightIdx ? 900 : 700;
          g.font = `${wt} ${rfs}px "NSC", sans-serif`;
          while (rfs > 24 && g.measureText(ln).width > W - 96) {
            rfs -= 2; g.font = `${wt} ${rfs}px "NSC", sans-serif`;
          }
          const tw = Math.min(W - 96, g.measureText(ln).width);
          if (i === highlightIdx && hiP > 0.01) {
            g.fillStyle = 'rgba(245,155,35,0.28)';
            g.beginPath(); g.roundRect(36, ly - 30, (tw + 24) * hiP, 60, 6); g.fill();
            g.fillStyle = PAL.orange;
            g.fillRect(36, ly + 26, (tw + 24) * hiP, 4);
          }
          g.textAlign = 'left'; g.textBaseline = 'middle';
          g.fillStyle = i === highlightIdx ? PAL.orange : PAL.ivory;
          g.fillText(ln, 48, ly);
          g.restore();
        });
        g.restore();
      },

      // 3. 前景新闻/政策/事件实景证据卡（悬浮于浅烟雾灰底图之上，绝不替代底图）
      drawNewsPhoto(src, sourceTag, headline, highlightNote, p = 1, localT = 0, opts = {}) {
        const { y = 175, h = 450 } = opts;
        p = cl(p);
        if (p <= 0.01) return;
        const cardP = snap(cl(p / 0.30));
        const barP = eo(cl((p - 0.35) / 0.45));
        g.save();
        g.globalAlpha = cardP;
        // 清晰前景照片（仅轻微压暗底部以保字清，保留真实新闻纪实感）
        this.drawPhotoCard(src, 0, y, W, h, localT, {
          dim: 0.24, border: `rgba(${PAL.accentRgb},0.55)`, zoomAmp: 0.06,
        });
        // 左上角来源/政策角标胶囊
        if (sourceTag) {
          g.font = '800 28px "NSC", sans-serif';
          const sw = g.measureText(sourceTag).width + 38;
          g.fillStyle = 'rgba(20,22,26,0.84)';
          g.strokeStyle = PAL.orange; g.lineWidth = 2;
          g.beginPath(); g.roundRect(24, y + 24, sw, 48, 8); g.fill(); g.stroke();
          g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillStyle = PAL.orange;
          g.fillText(sourceTag, 43, y + 48);
        }
        // 底部半透明信息条 + 橘黄标注
        const by = y + h - 118;
        g.fillStyle = 'rgba(18,20,24,0.84)';
        g.fillRect(0, by, W, 118);
        g.fillStyle = PAL.orange;
        g.fillRect(0, by, W * barP, 4);
        if (headline) {
          g.textAlign = 'left'; g.textBaseline = 'middle';
          this.fitText(headline, 28, by + 42, W - 56, 900, 36, PAL.ivory);
        }
        if (highlightNote) {
          g.globalAlpha = cardP * barP;
          g.textAlign = 'left'; g.textBaseline = 'middle';
          this.fitText(highlightNote, 28, by + 88, W - 56, 800, 30, PAL.orange, { minFs: 22 });
        }
        g.restore();
      },

      // ==================== Editorial Consulting v5.0 国际顶级咨询旗舰图谱 ====================
      // 共用开放式无框画布锚定线（彻底去黑框，元素直接悬浮于分区透光实景之上）
      _drawGlassPanel(x, y, w, h, alpha = 1) {
        g.save();
        g.globalAlpha *= alpha;
        // 仅保留极克制的顶部与底部 1px 细标尺线，绝不画黑色/深灰底框
        g.strokeStyle = 'rgba(255,255,255,0.14)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(x, y); g.lineTo(x + w, y);
        g.moveTo(x, y + h); g.lineTo(x + w, y + h);
        g.stroke();
        g.restore();
      },

      // 1. 麦肯锡瀑布拆解桥（Waterfall Bridge：起点→正负增减阶梯→虚线桥→净剩余）
      drawWaterfallBridge(items, p = 1, opts = {}) {
        const { x = 14, y = 178, w = 872, h = 540, unit = '', footnote = '' } = opts;
        p = cl(p);
        if (p <= 0.01 || !items || !items.length) return;
        g.save();
        this._drawGlassPanel(x, y, w, h, snap(cl(p / 0.2)));
        const padL = 34, padR = 34, padT = 56, padB = 92;
        const px = x + padL, py = y + padT, pw = w - padL - padR, ph = h - padT - padB;
        // 计算累计阶梯区间
        let run = 0;
        const bars = items.map((it, idx) => {
          const kind = it.kind || (idx === 0 || idx === items.length - 1 ? 'total' : (it.v >= 0 ? 'pos' : 'neg'));
          let lo, hi;
          if (kind === 'total') {
            lo = Math.min(0, it.v); hi = Math.max(0, it.v);
            run = it.v;
          } else {
            const nxt = run + it.v;
            lo = Math.min(run, nxt); hi = Math.max(run, nxt);
            run = nxt;
          }
          return { ...it, kind, lo, hi, endVal: run };
        });
        const minV = Math.min(0, ...bars.map(b => b.lo));
        const maxV = Math.max(1, ...bars.map(b => b.hi));
        const rawSpan = Math.max(1e-6, maxV - minV);
        const minPad = minV < 0 ? minV - rawSpan * 0.14 : 0;
        const maxPad = maxV + rawSpan * 0.16;
        const span = Math.max(1e-6, maxPad - minPad);
        const yOf = v => py + ph - ((v - minPad) / span) * ph;
        // 极细水平工程参考线 + 零轴
        g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 1;
        for (let k = 0; k <= 4; k++) {
          const gy = py + (ph * k) / 4;
          g.beginPath(); g.moveTo(px, gy); g.lineTo(px + pw, gy); g.stroke();
        }
        const y0 = yOf(0);
        g.strokeStyle = 'rgba(255,255,255,0.28)'; g.lineWidth = 2;
        g.beginPath(); g.moveTo(px, y0); g.lineTo(px + pw, y0); g.stroke();

        const n = bars.length;
        const slotW = pw / n;
        const barW = Math.min(92, slotW * 0.62);
        bars.forEach((b, i) => {
          const bp = expo(cl((p - i * 0.09) / 0.32));
          if (bp <= 0.01) return;
          const bx = px + i * slotW + (slotW - barW) / 2;
          const yTop = yOf(b.hi), yBot = yOf(b.lo);
          const bh = Math.max(6, (yBot - yTop) * bp);
          const drawY = b.kind === 'neg' ? yTop : yBot - bh;
          // 配色：起点=钛银，扣减=暖铜/冷钢灰，净结果=暖金橘
          let fill = 'rgba(143,168,188,0.82)';
          if (b.kind === 'total' && i === 0) fill = 'rgba(200,208,216,0.86)';
          else if (b.kind === 'total' || b.highlight) fill = PAL.orange;
          else if (b.kind === 'neg') fill = 'rgba(192,130,83,0.86)';
          else fill = 'rgba(143,168,188,0.88)';

          g.save();
          g.globalAlpha = bp;
          g.fillStyle = fill;
          g.beginPath(); g.roundRect(bx, drawY, barW, bh, 5); g.fill();
          // 连接虚线桥到下一根柱子
          if (i < n - 1) {
            const bridgeY = yOf(b.endVal);
            const nextBx = px + (i + 1) * slotW + (slotW - barW) / 2;
            g.strokeStyle = 'rgba(255,255,255,0.26)';
            g.setLineDash([4, 4]); g.lineWidth = 1.5;
            g.beginPath(); g.moveTo(bx + barW, bridgeY); g.lineTo(nextBx, bridgeY); g.stroke();
            g.setLineDash([]);
          }
          // 顶部数值标注
          const valStr = b.text || `${b.kind !== 'total' && b.v > 0 ? '+' : ''}${b.v}${unit}`;
          g.textAlign = 'center'; g.textBaseline = 'bottom';
          const vCol = (b.kind === 'total' && i === n - 1) || b.highlight ? PAL.orange : PAL.ivory;
          const lblY = (b.kind === 'total' && b.v < 0) ? Math.min(y0 - 12, drawY - 10) : drawY - 8;
          this.fitText(valStr, bx + barW / 2, lblY, slotW - 4, 900, 28, vCol, { align: 'center', minFs: 20 });
          // 底部类目标签
          g.textBaseline = 'top';
          this.fitText(b.label || '', bx + barW / 2, py + ph + 16, slotW - 4, 700, 24, '#C8C6C0', { align: 'center', minFs: 18 });
          g.restore();
        });
        if (footnote) {
          g.textAlign = 'left'; g.textBaseline = 'bottom';
          this.fitText(footnote, px, y + h - 16, pw, 700, 22, PAL.slate, { minFs: 18 });
        }
        g.restore();
      },

      // 2. BCG 四象限战略矩阵（Quadrant Matrix：双轴+象限分区+体量气泡+暖金锁定）
      drawQuadrantMatrix(items, p = 1, opts = {}) {
        const {
          x = 14, y = 178, w = 872, h = 540,
          xAxis = '流动性 / 出手难易 →', yAxis = '↑ 现金流回报',
          quads = ['高回报 · 低流动', '核心压舱石', '双低陷阱区', '高流动 · 薄利'],
          focusQuad = 1, // 0=左上, 1=右上, 2=左下, 3=右下
        } = opts;
        p = cl(p);
        if (p <= 0.01) return;
        g.save();
        this._drawGlassPanel(x, y, w, h, snap(cl(p / 0.2)));
        const padL = 62, padR = 32, padT = 44, padB = 62;
        const px = x + padL, py = y + padT, pw = w - padL - padR, ph = h - padT - padB;
        const mx = px + pw / 2, my = py + ph / 2;

        // 高亮目标象限
        const qRects = [
          [px, py, pw / 2, ph / 2],
          [mx, py, pw / 2, ph / 2],
          [px, my, pw / 2, ph / 2],
          [mx, my, pw / 2, ph / 2],
        ];
        if (focusQuad >= 0 && focusQuad < 4) {
          const [qx, qy, qw, qh] = qRects[focusQuad];
          g.fillStyle = 'rgba(232,166,60,0.10)';
          g.fillRect(qx, qy, qw, qh);
          g.strokeStyle = 'rgba(232,166,60,0.45)'; g.lineWidth = 2;
          g.strokeRect(qx + 1, qy + 1, qw - 2, qh - 2);
        }
        // 细网格与中心十字轴
        g.strokeStyle = 'rgba(255,255,255,0.06)'; g.lineWidth = 1;
        for (let k = 1; k < 4; k++) {
          if (k === 2) continue;
          g.beginPath(); g.moveTo(px + pw * k / 4, py); g.lineTo(px + pw * k / 4, py + ph); g.stroke();
          g.beginPath(); g.moveTo(px, py + ph * k / 4); g.lineTo(px + pw, py + ph * k / 4); g.stroke();
        }
        const axP = eo(cl(p / 0.35));
        g.strokeStyle = 'rgba(255,255,255,0.34)'; g.lineWidth = 2; g.setLineDash([6, 6]);
        g.beginPath(); g.moveTo(px, my); g.lineTo(px + pw * axP, my); g.stroke();
        g.beginPath(); g.moveTo(mx, py + ph); g.lineTo(mx, py + ph * (1 - axP)); g.stroke();
        g.setLineDash([]);

        // 象限角标
        const qPos = [
          [px + 14, py + 12, 'left', 'top'],
          [px + pw - 14, py + 12, 'right', 'top'],
          [px + 14, py + ph - 12, 'left', 'bottom'],
          [px + pw - 14, py + ph - 12, 'right', 'bottom'],
        ];
        quads.forEach((ql, qi) => {
          const [qx, qy, al, bl] = qPos[qi];
          g.textAlign = al; g.textBaseline = bl;
          g.font = qi === focusQuad ? '900 24px "NSC", sans-serif' : '700 22px "NSC", sans-serif';
          g.fillStyle = qi === focusQuad ? PAL.orange : 'rgba(200,198,192,0.55)';
          g.fillText(ql, qx, qy);
        });
        // 坐标轴标题
        g.textAlign = 'right'; g.textBaseline = 'top'; g.font = '700 24px "NSC", sans-serif'; g.fillStyle = PAL.slate;
        g.fillText(xAxis, px + pw, py + ph + 16);
        g.textAlign = 'left'; g.textBaseline = 'bottom';
        g.fillText(yAxis, px, py - 10);

        // 气泡依次弹出
        (items || []).forEach((it, i) => {
          const bp = spring(cl((p - 0.18 - i * 0.10) / 0.38));
          if (bp <= 0.01) return;
          const cx = px + cl(it.x) * pw;
          const cy = py + (1 - cl(it.y)) * ph;
          const r = (it.r || 28) * bp;
          const isHot = !!it.hot;
          g.save();
          if (isHot) {
            g.strokeStyle = 'rgba(232,166,60,0.45)'; g.lineWidth = 2;
            g.beginPath(); g.arc(cx, cy, r + 9, 0, Math.PI * 2); g.stroke();
          }
          g.fillStyle = isHot ? 'rgba(232,166,60,0.88)' : 'rgba(143,168,188,0.68)';
          g.strokeStyle = isHot ? '#FFF5DC' : 'rgba(243,242,238,0.55)';
          g.lineWidth = 2;
          g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); g.stroke();
          // 气泡标签（智能防撞边缘）
          const lblY = cy + r + 14 > py + ph - 26 ? cy - r - 14 : cy + r + 18;
          g.textAlign = 'center'; g.textBaseline = 'middle';
          this.fitText(it.label || '', cx, lblY, 190, isHot ? 900 : 700, isHot ? 26 : 24, isHot ? PAL.orange : PAL.ivory, { align: 'center', minFs: 18 });
          g.restore();
        });
        g.restore();
      },

      // 3. 高盛双线剪刀差面积图（Scissors Chart：两条趋势线交叉+剪刀差阴影+拐点标注）
      drawScissorsChart(seriesA, seriesB, p = 1, opts = {}) {
        const {
          x = 14, y = 178, w = 872, h = 540,
          xLabels = [], labelA = '系列A', labelB = '系列B', gapNote = '',
        } = opts;
        p = cl(p);
        if (p <= 0.01 || !seriesA || !seriesB) return;
        g.save();
        this._drawGlassPanel(x, y, w, h, snap(cl(p / 0.2)));
        const padL = 56, padR = 44, padT = 68, padB = 72;
        const px = x + padL, py = y + padT, pw = w - padL - padR, ph = h - padT - padB;
        const n = Math.min(seriesA.length, seriesB.length);
        const allV = [...seriesA, ...seriesB];
        const minV = Math.min(...allV) * 0.9;
        const maxV = Math.max(...allV) * 1.1;
        const xOf = i => px + (i / Math.max(1, n - 1)) * pw;
        const yOf = v => py + ph - ((v - minV) / Math.max(1e-6, maxV - minV)) * ph;

        // 网格
        g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 1;
        for (let k = 0; k <= 4; k++) {
          const gy = py + (ph * k) / 4;
          g.beginPath(); g.moveTo(px, gy); g.lineTo(px + pw, gy); g.stroke();
        }
        // 顶部图例
        g.textBaseline = 'middle';
        g.fillStyle = PAL.orange; g.fillRect(px, y + 26, 28, 6);
        g.textAlign = 'left'; g.font = '800 26px "NSC", sans-serif'; g.fillStyle = PAL.orange;
        g.fillText(labelA, px + 38, y + 29);
        g.fillStyle = PAL.accent; g.fillRect(px + 280, y + 26, 28, 6);
        g.fillStyle = PAL.accentBright; g.fillText(labelB, px + 318, y + 29);

        // 动态裁剪实现从左向右平滑生长
        const drawP = eo(cl(p / 0.72));
        g.save();
        g.beginPath(); g.rect(px - 8, py - 24, (pw + 20) * drawP, ph + 48); g.clip();
        // 剪刀差阴影填充
        g.beginPath();
        for (let i = 0; i < n; i++) {
          if (i === 0) g.moveTo(xOf(i), yOf(seriesA[i]));
          else g.lineTo(xOf(i), yOf(seriesA[i]));
        }
        for (let i = n - 1; i >= 0; i--) g.lineTo(xOf(i), yOf(seriesB[i]));
        g.closePath();
        const grad = g.createLinearGradient(px, py, px + pw, py);
        grad.addColorStop(0, 'rgba(143,168,188,0.12)');
        grad.addColorStop(1, 'rgba(232,166,60,0.28)');
        g.fillStyle = grad; g.fill();
        // 曲线 B（冷钛蓝）
        g.strokeStyle = PAL.accent; g.lineWidth = 4; g.lineJoin = 'round';
        g.beginPath();
        seriesB.forEach((v, i) => { if (i === 0) g.moveTo(xOf(i), yOf(v)); else g.lineTo(xOf(i), yOf(v)); });
        g.stroke();
        // 曲线 A（暖金橘主线）
        g.strokeStyle = PAL.orange; g.lineWidth = 5;
        g.beginPath();
        seriesA.forEach((v, i) => { if (i === 0) g.moveTo(xOf(i), yOf(v)); else g.lineTo(xOf(i), yOf(v)); });
        g.stroke();
        g.restore();

        // X 轴年份刻度
        xLabels.forEach((xl, i) => {
          if (i >= n) return;
          g.textAlign = 'center'; g.textBaseline = 'top';
          g.font = '700 22px "DIN Alternate","NSC",sans-serif'; g.fillStyle = PAL.slate;
          g.fillText(xl, xOf(i), py + ph + 14);
        });
        // 终点差值双向箭头标注
        const endP = snap(cl((p - 0.65) / 0.30));
        if (endP > 0.01 && gapNote) {
          const ex = xOf(n - 1), yA = yOf(seriesA[n - 1]), yB = yOf(seriesB[n - 1]);
          g.save();
          g.globalAlpha = endP;
          g.fillStyle = PAL.orange; g.beginPath(); g.arc(ex, yA, 7, 0, Math.PI * 2); g.fill();
          g.fillStyle = PAL.accent; g.beginPath(); g.arc(ex, yB, 7, 0, Math.PI * 2); g.fill();
          g.strokeStyle = PAL.orange; g.lineWidth = 2.5; g.setLineDash([4, 3]);
          g.beginPath(); g.moveTo(ex, yA); g.lineTo(ex, yB); g.stroke();
          g.setLineDash([]);
          const midY = (yA + yB) / 2;
          g.fillStyle = 'rgba(20,19,17,0.92)'; g.strokeStyle = PAL.orange; g.lineWidth = 2;
          g.beginPath(); g.roundRect(ex - 250, midY - 26, 232, 52, 8); g.fill(); g.stroke();
          this.fitText(gapNote, ex - 134, midY, 212, 900, 26, PAL.orange, { align: 'center', minFs: 18 });
          g.restore();
        }
        g.restore();
      },

      // 4. 顶级机构风险/流动性热力矩阵（Risk Heatmap：M×N 逐格点亮）
      drawRiskHeatmap(rows, cols, values, p = 1, opts = {}) {
        const { x = 14, y = 178, w = 872, h = 540, legendLow = '冷清/滞销', legendHigh = '强承接/高流动' } = opts;
        p = cl(p);
        if (p <= 0.01 || !rows || !cols) return;
        g.save();
        this._drawGlassPanel(x, y, w, h, snap(cl(p / 0.2)));
        const padL = 170, padR = 30, padT = 74, padB = 64;
        const px = x + padL, py = y + padT, pw = w - padL - padR, ph = h - padT - padB;
        const rn = rows.length, cn = cols.length;
        const cw = (pw - (cn - 1) * 8) / cn;
        const ch = (ph - (rn - 1) * 8) / rn;

        cols.forEach((c, ci) => {
          g.textAlign = 'center'; g.textBaseline = 'bottom';
          this.fitText(c, px + ci * (cw + 8) + cw / 2, py - 14, cw + 4, 800, 24, PAL.ivory, { align: 'center', minFs: 18 });
        });
        rows.forEach((r, ri) => {
          g.textAlign = 'right'; g.textBaseline = 'middle';
          this.fitText(r, px - 16, py + ri * (ch + 8) + ch / 2, padL - 28, 800, 24, '#D6D4CE', { align: 'right', minFs: 18 });
          cols.forEach((_, ci) => {
            const cellP = snap(cl((p - (ri * cn + ci) * 0.03) / 0.25));
            if (cellP <= 0.01) return;
            const raw = (values[ri] && values[ri][ci]) || { v: 0, text: '' };
            const score = cl(typeof raw === 'number' ? raw / 100 : (raw.v || 0) / 100);
            const txt = typeof raw === 'number' ? `${raw}` : (raw.text || `${raw.v}`);
            const cx = px + ci * (cw + 8), cy = py + ri * (ch + 8);
            const bg = score >= 0.72
              ? `rgba(232,166,60,${(0.32 + score * 0.56).toFixed(2)})`
              : score >= 0.42
                ? `rgba(143,168,188,${(0.22 + score * 0.36).toFixed(2)})`
                : `rgba(60,64,72,${(0.35 + (1 - score) * 0.25).toFixed(2)})`;
            g.save();
            g.globalAlpha = cellP;
            g.fillStyle = bg;
            g.strokeStyle = score >= 0.72 ? 'rgba(232,166,60,0.8)' : 'rgba(255,255,255,0.12)';
            g.lineWidth = score >= 0.72 ? 2 : 1;
            g.beginPath(); g.roundRect(cx, cy, cw, ch, 8); g.fill(); g.stroke();
            g.textAlign = 'center'; g.textBaseline = 'middle';
            this.fitText(txt, cx + cw / 2, cy + ch / 2, cw - 12, 900, 26, score >= 0.78 ? '#151412' : PAL.ivory, { align: 'center', minFs: 18 });
            g.restore();
          });
        });
        // 底部色阶图例
        const ly = y + h - 28;
        const lg = g.createLinearGradient(px, ly, px + 260, ly);
        lg.addColorStop(0, 'rgba(60,64,72,0.75)');
        lg.addColorStop(0.5, 'rgba(143,168,188,0.65)');
        lg.addColorStop(1, PAL.orange);
        g.fillStyle = lg; g.beginPath(); g.roundRect(px, ly - 7, 260, 14, 7); g.fill();
        g.textAlign = 'right'; g.textBaseline = 'middle'; g.font = '700 20px "NSC", sans-serif'; g.fillStyle = PAL.slate;
        g.fillText(legendLow, px - 12, ly);
        g.textAlign = 'left'; g.fillStyle = PAL.orange;
        g.fillText(legendHigh, px + 272, ly);
        g.restore();
      },

      // 5. 麦肯锡不等宽结构占比图（Marimekko Bar：宽=体量，高=内部结构比例）
      drawMarimekkoBar(columns, p = 1, opts = {}) {
        const { x = 14, y = 178, w = 872, h = 540 } = opts;
        p = cl(p);
        if (p <= 0.01 || !columns || !columns.length) return;
        g.save();
        this._drawGlassPanel(x, y, w, h, snap(cl(p / 0.2)));
        const padL = 32, padR = 32, padT = 76, padB = 74;
        const px = x + padL, py = y + padT, pw = w - padL - padR, ph = h - padT - padB;
        const totalW = columns.reduce((s, c) => s + (c.weight || 1), 0);
        const gap = 10;
        const availW = pw - gap * (columns.length - 1);
        let curX = px;
        columns.forEach((col, ci) => {
          const cp = expo(cl((p - ci * 0.12) / 0.35));
          const colW = availW * ((col.weight || 1) / totalW);
          if (cp > 0.01) {
            g.save(); g.globalAlpha = cp;
            // 列顶体量与名称
            this.fitText(col.label || '', curX + colW / 2, py - 42, colW + 4, 900, 26, PAL.ivory, { align: 'center', minFs: 18 });
            this.fitText(col.sub || '', curX + colW / 2, py - 14, colW + 4, 700, 22, PAL.orange, { align: 'center', minFs: 16 });
            let curY = py;
            const segs = col.segments || [];
            const segSum = segs.reduce((s, sg) => s + (sg.v || 0), 0) || 1;
            segs.forEach((sg, si) => {
              const sh = ph * ((sg.v || 0) / segSum) * cp;
              g.fillStyle = sg.hot ? 'rgba(232,166,60,0.88)' : (si % 2 === 0 ? 'rgba(143,168,188,0.45)' : 'rgba(72,78,88,0.62)');
              g.strokeStyle = 'rgba(16,15,13,0.9)'; g.lineWidth = 2;
              g.beginPath(); g.roundRect(curX, curY, colW, Math.max(4, sh - 3), 5); g.fill(); g.stroke();
              if (sh > 36) {
                this.fitText(sg.label || `${sg.v}%`, curX + colW / 2, curY + sh / 2, colW - 10, 800, 24, sg.hot ? '#141311' : PAL.ivory, { align: 'center', minFs: 16 });
              }
              curY += sh;
            });
            g.restore();
          }
          curX += colW + gap;
        });
        g.restore();
      },

      // 6. IMF/高盛多情景预测扇形图（Scenario Fan：历史实线 + 三情景扇形置信区间）
      drawScenarioFan(hist, scenarios, p = 1, opts = {}) {
        const { x = 14, y = 178, w = 872, h = 540, xLabels = [], splitIdx = 3, unit = '' } = opts;
        p = cl(p);
        if (p <= 0.01 || !hist || !scenarios) return;
        g.save();
        this._drawGlassPanel(x, y, w, h, snap(cl(p / 0.2)));
        const padL = 52, padR = 160, padT = 52, padB = 64;
        const px = x + padL, py = y + padT, pw = w - padL - padR, ph = h - padT - padB;
        const high = scenarios.high || [], base = scenarios.base || [], low = scenarios.low || [];
        const totalN = hist.length + Math.max(high.length, base.length, low.length);
        const allV = [...hist, ...high, ...base, ...low];
        const minV = Math.min(...allV) * 0.9, maxV = Math.max(...allV) * 1.08;
        const xOf = i => px + (i / Math.max(1, totalN - 1)) * pw;
        const yOf = v => py + ph - ((v - minV) / Math.max(1e-6, maxV - minV)) * ph;

        // 网格 + 历史/预测分界线
        g.strokeStyle = 'rgba(255,255,255,0.08)'; g.lineWidth = 1;
        for (let k = 0; k <= 4; k++) { const gy = py + ph * k / 4; g.beginPath(); g.moveTo(px, gy); g.lineTo(px + pw, gy); g.stroke(); }
        const sx = xOf(hist.length - 1);
        g.strokeStyle = 'rgba(232,166,60,0.45)'; g.setLineDash([5, 5]); g.lineWidth = 2;
        g.beginPath(); g.moveTo(sx, py); g.lineTo(sx, py + ph); g.stroke(); g.setLineDash([]);

        const histP = eo(cl(p / 0.35));
        const fanP = eo(cl((p - 0.30) / 0.55));
        // 历史实线
        g.save(); g.beginPath(); g.rect(px - 6, py - 10, (sx - px + 12) * histP, ph + 20); g.clip();
        g.strokeStyle = PAL.ivory; g.lineWidth = 4.5;
        g.beginPath();
        hist.forEach((v, i) => { if (i === 0) g.moveTo(xOf(i), yOf(v)); else g.lineTo(xOf(i), yOf(v)); });
        g.stroke(); g.restore();

        // 预测扇形区间
        if (fanP > 0.01) {
          g.save(); g.beginPath(); g.rect(sx, py - 20, (px + pw - sx + 16) * fanP, ph + 40); g.clip();
          const lastH = hist[hist.length - 1], startI = hist.length - 1;
          g.beginPath(); g.moveTo(xOf(startI), yOf(lastH));
          high.forEach((v, i) => g.lineTo(xOf(startI + 1 + i), yOf(v)));
          for (let i = low.length - 1; i >= 0; i--) g.lineTo(xOf(startI + 1 + i), yOf(low[i]));
          g.closePath();
          g.fillStyle = 'rgba(232,166,60,0.18)'; g.fill();

          const drawPath = (arr, col, lw, dash) => {
            g.strokeStyle = col; g.lineWidth = lw; g.setLineDash(dash || []);
            g.beginPath(); g.moveTo(xOf(startI), yOf(lastH));
            arr.forEach((v, i) => g.lineTo(xOf(startI + 1 + i), yOf(v)));
            g.stroke(); g.setLineDash([]);
          };
          drawPath(high, PAL.accentBright, 3, [6, 5]);
          drawPath(base, PAL.orange, 4.5, []);
          drawPath(low, PAL.bronze, 3, [6, 5]);
          g.restore();

          if (fanP > 0.7) {
            const ex = xOf(totalN - 1) + 12;
            const tags = [
              { v: high[high.length - 1], t: `乐观 ${high[high.length - 1]}${unit}`, c: PAL.accentBright },
              { v: base[base.length - 1], t: `基准 ${base[base.length - 1]}${unit}`, c: PAL.orange },
              { v: low[low.length - 1], t: `承压 ${low[low.length - 1]}${unit}`, c: PAL.bronze },
            ];
            tags.forEach(tg => {
              this.fitText(tg.t, ex, yOf(tg.v), padR - 20, 800, 24, tg.c, { align: 'left', minFs: 18 });
            });
          }
        }
        xLabels.forEach((xl, i) => {
          g.textAlign = 'center'; g.textBaseline = 'top'; g.font = '700 22px "DIN Alternate","NSC",sans-serif'; g.fillStyle = PAL.slate;
          g.fillText(xl, xOf(i), py + ph + 14);
        });
        g.restore();
      },

      // 7. 复式资产负债表天平（Balance Sheet Split：左资产/现金流 vs 右刚性负债/成本）
      drawBalanceSheet(leftItems, rightItems, p = 1, opts = {}) {
        const { x = 14, y = 178, w = 872, h = 540, leftTitle = '月度进账', rightTitle = '刚性抽血', gapText = '' } = opts;
        p = cl(p);
        if (p <= 0.01) return;
        g.save();
        this._drawGlassPanel(x, y, w, h, snap(cl(p / 0.2)));
        const colW = (w - 88) / 2;
        const lx = x + 28, rx = x + w - 28 - colW, topY = y + 34;
        this.fitText(leftTitle, lx, topY, colW, 900, 30, PAL.accentBright);
        this.fitText(rightTitle, rx, topY, colW, 900, 30, PAL.orange);
        const drawCol = (items, bx, isRight) => {
          let cy = topY + 46;
          const maxH = h - 180;
          const sum = items.reduce((s, it) => s + (it.v || 1), 0) || 1;
          items.forEach((it, i) => {
            const ip = snap(cl((p - i * 0.08) / 0.30));
            const bh = Math.max(46, (maxH * (it.v || 1) / sum) - 8);
            if (ip > 0.01) {
              g.save(); g.globalAlpha = ip;
              g.fillStyle = isRight ? 'rgba(232,166,60,0.20)' : 'rgba(143,168,188,0.18)';
              g.strokeStyle = isRight ? 'rgba(232,166,60,0.65)' : 'rgba(143,168,188,0.52)';
              g.lineWidth = 1.5;
              g.beginPath(); g.roundRect(bx, cy, colW * ip, bh, 8); g.fill(); g.stroke();
              this.fitText(it.label || '', bx + 16, cy + bh / 2, colW - 110, 800, 24, PAL.ivory, { minFs: 18 });
              this.fitText(it.val || '', bx + colW - 14, cy + bh / 2, 100, 900, 26, isRight ? PAL.orange : PAL.accentBright, { align: 'right', minFs: 18 });
              g.restore();
            }
            cy += bh + 8;
          });
        };
        drawCol(leftItems || [], lx, false);
        drawCol(rightItems || [], rx, true);
        if (gapText) {
          const gp = snap(cl((p - 0.55) / 0.35));
          g.save(); g.globalAlpha = gp;
          g.fillStyle = 'rgba(232,166,60,0.16)'; g.strokeStyle = PAL.orange; g.lineWidth = 2;
          g.beginPath(); g.roundRect(lx, y + h - 78, w - 56, 54, 10); g.fill(); g.stroke();
          this.fitText(gapText, x + w / 2, y + h - 51, w - 88, 900, 28, PAL.orange, { align: 'center', minFs: 20 });
          g.restore();
        }
        g.restore();
      },

      // 8. Nano Banana 同机位 A→B 3D 透视解剖组件（Diorama X-Ray Reveal + 动态工程标注引线）
      drawDioramaReveal(srcA, srcB, callouts = [], p = 1, localT = 0, opts = {}) {
        const { x = 14, y = 166, w = 872, h = 560, scanDir = 'vertical', tagA = '表象', tagB = '内部结构透视' } = opts;
        p = cl(p);
        if (p <= 0.01) return;
        const imgA = getImg(srcA);
        const imgB = getImg(srcB);
        const revealP = io(cl((p - 0.16) / 0.52)); // 0->1 暖金扫描线切开 A 露出 B
        const breathe = 1 + 0.015 * Math.sin(localT * 1.4);

        const drawContain = (img) => {
          if (!img || !img.complete || !img.naturalWidth) return;
          const sc = Math.min(w / img.naturalWidth, h / img.naturalHeight) * breathe;
          const dw = img.naturalWidth * sc, dh = img.naturalHeight * sc;
          g.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
        };

        g.save();
        // 彻底去黑框：3D 雕塑透明底直接悬浮于分区透光实景上，仅保留极细上下标尺线
        this._drawGlassPanel(x, y, w, h, 0.75);
        g.save();
        g.beginPath(); g.rect(x, y, w, h); g.clip();
        // 未扫描区显示 A（表象）
        g.save();
        if (scanDir === 'vertical') {
          g.beginPath(); g.rect(x, y + h * revealP, w, h * (1 - revealP)); g.clip();
        } else {
          g.beginPath(); g.rect(x + w * revealP, y, w * (1 - revealP), h); g.clip();
        }
        drawContain(imgA);
        g.restore();
        // 已扫描区显示 B（暖金透视剖面）
        if (revealP > 0.005) {
          g.save();
          if (scanDir === 'vertical') {
            g.beginPath(); g.rect(x, y, w, h * revealP); g.clip();
          } else {
            g.beginPath(); g.rect(x, y, w * revealP, h); g.clip();
          }
          drawContain(imgB || imgA);
          g.restore();
        }
        g.restore();

        // 发光暖金 X 光扫描线
        if (revealP > 0.01 && revealP < 0.99) {
          g.save();
          if (scanDir === 'vertical') {
            const sy = y + h * revealP;
            const gr = g.createLinearGradient(0, sy - 36, 0, sy + 6);
            gr.addColorStop(0, 'rgba(232,166,60,0)');
            gr.addColorStop(1, 'rgba(232,166,60,0.42)');
            g.fillStyle = gr; g.fillRect(x + 4, sy - 36, w - 8, 36);
            g.strokeStyle = PAL.orange; g.lineWidth = 3;
            g.beginPath(); g.moveTo(x + 4, sy); g.lineTo(x + w - 4, sy); g.stroke();
          } else {
            const sx = x + w * revealP;
            const gr = g.createLinearGradient(sx - 36, 0, sx + 6, 0);
            gr.addColorStop(0, 'rgba(232,166,60,0)');
            gr.addColorStop(1, 'rgba(232,166,60,0.42)');
            g.fillStyle = gr; g.fillRect(sx - 36, y + 4, 36, h - 8);
            g.strokeStyle = PAL.orange; g.lineWidth = 3;
            g.beginPath(); g.moveTo(sx, y + 4); g.lineTo(sx, y + h - 4); g.stroke();
          }
          g.restore();
        }

        // 左上角模式状态胶囊
        const curTag = revealP > 0.45 ? tagB : tagA;
        g.fillStyle = 'rgba(18,17,15,0.82)'; g.strokeStyle = revealP > 0.45 ? PAL.orange : 'rgba(255,255,255,0.28)'; g.lineWidth = 1.5;
        g.beginPath(); g.roundRect(x + 18, y + 18, 220, 42, 8); g.fill(); g.stroke();
        this.fitText(curTag, x + 128, y + 39, 198, 800, 22, revealP > 0.45 ? PAL.orange : PAL.ivory, { align: 'center', minFs: 16 });

        // 工程折线标注引线（Callouts: [{ fx, fy, tx, ty, title, val }]，坐标为 0..1 相对比例）
        (callouts || []).forEach((co, i) => {
          const cp = snap(cl((p - 0.34 - i * 0.08) / 0.24));
          if (cp <= 0.01) return;
          const ax = x + cl(co.fx) * w, ay = y + cl(co.fy) * h;
          const bx = x + cl(co.tx) * w, by = y + cl(co.ty) * h;
          g.save(); g.globalAlpha = cp;
          g.fillStyle = PAL.orange; g.beginPath(); g.arc(ax, ay, 6, 0, Math.PI * 2); g.fill();
          g.strokeStyle = 'rgba(232,166,60,0.85)'; g.lineWidth = 2;
          g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
          const boxW = 240, boxH = 66;
          const rx = bx > x + w / 2 ? Math.min(x + w - boxW - 12, bx) : Math.max(x + 12, bx - boxW);
          const ry = by - boxH / 2;
          g.fillStyle = 'rgba(16,15,13,0.88)'; g.strokeStyle = PAL.orange; g.lineWidth = 1.8;
          g.beginPath(); g.roundRect(rx, ry, boxW, boxH, 8); g.fill(); g.stroke();
          this.fitText(co.title || '', rx + 14, ry + 22, boxW - 28, 700, 20, '#C8C6C0', { minFs: 15 });
          this.fitText(co.val || '', rx + 14, ry + 48, boxW - 28, 900, 24, PAL.orange, { minFs: 16 });
          g.restore();
        });
        g.restore();
      },

      // 9. NYT 国际财经编辑部动态数据图（移植自 nexu-io/html-video frame-data-chart-nyt：line / bar / band + 联动计数器 + 错峰引线批注）
      drawNytChart(cfg, p = 1, localT = 0, opts = {}) {
        const { x = 14, y = 156, w = 872, h = 576 } = opts;
        p = cl(p);
        if (p <= 0.01 || !cfg) return;
        const mode = String(cfg.mode || 'line').toLowerCase();
        const series = Array.isArray(cfg.series) && cfg.series.length ? cfg.series.map(Number) : [10, 18, 26, 39, 52];
        const seriesB = Array.isArray(cfg.series_b) && cfg.series_b.length ? cfg.series_b.map(Number) : null;
        const bandHi = Array.isArray(cfg.band_high) && cfg.band_high.length === series.length ? cfg.band_high.map(Number) : null;
        const bandLo = Array.isArray(cfg.band_low) && cfg.band_low.length === series.length ? cfg.band_low.map(Number) : null;
        const xLabels = Array.isArray(cfg.x_labels) && cfg.x_labels.length ? cfg.x_labels : series.map((_, i) => `T${i + 1}`);
        const n = series.length;
        const hiIdx = Number.isFinite(cfg.highlight_idx) ? Math.max(0, Math.min(n - 1, Number(cfg.highlight_idx))) : (n - 1);
        const anns = Array.isArray(cfg.annotations) ? cfg.annotations : [];
        const counter = cfg.counter || null;

        const fmtVal = (v, dec = 0, pre = '', suf = '') => {
          const d = Number.isFinite(dec) ? Math.max(0, dec) : 0;
          const parts = Number(v).toFixed(d).split('.');
          parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',');
          return `${pre || ''}${parts.join('.')}${suf || ''}`;
        };

        const fadeIn = snap(cl(p / 0.16));
        g.save();
        g.globalAlpha = fadeIn;

        // 顶部克制 NYT 细标尺线（零厚重黑框）
        g.strokeStyle = 'rgba(255,255,255,0.24)';
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(x, y); g.lineTo(x + w, y);
        g.stroke();

        // 顶部信息带：左侧 kicker + 图例；右侧联动滚动计数器
        const topY = y + 18;
        if (cfg.kicker) {
          this.fitText(String(cfg.kicker).toUpperCase(), x, topY + 12, counter ? w * 0.56 : w, 800, 21, PAL.accentBright, {
            family: '"SF Mono","Menlo","DIN Alternate",monospace', minFs: 16,
          });
        }
        const legY = topY + (cfg.kicker ? 48 : 18);
        let legX = x;
        if (cfg.series_label) {
          g.fillStyle = PAL.orange;
          g.fillRect(legX, legY - 3, 24, 5);
          legX += 32;
          g.font = '800 23px "NSC", sans-serif';
          g.fillStyle = PAL.ivory;
          g.textAlign = 'left'; g.textBaseline = 'middle';
          g.fillText(cfg.series_label, legX, legY);
          legX += g.measureText(cfg.series_label).width + 26;
        }
        if (seriesB && cfg.series_b_label) {
          g.strokeStyle = PAL.accentBright;
          g.lineWidth = 3;
          g.setLineDash([6, 5]);
          g.beginPath(); g.moveTo(legX, legY); g.lineTo(legX + 26, legY); g.stroke();
          g.setLineDash([]);
          legX += 34;
          g.font = '700 22px "NSC", sans-serif';
          g.fillStyle = PAL.slate;
          g.textAlign = 'left'; g.textBaseline = 'middle';
          g.fillText(cfg.series_b_label, legX, legY);
        }
        if (cfg.unit && !counter) {
          g.textAlign = 'right'; g.textBaseline = 'middle';
          g.font = '700 20px "SF Mono","Menlo",monospace';
          g.fillStyle = PAL.slate;
          g.fillText(cfg.unit, x + w, legY);
        }

        // 右上角 NYT 联动大数字计数器（随曲线/柱图绘制进度平滑滚至终值）
        const drawP = eo(cl((p - 0.04) / 0.68));
        if (counter) {
          const cFrom = Number.isFinite(counter.from) ? Number(counter.from) : 0;
          const cTo = Number.isFinite(counter.to) ? Number(counter.to) : series[hiIdx];
          const curVal = lerp(cFrom, cTo, drawP);
          const cStr = fmtVal(curVal, counter.decimals, counter.prefix, counter.suffix);
          this.fitText(cStr, x + w, topY + 26, w * 0.42, 900, 64, PAL.orange, {
            align: 'right', family: '"DIN Alternate","SF Mono","NSC",sans-serif', minFs: 36,
          });
          const subLbl = counter.label || cfg.unit || '';
          if (subLbl) {
            this.fitText(subLbl, x + w, topY + 66, w * 0.44, 700, 20, PAL.slate, {
              align: 'right', family: '"SF Mono","Menlo","NSC",monospace', minFs: 16,
            });
          }
        }

        // 绘图区坐标
        const padL = 68, padR = 26, padT = counter ? 108 : 88, padB = 82;
        const px = x + padL, py = y + padT, pw = w - padL - padR, ph = h - padT - padB;

        const allVals = [...series];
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

        const xOf = i => (mode === 'bar'
          ? px + ((i + 0.5) / Math.max(1, n)) * pw
          : px + (i / Math.max(1, n - 1)) * pw);
        const yOf = v => py + ph - ((v - vmin) / vspan) * ph;

        // NYT 极细水平标尺线 + 等宽 Y 轴刻度
        const tickCount = 4;
        for (let k = 0; k <= tickCount; k++) {
          const tv = vmin + (vspan * k) / tickCount;
          const gy = yOf(tv);
          g.strokeStyle = k === 0 ? 'rgba(255,255,255,0.38)' : 'rgba(255,255,255,0.11)';
          g.lineWidth = k === 0 ? 1.8 : 1;
          g.beginPath(); g.moveTo(px, gy); g.lineTo(px + pw, gy); g.stroke();
          g.textAlign = 'right'; g.textBaseline = 'middle';
          g.font = '700 19px "SF Mono","Menlo","DIN Alternate",monospace';
          g.fillStyle = PAL.slate;
          const tDec = vspan < 8 ? 1 : 0;
          g.fillText(tv.toFixed(tDec), px - 12, gy);
        }
        if (vmin < 0 && vmax > 0) {
          const yz = yOf(0);
          g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 1.6; g.setLineDash([5, 5]);
          g.beginPath(); g.moveTo(px, yz); g.lineTo(px + pw, yz); g.stroke();
          g.setLineDash([]);
        }

        // X 轴等宽刻度
        const stepX = n > 7 ? Math.ceil(n / 6) : 1;
        xLabels.forEach((xl, i) => {
          if (i >= n) return;
          if (i !== 0 && i !== n - 1 && i !== hiIdx && i % stepX !== 0) return;
          g.textAlign = 'center'; g.textBaseline = 'top';
          g.font = i === hiIdx ? '800 22px "SF Mono","Menlo","NSC",monospace' : '700 20px "SF Mono","Menlo","NSC",monospace';
          g.fillStyle = i === hiIdx ? PAL.ivory : PAL.slate;
          g.fillText(String(xl), xOf(i), py + ph + 14);
        });

        // -------- 模式分支渲染 --------
        if (mode === 'bar') {
          const slotW = pw / Math.max(1, n);
          const barW = Math.min(82, slotW * 0.58);
          const baseY = yOf(Math.max(vmin, 0));
          series.forEach((v, i) => {
            const bp = expo(cl((p - 0.05 - i * 0.06) / 0.36));
            if (bp <= 0.01) return;
            const cx = xOf(i);
            const vy = yOf(v);
            const fullH = Math.abs(baseY - vy);
            const bh = Math.max(4, fullH * bp);
            const by = v >= 0 ? baseY - bh : baseY;
            const isHi = i === hiIdx;
            g.save();
            g.fillStyle = isHi ? PAL.orange : 'rgba(200,206,214,0.34)';
            g.beginPath(); g.roundRect(cx - barW / 2, by, barW, bh, v >= 0 ? [5, 5, 0, 0] : [0, 0, 5, 5]); g.fill();
            if (isHi) {
              const glowA = 0.25 + 0.18 * Math.sin(localT * 4.2);
              g.strokeStyle = rgba(PAL.orange, glowA + 0.45);
              g.lineWidth = 2.2;
              g.stroke();
            }
            const dec = vspan < 10 ? 1 : 0;
            const lbl = `${Number(v).toFixed(dec)}${cfg.val_suffix || ''}`;
            const ty = v >= 0 ? by - 10 : by + bh + 16;
            this.fitText(lbl, cx, ty, slotW - 4, isHi ? 900 : 700, isHi ? 25 : 21, isHi ? PAL.orange : PAL.ivory, {
              align: 'center', baseline: v >= 0 ? 'bottom' : 'top', family: '"DIN Alternate","SF Mono",monospace', minFs: 16,
            });
            g.restore();
          });
        } else {
          // line 或 band 模式：左到右平滑裁切绘制
          const clipW = (pw + 24) * drawP;
          g.save();
          g.beginPath(); g.rect(px - 10, py - 24, clipW, ph + 44); g.clip();

          // band 置信/区间包络带
          if (mode === 'band' && bandHi && bandLo) {
            g.beginPath();
            for (let i = 0; i < n; i++) {
              if (i === 0) g.moveTo(xOf(i), yOf(bandHi[i]));
              else g.lineTo(xOf(i), yOf(bandHi[i]));
            }
            for (let i = n - 1; i >= 0; i--) g.lineTo(xOf(i), yOf(bandLo[i]));
            g.closePath();
            g.fillStyle = `rgba(${PAL.accentRgb},0.20)`;
            g.fill();
            g.strokeStyle = `rgba(${PAL.accentRgb},0.55)`; g.lineWidth = 1.8; g.setLineDash([5, 5]);
            g.beginPath();
            bandHi.forEach((v, i) => { if (i === 0) g.moveTo(xOf(i), yOf(v)); else g.lineTo(xOf(i), yOf(v)); });
            g.stroke();
            g.beginPath();
            bandLo.forEach((v, i) => { if (i === 0) g.moveTo(xOf(i), yOf(v)); else g.lineTo(xOf(i), yOf(v)); });
            g.stroke();
            g.setLineDash([]);
          } else {
            // line 模式主线下方极淡编辑部渐变阴影
            g.beginPath();
            series.forEach((v, i) => { if (i === 0) g.moveTo(xOf(i), yOf(v)); else g.lineTo(xOf(i), yOf(v)); });
            g.lineTo(xOf(n - 1), py + ph);
            g.lineTo(xOf(0), py + ph);
            g.closePath();
            const ag = g.createLinearGradient(0, py, 0, py + ph);
            ag.addColorStop(0, rgba(PAL.orange, 0.16));
            ag.addColorStop(1, rgba(PAL.orange, 0));
            g.fillStyle = ag;
            g.fill();
          }

          // 可选对照虚线 series_b
          if (seriesB) {
            const nb = Math.min(n, seriesB.length);
            g.strokeStyle = PAL.accentBright;
            g.lineWidth = 2.8;
            g.setLineDash([8, 6]);
            g.lineJoin = 'round';
            g.beginPath();
            for (let i = 0; i < nb; i++) {
              if (i === 0) g.moveTo(xOf(i), yOf(seriesB[i]));
              else g.lineTo(xOf(i), yOf(seriesB[i]));
            }
            g.stroke();
            g.setLineDash([]);
          }

          // 主线（NYT 锐利实线）
          g.strokeStyle = PAL.orange;
          g.lineWidth = 4.8;
          g.lineCap = 'round'; g.lineJoin = 'round';
          g.beginPath();
          series.forEach((v, i) => { if (i === 0) g.moveTo(xOf(i), yOf(v)); else g.lineTo(xOf(i), yOf(v)); });
          g.stroke();

          // 6px 实心圆节点
          series.forEach((v, i) => {
            const cx = xOf(i), cy = yOf(v);
            g.fillStyle = PAL.obsidian;
            g.beginPath(); g.arc(cx, cy, 6.2, 0, Math.PI * 2); g.fill();
            g.fillStyle = i === hiIdx ? PAL.orange : PAL.ivory;
            g.beginPath(); g.arc(cx, cy, i === hiIdx ? 5.5 : 4.2, 0, Math.PI * 2); g.fill();
          });
          g.restore();

          // 实时呼吸脉冲环（锚定在 highlight_idx 或当前笔头，确保全程像素活度）
          const hx = drawP >= 0.96 ? xOf(hiIdx) : px + pw * drawP;
          const hy = drawP >= 0.96 ? yOf(series[hiIdx]) : (() => {
            const fIdx = drawP * (n - 1);
            const i0 = Math.floor(fIdx), i1 = Math.min(n - 1, i0 + 1);
            return yOf(lerp(series[i0], series[i1], fIdx - i0));
          })();
          const pulseR = 10 + 7 * (0.5 + 0.5 * Math.sin(localT * 4.8));
          const pulseA = 0.55 - 0.35 * (0.5 + 0.5 * Math.sin(localT * 4.8));
          g.strokeStyle = rgba(PAL.orange, pulseA);
          g.lineWidth = 2.4;
          g.beginPath(); g.arc(hx, hy, pulseR, 0, Math.PI * 2); g.stroke();
          g.fillStyle = PAL.orange;
          g.beginPath(); g.arc(hx, hy, 5.5, 0, Math.PI * 2); g.fill();
        }

        // -------- 错峰 NYT 等宽引线批注（含自动防重叠避让） --------
        const placedBoxes = [];
        const boxesOverlap = (a, b) => !(a.x2 + 10 < b.x1 || a.x1 - 10 > b.x2 || a.y2 + 8 < b.y1 || a.y1 - 8 > b.y2);
        anns.slice(0, 3).forEach((an, ai) => {
          const idx = Math.max(0, Math.min(n - 1, Number(an.idx != null ? an.idx : hiIdx)));
          const ap = snap(cl((p - 0.32 - ai * 0.16) / 0.24));
          if (ap <= 0.01) return;
          const ax = xOf(idx), ay = yOf(series[idx]);
          const prefDown = ay < py + ph * 0.42;
          const prefLeft = ax > px + pw * 0.54;
          const isHot = Boolean(an.hot || idx === hiIdx);
          const col = isHot ? PAL.orange : PAL.ivory;

          g.save();
          g.font = '800 20px "SF Mono","Menlo","NSC",monospace';
          const w1 = an.tag ? g.measureText(String(an.tag)).width : 0;
          g.font = '700 21px "NSC", sans-serif';
          const w2 = an.note ? g.measureText(String(an.note)).width : 0;
          const bw = Math.min(270, Math.max(w1, w2) + 26);
          const bh = an.note ? 60 : 36;

          const makePos = (down, left, extraY = 0) => {
            const sy = down
              ? Math.min(py + ph - bh / 2 - 12, ay + 54 + extraY)
              : Math.max(py + bh / 2 + 12, ay - 52 - extraY);
            const bx = Math.max(px + 4, Math.min(px + pw - bw - 4, left ? (ax - 18 - bw) : (ax + 18)));
            const by = Math.max(py + 6, Math.min(py + ph - bh - 6, sy - bh / 2));
            return { sy, bx, by, x1: bx, y1: by, x2: bx + bw, y2: by + bh, down, left };
          };
          const cands = [
            makePos(prefDown, prefLeft, 0),
            makePos(!prefDown, prefLeft, 0),
            makePos(prefDown, !prefLeft, 0),
            makePos(!prefDown, !prefLeft, 0),
            makePos(prefDown, prefLeft, bh + 16),
            makePos(!prefDown, prefLeft, bh + 16),
          ];
          const chosen = cands.find(c => !placedBoxes.some(b => boxesOverlap(c, b))) || cands[0];
          placedBoxes.push(chosen);
          const { sy: stemY, bx, by, down: finDown, left: finLeft } = chosen;

          g.globalAlpha = fadeIn * ap;
          g.strokeStyle = rgba(isHot ? PAL.orange : PAL.ivory, 0.72);
          g.lineWidth = 1.6;
          g.beginPath();
          g.moveTo(ax, ay + (finDown ? 7 : -7));
          g.lineTo(ax, stemY);
          g.lineTo(finLeft ? (bx + bw) : bx, stemY);
          g.stroke();

          g.fillStyle = 'rgba(18,17,15,0.90)';
          g.strokeStyle = isHot ? rgba(PAL.orange, 0.78) : 'rgba(255,255,255,0.24)';
          g.lineWidth = 1.4;
          g.beginPath(); g.roundRect(bx, by, bw, bh, 6); g.fill(); g.stroke();
          if (an.tag) {
            this.fitText(an.tag, bx + 13, an.note ? by + 19 : by + bh / 2, bw - 24, 800, 20, col, {
              family: '"SF Mono","Menlo","NSC",monospace', minFs: 15,
            });
          }
          if (an.note) {
            this.fitText(an.note, bx + 13, by + 44, bw - 24, 700, 20, '#D6D4CE', { minFs: 15 });
          }
          g.restore();
        });

        // 底部 NYT SOURCE 脚注
        if (cfg.source) {
          this.fitText(String(cfg.source), x, y + h - 14, w, 700, 19, PAL.slate, {
            baseline: 'bottom', family: '"SF Mono","Menlo","NSC",monospace', minFs: 15,
          });
        }
        g.restore();
      },
    };
  }

  window.ANIM_PAL = PAL;
  window.ANIM_FRAME = function (t) {
    window._lastAnimT = t;
    _syncThemePal();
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
    const stepAge = cl((t - stepT0) / 0.28);
    const lv = window._LV || 0;

    // 隐藏所有已注册的 3D Group，仅展示当前镜头所需 Group
    Object.values(_groups).forEach(gr => { gr.visible = false; });
    if (_accentLight) _accentLight.intensity = 1.45 + lv * 1.1;

    _g.save();
    _g.setTransform(DPR, 0, 0, DPR, 0, 0);
    _g.clearRect(0, 0, W, H);

    const reg = window.ANIM_SCENES || {};
    const fn = reg[sc.id] || reg[sc.type] || (Array.isArray(reg) ? reg[idx] : null);
    const fx = makeFx(_g);
    const typo = makeTypo(_g, fx);
    const viz = makeViz(_g);
    const stepT = (i, fallback = 0) => (sts[i] != null ? Math.max(0, sts[i] - sc.t0) : fallback);
    const stepWin = (i, durSec = 0.35, fallback = 0) => motion.win(localT, stepT(i, fallback), durSec);
    const ctx = {
      W, H, t, localT, dur, age, idx, total: scenes.length, scene: sc, data: sc.data || {},
      step, stepAge, stepT, stepWin, lv, slots: SLOTS,
      pal: PAL, g: _g, hud: makeHud(_g),
      fx, typo, viz, getImg,
      ease: { cl, eo, io, bo, snap, expo, spring, exitEase, lerp, smoothstep, rnd, rgba },
      motion,
      // Three.js WebGL 3D 工具箱
      T: window.THREE || null,
      scene3d: _scene,
      cam: _camera,
      mat: _mats,
      parts: _parts,
      proj3D: _proj3D,
      getGroup(id, buildFn) {
        if (!_scene || !window.THREE) return null;
        if (!_groups[id]) {
          const gr = new window.THREE.Group();
          gr.userData = {};
          if (typeof buildFn === 'function') buildFn(gr, window.THREE, _parts, _mats);
          _scene.add(gr);
          _groups[id] = gr;
        }
        _groups[id].visible = true;
        return _groups[id];
      },
      setCam(px, py, pz, lx = 0, ly = 0, lz = 0, fov = 36) {
        if (!_camera) return;
        _camera.position.set(px, py, pz);
        if (Math.abs(_camera.fov - fov) > 0.05) {
          _camera.fov = fov;
          _camera.updateProjectionMatrix();
        }
        _camera.lookAt(lx, ly, lz);
        _camera.updateMatrixWorld();
      },
      render3D() {
        if (_renderer && _scene && _camera) _renderer.render(_scene, _camera);
      },
    };

    if (typeof fn === 'function') {
      // 4 种克制高级快速微过场自动轮换（0.26s 入场 + 0.16s 轻退场），第 0 镜开场 0.0s 直接满屏定焦不延迟
      const transModes = ['slideFade', 'zoomCut', 'wipeUp', 'beamCut'];
      const mode = transModes[idx % transModes.length];
      const inP = idx === 0 ? 1 : cl(localT / 0.26);
      const remain = Math.max(0, sc.t1 - t);
      const outP = (idx < scenes.length - 1 && remain < 0.16) ? cl(remain / 0.16) : 1;

      _g.save();
      if (idx > 0 && inP < 1) {
        const ep = expo(inP);
        if (mode === 'slideFade') {
          _g.globalAlpha *= ep;
          _g.translate(lerp(56, 0, ep), 0);
        } else if (mode === 'zoomCut') {
          const s = lerp(0.93, 1.0, ep);
          _g.globalAlpha *= ep;
          _g.translate(W / 2, H * 0.45); _g.scale(s, s); _g.translate(-W / 2, -H * 0.45);
        } else if (mode === 'wipeUp') {
          _g.beginPath();
          _g.rect(0, lerp(H, 0, ep), W, H);
          _g.clip();
        } else if (mode === 'beamCut') {
          _g.globalAlpha *= ep;
          _g.beginPath();
          _g.rect(0, 0, W * ep, H);
          _g.clip();
        }
      }
      if (outP < 1) {
        const op = eo(outP);
        _g.globalAlpha *= op;
        _g.translate(lerp(-24, 0, op), 0);
      }
      fn(ctx);
      _g.restore();

      // beamCut 极细主题/橘黄光刃轻扫（0.26s 干脆划过）
      if (idx > 0 && inP < 1 && mode === 'beamCut') {
        const bx = W * expo(inP);
        _g.save();
        const gr = _g.createLinearGradient(bx - 36, 0, bx + 6, 0);
        gr.addColorStop(0, 'rgba(245,155,35,0)');
        gr.addColorStop(0.8, `rgba(${PAL.accentRgb || '108,202,216'},0.55)`);
        gr.addColorStop(1, PAL.orange);
        _g.fillStyle = gr;
        _g.fillRect(bx - 36, 12, 42, 860);
        _g.restore();
      }
      if (_renderer && _scene && _camera) _renderer.render(_scene, _camera);
    } else if (_renderer && _scene && _camera) {
      const gr = ctx.getGroup('_fallback', (g3, T, P, M) => {
        g3.add(P.edgedBox(2.2, 2.2, 2.2, M.obsidian, M.edgeGold));
      });
      if (gr) { gr.rotation.set(0.4 + t * 0.3, t * 0.5, 0); }
      ctx.setCam(0, 1.5, 9, 0, 0, 0);
      _renderer.render(_scene, _camera);
    }
    _g.restore();
  };
})();
