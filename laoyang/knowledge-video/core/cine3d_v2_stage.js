/* =====================================================================
   老杨魔方 · 6号 / 空间轨 Cine3D Track v2 Stage (cine3d_v2_stage.js)
   高精 CAD 微结构装配体 · 分层爆炸剖切 · 3D 实时空间引线 · 纯黑无框 2D 数据雕塑
   ===================================================================== */
(function(){
  const $ = id => document.getElementById(id);
  const cl = (x, a=0, b=1) => Math.max(a, Math.min(b, x));

  // Calm + Sharp 缓动：cubic-bezier(0.22, 1, 0.36, 1)
  function easeOutSharp(x) {
    x = cl(x);
    return 1 - Math.pow(1 - x, 3.2);
  }
  function easeInOutCubic(x) {
    x = cl(x);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }
  const esc = s => String(s || '').replace(/&/g,'&amp;').replace(/</g,'&lt;');

  let glReady = false;
  let renderer, composer, scene, camera, bloomEffect;
  let activeModelKey = '';
  let rootGroup = null;
  let scanPlaneMat = null;
  let craneGroup = null;
  let trolleyGroup = null;
  let lidarRings = [];
  let crewNodes = [];
  let floorGroups = [];
  let trussGroup = null;
  let facilityCaps = [];
  let agvShuttles = [];
  let networkCurves = [];
  let networkPulses = [];
  let networkGyros = [];
  let calloutAnchors = [];
  let lastBgSrc = '';
  let lastCardId = '';

  function ensureGL() {
    if (glReady) return true;
    const THREE = window.THREE;
    const E = window.Cine3D || window.CINE3D_ENGINE || {};
    if (!THREE) return false;
    const canvas = $('c3-canvas');
    if (!canvas) return false;

    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setSize(1080, 460, false);
    renderer.setPixelRatio(1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.18;

    scene = new THREE.Scene();
    if (E.RoomEnvironment) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new E.RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = 0.85;
    }

    // 24° 长焦建筑摄影视角
    camera = new THREE.PerspectiveCamera(24, 1080 / 460, 0.1, 140);
    camera.position.set(12.0, 8.0, 14.0);
    camera.lookAt(0, 2.0, 0);

    const keyLight = new THREE.DirectionalLight(0xffe7c2, 2.4);
    keyLight.position.set(9, 15, 11);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x5bd8e8, 1.5);
    rimLight.position.set(-11, 8, -9);
    scene.add(rimLight);

    const bounceLight = new THREE.DirectionalLight(0xf5a623, 0.45);
    bounceLight.position.set(0, -6, 8);
    scene.add(bounceLight);

    scene.add(new THREE.AmbientLight(0x1a2233, 0.65));

    if (E.EffectComposer && E.RenderPass && E.EffectPass && E.BloomEffect) {
      composer = new E.EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType });
      composer.addPass(new E.RenderPass(scene, camera));
      bloomEffect = new E.BloomEffect({
        luminanceThreshold: 1.02,
        luminanceSmoothing: 0.22,
        intensity: 1.4,
        mipmapBlur: true,
      });
      composer.addPass(new E.EffectPass(camera, bloomEffect));
    }

    glReady = true;
    return true;
  }

  function clearRoot() {
    if (!rootGroup || !scene) return;
    scene.remove(rootGroup);
    rootGroup = null;
    scanPlaneMat = null;
    craneGroup = null;
    trolleyGroup = null;
    trussGroup = null;
    lidarRings = [];
    crewNodes = [];
    floorGroups = [];
    facilityCaps = [];
    agvShuttles = [];
    networkCurves = [];
    networkPulses = [];
    networkGyros = [];
    calloutAnchors = [];
  }

  function addCadGrid(parent, size, divisions) {
    const THREE = window.THREE;
    const pts = [];
    const half = size / 2;
    const step = size / divisions;
    for (let i = 0; i <= divisions; i++) {
      const p = -half + i * step;
      pts.push(new THREE.Vector3(-half, -0.04, p), new THREE.Vector3(half, -0.04, p));
      pts.push(new THREE.Vector3(p, -0.04, -half), new THREE.Vector3(p, -0.04, half));
    }
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({ color: 0x5bd8e8, transparent: true, opacity: 0.10 });
    parent.add(new THREE.LineSegments(geo, mat));
  }

  function addLidarRings(parent, radii) {
    const THREE = window.THREE;
    radii.forEach((r, idx) => {
      const geo = new THREE.RingGeometry(r - 0.022, r + 0.022, 84);
      const mat = new THREE.MeshBasicMaterial({
        color: idx === 1 ? 0xf5a623 : 0x5bd8e8,
        side: THREE.DoubleSide, transparent: true, opacity: idx === 1 ? 0.55 : 0.25
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = -0.025 + idx * 0.004;
      parent.add(mesh);
      lidarRings.push(mesh);
    });
  }

  /* =================================================================
     模型 1：高精度建筑工地剖面装配体（核心筒 + 密肋梁 + 幕墙龙骨 + 格构塔吊 + 分层爆炸）
     ================================================================= */
  function buildCutawayModel(data) {
    const THREE = window.THREE;
    clearRoot();
    rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const matTitanium = new THREE.MeshStandardMaterial({ color: 0x8e836f, metalness: 0.62, roughness: 0.34 });
    const matDarkAlloy = new THREE.MeshStandardMaterial({ color: 0x1b212c, metalness: 0.78, roughness: 0.28 });
    const matEdgeGold = new THREE.LineBasicMaterial({ color: 0xf5d79b, transparent: true, opacity: 0.62 });
    const matEdgeCyan = new THREE.LineBasicMaterial({ color: 0x5bd8e8, transparent: true, opacity: 0.35 });
    const matGlass = new THREE.MeshStandardMaterial({
      color: 0x222834, metalness: 0.52, roughness: 0.18, transparent: true, opacity: 0.58
    });
    const matGoldHDR = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.5, 0.26) });
    const matCyanHDR = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 1.95, 2.25) });

    addCadGrid(rootGroup, 11.0, 14);
    addLidarRings(rootGroup, [3.7, 4.5, 5.3]);

    // 地下基坑围护桩群（16根）
    const pileGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.42, 8);
    for (let i = 0; i < 6; i++) {
      const px = -2.2 + i * 0.88;
      const p1 = new THREE.Mesh(pileGeo, matDarkAlloy);
      p1.position.set(px, -0.22, -1.98);
      rootGroup.add(p1);
      const p2 = new THREE.Mesh(pileGeo, matDarkAlloy);
      p2.position.set(px, -0.22, 1.98);
      rootGroup.add(p2);
    }

    // 8 层高精度结构楼层（每层独立 Group 以支持逐层建构与爆炸剖切）
    const floors = Number(data.floors) || 8;
    const floorH = 0.52;
    for (let f = 0; f < floors; f++) {
      const fg = new THREE.Group();
      const baseY = f * floorH;
      fg.position.y = baseY;
      fg.userData.baseY = baseY;
      fg.userData.index = f;

      // 1) 主楼板 + 金色 CAD 锐边
      const slabGeo = new THREE.BoxGeometry(4.3, 0.085, 3.7);
      const slab = new THREE.Mesh(slabGeo, matTitanium);
      slab.add(new THREE.LineSegments(new THREE.EdgesGeometry(slabGeo), matEdgeGold));
      fg.add(slab);

      // 2) 密肋钢梁网格（4横 + 4纵）
      for (let bx = -1.5; bx <= 1.51; bx += 1.0) {
        const beam = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.11, 3.65), matDarkAlloy);
        beam.position.set(bx, -0.05, 0);
        fg.add(beam);
      }
      for (let bz = -1.2; bz <= 1.21; bz += 0.8) {
        const beamZ = new THREE.Mesh(new THREE.BoxGeometry(4.25, 0.09, 0.05), matDarkAlloy);
        beamZ.position.set(0, -0.05, bz);
        fg.add(beamZ);
      }

      // 3) 核心筒剪力墙（左后区中空结构 + 发光中枢竖井）
      const coreGeo = new THREE.BoxGeometry(1.15, floorH - 0.04, 1.05);
      const core = new THREE.Mesh(coreGeo, matDarkAlloy);
      core.position.set(-1.35, floorH * 0.5, -1.05);
      core.add(new THREE.LineSegments(new THREE.EdgesGeometry(coreGeo), matEdgeCyan));
      fg.add(core);

      // 4) 精密幕墙玻璃 + 铝合金龙骨（背面与左侧）
      const backGlass = new THREE.Mesh(new THREE.BoxGeometry(4.26, floorH - 0.08, 0.04), matGlass);
      backGlass.position.set(0, floorH * 0.5, -1.82);
      fg.add(backGlass);
      for (let mx = -2.0; mx <= 2.01; mx += 0.8) {
        const mullion = new THREE.Mesh(new THREE.BoxGeometry(0.04, floorH - 0.04, 0.07), matTitanium);
        mullion.position.set(mx, floorH * 0.5, -1.82);
        fg.add(mullion);
      }

      const leftGlass = new THREE.Mesh(new THREE.BoxGeometry(0.04, floorH - 0.08, 3.66), matGlass);
      leftGlass.position.set(-2.12, floorH * 0.5, 0);
      fg.add(leftGlass);
      for (let mz = -1.6; mz <= 1.61; mz += 0.8) {
        const mullionZ = new THREE.Mesh(new THREE.BoxGeometry(0.07, floorH - 0.04, 0.04), matTitanium);
        mullionZ.position.set(-2.12, floorH * 0.5, mz);
        fg.add(mullionZ);
      }

      // 5) 机电管廊竖井（琥珀金主母线 + 青色管路）
      const spineGold = new THREE.Mesh(new THREE.BoxGeometry(0.055, floorH, 0.055), matGoldHDR);
      spineGold.position.set(-0.62, floorH * 0.5, -1.45);
      fg.add(spineGold);

      const spineCyan = new THREE.Mesh(new THREE.BoxGeometry(0.045, floorH, 0.045), matCyanHDR);
      spineCyan.position.set(-0.48, floorH * 0.5, -1.45);
      fg.add(spineCyan);

      // 6) 精密传感器/工位节点（八面体，取代廉价球体）
      for (let n = 0; n < 3; n++) {
        const nodeGeo = new THREE.OctahedronGeometry(0.095, 0);
        const node = new THREE.Mesh(nodeGeo, matCyanHDR.clone());
        node.position.set(-0.2 + n * 1.05, 0.16, -0.35 + ((f + n) % 2) * 1.15);
        node.userData.floorY = baseY + 0.16;
        fg.add(node);
        crewNodes.push(node);
      }

      rootGroup.add(fg);
      floorGroups.push(fg);
    }

    // 屋顶空间桁架与冷却塔机组
    trussGroup = new THREE.Group();
    const topBaseY = floors * floorH;
    trussGroup.position.y = topBaseY;
    trussGroup.userData.baseY = topBaseY;
    const roofFrameGeo = new THREE.BoxGeometry(4.36, 0.14, 3.76);
    const roofFrame = new THREE.Mesh(roofFrameGeo, matDarkAlloy);
    roofFrame.add(new THREE.LineSegments(new THREE.EdgesGeometry(roofFrameGeo), matEdgeGold));
    trussGroup.add(roofFrame);
    for (let c = 0; c < 2; c++) {
      const chillerGeo = new THREE.CylinderGeometry(0.32, 0.36, 0.38, 12);
      const chiller = new THREE.Mesh(chillerGeo, matTitanium);
      chiller.position.set(0.75 + c * 0.95, 0.26, -0.95);
      chiller.add(new THREE.LineSegments(new THREE.EdgesGeometry(chillerGeo), matEdgeCyan));
      trussGroup.add(chiller);
    }
    rootGroup.add(trussGroup);

    // 高精度格构式塔吊
    craneGroup = new THREE.Group();
    craneGroup.position.set(-1.35, topBaseY + 0.08, -1.05);
    craneGroup.userData.baseY = topBaseY + 0.08;
    // 4根格构主弦杆
    [[-0.1, -0.1], [0.1, -0.1], [-0.1, 0.1], [0.1, 0.1]].forEach(([cx, cz]) => {
      const chord = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.45, 0.04), matTitanium);
      chord.position.set(cx, 0.72, cz);
      craneGroup.add(chord);
    });
    // 驾驶室
    const cabGeo = new THREE.BoxGeometry(0.32, 0.28, 0.32);
    const cab = new THREE.Mesh(cabGeo, matDarkAlloy);
    cab.position.set(0.12, 1.25, 0.15);
    cab.add(new THREE.LineSegments(new THREE.EdgesGeometry(cabGeo), matEdgeGold));
    craneGroup.add(cab);
    // 主起重臂 + 平衡臂 + 配重块
    const jibGeo = new THREE.BoxGeometry(4.2, 0.12, 0.14);
    const jib = new THREE.Mesh(jibGeo, matTitanium);
    jib.position.set(1.1, 1.44, 0);
    jib.add(new THREE.LineSegments(new THREE.EdgesGeometry(jibGeo), matEdgeGold));
    craneGroup.add(jib);
    const counterWt = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.32, 0.28), matDarkAlloy);
    counterWt.position.set(-0.85, 1.38, 0);
    craneGroup.add(counterWt);
    const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), matGoldHDR);
    beacon.position.set(3.15, 1.54, 0);
    craneGroup.add(beacon);

    // 可滑动变幅小车 + 吊钩钢索 + 吊装预制梁
    trolleyGroup = new THREE.Group();
    trolleyGroup.position.set(1.8, 1.36, 0);
    const trolleyBox = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.20), matGoldHDR);
    trolleyGroup.add(trolleyBox);
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.95, 6), matTitanium);
    cable.position.y = -0.48;
    trolleyGroup.add(cable);
    const payloadGeo = new THREE.BoxGeometry(0.72, 0.14, 0.24);
    const payload = new THREE.Mesh(payloadGeo, matDarkAlloy);
    payload.position.y = -0.96;
    payload.add(new THREE.LineSegments(new THREE.EdgesGeometry(payloadGeo), matEdgeCyan));
    trolleyGroup.add(payload);
    craneGroup.add(trolleyGroup);
    rootGroup.add(craneGroup);

    // GLSL 激光扫描切片平面
    scanPlaneMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(2.3, 1.42, 0.26) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `
        varying vec2 vUv; uniform vec3 uColor;
        void main(){
          float edge = smoothstep(0.0, 0.07, vUv.x) * smoothstep(1.0, 0.93, vUv.x)
                     * smoothstep(0.0, 0.07, vUv.y) * smoothstep(1.0, 0.93, vUv.y);
          float border = 1.0 - smoothstep(0.0, 0.035, min(min(vUv.x, 1.0-vUv.x), min(vUv.y, 1.0-vUv.y)));
          float alpha = mix(0.10, 0.78, border) * edge;
          gl_FragColor = vec4(uColor, alpha);
        }
      `
    });
    const scanPlane = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 4.6), scanPlaneMat);
    scanPlane.rotation.x = -Math.PI / 2;
    scanPlane.name = 'scanPlane';
    rootGroup.add(scanPlane);

    calloutAnchors = [
      { pos: new THREE.Vector3(-1.35, 3.6, -1.05), label: '核心筒 · 风险隔离', side: 'left', delay: 0.75 },
      { pos: new THREE.Vector3(1.85, 4.25, 0.35), label: '专业分包 · 分层拆解', side: 'right', delay: 1.35 },
      { pos: new THREE.Vector3(1.1, 1.15, 1.45), label: '一线用工 · 762万压减', side: 'right', delay: 1.95 },
    ];
  }

  /* =================================================================
     模型 2：向 @宏观棱镜 致敬的高密度工业装备托盘阵列（散热鳍片 + 悬浮爆炸上盖）
     ================================================================= */
  function buildFacilityModel(data) {
    const THREE = window.THREE;
    clearRoot();
    rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const matChassis = new THREE.MeshStandardMaterial({ color: 0x161b24, metalness: 0.86, roughness: 0.24 });
    const matTitanium = new THREE.MeshStandardMaterial({ color: 0x9b8e77, metalness: 0.68, roughness: 0.30 });
    const matEdgeGold = new THREE.LineBasicMaterial({ color: 0xf5d79b, transparent: true, opacity: 0.65 });
    const matEdgeCyan = new THREE.LineBasicMaterial({ color: 0x5bd8e8, transparent: true, opacity: 0.42 });
    const matGoldHDR = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.5, 0.25) });
    const matCyanHDR = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 1.95, 2.25) });

    addCadGrid(rootGroup, 11.0, 14);
    addLidarRings(rootGroup, [4.2, 4.9]);

    // 精密工业托盘底座
    const trayGeo = new THREE.BoxGeometry(6.8, 0.22, 4.2);
    const tray = new THREE.Mesh(trayGeo, matChassis);
    tray.position.y = 0.11;
    tray.add(new THREE.LineSegments(new THREE.EdgesGeometry(trayGeo), matEdgeGold));
    rootGroup.add(tray);

    // 前缘高压 I/O 端口阵列
    for (let p = -2.6; p <= 2.61; p += 0.65) {
      const port = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.12, 0.14), matGoldHDR);
      port.position.set(p, 0.12, 2.13);
      rootGroup.add(port);
    }

    // 6 台高密度装备模组（带 10 片细密散热鳍片 + 可悬浮爆炸上盖）
    let idx = 0;
    for (let x = -1; x <= 1; x++) {
      for (let z = -0.82; z <= 0.83; z += 1.64) {
        const ux = x * 2.05;
        const unit = new THREE.Group();
        unit.position.set(ux, 0.22, z);

        // 主机箱
        const bodyGeo = new THREE.BoxGeometry(1.58, 1.45, 1.24);
        const body = new THREE.Mesh(bodyGeo, matChassis);
        body.position.y = 0.725;
        body.add(new THREE.LineSegments(new THREE.EdgesGeometry(bodyGeo), matEdgeCyan));
        unit.add(body);

        // 10片金属散热鳍片阵列（核心微结构）
        for (let f = 0; f < 10; f++) {
          const fin = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.12, 1.16), matTitanium);
          fin.position.set(-0.62 + f * 0.138, 0.86, 0);
          unit.add(fin);
        }

        // 内部发光核心动力/算力模组（上盖抬升后露出）
        const coreDie = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.28, 0.68), matGoldHDR);
        coreDie.position.set(0, 1.48, 0);
        unit.add(coreDie);

        // 侧面状态指示灯条
        const led = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.055, 0.04), matCyanHDR.clone());
        led.position.set(0, 0.42, 0.63);
        led.userData.floorY = 0.42;
        unit.add(led);
        crewNodes.push(led);

        // 可分离顶盖（中间两台核心单元做爆炸悬浮）
        const capGroup = new THREE.Group();
        capGroup.position.y = 1.56;
        capGroup.userData.baseY = 1.56;
        capGroup.userData.isHero = (x === 0);
        const capGeo = new THREE.BoxGeometry(1.64, 0.18, 1.30);
        const cap = new THREE.Mesh(capGeo, matTitanium);
        cap.add(new THREE.LineSegments(new THREE.EdgesGeometry(capGeo), matEdgeGold));
        capGroup.add(cap);
        unit.add(capGroup);
        facilityCaps.push(capGroup);

        rootGroup.add(unit);
        idx++;
      }
    }

    // AGV 巡航光点
    for (let a = 0; a < 2; a++) {
      const shuttle = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.08, 0.16), matGoldHDR);
      shuttle.position.set(-2.5 + a * 5.0, 0.26, 0);
      shuttle.userData.dir = a === 0 ? 1 : -1;
      rootGroup.add(shuttle);
      agvShuttles.push(shuttle);
    }

    calloutAnchors = [
      { pos: new THREE.Vector3(0, 2.75, 0.82), label: '核心单元 · 悬浮拆解', side: 'right', delay: 0.9 },
      { pos: new THREE.Vector3(-2.05, 1.65, -0.82), label: '标准化装备模组', side: 'left', delay: 1.45 },
      { pos: new THREE.Vector3(1.8, 0.25, 2.13), label: '高压母线 · 替代人海', side: 'right', delay: 1.95 },
    ];
  }

  /* =================================================================
     模型 3：立体城市群基座 + 贝塞尔飞线脉冲 + 边缘空心化
     ================================================================= */
  function buildNetworkModel(data) {
    const THREE = window.THREE;
    clearRoot();
    rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const matDarkAlloy = new THREE.MeshStandardMaterial({ color: 0x181d27, metalness: 0.72, roughness: 0.35 });
    const matEdgeGold = new THREE.LineBasicMaterial({ color: 0xf5d79b, transparent: true, opacity: 0.55 });
    const matEdgeDim = new THREE.LineBasicMaterial({ color: 0x4b5568, transparent: true, opacity: 0.30 });
    const matHubHDR = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 1.55, 0.28) });
    const matCyanHDR = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 2.0, 2.3) });

    addCadGrid(rootGroup, 11.5, 16);
    addLidarRings(rootGroup, [2.2, 3.8, 5.1]);

    // 立体城市群微缩剪影（核心密集高亮，边缘低矮暗淡）
    for (let gx = -3; gx <= 3; gx++) {
      for (let gz = -2; gz <= 2; gz++) {
        const dist = Math.hypot(gx, gz);
        if (dist < 0.6) continue;
        const isCore = dist < 2.2;
        const h = isCore ? (0.45 + ((Math.abs(gx * 7 + gz * 3) % 5) * 0.24)) : (0.14 + ((Math.abs(gx + gz) % 3) * 0.08));
        const bGeo = new THREE.BoxGeometry(0.42, h, 0.42);
        const bMesh = new THREE.Mesh(bGeo, matDarkAlloy);
        bMesh.position.set(gx * 0.92, h * 0.5, gz * 0.92);
        bMesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(bGeo), isCore ? matEdgeGold : matEdgeDim));
        rootGroup.add(bMesh);
      }
    }

    // 中央核心枢纽 + 双层旋转陀螺仪环
    const hub = new THREE.Mesh(new THREE.OctahedronGeometry(0.46, 0), matHubHDR);
    hub.position.set(0, 2.2, 0);
    rootGroup.add(hub);

    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.14, 2.1, 12), matHubHDR);
    pillar.position.set(0, 1.05, 0);
    rootGroup.add(pillar);

    for (let g = 0; g < 2; g++) {
      const gyro = new THREE.Mesh(
        new THREE.TorusGeometry(0.75 + g * 0.24, 0.022, 8, 48),
        new THREE.MeshBasicMaterial({ color: g === 0 ? 0xf5a623 : 0x5bd8e8, transparent: true, opacity: 0.72 })
      );
      gyro.position.set(0, 2.2, 0);
      gyro.rotation.x = g === 0 ? 0.6 : -0.5;
      rootGroup.add(gyro);
      networkGyros.push(gyro);
    }

    // 核心城市群节点（3个高亮） + 边缘区域节点（4个空心退化）
    const nodes = [
      { p: [-2.1, 1.4, -1.2], core: true },
      { p: [2.2, 1.5, -1.0], core: true },
      { p: [0.3, 1.3, 2.0], core: true },
      { p: [-3.8, 0.5, 1.8], core: false },
      { p: [3.9, 0.45, 1.6], core: false },
      { p: [-3.5, 0.4, -2.3], core: false },
      { p: [3.4, 0.5, -2.2], core: false },
    ];

    nodes.forEach((nd, i) => {
      const v = new THREE.Vector3(nd.p[0], nd.p[1], nd.p[2]);
      if (nd.core) {
        const m = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), matCyanHDR.clone());
        m.position.copy(v);
        m.userData.floorY = v.y;
        rootGroup.add(m);
        crewNodes.push(m);

        const baseRing = new THREE.Mesh(
          new THREE.RingGeometry(0.32, 0.37, 32),
          new THREE.MeshBasicMaterial({ color: 0x5bd8e8, side: THREE.DoubleSide, transparent: true, opacity: 0.7 })
        );
        baseRing.rotation.x = -Math.PI / 2;
        baseRing.position.set(v.x, 0.02, v.z);
        rootGroup.add(baseRing);
      } else {
        // 边缘节点：暗淡空心环（表现边缘空心化）
        const hollow = new THREE.Mesh(
          new THREE.RingGeometry(0.24, 0.28, 24),
          new THREE.MeshBasicMaterial({ color: 0x5a6375, side: THREE.DoubleSide, transparent: true, opacity: 0.38 })
        );
        hollow.rotation.x = -Math.PI / 2;
        hollow.position.set(v.x, 0.03, v.z);
        rootGroup.add(hollow);
      }

      // 3D 二次贝塞尔弧形飞线 + 能量脉冲球
      const start = new THREE.Vector3(0, 2.2, 0);
      const mid = start.clone().lerp(v, 0.5);
      mid.y += nd.core ? 1.25 : 0.65;
      const curve = new THREE.QuadraticBezierCurve3(start, mid, v);
      const arcGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(36));
      const arcMat = new THREE.LineBasicMaterial({
        color: nd.core ? 0xf5a623 : 0x4b5568,
        transparent: true,
        opacity: nd.core ? 0.78 : 0.25
      });
      rootGroup.add(new THREE.Line(arcGeo, arcMat));

      if (nd.core) {
        const pulse = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), matHubHDR);
        rootGroup.add(pulse);
        networkCurves.push(curve);
        networkPulses.push({ mesh: pulse, offset: i * 0.31 });
      }
    });

    calloutAnchors = [
      { pos: new THREE.Vector3(0, 2.75, 0), label: '核心枢纽 · 资金汇聚', side: 'left', delay: 0.7 },
      { pos: new THREE.Vector3(2.2, 1.55, -1.0), label: '重点基建强回款区', side: 'right', delay: 1.3 },
      { pos: new THREE.Vector3(-3.8, 0.55, 1.8), label: '边缘区域 · 订单空心', side: 'left', delay: 1.9 },
    ];
  }

  /* =================================================================
     3D -> 2D 实时空间引线投影渲染（#c3-callouts SVG）
     ================================================================= */
  function renderCallouts(dt) {
    const svg = $('c3-callouts');
    if (!svg) return;
    if (!calloutAnchors.length || !camera) { svg.innerHTML = ''; return; }

    let html = '';
    calloutAnchors.forEach((a) => {
      const p = easeOutSharp((dt - a.delay) / 0.45);
      if (p <= 0.02) return;
      const v = a.pos.clone().project(camera);
      const sx = (v.x * 0.5 + 0.5) * 1080;
      const sy = (-v.y * 0.5 + 0.5) * 460;
      if (sx < 30 || sx > 1050 || sy < 20 || sy > 440) return;

      let goRight = a.side === 'right' ? (sx < 780) : (sx < 360);
      if (!goRight && sx < 320) goRight = true;
      if (goRight && sx > 760) goRight = false;
      const dir = goRight ? 1 : -1;
      const elbowX = sx + dir * 44 * p;
      const elbowY = Math.max(38, Math.min(422, sy - 34 * p));
      const endX = goRight
        ? Math.min(820, elbowX + 115 * p)
        : Math.max(260, elbowX - 115 * p);
      const textAnchor = goRight ? 'start' : 'end';
      const textX = goRight ? endX + 10 : endX - 10;

      html += `
        <g opacity="${p.toFixed(3)}">
          <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="4.5" fill="#F5A623"/>
          <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="9" fill="none" stroke="rgba(245,166,35,0.45)" stroke-width="1.5"/>
          <polyline points="${sx.toFixed(1)},${sy.toFixed(1)} ${elbowX.toFixed(1)},${elbowY.toFixed(1)} ${endX.toFixed(1)},${elbowY.toFixed(1)}"
            fill="none" stroke="rgba(245,215,155,0.85)" stroke-width="1.8"/>
          ${p > 0.45 ? `<text x="${textX.toFixed(1)}" y="${(elbowY + 6).toFixed(1)}" fill="#F5F2EB" font-size="21" font-weight="800" text-anchor="${textAnchor}" font-family="NSC,sans-serif">${esc(a.label)}</text>` : ''}
        </g>`;
    });
    svg.innerHTML = html;
  }

  /* =================================================================
     纯黑无框 2D 数据雕塑舞台（彻底去掉所有圆角方框）
     ================================================================= */
  function animateNumberText(rawStr, p) {
    const m = String(rawStr || '').match(/^([^0-9.\-]*)([\-]?)([0-9,.]+)(.*)$/);
    if (!m) return String(rawStr || '');
    const prefix = m[1], sign = m[2], numStr = m[3], suffix = m[4];
    const target = parseFloat(numStr.replace(/,/g, ''));
    if (isNaN(target)) return String(rawStr || '');
    const dec = (numStr.split('.')[1] || '').length;
    const cur = (target * p).toFixed(dec);
    return prefix + sign + cur + suffix;
  }

  function render2DStage(kind, data, dt) {
    const box = $('c3-2d');
    if (!box) return;
    box.style.display = 'flex';
    const cardKey = `${kind}:${data.title || ''}:${data.big_num || ''}`;

    if (kind === 'space_number_2d') {
      const numP = easeOutSharp(dt / 0.85);
      const displayNum = animateNumberText(data.big_num || '0', numP);
      if (lastCardId !== cardKey) {
        lastCardId = cardKey;
        box.innerHTML = `
          <div style="position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:12px 0">
            <svg viewBox="0 0 600 220" style="position:absolute;top:-48px;width:640px;height:230px;pointer-events:none;opacity:0.30">
              <path d="M 80 180 A 220 220 0 0 1 520 180" fill="none" stroke="rgba(255,255,255,0.14)" stroke-width="2" stroke-dasharray="4 8"/>
              <path id="c3-num-arc" d="M 110 180 A 190 190 0 0 1 490 180" fill="none" stroke="#F5A623" stroke-width="2.5" stroke-dasharray="600" stroke-dashoffset="600"/>
            </svg>
            <div id="c3-big-num" style="position:relative;font-size:132px;font-weight:900;color:var(--o);line-height:1.02;letter-spacing:-0.02em">${esc(displayNum)}</div>
            <div style="width:120px;height:2px;background:rgba(245,166,35,0.55);margin:20px 0 18px"></div>
            <div class="c3-2d-item" style="font-size:36px;font-weight:800;color:#fff;text-align:center;opacity:0">${esc(data.big_label || data.title || '')}</div>
            ${data.verdict ? `<div class="c3-2d-item" style="font-size:24px;color:var(--c3-ink2);margin-top:12px;text-align:center;opacity:0">${esc(data.verdict)}</div>` : ''}
          </div>`;
      } else {
        const numEl = $('c3-big-num');
        if (numEl) numEl.textContent = displayNum;
      }
      const arc = $('c3-num-arc');
      if (arc) arc.style.strokeDashoffset = (600 * (1 - easeOutSharp(dt / 1.1))).toFixed(1);
    } else if (kind === 'space_chain_2d') {
      if (lastCardId !== cardKey) {
        lastCardId = cardKey;
        const tiers = data.tiers || [];
        box.innerHTML = `
          <div style="position:relative;padding-left:44px;display:flex;flex-direction:column;gap:26px;width:100%">
            <div style="position:absolute;left:13px;top:24px;bottom:24px;width:2px;background:linear-gradient(180deg,#F5A623,rgba(91,216,232,0.55))"></div>
            <div id="c3-chain-pulse" style="position:absolute;left:8px;top:24px;width:12px;height:12px;border-radius:50%;background:#F5A623;box-shadow:0 0 14px #F5A623"></div>` +
          tiers.map((tr, i) => `
            <div class="c3-2d-item" data-i="${i}" style="position:relative;padding:6px 0 18px;border-bottom:${i<tiers.length-1?'1px solid rgba(255,255,255,0.10)':'none'};display:flex;align-items:baseline;justify-content:space-between;opacity:0;transform:translateY(14px)">
              <span style="position:absolute;left:-38px;top:16px;width:14px;height:14px;border-radius:50%;background:#000;border:3px solid ${i===0?'#F5A623':'#5BD8E8'}"></span>
              <div style="max-width:65%">
                <div style="font-size:34px;font-weight:900;color:#fff">${esc(tr.name)}</div>
                ${tr.desc ? `<div style="font-size:22px;color:var(--c3-ink2);margin-top:6px">${esc(tr.desc)}</div>` : ''}
              </div>
              <div style="font-size:44px;font-weight:900;color:var(--o);text-align:right;white-space:nowrap">${esc(tr.val)}</div>
            </div>
          `).join('') + `</div>`;
      }
      const pulse = $('c3-chain-pulse');
      if (pulse) {
        const cy = (dt * 0.55) % 1;
        pulse.style.top = (24 + cy * 290).toFixed(1) + 'px';
      }
    } else if (kind === 'space_quote_2d') {
      if (lastCardId !== cardKey) {
        lastCardId = cardKey;
        box.innerHTML = `
          <div style="position:relative;padding-left:38px">
            <div id="c3-quote-bar" style="position:absolute;left:0;top:4px;bottom:4px;width:4px;background:linear-gradient(180deg,#F5A623,rgba(245,166,35,0.18));transform-origin:top;transform:scaleY(0)"></div>
            <div class="c3-2d-item" style="font-size:42px;font-weight:900;line-height:1.42;color:#fff;opacity:0">${esc(data.quote || data.title || '')}</div>
            ${data.question ? `<div class="c3-2d-item" style="margin-top:30px;font-size:26px;font-weight:700;color:var(--o);opacity:0">${esc(data.question)}</div>` : ''}
          </div>`;
      }
      const bar = $('c3-quote-bar');
      if (bar) bar.style.transform = `scaleY(${easeOutSharp(dt / 0.6).toFixed(3)})`;
    }

    const items = box.querySelectorAll('.c3-2d-item');
    items.forEach((el, idx) => {
      const p = easeOutSharp((dt - idx * 0.14) / 0.36);
      el.style.opacity = p.toFixed(3);
      el.style.transform = `translateY(${((1 - p) * 14).toFixed(1)}px)`;
    });
  }

  function renderPins(pins, dt) {
    const el = $('c3-kpis');
    if (!el) return;
    if (!pins || !pins.length) { el.innerHTML = ''; return; }
    const key = JSON.stringify(pins);
    if (el.dataset.key !== key) {
      el.dataset.key = key;
      el.innerHTML = pins.slice(0, 2).map((p, i) => `
        <div class="c3-kpi" data-i="${i}">
          <div class="v">${esc(p.v)}</div>
          <div class="k">${esc(p.k)}</div>
        </div>
      `).join('');
    }
    [...el.querySelectorAll('.c3-kpi')].forEach((node, idx) => {
      const p = easeOutSharp((dt - (0.35 + idx * 0.10)) / 0.35);
      node.style.opacity = p.toFixed(3);
      node.style.transform = `translateY(${((1 - p) * 10).toFixed(1)}px)`;
    });
  }

  window.renderCine3dV2 = function(t, D, curCard, curSecIdx) {
    if (!curCard) return;
    const data = curCard.data || {};
    const kind = curCard.type || 'space_cutaway';
    const dt = Math.max(0, t - (curCard.t0 || 0));

    const hl = $('c3-headline');
    if (hl) hl.textContent = data.title || (D.series && D.series.title) || '';
    const capEl = $('c3-caption');
    if (capEl) capEl.textContent = data.caption || '';

    const bgImg = $('c3-bg-img');
    const is3D = (kind === 'space_cutaway' || kind === 'space_facility' || kind === 'space_network');
    if (bgImg) {
      bgImg.style.display = is3D ? 'none' : 'block';
      if (!is3D && data.photo && lastBgSrc !== data.photo) { lastBgSrc = data.photo; bgImg.src = data.photo; }
      const kb = 1.0 + 0.03 * cl(dt / 4.5);
      bgImg.style.transform = `scale(${kb.toFixed(4)})`;
    }

    const canvas = $('c3-canvas');
    const svgCallouts = $('c3-callouts');
    const box2d = $('c3-2d');

    if (!is3D) {
      if (canvas) canvas.style.display = 'none';
      if (svgCallouts) svgCallouts.innerHTML = '';
      render2DStage(kind, data, dt);
      renderPins(data.pins || [], dt);
      return;
    }

    if (box2d) box2d.style.display = 'none';
    if (canvas) canvas.style.display = 'block';
    renderPins(data.pins || [], dt);

    if (!ensureGL()) return;
    const key = `${kind}:${curCard.id}`;
    if (activeModelKey !== key) {
      activeModelKey = key;
      if (kind === 'space_facility') buildFacilityModel(data);
      else if (kind === 'space_network') buildNetworkModel(data);
      else buildCutawayModel(data);
    }

    // 导演级分阶段运镜（高角度切入 -> 推近特写 -> 沉稳读图）
    const pIn = easeOutSharp(dt / 1.4);
    const pPush = easeInOutCubic((dt - 1.4) / 2.2);
    const angle = 0.56 + pIn * 0.24 + pPush * 0.14;
    const radius = 25.2 - pIn * 1.5 - pPush * 1.2;
    const camY = 11.4 - pIn * 1.4 - pPush * 0.5;
    camera.position.set(Math.cos(angle) * radius, camY, Math.sin(angle) * radius);
    camera.lookAt(0, 2.55, 0);

    // LiDAR 极坐标环展开
    lidarRings.forEach((r, idx) => {
      const s = 0.86 + 0.14 * easeOutSharp(dt / 1.1);
      r.scale.set(s, s, 1);
      r.rotation.z = dt * (idx % 2 === 0 ? 0.16 : -0.12);
    });

    // 建筑剖面：逐层落位 + 分层爆炸剖切（Exploded Cutaway）
    if (floorGroups.length) {
      const explode = easeInOutCubic((dt - 1.0) / 1.5);
      floorGroups.forEach((fg, idx) => {
        const fIn = easeOutSharp((dt - idx * 0.065) / 0.42);
        fg.scale.set(1, Math.max(0.01, fIn), 1);
        const gap = idx >= 4 ? explode * (idx - 3) * 0.18 : 0;
        fg.position.y = fg.userData.baseY + gap;
      });
      if (trussGroup) {
        trussGroup.position.y = trussGroup.userData.baseY + explode * 0.88;
      }
      if (craneGroup) {
        craneGroup.position.y = craneGroup.userData.baseY + explode * 0.88;
        craneGroup.rotation.y = 0.22 * easeOutSharp(dt / 1.8);
      }
      if (trolleyGroup) {
        trolleyGroup.position.x = 1.4 + 1.15 * Math.sin(dt * 0.75);
      }
    }

    // 装备阵列：核心单元上盖悬浮爆炸 + AGV 巡航
    if (facilityCaps.length) {
      const capLift = easeInOutCubic((dt - 0.85) / 1.2);
      facilityCaps.forEach((cg) => {
        if (cg.userData.isHero) {
          cg.position.y = cg.userData.baseY + capLift * 0.95;
        }
      });
    }
    agvShuttles.forEach((sh) => {
      sh.position.x = Math.sin(dt * 0.9 * sh.userData.dir) * 2.8;
    });

    // 网络节点：陀螺仪旋转 + 飞线能量脉冲粒子沿曲线飞驰
    networkGyros.forEach((g, idx) => {
      g.rotation.y = dt * (idx === 0 ? 0.85 : -0.65);
      g.rotation.z = dt * (idx === 0 ? 0.35 : -0.42);
    });
    networkPulses.forEach((np, idx) => {
      const curve = networkCurves[idx];
      if (!curve) return;
      const u = (dt * 0.45 + np.offset) % 1;
      np.mesh.position.copy(curve.getPointAt(u));
    });

    // GLSL 激光扫描切片
    if (rootGroup) {
      const sp = rootGroup.getObjectByName('scanPlane');
      const scanP = easeOutSharp((dt - 0.45) / 1.75);
      const scanY = -0.1 + scanP * 4.4;
      if (sp) sp.position.y = scanY;
      crewNodes.forEach(n => {
        const lit = scanY >= (n.userData.floorY || 0);
        n.material.color.setRGB(lit ? 0.42 : 0.10, lit ? 2.1 : 0.35, lit ? 2.35 : 0.45);
      });
    }

    camera.updateMatrixWorld();
    if (composer) composer.render();
    else renderer.render(scene, camera);

    renderCallouts(dt);
  };
})();
