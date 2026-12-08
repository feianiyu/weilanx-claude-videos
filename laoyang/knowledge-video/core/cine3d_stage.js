/* ==========================================================================
   老杨魔方 · Cine-Brief 3D 旗舰舞台引擎 (layout: "cine3d_v1")
   Three.js r138–r147 兼容（零外部 CDN / 零 ESM import）
   6 项爆款级升级：
     (a) 程序化工作室 PMREM HDR 环境反射贴图
     (b) 多层嵌套精密结构（外玻璃壳 + 金属骨架 + 发光芯 + 地面反光环 + 柔光 Sprite）
     (c) Speed Ramp EaseOutExpo 急推急停 + 0.18s 阻尼冲击微震 + 曝光微闪
     (d) 永不倒字朝向保护（3D 旋转角锁定 [-0.35, +0.35] rad + 实时 3D-to-2D 正向 Callouts）
     (e) 3 套 3D 灯光氛围预设（deep_blueprint / obsidian_gold / crimson_alert）
     (f) 6 大通用 3D 财经原语纯时间函数 renderCine3D(t, D)
   ========================================================================== */
(function () {
  'use strict';

  const W = 1080, H = 1920;

  // ---------- 数学与缓动工具（纯确定性，无 Math.random） ----------
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
  const lerp = (a, b, p) => a + (b - a) * p;
  const outCubic = p => { const x = clamp(p); return 1 - Math.pow(1 - x, 3); };
  const inOutCubic = p => { const x = clamp(p); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const outExpo = p => { const x = clamp(p); return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x); };
  const outBack = p => { const x = clamp(p); const c1 = 1.45, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
  const seg = (t, a, d, fn) => (fn || outCubic)(clamp((t - a) / Math.max(0.001, d)));

  function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }

  function escXml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function hexToInt(hex, fallback) {
    if (typeof hex === 'number') return hex;
    const s = String(hex || '').trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{6}$/.test(s)) return parseInt(s, 16);
    return fallback;
  }

  function hexToRgba(hex, a) {
    const n = hexToInt(hex, 0x5BB5F5);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${clamp(a).toFixed(3)})`;
  }

  function wrapLines(text, maxUnits) {
    const str = String(text || '').trim();
    if (!str) return [];
    const out = [];
    let cur = '', u = 0;
    for (const ch of str) {
      const w = ch.charCodeAt(0) < 128 ? 0.56 : 1.0;
      if (u + w > maxUnits && cur) {
        out.push(cur);
        cur = ch;
        u = w;
      } else {
        cur += ch;
        u += w;
      }
    }
    if (cur) out.push(cur);
    return out;
  }

  // ---------- 3 套 3D 灯光氛围预设 ----------
  const PRESETS = {
    deep_blueprint: {
      id: 'deep_blueprint',
      bg: '#070B14',
      bgInt: 0x070B14,
      primary: '#5BB5F5',
      primaryInt: 0x5BB5F5,
      accent: '#F5A623',
      accentInt: 0xF5A623,
      alert: '#E8452C',
      alertInt: 0xE8452C,
      silver: '#A9C2DE',
      silverInt: 0xA9C2DE,
      slabBase: 0x10223E,
      gridMain: 0x264A7A,
      gridSub: 0x101E36,
      ambient: 0x8AAEE0,
      key: 0xCBE4FF,
      rim: 0xF5A623,
      fill: 0x3B9DFF,
      envTop: '#1B3A66',
      envMid: '#0A1629',
      envBot: '#050912',
      envStrip1: '#8CD0FF',
      envStrip2: '#FFD080',
    },
    obsidian_gold: {
      id: 'obsidian_gold',
      bg: '#09090C',
      bgInt: 0x09090C,
      primary: '#B6C2D4',
      primaryInt: 0xB6C2D4,
      accent: '#E6B55C',
      accentInt: 0xE6B55C,
      alert: '#E0532C',
      alertInt: 0xE0532C,
      silver: '#C9D2E0',
      silverInt: 0xC9D2E0,
      slabBase: 0x171820,
      gridMain: 0x52452B,
      gridSub: 0x1B1916,
      ambient: 0xB8AE9E,
      key: 0xFFF0D4,
      rim: 0xE6B55C,
      fill: 0x8FA4C2,
      envTop: '#332A1C',
      envMid: '#121218',
      envBot: '#070709',
      envStrip1: '#FFE2A8',
      envStrip2: '#CBD8EB',
    },
    crimson_alert: {
      id: 'crimson_alert',
      bg: '#11080A',
      bgInt: 0x11080A,
      primary: '#6FA8DC',
      primaryInt: 0x6FA8DC,
      accent: '#F5A623',
      accentInt: 0xF5A623,
      alert: '#E8452C',
      alertInt: 0xE8452C,
      silver: '#C4B3B8',
      silverInt: 0xC4B3B8,
      slabBase: 0x261217,
      gridMain: 0x61242B,
      gridSub: 0x240F13,
      ambient: 0xB88E96,
      key: 0xFFD9CF,
      rim: 0xF5A623,
      fill: 0x6FA8DC,
      envTop: '#4A181E',
      envMid: '#1C0C10',
      envBot: '#0B0507',
      envStrip1: '#FF7B63',
      envStrip2: '#FFCC73',
    },
  };

  function getPreset(D) {
    const key = String((D && D.cine3dPreset) || 'deep_blueprint').toLowerCase();
    return PRESETS[key] || PRESETS.deep_blueprint;
  }

  // ---------- 引擎单例状态 ----------
  let ST = null;

  // 程序化生成工作室 PMREM HDR 环境反射贴图
  function buildStudioEnvMap(renderer, P) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const g = c.getContext('2d');

    const bg = g.createLinearGradient(0, 0, 0, 256);
    bg.addColorStop(0.0, P.envTop);
    bg.addColorStop(0.48, P.envMid);
    bg.addColorStop(0.55, P.envBot);
    bg.addColorStop(1.0, '#020408');
    g.fillStyle = bg;
    g.fillRect(0, 0, 512, 256);

    // 顶置柔光灯箱条（给玻璃棱边与金属倒角提供流光反射带）
    g.fillStyle = '#FFFFFF';
    g.fillRect(60, 18, 170, 22);
    g.fillStyle = P.envStrip1;
    g.fillRect(280, 24, 165, 18);

    // 左右斜向轮廓灯带
    const s1 = g.createLinearGradient(0, 60, 160, 130);
    s1.addColorStop(0, 'rgba(255,255,255,0)');
    s1.addColorStop(0.5, P.envStrip2);
    s1.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = s1;
    g.fillRect(10, 74, 150, 34);

    const s2 = g.createLinearGradient(320, 60, 500, 130);
    s2.addColorStop(0, 'rgba(255,255,255,0)');
    s2.addColorStop(0.5, P.envStrip1);
    s2.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = s2;
    g.fillRect(330, 80, 160, 32);

    // 地平线微反光带
    const hz = g.createLinearGradient(0, 118, 0, 140);
    hz.addColorStop(0, 'rgba(255,255,255,0)');
    hz.addColorStop(0.5, 'rgba(210,232,255,0.42)');
    hz.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = hz;
    g.fillRect(0, 118, 512, 22);

    const rawTex = new THREE.CanvasTexture(c);
    rawTex.mapping = THREE.EquirectangularReflectionMapping;
    if (THREE.sRGBEncoding) rawTex.encoding = THREE.sRGBEncoding;

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    const envRT = pmrem.fromEquirectangular(rawTex);
    rawTex.dispose();
    pmrem.dispose();
    return envRT;
  }

  // 程序化柔光辉光 Sprite 纹理（模拟局部 Bloom）
  const _glowCache = {};
  function makeGlowSprite(hexColor, scale, opacity) {
    const key = String(hexColor);
    let tex = _glowCache[key];
    if (!tex) {
      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const g = c.getContext('2d');
      const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
      gr.addColorStop(0.0, hexToRgba(hexColor, 0.92));
      gr.addColorStop(0.28, hexToRgba(hexColor, 0.42));
      gr.addColorStop(0.65, hexToRgba(hexColor, 0.10));
      gr.addColorStop(1.0, hexToRgba(hexColor, 0.0));
      g.fillStyle = gr;
      g.fillRect(0, 0, 128, 128);
      tex = new THREE.CanvasTexture(c);
      _glowCache[key] = tex;
    }
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      opacity: opacity == null ? 0.55 : opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sp = new THREE.Sprite(mat);
    sp.scale.set(scale, scale, 1);
    return sp;
  }

  // 永不倒字的 3D 玻璃顶面精密工程纹理（不含易倒置汉字，纯拉丝/网格/光带/刻度）
  function makePrecisionSurfaceTex(accentHex, idx) {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 512;
    const g = c.getContext('2d');

    const gr = g.createLinearGradient(0, 0, 512, 512);
    gr.addColorStop(0, '#0E1B30');
    gr.addColorStop(0.5, '#172C4D');
    gr.addColorStop(1, '#091322');
    g.fillStyle = gr;
    g.fillRect(0, 0, 512, 512);

    // 工程微网格
    g.strokeStyle = 'rgba(140,195,255,0.13)';
    g.lineWidth = 1.5;
    for (let x = 0; x <= 512; x += 32) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 512); g.stroke();
    }
    for (let y = 0; y <= 512; y += 32) {
      g.beginPath(); g.moveTo(0, y); g.lineTo(512, y); g.stroke();
    }

    // 同心精密角标与金属嵌线
    g.strokeStyle = accentHex;
    g.lineWidth = 8;
    g.strokeRect(18, 18, 476, 476);
    g.strokeStyle = 'rgba(255,255,255,0.22)';
    g.lineWidth = 2;
    g.strokeRect(42, 42, 428, 428);

    // 中心几何准星与能量刻度条
    g.strokeStyle = hexToRgba(accentHex, 0.55);
    g.lineWidth = 3;
    g.beginPath();
    g.arc(256, 256, 118, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(256, 256, 72, 0, Math.PI * 2);
    g.stroke();

    // 4 方向对称刻度，无论旋转角度均保持几何美学
    g.fillStyle = accentHex;
    for (let k = 0; k < 4; k++) {
      g.save();
      g.translate(256, 256);
      g.rotate(k * Math.PI / 2);
      g.fillRect(-4, -155, 8, 28);
      g.restore();
    }
    // 分层索引光条
    const bars = 2 + (idx % 4);
    for (let b = 0; b < bars; b++) {
      g.fillStyle = hexToRgba(accentHex, 0.72 - b * 0.12);
      g.fillRect(68 + b * 48, 434, 34, 10);
    }

    // 斜向高光拉丝带
    const sh = g.createLinearGradient(0, 0, 512, 512);
    sh.addColorStop(0.22, 'rgba(255,255,255,0)');
    sh.addColorStop(0.48, 'rgba(255,255,255,0.16)');
    sh.addColorStop(0.55, 'rgba(255,255,255,0)');
    g.fillStyle = sh;
    g.fillRect(0, 0, 512, 512);

    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    return tex;
  }

  // 构建多层嵌套精密玻璃金属块（外透明高光玻璃壳 + 倒角金属骨架 + 内部发光芯 + 柔光 Sprite）
  function buildPrecisionGlassSlab(w, h, d, accentHex, envMap, P, idx) {
    const g = new THREE.Group();
    const colInt = hexToInt(accentHex, P.primaryInt);

    // 1. 外透明高光玻璃壳
    const outerGeo = new THREE.BoxGeometry(w, h, d);
    const sideMat = new THREE.MeshPhysicalMaterial({
      color: P.slabBase,
      metalness: 0.28,
      roughness: 0.10,
      transparent: true,
      opacity: 0.80,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      emissive: colInt,
      emissiveIntensity: 0.14,
      envMap: envMap,
      envMapIntensity: 1.65,
    });
    const topTex = makePrecisionSurfaceTex(accentHex, idx);
    const topMat = new THREE.MeshPhysicalMaterial({
      map: topTex,
      metalness: 0.20,
      roughness: 0.09,
      transparent: true,
      opacity: 0.92,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      envMap: envMap,
      envMapIntensity: 1.55,
    });
    const outerMesh = new THREE.Mesh(outerGeo, [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]);
    g.add(outerMesh);

    // 2. 倒角/内嵌拉丝金属骨架（4 根角柱 + 上下内嵌金属框 + 发光棱边）
    const frameMat = new THREE.MeshPhysicalMaterial({
      color: 0xCFD8E6,
      metalness: 0.92,
      roughness: 0.22,
      clearcoat: 0.6,
      emissive: colInt,
      emissiveIntensity: 0.18,
      envMap: envMap,
      envMapIntensity: 2.0,
    });
    const pillarGeo = new THREE.BoxGeometry(0.11, h + 0.04, 0.11);
    const hx = w * 0.5 - 0.04, hz = d * 0.5 - 0.04;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const p = new THREE.Mesh(pillarGeo, frameMat);
        p.position.set(sx * hx, 0, sz * hz);
        g.add(p);
      }
    }
    const rimGeoX = new THREE.BoxGeometry(w + 0.04, 0.055, 0.07);
    const rimGeoZ = new THREE.BoxGeometry(0.07, 0.055, d + 0.04);
    for (const sy of [-1, 1]) {
      const ry = sy * (h * 0.5 - 0.01);
      for (const sz of [-1, 1]) {
        const rx = new THREE.Mesh(rimGeoX, frameMat);
        rx.position.set(0, ry, sz * hz);
        g.add(rx);
      }
      for (const sx of [-1, 1]) {
        const rz = new THREE.Mesh(rimGeoZ, frameMat);
        rz.position.set(sx * hx, ry, 0);
        g.add(rz);
      }
    }

    const edgeLines = new THREE.LineSegments(
      new THREE.EdgesGeometry(outerGeo),
      new THREE.LineBasicMaterial({ color: colInt, transparent: true, opacity: 0.95 })
    );
    g.add(edgeLines);

    // 3. 内部精密发光芯
    const coreGeo = new THREE.BoxGeometry(w * 0.72, h * 0.42, d * 0.72);
    const coreMat = new THREE.MeshStandardMaterial({
      color: colInt,
      emissive: colInt,
      emissiveIntensity: 0.65,
      metalness: 0.55,
      roughness: 0.25,
      transparent: true,
      opacity: 0.52,
      envMap: envMap,
      envMapIntensity: 1.2,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    g.add(coreMesh);

    // 4. 柔和局部 Bloom 辉光 Sprite
    const glow = makeGlowSprite(accentHex, Math.max(w, d) * 1.35, 0.34);
    glow.position.set(0, 0, 0);
    g.add(glow);

    return { group: g, coreMat, glow };
  }

  // 构建地面微反光展台 + 全息光环
  function buildHoloPedestal(radius, accentHex, envMap, P) {
    const g = new THREE.Group();
    const colInt = hexToInt(accentHex, P.primaryInt);

    const discGeo = new THREE.CircleGeometry(radius * 1.15, 48);
    const discMat = new THREE.MeshPhysicalMaterial({
      color: P.slabBase,
      metalness: 0.65,
      roughness: 0.14,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.62,
      envMap: envMap,
      envMapIntensity: 1.7,
    });
    const disc = new THREE.Mesh(discGeo, discMat);
    disc.rotation.x = -Math.PI / 2;
    g.add(disc);

    const ring1 = new THREE.Mesh(
      new THREE.RingGeometry(radius * 0.94, radius * 1.02, 64),
      new THREE.MeshBasicMaterial({ color: colInt, side: THREE.DoubleSide, transparent: true, opacity: 0.72 })
    );
    ring1.rotation.x = -Math.PI / 2;
    ring1.position.y = 0.02;
    g.add(ring1);

    const ring2 = new THREE.Mesh(
      new THREE.RingGeometry(radius * 1.18, radius * 1.21, 64),
      new THREE.MeshBasicMaterial({ color: P.accentInt, side: THREE.DoubleSide, transparent: true, opacity: 0.42 })
    );
    ring2.rotation.x = -Math.PI / 2;
    ring2.position.y = 0.015;
    g.add(ring2);

    return { group: g, ring1, ring2 };
  }

  // ---------- 6 大原语场景资产构建器 ----------

  // 原语 2：cine3d_explode（2-4 层多层嵌套玻璃金属立方体爆炸拆解）
  function buildExplodeAsset(card, slotX, envMap, P) {
    const cd = card.data || {};
    const root = new THREE.Group();
    root.position.set(slotX, 0, 0);

    const defaultColors = [P.accent, P.primary, P.silver, P.alert];
    const rawLayers = (Array.isArray(cd.layers) && cd.layers.length)
      ? cd.layers.slice(0, 4)
      : [
          { tag: 'LAYER 01', title: '核心层', val: '60%', sub: '', color: P.accent },
          { tag: 'LAYER 02', title: '支撑层', val: '30%', sub: '', color: P.primary },
          { tag: 'LAYER 03', title: '底层结构', val: '10%', sub: '', color: P.silver },
        ];

    const n = rawLayers.length;
    const slabs = rawLayers.map((ly, idx) => {
      const hex = ly.color || defaultColors[idx % defaultColors.length];
      const h = lerp(0.92, 0.58, idx / Math.max(1, n - 1));
      const w = lerp(3.35, 3.05, idx / Math.max(1, n - 1));
      const built = buildPrecisionGlassSlab(w, h, w, hex, envMap, P, idx);
      const baseY = (n - 1) * 0.42 - idx * 0.88;
      const expY = (n - 1) * 0.88 - idx * 1.72 + 0.25;
      built.group.position.set(0, baseY, 0);
      root.add(built.group);
      return {
        group: built.group,
        coreMat: built.coreMat,
        glow: built.glow,
        layer: ly,
        hex,
        baseY,
        expY,
        anchorLocal: new THREE.Vector3(w * 0.52, 0, w * 0.52),
      };
    });

    // 中心垂直全息光轴
    const spineGeo = new THREE.CylinderGeometry(0.04, 0.04, 5.2, 12);
    const spineMat = new THREE.MeshBasicMaterial({ color: P.primaryInt, transparent: true, opacity: 0.35 });
    const spine = new THREE.Mesh(spineGeo, spineMat);
    spine.position.y = -0.2;
    root.add(spine);

    const ped = buildHoloPedestal(2.65, P.primary, envMap, P);
    ped.group.position.set(0, -2.75, 0);
    root.add(ped.group);

    return { kind: 'cine3d_explode', root, slotX, slabs, ped, spine };
  }

  // 原语 3：cine3d_glass_bars（3D 悬浮倾斜玻璃大屏 + 立体发光对比柱阵 + 镜面扫光）
  function buildGlassBarsAsset(card, slotX, envMap, P) {
    const cd = card.data || {};
    const root = new THREE.Group();
    root.position.set(slotX, 0.15, 0);

    // 玻璃背板（网格与刻度线，不含易倒置小字；标题由正面 HUD 或清晰顶栏渲染）
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = 1280;
    const g = c.getContext('2d');
    const bg = g.createLinearGradient(0, 0, 1024, 1280);
    bg.addColorStop(0, 'rgba(13,26,48,0.82)');
    bg.addColorStop(1, 'rgba(7,14,28,0.88)');
    g.fillStyle = bg;
    g.fillRect(0, 0, 1024, 1280);

    g.strokeStyle = hexToRgba(P.primary, 0.20);
    g.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      const y = 210 + i * 165;
      g.beginPath(); g.moveTo(64, y); g.lineTo(960, y); g.stroke();
    }
    for (let x = 64; x <= 960; x += 128) {
      g.beginPath(); g.moveTo(x, 140); g.lineTo(x, 1140); g.stroke();
    }
    g.strokeStyle = hexToRgba(P.primary, 0.72);
    g.lineWidth = 8;
    g.strokeRect(18, 18, 988, 1244);

    // 顶角精密工程刻度装饰（标题由正向 HUD 统一呈现，零重复零遮挡）
    g.fillStyle = P.accent;
    g.fillRect(56, 56, 72, 10);
    g.fillStyle = hexToRgba(P.primary, 0.55);
    g.fillRect(142, 56, 180, 10);
    g.fillRect(880, 56, 88, 10);

    const panelTex = new THREE.CanvasTexture(c);
    panelTex.anisotropy = 4;

    const panelGeo = new THREE.BoxGeometry(5.0, 6.2, 0.16);
    const panelFrontMat = new THREE.MeshPhysicalMaterial({
      map: panelTex,
      color: 0xE6F2FF,
      metalness: 0.14,
      roughness: 0.08,
      transparent: true,
      opacity: 0.88,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMap: envMap,
      envMapIntensity: 1.7,
    });
    const panelSideMat = new THREE.MeshPhysicalMaterial({
      color: P.primaryInt,
      emissive: P.primaryInt,
      emissiveIntensity: 0.32,
      metalness: 0.82,
      roughness: 0.18,
      envMap: envMap,
      envMapIntensity: 1.8,
    });
    const screen = new THREE.Mesh(panelGeo, [panelSideMat, panelSideMat, panelSideMat, panelSideMat, panelFrontMat, panelSideMat]);
    screen.position.set(0, 0.15, -0.55);
    root.add(screen);

    const screenEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(panelGeo),
      new THREE.LineBasicMaterial({ color: P.primaryInt, transparent: true, opacity: 0.92 })
    );
    screenEdges.position.copy(screen.position);
    root.add(screenEdges);

    // 镜面斜向扫光条（随时间平滑扫过玻璃屏）
    const sheenGeo = new THREE.PlaneGeometry(0.95, 6.0);
    const sheenMat = new THREE.MeshBasicMaterial({
      color: 0xFFFFFF,
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sheen = new THREE.Mesh(sheenGeo, sheenMat);
    sheen.position.set(-2.2, 0.15, -0.44);
    sheen.rotation.z = -0.18;
    root.add(sheen);

    // 立体发光柱阵
    const rawBars = (Array.isArray(cd.bars) && cd.bars.length)
      ? cd.bars.slice(0, 7)
      : [
          { label: 'A', value: 85, highlight: false },
          { label: 'B', value: 62, highlight: false },
          { label: 'C', value: 24, highlight: true },
        ];
    const maxVal = Math.max(1e-3, ...rawBars.map(b => Math.abs(parseFloat(b.value) || 0)));
    const count = rawBars.length;
    const span = Math.min(3.8, count * 0.76);
    const barW = Math.min(0.48, (span / Math.max(1, count)) * 0.64);

    const bars = rawBars.map((b, idx) => {
      const numVal = Math.abs(parseFloat(b.value) || 0);
      const normH = clamp(numVal / maxVal, 0.16, 1.0) * 3.55;
      const hex = b.color || (b.highlight ? P.accent : (idx < Math.ceil(count / 2) ? P.alert : P.primary));
      const colInt = hexToInt(hex, P.primaryInt);
      const x = count === 1 ? 0 : lerp(-span * 0.5, span * 0.5, idx / (count - 1));

      const bGroup = new THREE.Group();
      const bGeo = new THREE.BoxGeometry(barW, 1.0, barW);
      const bMat = new THREE.MeshPhysicalMaterial({
        color: colInt,
        emissive: colInt,
        emissiveIntensity: b.highlight ? 0.62 : 0.42,
        metalness: 0.25,
        roughness: 0.12,
        transparent: true,
        opacity: 0.90,
        clearcoat: 1.0,
        clearcoatRoughness: 0.05,
        envMap: envMap,
        envMapIntensity: 1.65,
      });
      const mesh = new THREE.Mesh(bGeo, bMat);
      const edges = new THREE.LineSegments(
        new THREE.EdgesGeometry(bGeo),
        new THREE.LineBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.55 })
      );
      mesh.add(edges);
      bGroup.add(mesh);
      bGroup.position.set(x, -2.05, 0.42);
      root.add(bGroup);

      const glow = makeGlowSprite(hex, 1.25, b.highlight ? 0.52 : 0.28);
      glow.position.set(x, -1.6, 0.52);
      root.add(glow);

      return { group: bGroup, mesh, glow, spec: b, hex, targetH: normH, x };
    });

    const ped = buildHoloPedestal(2.9, P.accent, envMap, P);
    ped.group.position.set(0, -2.85, 0);
    root.add(ped.group);

    return { kind: 'cine3d_glass_bars', root, slotX, bars, sheen, ped };
  }

  // 原语 4：cine3d_evidence_bay（虚实融合 3D 倾斜玻璃展台：实景照片 / 智库报告原件 + 荧光红线）
  function buildEvidenceBayAsset(card, slotX, envMap, P, pendingPromises) {
    const cd = card.data || {};
    const root = new THREE.Group();
    root.position.set(slotX, 0.2, 0);

    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1280;
    const ctx = canvas.getContext('2d');
    const tex = new THREE.CanvasTexture(canvas);
    tex.anisotropy = 4;

    const state = { img: null, lastHiP: -1 };

    function redrawPanel(hiP) {
      const q = Math.round(clamp(hiP) * 40) / 40;
      if (q === state.lastHiP) return;
      state.lastHiP = q;

      const g = ctx;
      g.fillStyle = '#0B1424';
      g.fillRect(0, 0, 1024, 1280);

      // 顶部极简光学状态条（标题由正向 HUD 呈现，避免重影）
      g.fillStyle = 'rgba(255,255,255,0.05)';
      g.fillRect(0, 0, 1024, 72);
      g.fillStyle = P.alert;
      g.fillRect(42, 26, 14, 20);
      g.fillStyle = hexToRgba(P.primary, 0.72);
      g.fillRect(72, 32, 180, 8);
      g.fillStyle = hexToRgba(P.accent, 0.65);
      g.fillRect(860, 32, 120, 8);

      const hasLines = Array.isArray(cd.lines) && cd.lines.length > 0;
      const hasPhoto = Boolean(state.img);

      if (hasPhoto) {
        const img = state.img;
        const boxX = 42, boxY = 98, boxW = 940, boxH = hasLines ? 520 : 880;
        // cover 裁切绘制实景照片
        const ir = img.width / Math.max(1, img.height);
        const br = boxW / boxH;
        let sx = 0, sy = 0, sw = img.width, sh = img.height;
        if (ir > br) { sw = img.height * br; sx = (img.width - sw) * 0.5; }
        else { sh = img.width / br; sy = (img.height - sh) * 0.5; }
        g.save();
        g.beginPath();
        g.rect(boxX, boxY, boxW, boxH);
        g.clip();
        g.drawImage(img, sx, sy, sw, sh, boxX, boxY, boxW, boxH);
        // 轻微电影青蓝暗调压边，让实景与 3D 玻璃融合
        const ov = g.createLinearGradient(0, boxY, 0, boxY + boxH);
        ov.addColorStop(0, 'rgba(7,12,24,0.18)');
        ov.addColorStop(0.75, 'rgba(7,12,24,0.12)');
        ov.addColorStop(1, 'rgba(7,12,24,0.68)');
        g.fillStyle = ov;
        g.fillRect(boxX, boxY, boxW, boxH);
        g.restore();

        // 照片玻璃高光框
        g.strokeStyle = hexToRgba(P.primary, 0.72);
        g.lineWidth = 4;
        g.strokeRect(boxX, boxY, boxW, boxH);

        // 荧光红线划重点（照片模式下划在焦点说明条上）
        if (!hasLines) {
          const capY = 1060;
          g.fillStyle = '#F4F6FA';
          g.font = '900 46px "NSC", sans-serif';
          g.fillText(String(cd.doc_title || cd.title || cd.caption || '').slice(0, 18), 52, capY);
          const hlText = String(cd.highlight_text || cd.sub || '');
          if (hlText) {
            g.fillStyle = 'rgba(232,69,44,0.22)';
            g.fillRect(48, capY + 28, Math.min(928, 928 * q), 58);
            g.fillStyle = P.alert;
            g.fillRect(48, capY + 84, Math.min(928, 928 * q), 7);
            g.fillStyle = '#FFFFFF';
            g.font = '700 34px "NSCB", sans-serif';
            g.fillText(hlText.slice(0, 26), 60, capY + 69);
          }
        }
      }

      if (hasLines || !hasPhoto) {
        // 智库报告原件纸面/深蓝档案区
        const docY = hasPhoto ? 672 : 132;
        const docH = hasPhoto ? 488 : 980;
        g.fillStyle = '#F2EFE8';
        g.fillRect(42, docY, 940, docH);

        // 纸张细线纹理
        g.fillStyle = '#151B28';
        g.fillRect(42, docY, 940, 10);

        g.fillStyle = '#121826';
        g.font = '900 46px "NSC", sans-serif';
        const dtitle = String(cd.doc_title || cd.title || 'INSTITUTIONAL BRIEF').slice(0, 20);
        g.fillText(dtitle, 78, docY + 86);

        g.strokeStyle = 'rgba(20,30,50,0.22)';
        g.lineWidth = 2;
        g.beginPath(); g.moveTo(78, docY + 114); g.lineTo(946, docY + 114); g.stroke();

        const lines = hasLines ? cd.lines.slice(0, 6) : [cd.caption || cd.sub || '核心证据原件摘录'];
        const hiIdx = typeof cd.highlight_idx === 'number' ? cd.highlight_idx : Math.min(1, lines.length - 1);
        const lineGap = hasPhoto ? 86 : 112;

        lines.forEach((ln, idx) => {
          const ly = docY + 186 + idx * lineGap;
          if (ly > docY + docH - 32) return;
          if (idx === hiIdx && q > 0.01) {
            // 荧光朱红高亮带 + 底部粗红线
            g.fillStyle = 'rgba(232,69,44,0.24)';
            g.fillRect(68, ly - 44, 886 * q, 62);
            g.fillStyle = '#E8452C';
            g.fillRect(68, ly + 16, 886 * q, 8);
          }
          g.fillStyle = idx === hiIdx ? '#A61C0A' : '#1E2738';
          g.font = idx === hiIdx ? '900 38px "NSC", sans-serif' : '700 34px "NSCB", sans-serif';
          g.fillText(String(ln).slice(0, 24), 80, ly);
        });
      }

      // 底部来源栏
      g.fillStyle = 'rgba(154,176,204,0.82)';
      g.font = '700 24px "SF Mono", Menlo, monospace';
      g.fillText(String(cd.source || cd.src || 'SOURCE · ARCHIVE VERIFIED').slice(0, 42), 52, 1228);

      g.strokeStyle = hexToRgba(P.accent, 0.78);
      g.lineWidth = 10;
      g.strokeRect(14, 14, 996, 1252);

      tex.needsUpdate = true;
    }

    redrawPanel(0);

    // 异步加载实景照片（返回 Promise 供 render(t) 等待）
    if (cd.photo && typeof cd.photo === 'string') {
      const p = new Promise(resolve => {
        const im = new Image();
        im.onload = () => {
          state.img = im;
          state.lastHiP = -1;
          redrawPanel(0);
          resolve();
        };
        im.onerror = () => resolve();
        im.src = cd.photo;
      });
      pendingPromises.push(p);
    }

    // 3D 倾斜悬浮玻璃展板 + 拉丝金属背框 + 四角光学支架
    const geo = new THREE.BoxGeometry(5.1, 6.4, 0.18);
    const frontMat = new THREE.MeshPhysicalMaterial({
      map: tex,
      metalness: 0.08,
      roughness: 0.09,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMap: envMap,
      envMapIntensity: 1.35,
    });
    const sideMat = new THREE.MeshPhysicalMaterial({
      color: 0xC8D4E6,
      metalness: 0.90,
      roughness: 0.20,
      emissive: P.primaryInt,
      emissiveIntensity: 0.16,
      envMap: envMap,
      envMapIntensity: 1.9,
    });
    const panel = new THREE.Mesh(geo, [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat]);
    root.add(panel);

    const edges = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo),
      new THREE.LineBasicMaterial({ color: P.accentInt, transparent: true, opacity: 0.88 })
    );
    root.add(edges);

    // 背后浮动光晕
    const glow = makeGlowSprite(P.primary, 6.2, 0.28);
    glow.position.set(0, 0, -0.8);
    root.add(glow);

    const ped = buildHoloPedestal(2.95, P.primary, envMap, P);
    ped.group.position.set(0, -3.5, 0);
    root.add(ped.group);

    return { kind: 'cine3d_evidence_bay', root, slotX, panel, ped, redrawPanel, anchorTop: new THREE.Vector3(-2.55, 3.2, 0.15) };
  }

  // 原语 5：cine3d_orbit_nodes（3-4 个立体发光节点 + 3D 传导能量弧线 + 流动光球）
  function buildOrbitNodesAsset(card, slotX, envMap, P) {
    const cd = card.data || {};
    const root = new THREE.Group();
    root.position.set(slotX, 0.2, 0);

    const defaultCols = [P.primary, P.accent, P.alert, P.silver];
    const rawNodes = (Array.isArray(cd.nodes) && cd.nodes.length)
      ? cd.nodes.slice(0, 4)
      : [
          { tag: 'NODE 01', title: '起点信号', val: '01', highlight: false },
          { tag: 'NODE 02', title: '传导中枢', val: '02', highlight: true },
          { tag: 'NODE 03', title: '终端冲击', val: '03', highlight: false },
        ];

    // 中心玻璃能量核
    const hubGeo = new THREE.OctahedronGeometry(0.72, 1);
    const hubMat = new THREE.MeshPhysicalMaterial({
      color: P.slabBase,
      emissive: P.primaryInt,
      emissiveIntensity: 0.45,
      metalness: 0.4,
      roughness: 0.12,
      transparent: true,
      opacity: 0.85,
      clearcoat: 1.0,
      envMap: envMap,
      envMapIntensity: 1.8,
    });
    const hub = new THREE.Mesh(hubGeo, hubMat);
    const hubWire = new THREE.LineSegments(
      new THREE.EdgesGeometry(hubGeo),
      new THREE.LineBasicMaterial({ color: P.primaryInt, transparent: true, opacity: 0.85 })
    );
    hub.add(hubWire);
    root.add(hub);
    root.add(makeGlowSprite(P.primary, 3.0, 0.36));

    // 环绕节点布局（正面展开的 3D 空间弧阵，保证每个节点清晰可见不遮挡）
    const n = rawNodes.length;
    const nodePositions = n === 3
      ? [new THREE.Vector3(-2.35, 1.35, 0.65), new THREE.Vector3(2.35, 0.35, 1.1), new THREE.Vector3(-0.35, -1.65, 1.35)]
      : [new THREE.Vector3(-2.3, 1.65, 0.55), new THREE.Vector3(2.3, 1.25, 0.85), new THREE.Vector3(-2.0, -1.35, 1.1), new THREE.Vector3(2.0, -1.55, 0.9)];

    const nodes = rawNodes.map((nd, idx) => {
      const hex = nd.color || (nd.highlight ? P.accent : defaultCols[idx % defaultCols.length]);
      const colInt = hexToInt(hex, P.primaryInt);
      const pos = nodePositions[idx % nodePositions.length];

      const ng = new THREE.Group();
      ng.position.copy(pos);

      const shellGeo = new THREE.IcosahedronGeometry(0.68, 0);
      const shellMat = new THREE.MeshPhysicalMaterial({
        color: P.slabBase,
        emissive: colInt,
        emissiveIntensity: nd.highlight ? 0.48 : 0.28,
        metalness: 0.32,
        roughness: 0.10,
        transparent: true,
        opacity: 0.84,
        clearcoat: 1.0,
        envMap: envMap,
        envMapIntensity: 1.85,
      });
      const shell = new THREE.Mesh(shellGeo, shellMat);
      ng.add(shell);

      const wire = new THREE.LineSegments(
        new THREE.EdgesGeometry(shellGeo),
        new THREE.LineBasicMaterial({ color: colInt, transparent: true, opacity: 0.95 })
      );
      ng.add(wire);

      const core = new THREE.Mesh(
        new THREE.SphereGeometry(0.28, 16, 16),
        new THREE.MeshBasicMaterial({ color: colInt })
      );
      ng.add(core);

      const glow = makeGlowSprite(hex, 2.35, nd.highlight ? 0.58 : 0.36);
      ng.add(glow);

      root.add(ng);
      return { group: ng, shell, glow, node: nd, hex, basePos: pos.clone() };
    });

    // 3D 发光传导曲线 + 流动光球
    const conduits = [];
    for (let i = 0; i < nodes.length; i++) {
      const a = nodes[i].basePos;
      const b = nodes[(i + 1) % nodes.length].basePos;
      const mid = a.clone().add(b).multiplyScalar(0.5);
      mid.z += 0.85;
      mid.y += (i % 2 === 0 ? 0.35 : -0.35);
      const curve = new THREE.CatmullRomCurve3([a, mid, b]);
      const tubeGeo = new THREE.TubeGeometry(curve, 32, 0.036, 8, false);
      const tubeMat = new THREE.MeshBasicMaterial({
        color: hexToInt(nodes[i].hex, P.primaryInt),
        transparent: true,
        opacity: 0.62,
      });
      const tube = new THREE.Mesh(tubeGeo, tubeMat);
      root.add(tube);

      const orb = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 12, 12),
        new THREE.MeshBasicMaterial({ color: 0xFFFFFF })
      );
      const orbGlow = makeGlowSprite(nodes[i].hex, 0.95, 0.78);
      orb.add(orbGlow);
      root.add(orb);
      conduits.push({ curve, orb, tubeMat });
    }

    const ped = buildHoloPedestal(3.1, P.primary, envMap, P);
    ped.group.position.set(0, -3.1, 0);
    root.add(ped.group);

    return { kind: 'cine3d_orbit_nodes', root, slotX, hub, nodes, conduits, ped };
  }

  // ---------- 瑞士字形粒子采样缓存（cine3d_swiss_hook） ----------
  function buildSwissParticles(text, seed) {
    const off = document.createElement('canvas');
    off.width = 960;
    off.height = 380;
    const og = off.getContext('2d', { willReadFrequently: true });
    og.fillStyle = '#000';
    og.fillRect(0, 0, 960, 380);
    og.fillStyle = '#FFF';
    og.textAlign = 'center';
    og.textBaseline = 'middle';
    const str = String(text || '12万亿').trim();
    const units = [...str].reduce((s, ch) => s + (ch.charCodeAt(0) < 128 ? 0.58 : 1.0), 0);
    const fs = Math.min(240, Math.max(92, Math.floor(820 / Math.max(1.5, units))));
    og.font = `900 ${fs}px "NSC", sans-serif`;
    og.fillText(str, 480, 196);

    const img = og.getImageData(0, 0, 960, 380).data;
    const rng = makeRng(seed || 991207);
    const step = units > 6 ? 8 : 10;
    const pts = [];
    for (let y = 0; y < 380; y += step) {
      for (let x = 0; x < 960; x += step) {
        if (img[(y * 960 + x) * 4] > 120) {
          const tx = 60 + x, ty = 610 + y;
          const ang = rng() * Math.PI * 2;
          const dist = 320 + rng() * 920;
          const outAng = Math.atan2(ty - 800, tx - 540) + (rng() - 0.5) * 0.7;
          pts.push({
            tx, ty,
            sx: tx + Math.cos(ang) * dist,
            sy: ty + Math.sin(ang) * dist,
            ex: tx + Math.cos(outAng) * (640 + rng() * 880),
            ey: ty + Math.sin(outAng) * (640 + rng() * 880),
            sz: step - 1.4,
            dly: rng() * 0.24,
            hot: rng() < 0.18,
          });
        }
      }
    }
    return pts;
  }

  // ---------- 初始化引擎 ----------
  function initEngine(D) {
    const P = getPreset(D);
    const glCanvas = document.getElementById('gl');
    const swCanvas = document.getElementById('swiss');
    const hudSvg = document.getElementById('hud');
    const flashEl = document.getElementById('flash');

    const renderer = new THREE.WebGLRenderer({
      canvas: glCanvas,
      antialias: true,
      alpha: false,
      preserveDrawingBuffer: true,
    });
    renderer.setSize(W, H, false);
    renderer.setPixelRatio(1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(P.bgInt);
    scene.fog = new THREE.FogExp2(P.bgInt, 0.028);

    // (a) 程序化工作室 PMREM 环境反射贴图
    const envRT = buildStudioEnvMap(renderer, P);
    const envMap = envRT.texture;
    scene.environment = envMap;

    const camera = new THREE.PerspectiveCamera(42, W / H, 0.1, 160);
    camera.position.set(0, 2.0, 13.0);

    // 四点电影布光
    scene.add(new THREE.AmbientLight(P.ambient, 0.68));
    const keyLight = new THREE.DirectionalLight(P.key, 2.1);
    keyLight.position.set(8, 14, 12);
    scene.add(keyLight);

    const rimLight = new THREE.PointLight(P.rim, 4.0, 55);
    rimLight.position.set(-6, 5, -5);
    scene.add(rimLight);

    const fillLight = new THREE.PointLight(P.fill, 3.6, 60);
    fillLight.position.set(14, -2, 8);
    scene.add(fillLight);

    const alertLight = new THREE.PointLight(P.alertInt, 2.6, 50);
    alertLight.position.set(26, 4, 6);
    scene.add(alertLight);

    // 卡片沿 X 轴空间排布
    const cards = (D && D.cards) || [];
    const pendingPromises = [];
    const assets = [];
    let spatialIdx = 0;

    // 计算每张卡的 3D 空间 X 坐标
    const cardSlots = cards.map(c => {
      if (c.type === 'cine3d_swiss_hook' || c.type === 'cine3d_finale') return null;
      const sx = spatialIdx * 14.0;
      spatialIdx += 1;
      return sx;
    });
    const maxSlotX = Math.max(0, (spatialIdx - 1) * 14.0);
    const centerSlotX = maxSlotX * 0.5;

    // 宽幅地面坐标网格覆盖全部空间卡片
    const gridSpan = Math.max(72, maxSlotX + 56);
    const floorGrid = new THREE.GridHelper(gridSpan, Math.round(gridSpan * 0.8), P.gridMain, P.gridSub);
    floorGrid.position.set(centerSlotX, -3.75, 0);
    scene.add(floorGrid);

    // 3D 景深星尘粒子（320 颗，沿 X 走廊铺开）
    const dustGeo = new THREE.BufferGeometry();
    const dustN = 320;
    const dustPos = new Float32Array(dustN * 3);
    const rng = makeRng(20261208);
    for (let i = 0; i < dustN; i++) {
      dustPos[i * 3 + 0] = lerp(-14, maxSlotX + 14, rng());
      dustPos[i * 3 + 1] = (rng() - 0.5) * 18;
      dustPos[i * 3 + 2] = (rng() - 0.5) * 24;
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
    const dustMat = new THREE.PointsMaterial({ color: P.primaryInt, size: 0.09, transparent: true, opacity: 0.58 });
    const dustPts = new THREE.Points(dustGeo, dustMat);
    scene.add(dustPts);

    // 构建每张卡的 3D 资产与粒子缓存
    const swissCache = {};
    const impactTimes = [];

    cards.forEach((c, idx) => {
      const sx = cardSlots[idx];
      if (idx > 0) impactTimes.push(c.t0);
      if (c.type === 'cine3d_swiss_hook') {
        const cd = c.data || {};
        const durC = Math.max(1.5, c.t1 - c.t0);
        const slashT = (c.st && c.st.length) ? clamp(c.st[0] - c.t0, 0.45, durC - 0.9) : Math.min(1.05, durC * 0.30);
        impactTimes.push(c.t0 + slashT);
        swissCache[c.id] = {
          slashT,
          particles: null,
          glyphText: cd.big_num || cd.truth || '核心真相',
        };
        assets.push({ kind: 'cine3d_swiss_hook', slotX: cardSlots.find(v => v !== null) || 0, cardIdx: idx });
      } else if (c.type === 'cine3d_explode') {
        const a = buildExplodeAsset(c, sx, envMap, P);
        scene.add(a.root);
        assets.push(a);
        (c.st || []).slice(0, 4).forEach(st => impactTimes.push(st));
      } else if (c.type === 'cine3d_glass_bars') {
        const a = buildGlassBarsAsset(c, sx, envMap, P);
        scene.add(a.root);
        assets.push(a);
        if (c.st && c.st.length) impactTimes.push(c.st[c.st.length - 1]);
      } else if (c.type === 'cine3d_evidence_bay') {
        const a = buildEvidenceBayAsset(c, sx, envMap, P, pendingPromises);
        scene.add(a.root);
        assets.push(a);
        if (c.st && c.st.length) impactTimes.push(c.st[0]);
      } else if (c.type === 'cine3d_orbit_nodes') {
        const a = buildOrbitNodesAsset(c, sx, envMap, P);
        scene.add(a.root);
        assets.push(a);
        (c.st || []).slice(0, 3).forEach(st => impactTimes.push(st));
      } else if (c.type === 'cine3d_finale') {
        assets.push({ kind: 'cine3d_finale', slotX: centerSlotX, cardIdx: idx });
        impactTimes.push(c.t0 + 0.12);
      } else {
        // 兜底：未知原语映射到 explode
        const a = buildExplodeAsset(c, sx || 0, envMap, P);
        scene.add(a.root);
        assets.push(a);
      }
    });

    ST = {
      P, renderer, scene, camera, envRT, envMap,
      rimLight, fillLight, alertLight, dustPts,
      swCanvas, swCtx: swCanvas.getContext('2d'),
      hudSvg, flashEl,
      cards, assets, cardSlots, maxSlotX, centerSlotX,
      swissCache, impactTimes,
      readyPromise: pendingPromises.length ? Promise.all(pendingPromises) : null,
      readyDone: pendingPromises.length === 0,
    };
    if (ST.readyPromise) {
      ST.readyPromise.then(() => { ST.readyDone = true; });
    }
    return ST;
  }

  // ---------- 3D-to-2D 投影 ----------
  function project3D(vec3, camera) {
    const v = vec3.clone().project(camera);
    return {
      x: (v.x * 0.5 + 0.5) * W,
      y: (-v.y * 0.5 + 0.5) * H,
    };
  }

  // ---------- 计算每张卡的理想机位 ----------
  function cardCameraPose(card, asset, t, ST) {
    const sx = asset ? asset.slotX : 0;
    const lt = Math.max(0, t - card.t0);
    const dur = Math.max(0.6, card.t1 - card.t0);
    const u = clamp(lt / dur);
    const breathX = Math.sin(t * 0.85) * 0.26;
    const breathY = Math.cos(t * 0.62) * 0.16;

    if (card.type === 'cine3d_swiss_hook') {
      const dive = seg(lt, Math.max(0.2, dur - 1.3), 1.3, inOutCubic);
      return {
        pos: new THREE.Vector3(sx - lerp(3.4, 1.4, dive) + breathX, lerp(5.4, 2.5, dive) + breathY, lerp(17.5, 12.6, dive)),
        look: new THREE.Vector3(sx, lerp(0.6, 0.15, dive), 0),
      };
    }
    if (card.type === 'cine3d_explode') {
      // 限制水平视角偏移，保证 3D 立体感且绝不翻转倒置
      const orbit = lerp(-0.22, 0.24, inOutCubic(u));
      const rad = lerp(12.4, 13.6, Math.sin(u * Math.PI));
      return {
        pos: new THREE.Vector3(sx + Math.sin(orbit) * rad - 0.55 + breathX, lerp(2.6, 3.2, Math.sin(u * Math.PI)) + breathY, Math.cos(orbit) * rad),
        look: new THREE.Vector3(sx + 0.15, 0.35, 0),
      };
    }
    if (card.type === 'cine3d_glass_bars') {
      const push = seg(lt, 0.2, dur * 0.8, inOutCubic);
      return {
        pos: new THREE.Vector3(sx - 0.75 + Math.sin(t * 0.55) * 0.40, 1.05 + breathY, lerp(13.6, 12.2, push)),
        look: new THREE.Vector3(sx, -0.35, 0),
      };
    }
    if (card.type === 'cine3d_evidence_bay') {
      const push = seg(lt, 0.0, dur * 0.85, inOutCubic);
      return {
        pos: new THREE.Vector3(sx + lerp(-1.2, 0.95, push) + breathX * 0.5, lerp(0.85, 0.45, push) + breathY, lerp(14.4, 13.0, push)),
        look: new THREE.Vector3(sx, 0.05, 0),
      };
    }
    if (card.type === 'cine3d_orbit_nodes') {
      // 逐节点焦点微推
      const nodes = asset.nodes || [];
      let focusIdx = 0;
      const st = card.st || [];
      if (st.length) {
        for (let i = 0; i < st.length; i++) if (t >= st[i]) focusIdx = Math.min(nodes.length - 1, i);
      } else {
        focusIdx = Math.min(nodes.length - 1, Math.floor(u * Math.max(1, nodes.length)));
      }
      const fp = nodes[focusIdx] ? nodes[focusIdx].basePos : new THREE.Vector3(0, 0, 0);
      return {
        pos: new THREE.Vector3(sx + fp.x * 0.42 + breathX, 0.85 + fp.y * 0.32 + breathY, 11.4 - 0.7 * Math.sin(u * Math.PI)),
        look: new THREE.Vector3(sx + fp.x * 0.28, 0.15 + fp.y * 0.22, 0.35),
      };
    }
    if (card.type === 'cine3d_finale') {
      const pull = seg(lt, 0.0, Math.min(1.6, dur * 0.6), outExpo);
      const spanZ = Math.max(16.5, ST.maxSlotX * 0.62 + 12.0);
      return {
        pos: new THREE.Vector3(ST.centerSlotX + Math.sin(t * 0.35) * 1.4, lerp(4.2, 6.8, pull) + breathY, lerp(14.0, spanZ, pull)),
        look: new THREE.Vector3(ST.centerSlotX, -0.35, 0),
      };
    }
    return {
      pos: new THREE.Vector3(sx + breathX, 1.8 + breathY, 12.5),
      look: new THREE.Vector3(sx, 0, 0),
    };
  }

  // ---------- 渲染原语 1：cine3d_swiss_hook（Canvas 2D 双段认知冲突） ----------
  function renderSwissHook(card, t, ST) {
    const ctx = ST.swCtx;
    const P = ST.P;
    ctx.clearRect(0, 0, W, H);
    if (!card || card.type !== 'cine3d_swiss_hook') return;

    const cd = card.data || {};
    const lt = t - card.t0;
    const dur = Math.max(1.2, card.t1 - card.t0);
    if (lt < -0.05 || lt > dur + 0.15) return;

    const cache = ST.swissCache[card.id];
    if (!cache.particles) {
      cache.particles = buildSwissParticles(cache.glyphText, 991207 + card.id.length * 31);
    }
    const slashT = cache.slashT;
    const exitStart = card.last ? dur + 10 : Math.max(slashT + 1.0, dur - 0.95);
    const exitP = seg(lt, exitStart, 0.92, inOutCubic);
    const bgAlpha = 1 - exitP;

    // 1. 深色瑞士底板 + 国际主义红白网格
    if (bgAlpha > 0.005) {
      ctx.fillStyle = hexToRgba(P.bg, bgAlpha * 0.96);
      ctx.fillRect(0, 0, W, H);

      const gridP = seg(lt, 0.0, 0.45, outExpo);
      ctx.save();
      ctx.globalAlpha = bgAlpha * 0.22 * gridP;
      ctx.strokeStyle = P.primary;
      ctx.lineWidth = 1.5;
      for (let gx = 64; gx <= 1016; gx += 119) {
        ctx.beginPath(); ctx.moveTo(gx, 150); ctx.lineTo(gx, 150 + 1290 * gridP); ctx.stroke();
      }
      for (let gy = 230; gy <= 1420; gy += 119) {
        ctx.beginPath(); ctx.moveTo(64, gy); ctx.lineTo(64 + 952 * gridP, gy); ctx.stroke();
      }
      ctx.restore();

      // 左侧朱红瑞士标识条 + Kicker
      const barP = seg(lt, 0.02, 0.35, outExpo);
      ctx.fillStyle = hexToRgba(P.alert, bgAlpha * barP);
      ctx.fillRect(64, 410, 14, 520 * barP);
      ctx.fillStyle = hexToRgba(P.accent, bgAlpha * seg(lt, 0.05, 0.3));
      ctx.font = '700 26px "SF Mono", Menlo, monospace';
      ctx.fillText(String(cd.kicker || 'CINE-BRIEF 3D · COGNITIVE SHIFT').slice(0, 40), 96, 444);
    }

    // 2. 第一段（0 .. slashT）：砸出大众误解（data.myth）+ 劈碎飞散
    const mythText = String(cd.myth || '');
    if (mythText) {
      const mythIn = seg(lt, 0.0, 0.24, outExpo);
      const shatterP = seg(lt, slashT, 0.42, outCubic);
      const mythAlpha = mythIn * (1 - shatterP);
      if (mythAlpha > 0.01) {
        ctx.save();
        ctx.globalAlpha = mythAlpha;
        // 误解标签徽章
        ctx.fillStyle = hexToRgba(P.alert, 0.22);
        ctx.fillRect(96, 520, 224, 48);
        ctx.strokeStyle = P.alert;
        ctx.lineWidth = 2;
        ctx.strokeRect(96, 520, 224, 48);
        ctx.fillStyle = P.alert;
        ctx.font = '700 24px "SF Mono", Menlo, monospace';
        ctx.fillText('MYTH // 误区', 114, 552);

        // 误解巨字（劈裂时上下错位裂开）
        const mLines = wrapLines(mythText, 9.5).slice(0, 2);
        ctx.font = '900 88px "NSC", sans-serif';
        ctx.fillStyle = '#F4F6FA';
        const scale = lerp(1.16, 1.0, mythIn);
        mLines.forEach((ln, idx) => {
          const dx = (idx % 2 === 0 ? -1 : 1) * shatterP * 140;
          const dy = (idx % 2 === 0 ? -1 : 1) * shatterP * 56;
          ctx.save();
          ctx.translate(96 + dx, 680 + idx * 116 + dy);
          ctx.scale(scale, scale);
          ctx.fillText(ln, 0, 0);
          ctx.restore();
        });
        ctx.restore();
      }
    }

    // 3. 朱红斜线金属劈裂（slashT 起 0.28s 切穿画面）
    const slashP = seg(lt, slashT - 0.04, 0.24, outExpo);
    const slashOut = 1 - seg(lt, slashT + 0.34, 0.38);
    if (slashP > 0.01 && slashOut > 0.01) {
      ctx.save();
      ctx.globalAlpha = slashOut;
      ctx.strokeStyle = P.alert;
      ctx.lineWidth = 20;
      ctx.shadowColor = P.alert;
      ctx.shadowBlur = 32;
      ctx.beginPath();
      ctx.moveTo(40, 1020);
      ctx.lineTo(lerp(40, 1040, slashP), lerp(1020, 480, slashP));
      ctx.stroke();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(40, 1020);
      ctx.lineTo(lerp(40, 1040, slashP), lerp(1020, 480, slashP));
      ctx.stroke();
      ctx.restore();
    }

    // 4. 第二段（slashT 起）：1,400+ 方块字形粒子瞬间聚拢为真相巨字，末尾炸散进入 3D 空间
    const gatherBase = mythText ? slashT + 0.04 : 0.0;
    const pts = cache.particles;
    if (lt >= gatherBase - 0.02) {
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const inP = seg(lt, gatherBase + p.dly, 0.56, outExpo);
        if (inP <= 0.01) continue;
        let x = lerp(p.sx, p.tx, inP);
        let y = lerp(p.sy, p.ty, inP);
        let a = inP;
        if (exitP > 0) {
          x = lerp(x, p.ex, exitP);
          y = lerp(y, p.ey, exitP);
          a *= (1 - exitP);
        }
        if (a <= 0.01) continue;
        ctx.fillStyle = p.hot ? hexToRgba(P.alert, a) : hexToRgba(P.accent, a);
        const s = p.sz * (1 + exitP * 0.85);
        ctx.fillRect(x - s * 0.5, y - s * 0.5, s, s);
      }
    }

    // 真相副标（data.truth / data.sub）
    const subIn = seg(lt, gatherBase + 0.34, 0.38, outExpo) * (1 - seg(lt, exitStart - 0.08, 0.42));
    if (subIn > 0.01) {
      ctx.save();
      ctx.globalAlpha = subIn;
      const slideY = (1 - subIn) * 28;
      if (cd.truth && cd.big_num && cd.truth !== cd.big_num) {
        ctx.fillStyle = '#F4F6FA';
        ctx.font = '900 56px "NSC", sans-serif';
        ctx.fillText(String(cd.truth).slice(0, 16), 96, 1076 + slideY);
      }
      if (cd.sub) {
        ctx.fillStyle = 'rgba(182,206,236,0.92)';
        ctx.font = '700 34px "NSCB", sans-serif';
        const subLines = wrapLines(cd.sub, 22).slice(0, 2);
        const baseY = (cd.truth && cd.big_num && cd.truth !== cd.big_num) ? 1146 : 1084;
        subLines.forEach((sl, idx) => {
          ctx.fillText(sl, 96, baseY + idx * 48 + slideY);
        });
      }
      ctx.restore();
    }
  }

  // ---------- 渲染 3D-to-2D 正向 HUD 铭牌与 Callouts（SVG） ----------
  function renderHud(card, asset, t, ST) {
    const svg = ST.hudSvg;
    const P = ST.P;
    if (!card || card.type === 'cine3d_swiss_hook') {
      svg.innerHTML = '';
      return;
    }

    const cd = card.data || {};
    const lt = Math.max(0, t - card.t0);
    const dur = Math.max(0.6, card.t1 - card.t0);
    const enterA = seg(lt, 0.0, 0.32, outCubic);
    const leaveA = card.last ? 1 : (1 - seg(lt, dur - 0.28, 0.28));
    const cardA = enterA * leaveA;
    if (cardA <= 0.01) {
      svg.innerHTML = '';
      return;
    }

    let html = `<g opacity="${cardA.toFixed(3)}">`;

    // 顶部极简章节眉标与标题（非 finale 统一展示）
    if (card.type !== 'cine3d_finale') {
      const tp = seg(lt, 0.04, 0.36, outExpo);
      const kicker = escXml(cd.kicker || card.type.toUpperCase().replace(/_/g, ' '));
      const title = escXml(cd.title || cd.doc_title || '');
      html += `<text x="64" y="198" fill="${P.primary}" font-family="SF Mono,Menlo,monospace" font-size="23" font-weight="700" letter-spacing="3.5" opacity="${tp.toFixed(3)}">${kicker}</text>`;
      if (title) {
        const ty = (264 + (1 - tp) * 18).toFixed(1);
        html += `<text x="64" y="${ty}" fill="#F4F6FA" font-family="NSC,sans-serif" font-size="52" font-weight="900" opacity="${tp.toFixed(3)}">${title}</text>`;
      }
    }

    // ---- 原语 2 HUD：cine3d_explode 实时 3D-to-2D 引导线 Callouts ----
    if (card.type === 'cine3d_explode' && asset && asset.slabs) {
      const n = asset.slabs.length;
      const sts = card.st || [];
      const topY = n >= 4 ? 336 : 368;
      const stepY = n >= 4 ? 120 : 134;

      asset.slabs.forEach((sl, idx) => {
        const startT = sts[idx] != null ? sts[idx] : (card.t0 + 0.35 + idx * Math.min(1.6, dur / (n + 0.6)));
        const p = seg(t, startT, 0.45, outExpo);
        if (p <= 0.01) return;

        const worldPt = sl.anchorLocal.clone().applyMatrix4(sl.group.matrixWorld);
        const pt = project3D(worldPt, ST.camera);
        const px = clamp(pt.x, 96, 520);
        const py = clamp(pt.y, 320, 1340);
        const bx = 532;
        const by = topY + idx * stepY;
        const mx = lerp(px, bx, 0.52);
        const ly = sl.layer;
        const col = sl.hex;
        const pulseR = (13 + 5 * Math.sin(t * 4.2 + idx)).toFixed(1);

        html += `
          <g opacity="${p.toFixed(3)}">
            <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="7.5" fill="${col}"/>
            <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${pulseR}" fill="none" stroke="${col}" stroke-width="2" opacity="0.65"/>
            <polyline points="${px.toFixed(1)},${py.toFixed(1)} ${mx.toFixed(1)},${by.toFixed(1)} ${bx},${by}" fill="none" stroke="${col}" stroke-width="2.8"/>
            <rect x="${bx}" y="${by - 48}" width="484" height="96" rx="10" fill="${hexToRgba(P.bg, 0.90)}" stroke="${col}" stroke-width="2.2"/>
            <text x="${bx + 22}" y="${by - 14}" fill="${col}" font-family="SF Mono,Menlo,monospace" font-size="20" font-weight="700" letter-spacing="1.5">${escXml(ly.tag || `LAYER 0${idx + 1}`)}</text>
            <text x="${bx + 22}" y="${by + 28}" fill="#FFFFFF" font-family="NSC,sans-serif" font-size="34" font-weight="900">${escXml((ly.val ? ly.val + ' ' : '') + (ly.title || ''))}</text>
          </g>
        `;
      });
    }

    // ---- 原语 3 HUD：cine3d_glass_bars 柱顶数值铭牌 + 磨砂暴击结论卡 ----
    if (card.type === 'cine3d_glass_bars' && asset && asset.bars) {
      const unit = String(cd.unit || '');
      asset.bars.forEach((b, idx) => {
        const bp = seg(lt, 0.25 + idx * 0.24, 0.55, outCubic);
        if (bp <= 0.05) return;
        const topWorld = new THREE.Vector3(b.x, -2.05 + b.targetH * bp + 0.35, 0.45).applyMatrix4(asset.root.matrixWorld);
        const botWorld = new THREE.Vector3(b.x, -2.35, 0.55).applyMatrix4(asset.root.matrixWorld);
        const tp = project3D(topWorld, ST.camera);
        const bp2 = project3D(botWorld, ST.camera);
        const tx = clamp(tp.x, 96, 984);
        const ty = clamp(tp.y, 320, 1260);
        const bx = clamp(bp2.x, 96, 984);
        const by = clamp(bp2.y, 380, 1380);
        const valText = escXml(String(b.spec.value) + unit);
        const lblText = escXml(String(b.spec.label || '').slice(0, 8));
        html += `
          <g opacity="${bp.toFixed(3)}">
            <rect x="${(tx - 60).toFixed(1)}" y="${(ty - 34).toFixed(1)}" width="120" height="40" rx="8" fill="${hexToRgba(P.bg, 0.88)}" stroke="${b.hex}" stroke-width="1.8"/>
            <text x="${tx.toFixed(1)}" y="${(ty - 7).toFixed(1)}" text-anchor="middle" fill="${b.spec.highlight ? P.accent : '#FFFFFF'}" font-family="NSC,sans-serif" font-size="25" font-weight="900">${valText}</text>
            <text x="${bx.toFixed(1)}" y="${(by + 28).toFixed(1)}" text-anchor="middle" fill="#D4E2F4" font-family="NSCB,sans-serif" font-size="24" font-weight="700">${lblText}</text>
          </g>
        `;
      });

      // 可选磨砂玻璃暴击结论卡（callout_big / callout_sub，置于底部柱阵下方安全区）
      if (cd.callout_big) {
        const sts = card.st || [];
        const callT = sts.length ? sts[sts.length - 1] : (card.t0 + dur * 0.62);
        const cp = seg(t, callT, 0.48, outBack);
        if (cp > 0.01) {
          const sc = lerp(0.86, 1.0, clamp(cp));
          const cy = 1312;
          html += `
            <g opacity="${clamp(cp).toFixed(3)}" transform="translate(540 ${cy}) scale(${sc.toFixed(4)}) translate(-540 -${cy})">
              <rect x="92" y="${cy - 96}" width="896" height="192" rx="18" fill="${hexToRgba(P.bg, 0.92)}" stroke="${P.accent}" stroke-width="2.6"/>
              <text x="540" y="${cy - 46}" text-anchor="middle" fill="${P.primary}" font-family="SF Mono,Menlo,monospace" font-size="21" font-weight="700" letter-spacing="4">${escXml(cd.callout_kicker || 'KEY IMPACT')}</text>
              <text x="540" y="${cy + 32}" text-anchor="middle" fill="${P.accent}" font-family="NSC,sans-serif" font-size="84" font-weight="900">${escXml(cd.callout_big)}</text>
              ${cd.callout_sub ? `<text x="540" y="${cy + 78}" text-anchor="middle" fill="#F4F6FA" font-family="NSC,sans-serif" font-size="30" font-weight="900">${escXml(cd.callout_sub)}</text>` : ''}
            </g>
          `;
        }
      }
    }

    // ---- 原语 4 HUD：cine3d_evidence_bay 实锤角标与高亮摘要条 ----
    if (card.type === 'cine3d_evidence_bay' && asset) {
      const sts = card.st || [];
      const hiT = sts.length ? sts[0] : (card.t0 + dur * 0.35);
      const hp = seg(t, hiT, 0.45, outExpo);
      if (cd.callout || cd.highlight_text) {
        const txt = escXml(cd.callout || cd.highlight_text);
        html += `
          <g opacity="${hp.toFixed(3)}">
            <rect x="76" y="1312" width="928" height="92" rx="12" fill="${hexToRgba(P.bg, 0.90)}" stroke="${P.alert}" stroke-width="2.4"/>
            <rect x="76" y="1312" width="12" height="92" rx="4" fill="${P.alert}"/>
            <text x="114" y="1370" fill="#FFFFFF" font-family="NSC,sans-serif" font-size="34" font-weight="900">${txt}</text>
          </g>
        `;
      }
    }

    // ---- 原语 5 HUD：cine3d_orbit_nodes 环绕节点实时 3D 投影铭牌 ----
    if (card.type === 'cine3d_orbit_nodes' && asset && asset.nodes) {
      const n = asset.nodes.length;
      const sts = card.st || [];
      // 固定安全防重叠纵坐标槽位
      const slotYs = n === 3 ? [380, 760, 1140] : [356, 620, 920, 1184];

      asset.nodes.forEach((nd, idx) => {
        const startT = sts[idx] != null ? sts[idx] : (card.t0 + 0.2 + idx * (dur / (n + 0.5)));
        const p = seg(t, startT, 0.42, outExpo);
        if (p <= 0.01) return;

        const wpt = new THREE.Vector3(0, 0, 0).applyMatrix4(nd.group.matrixWorld);
        const pt = project3D(wpt, ST.camera);
        const px = clamp(pt.x, 100, 980);
        const py = clamp(pt.y, 320, 1320);
        const onRight = idx % 2 === 1;
        const bx = onRight ? 548 : 68;
        const bw = 464;
        const by = slotYs[idx % slotYs.length];
        const edgeX = onRight ? bx : bx + bw;
        const mx = lerp(px, edgeX, 0.5);
        const col = nd.hex;

        html += `
          <g opacity="${p.toFixed(3)}">
            <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="7" fill="${col}"/>
            <polyline points="${px.toFixed(1)},${py.toFixed(1)} ${mx.toFixed(1)},${by.toFixed(1)} ${edgeX},${by}" fill="none" stroke="${col}" stroke-width="2.5" opacity="0.85"/>
            <rect x="${bx}" y="${by - 48}" width="${bw}" height="96" rx="12" fill="${hexToRgba(P.bg, 0.90)}" stroke="${col}" stroke-width="${nd.node.highlight ? 3 : 2}"/>
            <text x="${bx + 22}" y="${by - 14}" fill="${col}" font-family="SF Mono,Menlo,monospace" font-size="20" font-weight="700" letter-spacing="1.5">${escXml(nd.node.tag || `NODE 0${idx + 1}`)}</text>
            <text x="${bx + 22}" y="${by + 28}" fill="#FFFFFF" font-family="NSC,sans-serif" font-size="34" font-weight="900">${escXml((nd.node.val ? nd.node.val + ' · ' : '') + (nd.node.title || ''))}</text>
          </g>
        `;
      });
    }

    // ---- 原语 6 HUD：cine3d_finale 磨砂金边暴击主结论 + 3 锚点 + 互动留白 + 出处 ----
    if (card.type === 'cine3d_finale') {
      const pMain = seg(lt, 0.05, 0.52, outBack);
      const sc = lerp(0.88, 1.0, clamp(pMain));
      const bigLines = wrapLines(cd.big_text || '核心结论', 9.5).slice(0, 2);
      const bigFs = bigLines.length > 1 ? 76 : (String(cd.big_text || '').length > 7 ? 84 : 112);

      html += `
        <g opacity="${clamp(pMain).toFixed(3)}" transform="translate(540 590) scale(${sc.toFixed(4)}) translate(-540 -590)">
          <rect x="76" y="340" width="928" height="440" rx="24" fill="${hexToRgba(P.bg, 0.88)}" stroke="${P.accent}" stroke-width="2.8"/>
          <text x="540" y="408" text-anchor="middle" fill="${P.primary}" font-family="SF Mono,Menlo,monospace" font-size="24" font-weight="700" letter-spacing="5">${escXml(cd.kicker || 'CINE-BRIEF 3D · VERDICT')}</text>
          ${bigLines.map((ln, idx) => `<text x="540" y="${(528 + idx * (bigFs + 14)).toFixed(0)}" text-anchor="middle" fill="${P.accent}" font-family="NSC,sans-serif" font-size="${bigFs}" font-weight="900">${escXml(ln)}</text>`).join('')}
          ${cd.sub_text ? `<text x="540" y="${bigLines.length > 1 ? 726 : 676}" text-anchor="middle" fill="#F4F6FA" font-family="NSC,sans-serif" font-size="36" font-weight="900">${escXml(String(cd.sub_text).slice(0, 22))}</text>` : ''}
        </g>
      `;

      // 3 条收口锚点
      const anchors = Array.isArray(cd.anchors) ? cd.anchors.slice(0, 3) : [];
      anchors.forEach((an, idx) => {
        const ap = seg(lt, 0.42 + idx * 0.24, 0.42, outExpo);
        if (ap <= 0.01) return;
        const ay = 842 + idx * 96 + (1 - ap) * 20;
        html += `
          <g opacity="${ap.toFixed(3)}">
            <rect x="92" y="${ay.toFixed(1)}" width="896" height="78" rx="12" fill="${hexToRgba(P.bg, 0.84)}" stroke="${hexToRgba(P.primary, 0.55)}" stroke-width="1.8"/>
            <circle cx="136" cy="${(ay + 39).toFixed(1)}" r="10" fill="${P.accent}"/>
            <text x="166" y="${(ay + 51).toFixed(1)}" fill="#F4F6FA" font-family="NSC,sans-serif" font-size="32" font-weight="800">${escXml(String(an).slice(0, 24))}</text>
          </g>
        `;
      });

      // 互动留白提问 + 出处
      if (cd.question) {
        const qp = seg(lt, 1.05, 0.45, outExpo);
        const qy = anchors.length ? (860 + anchors.length * 96) : 900;
        html += `
          <g opacity="${qp.toFixed(3)}">
            <rect x="92" y="${qy}" width="896" height="114" rx="14" fill="${hexToRgba(P.alert, 0.16)}" stroke="${P.alert}" stroke-width="2"/>
            <text x="540" y="${qy + 44}" text-anchor="middle" fill="${P.alert}" font-family="SF Mono,Menlo,monospace" font-size="21" font-weight="700" letter-spacing="3">OPEN QUESTION · 评论区聊聊</text>
            <text x="540" y="${qy + 88}" text-anchor="middle" fill="#FFFFFF" font-family="NSC,sans-serif" font-size="33" font-weight="900">${escXml(String(cd.question).slice(0, 24))}</text>
          </g>
        `;
      }
      if (cd.credit) {
        const crp = seg(lt, 1.2, 0.4);
        html += `<text x="540" y="1406" text-anchor="middle" fill="rgba(165,186,214,0.75)" font-family="SF Mono,Menlo,monospace" font-size="22" font-weight="700" letter-spacing="2" opacity="${crp.toFixed(3)}">${escXml(cd.credit)}</text>`;
      }
    }

    html += '</g>';
    svg.innerHTML = html;
  }

  // ---------- 主时间函数：renderCine3D(t, D) ----------
  window.renderCine3D = function (t, D) {
    if (!ST) initEngine(D || window.DATA || {});
    const cards = ST.cards;
    if (!cards.length) return;

    const tt = clamp(Number(t) || 0, 0, (D && D.dur) || 60);

    // 1. 确定当前激活卡片
    let curIdx = 0;
    for (let i = 0; i < cards.length; i++) {
      if (tt >= cards[i].t0 - 0.001) curIdx = i;
    }
    const curCard = cards[curIdx];
    const curAsset = ST.assets[curIdx];

    // 2. 更新全部 3D 资产的纯时间动画（保证一镜到底横移时前后资产均自然鲜活）
    ST.dustPts.rotation.y = tt * 0.028;

    ST.assets.forEach((asset, idx) => {
      const c = cards[idx];
      const lt = tt - c.t0;
      const dur = Math.max(0.6, c.t1 - c.t0);

      if (asset.kind === 'cine3d_explode') {
        const sts = c.st || [];
        const n = asset.slabs.length;
        asset.slabs.forEach((sl, j) => {
          const stT = sts[j] != null ? sts[j] : (c.t0 + 0.3 + j * Math.min(1.5, dur / (n + 0.5)));
          const p = seg(tt, stT, 0.85, outExpo);
          const floatY = Math.sin(tt * 1.7 + j * 1.3) * 0.06;
          sl.group.position.set(
            (j % 2 === 0 ? -0.26 : 0.26) * p,
            lerp(sl.baseY, sl.expY, p) + floatY,
            (j % 2 === 0 ? 0.16 : -0.14) * p
          );
          // 朝向保护：严格限制旋转角在 [-0.35, +0.35] rad 范围内，永不倒置
          sl.group.rotation.set(
            clamp(0.08 * p, -0.22, 0.22),
            clamp(Math.sin(tt * 0.55 + j * 0.8) * 0.26, -0.34, 0.34),
            0
          );
          sl.coreMat.emissiveIntensity = 0.52 + 0.28 * Math.sin(tt * 3.0 + j);
        });
        // 整个爆炸体缓慢呼吸微摆（同样锁定 [-0.32, +0.32] rad）
        asset.root.rotation.y = clamp(Math.sin(tt * 0.42) * 0.28, -0.32, 0.32);
        asset.ped.ring1.rotation.z = tt * 0.45;
        asset.ped.ring2.rotation.z = -tt * 0.28;
      }

      if (asset.kind === 'cine3d_glass_bars') {
        asset.root.rotation.y = clamp(-0.14 + Math.sin(tt * 0.55) * 0.12, -0.32, 0.32);
        // 镜面斜向扫光周期性滑过玻璃屏
        const sweepU = ((tt * 0.42) % 1.0);
        asset.sheen.position.x = lerp(-2.6, 2.6, sweepU);
        asset.bars.forEach((b, j) => {
          const bp = seg(lt, 0.22 + j * 0.24, 0.72, outBack);
          const h = Math.max(0.04, b.targetH * bp);
          b.mesh.scale.y = h;
          b.mesh.position.y = h * 0.5;
          b.glow.position.y = -2.05 + h * 0.75;
        });
        asset.ped.ring1.rotation.z = tt * 0.40;
      }

      if (asset.kind === 'cine3d_evidence_bay') {
        const sts = c.st || [];
        const hiT = sts.length ? sts[0] : (c.t0 + dur * 0.32);
        const hiP = seg(tt, hiT, 0.55, outExpo);
        asset.redrawPanel(hiP);
        // 朝向保护：严格锁定 [-0.24, +0.24] rad，文字始终正面清晰可读
        asset.root.rotation.y = clamp(-0.12 + Math.sin(tt * 0.52) * 0.10, -0.24, 0.24);
        asset.root.rotation.x = clamp(Math.cos(tt * 0.46) * 0.04, -0.08, 0.08);
        asset.ped.ring1.rotation.z = tt * 0.36;
      }

      if (asset.kind === 'cine3d_orbit_nodes') {
        asset.hub.rotation.y = tt * 0.65;
        asset.hub.rotation.x = Math.sin(tt * 0.5) * 0.35;
        asset.nodes.forEach((nd, j) => {
          nd.group.position.y = nd.basePos.y + Math.sin(tt * 1.5 + j * 1.4) * 0.12;
          nd.shell.rotation.y = tt * 0.55 + j;
          nd.shell.rotation.x = tt * 0.35;
        });
        asset.conduits.forEach((cdObj, j) => {
          const u = (tt * 0.42 + j * 0.31) % 1.0;
          const pt = cdObj.curve.getPointAt(u);
          cdObj.orb.position.copy(pt);
        });
        asset.ped.ring1.rotation.z = -tt * 0.42;
      }
    });

    // 3. Speed Ramp 急推急停（EaseOutExpo 0.35s）+ 冲击微震摄影机
    const targetPose = cardCameraPose(curCard, curAsset, tt, ST);
    let camPos = targetPose.pos.clone();
    let camLook = targetPose.look.clone();

    if (curIdx > 0) {
      const dtCard = tt - curCard.t0;
      const rampDur = 0.35;
      if (dtCard >= 0 && dtCard < rampDur) {
        const prevCard = cards[curIdx - 1];
        const prevAsset = ST.assets[curIdx - 1];
        const prevPose = cardCameraPose(prevCard, prevAsset, curCard.t0, ST);
        const rp = outExpo(dtCard / rampDur);
        camPos.lerpVectors(prevPose.pos, targetPose.pos, rp);
        camLook.lerpVectors(prevPose.look, targetPose.look, rp);
      }
    }

    // 0.18s 阻尼高频微震 + 柔和曝光微闪
    let shakeAmp = 0;
    let flashA = 0;
    for (let i = 0; i < ST.impactTimes.length; i++) {
      const dt = tt - ST.impactTimes[i];
      if (dt >= 0 && dt < 0.18) {
        const env = Math.exp(-dt * 24.0) * (1 - dt / 0.18);
        shakeAmp = Math.max(shakeAmp, env);
        flashA = Math.max(flashA, Math.exp(-dt * 20.0) * 0.28);
      }
    }
    if (shakeAmp > 0.002) {
      camPos.x += Math.sin(tt * 82.0) * 0.16 * shakeAmp;
      camPos.y += Math.cos(tt * 96.0) * 0.13 * shakeAmp;
    }
    if (ST.flashEl) {
      ST.flashEl.style.opacity = flashA.toFixed(3);
    }

    // 让动态点光源跟随当前镜头区域，保证沿 X 轴任意卡片都有电影轮廓光
    ST.rimLight.position.set(camLook.x - 6, 5.5, -4.5);
    ST.fillLight.position.set(camLook.x + 7, -1.5, 6.5);
    ST.alertLight.position.set(camLook.x + 4, 3.8, 4.5);

    ST.camera.position.copy(camPos);
    ST.camera.lookAt(camLook);
    ST.scene.updateMatrixWorld(true);
    ST.camera.updateMatrixWorld(true);

    // 4. 渲染 WebGL + 3D-to-2D 正向 HUD + 瑞士粒子层
    ST.renderer.render(ST.scene, ST.camera);
    renderHud(curCard, curAsset, tt, ST);
    renderSwissHook(curCard, tt, ST);

    if (!ST.readyDone && ST.readyPromise) {
      return ST.readyPromise.then(() => {
        ST.renderer.render(ST.scene, ST.camera);
      });
    }
  };
})();
