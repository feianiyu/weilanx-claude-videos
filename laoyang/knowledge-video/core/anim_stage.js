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
        g.font = '700 18px "NSC", sans-serif';
        g.fillStyle = rgba(PAL.gold, 0.72);
        g.textAlign = 'right'; g.textBaseline = 'middle';
        const num = String(idx + 1).padStart(2, '0') + '/' + String(total).padStart(2, '0');
        g.fillText(`SHOT ${num}` + (name ? ` · ${name}` : ''), W - 24, 34);
        g.restore();
      },
    };
  }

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
    const ctx = {
      W, H, t, localT, dur, age, idx, total: scenes.length, scene: sc, data: sc.data || {},
      step, stepAge, lv,
      pal: PAL, g: _g, hud: makeHud(_g),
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
      fn(ctx);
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
