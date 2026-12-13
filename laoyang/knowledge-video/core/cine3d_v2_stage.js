/* =====================================================================
   老杨魔方 · 6号 / 空间轨 Cine3D Track v2 Stage (cine3d_v2_stage.js)
   3D 仅用于实体/建筑/空间拆解；抽象规则/逻辑/数据自动走 2D 编辑排版
   ===================================================================== */
(function(){
  const $ = id => document.getElementById(id);
  const cl = (x, a=0, b=1) => Math.max(a, Math.min(b, x));

  // Calm + Sharp 缓动：cubic-bezier(0.22, 1, 0.36, 1) 近似
  function easeOutSharp(x) {
    x = cl(x);
    return 1 - Math.pow(1 - x, 3.2);
  }

  let glReady = false;
  let renderer, composer, scene, camera, bloomEffect;
  let activeModelKey = '';
  let rootGroup = null;
  let scanPlaneMat = null;
  let craneGroup = null;
  let lidarRings = [];
  let crewNodes = [];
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
    renderer.toneMappingExposure = 1.15;

    scene = new THREE.Scene();
    if (E.RoomEnvironment) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      scene.environment = pmrem.fromScene(new E.RoomEnvironment(), 0.04).texture;
      scene.environmentIntensity = 0.72;
    }

    // 24° 长焦建筑摄影视角（避免广角桌面玩具感）
    camera = new THREE.PerspectiveCamera(24, 1080 / 460, 0.1, 120);
    camera.position.set(11.5, 7.6, 13.5);
    camera.lookAt(0, 1.8, 0);

    const keyLight = new THREE.DirectionalLight(0xffe7c2, 2.2);
    keyLight.position.set(8, 14, 10);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x6ccad8, 1.35);
    rimLight.position.set(-10, 8, -8);
    scene.add(rimLight);

    scene.add(new THREE.AmbientLight(0x1b2436, 0.7));

    if (E.EffectComposer && E.RenderPass && E.EffectPass && E.BloomEffect) {
      composer = new E.EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType });
      composer.addPass(new E.RenderPass(scene, camera));
      bloomEffect = new E.BloomEffect({
        luminanceThreshold: 1.05,
        luminanceSmoothing: 0.22,
        intensity: 1.35,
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
    lidarRings = [];
    crewNodes = [];
  }

  function buildCutawayModel(data) {
    const THREE = window.THREE;
    clearRoot();
    rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const matTitanium = new THREE.MeshStandardMaterial({ color: 0x8e836f, metalness: 0.55, roughness: 0.38 });
    const matEdge = new THREE.LineBasicMaterial({ color: 0xf5d79b, transparent: true, opacity: 0.55 });
    const matGlass = new THREE.MeshStandardMaterial({
      color: 0x2c303a, metalness: 0.45, roughness: 0.25, transparent: true, opacity: 0.72
    });
    const matGoldHDR = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.45, 0.25) });
    const matCyanHDR = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.85, 2.15) });

    // LiDAR 极坐标底座环
    const ringRadii = [3.6, 4.4, 5.2];
    ringRadii.forEach((r, idx) => {
      const geo = new THREE.RingGeometry(r - 0.025, r + 0.025, 72);
      const mat = new THREE.MeshBasicMaterial({
        color: idx === 1 ? 0xf5a623 : 0x6ccad8,
        side: THREE.DoubleSide, transparent: true, opacity: idx === 1 ? 0.55 : 0.28
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.y = -0.02 + idx * 0.004;
      rootGroup.add(mesh);
      lidarRings.push(mesh);
    });

    // L 型建筑剖面楼层（8 层）
    const floors = Number(data.floors) || 8;
    for (let f = 0; f < floors; f++) {
      const y = f * 0.56;
      const slabGeo = new THREE.BoxGeometry(4.2, 0.11, 3.6);
      const slab = new THREE.Mesh(slabGeo, matTitanium);
      slab.position.set(0, y, 0);
      slab.add(new THREE.LineSegments(new THREE.EdgesGeometry(slabGeo), matEdge));
      rootGroup.add(slab);

      // 外立面黑曜石玻璃（留出前右剖面开口）
      const backWall = new THREE.Mesh(new THREE.BoxGeometry(4.2, 0.48, 0.08), matGlass);
      backWall.position.set(0, y + 0.28, -1.76);
      rootGroup.add(backWall);

      const leftWall = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.48, 3.6), matGlass);
      leftWall.position.set(-2.06, y + 0.28, 0);
      rootGroup.add(leftWall);

      // 琥珀金光纤主干
      const spine = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.50, 0.06), matGoldHDR);
      spine.position.set(-1.75, y + 0.28, -1.45);
      rootGroup.add(spine);

      // 青色施工/作业节点
      const nodeCount = 3;
      for (let n = 0; n < nodeCount; n++) {
        const node = new THREE.Mesh(new THREE.SphereGeometry(0.085, 14, 14), matCyanHDR.clone());
        node.position.set(-0.9 + n * 1.15, y + 0.22, -0.55 + ((f + n) % 2) * 1.05);
        node.userData.floorY = y + 0.22;
        rootGroup.add(node);
        crewNodes.push(node);
      }
    }

    // 顶部塔吊
    craneGroup = new THREE.Group();
    craneGroup.position.set(-1.3, floors * 0.56 + 0.1, -1.1);
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.22, 1.3, 0.22), matTitanium);
    mast.position.y = 0.65;
    craneGroup.add(mast);
    const jib = new THREE.Mesh(new THREE.BoxGeometry(3.4, 0.14, 0.16), matTitanium);
    jib.position.set(1.0, 1.25, 0);
    craneGroup.add(jib);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 12), matGoldHDR);
    beacon.position.set(2.65, 1.34, 0);
    craneGroup.add(beacon);
    rootGroup.add(craneGroup);

    // GLSL 激光扫描切片平面
    scanPlaneMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(2.2, 1.35, 0.25) } },
      vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
      fragmentShader: `
        varying vec2 vUv; uniform vec3 uColor;
        void main(){
          float edge = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.92, vUv.x)
                     * smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.92, vUv.y);
          float border = 1.0 - smoothstep(0.0, 0.04, min(min(vUv.x, 1.0-vUv.x), min(vUv.y, 1.0-vUv.y)));
          float alpha = mix(0.14, 0.72, border) * edge;
          gl_FragColor = vec4(uColor, alpha);
        }
      `
    });
    const scanPlane = new THREE.Mesh(new THREE.PlaneGeometry(5.0, 4.4), scanPlaneMat);
    scanPlane.rotation.x = -Math.PI / 2;
    scanPlane.name = 'scanPlane';
    rootGroup.add(scanPlane);
  }

  function buildFacilityModel(data) {
    const THREE = window.THREE;
    clearRoot();
    rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const matChassis = new THREE.MeshStandardMaterial({ color: 0x161b24, metalness: 0.88, roughness: 0.26 });
    const matGoldHDR = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.3, 1.4, 0.22) });
    const matCyanHDR = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 1.8, 2.1) });

    // 底座网格环
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(3.8, 3.86, 64),
      new THREE.MeshBasicMaterial({ color: 0xf5a623, side: THREE.DoubleSide, transparent: true, opacity: 0.45 })
    );
    ring.rotation.x = -Math.PI / 2;
    rootGroup.add(ring);
    lidarRings.push(ring);

    // 机柜/厂房阵列（3x2 空间模块）
    for (let x = -1; x <= 1; x++) {
      for (let z = -0.7; z <= 0.7; z += 1.4) {
        const rack = new THREE.Mesh(new THREE.BoxGeometry(1.15, 2.6, 0.95), matChassis);
        rack.position.set(x * 1.65, 1.3, z);
        rootGroup.add(rack);

        const fiber = new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.06, 0.98), matGoldHDR);
        fiber.position.set(x * 1.65, 2.35, z);
        rootGroup.add(fiber);

        const node = new THREE.Mesh(new THREE.SphereGeometry(0.11, 14, 14), matCyanHDR.clone());
        node.position.set(x * 1.65, 1.45, z + 0.52);
        node.userData.floorY = 1.45;
        rootGroup.add(node);
        crewNodes.push(node);
      }
    }
  }

  function buildNetworkModel(data) {
    const THREE = window.THREE;
    clearRoot();
    rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const matNode = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 1.85, 2.15) });
    const matHub = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.45, 0.25) });
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(4.0, 4.06, 64),
      new THREE.MeshBasicMaterial({ color: 0x6ccad8, side: THREE.DoubleSide, transparent: true, opacity: 0.4 })
    );
    ring.rotation.x = -Math.PI / 2;
    rootGroup.add(ring);
    lidarRings.push(ring);

    const hub = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), matHub);
    hub.position.set(0, 1.8, 0);
    rootGroup.add(hub);

    const pts = [[-2.4, 1.0, -1.6], [2.5, 1.2, -1.2], [-2.1, 0.9, 1.9], [2.2, 1.4, 1.7], [0.2, 2.8, -2.0]];
    pts.forEach(p => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.18, 16, 16), matNode.clone());
      m.position.set(p[0], p[1], p[2]);
      m.userData.floorY = p[1];
      rootGroup.add(m);
      crewNodes.push(m);

      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 1.8, 0),
        new THREE.Vector3(p[0], p[1], p[2])
      ]);
      const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xf5a623, transparent: true, opacity: 0.65 }));
      rootGroup.add(line);
    });
  }

  function render2DStage(kind, data, dt) {
    const box = $('c3-2d');
    if (!box) return;
    box.style.display = 'flex';
    const cardKey = `${kind}:${data.title || ''}:${data.big_num || ''}`;
    if (lastCardId !== cardKey) {
      lastCardId = cardKey;
      if (kind === 'space_chain_2d') {
        const tiers = data.tiers || [
          { tag: 'TIER 01', name: data.top_tag || '总包方', val: data.top_val || '核心主体', desc: data.top_desc || '' },
          { tag: 'TIER 02', name: data.mid_tag || '专业分包', val: data.mid_val || '层层转包', desc: data.mid_desc || '' },
          { tag: 'TIER 03', name: data.bot_tag || '劳务班组', val: data.bot_val || '现金流承压', desc: data.bot_desc || '' }
        ];
        box.innerHTML = `<div style="display:flex;flex-direction:column;gap:18px;width:100%">` +
          tiers.map((tr, i) => `
            <div class="c3-2d-item" data-i="${i}" style="padding:22px 28px;border-radius:14px;background:rgba(12,16,24,0.88);border:1px solid ${i===0?'rgba(245,166,35,0.55)':'rgba(255,255,255,0.16)'};display:flex;align-items:center;justify-content:space-between;opacity:0;transform:translateY(14px)">
              <div>
                
                <div style="font-size:34px;font-weight:900;color:#fff;margin-top:4px">${String(tr.name||'').replace(/</g,'&lt;')}</div>
                ${tr.desc ? `<div style="font-size:22px;color:var(--c3-ink2);margin-top:4px">${String(tr.desc).replace(/</g,'&lt;')}</div>` : ''}
              </div>
              <div style="font-size:40px;font-weight:900;color:var(--c3-gold);text-align:right">${String(tr.val||'').replace(/</g,'&lt;')}</div>
            </div>
          `).join('') + `</div>`;
      } else if (kind === 'space_quote_2d') {
        box.innerHTML = `
          <div style="padding:42px;border-left:5px solid var(--c3-gold);background:rgba(12,16,24,0.86);border-radius:12px">
            
            <div style="font-size:44px;font-weight:900;line-height:1.35;color:#fff">${String(data.quote || data.title || '').replace(/</g,'&lt;')}</div>
            ${data.question ? `<div style="margin-top:26px;font-size:28px;font-weight:700;color:var(--c3-gold)">${String(data.question).replace(/</g,'&lt;')}</div>` : ''}
          </div>`;
      } else {
        // space_number_2d
        box.innerHTML = `
          <div style="text-align:center;padding:36px;background:rgba(12,16,24,0.84);border:1px solid rgba(245,166,35,0.35);border-radius:16px">
            
            <div style="font-size:112px;font-weight:900;color:var(--c3-gold);line-height:1.08;margin:18px 0">${String(data.big_num || '0').replace(/</g,'&lt;')}</div>
            <div style="font-size:36px;font-weight:800;color:#fff">${String(data.big_label || data.title || '').replace(/</g,'&lt;')}</div>
            ${data.verdict ? `<div style="font-size:26px;color:var(--c3-ink2);margin-top:14px">${String(data.verdict).replace(/</g,'&lt;')}</div>` : ''}
          </div>`;
      }
    }
    const items = box.querySelectorAll('.c3-2d-item');
    items.forEach((el, idx) => {
      const p = easeOutSharp((dt - idx * 0.12) / 0.35);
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
          <div class="v">${String(p.v || '').replace(/</g,'&lt;')}</div>
          <div class="k">${String(p.k || '').replace(/</g,'&lt;')}</div>
        </div>
      `).join('');
    }
    [...el.querySelectorAll('.c3-kpi')].forEach((node, idx) => {
      const p = easeOutSharp((dt - (0.30 + idx * 0.08)) / 0.32);
      node.style.opacity = p.toFixed(3);
      node.style.transform = `translateY(${((1 - p) * 10).toFixed(1)}px)`;
    });
  }

  window.renderCine3dV2 = function(t, D, curCard, curSecIdx) {
    if (!curCard) return;
    const data = curCard.data || {};
    const kind = curCard.type || 'space_cutaway';
    const dt = Math.max(0, t - (curCard.t0 || 0));

    // 标题与图注
    const hl = $('c3-headline');
    if (hl) hl.textContent = data.title || (D.series && D.series.title) || '';
    const capEl = $('c3-caption');
    if (capEl) capEl.textContent = data.caption || data.kicker || '';
    const srcEl = $('c3-source');
    if (srcEl) srcEl.textContent = data.source || '';

    // 暗调实景底图 + Ken Burns
    const bgImg = $('c3-bg-img');
    const is3DCheck = (kind === 'space_cutaway' || kind === 'space_facility' || kind === 'space_network');
    if (bgImg) {
      bgImg.style.display = is3DCheck ? 'none' : 'block';
      if (!is3DCheck && data.photo && lastBgSrc !== data.photo) { lastBgSrc = data.photo; bgImg.src = data.photo; }
    }
    if (bgImg) {
      const kb = 1.0 + 0.03 * cl(dt / 4.5);
      bgImg.style.transform = `scale(${kb.toFixed(4)})`;
    }

    const is3D = (kind === 'space_cutaway' || kind === 'space_facility' || kind === 'space_network');
    const canvas = $('c3-canvas');
    const box2d = $('c3-2d');

    if (!is3D) {
      if (canvas) canvas.style.display = 'none';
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

    // Calm + Sharp 运镜（12.6° 弧线推近，1.6s 到位后保持沉稳读图）
    const camP = easeOutSharp(dt / 1.6);
    const angle = 0.72 + camP * (12.6 * Math.PI / 180);
    const radius = 21.8 - camP * 1.8;
    camera.position.set(Math.cos(angle) * radius, 9.2 - camP * 0.5, Math.sin(angle) * radius);
    camera.lookAt(0, 2.05, 0);

    // LiDAR 极坐标环旋转展开
    lidarRings.forEach((r, idx) => {
      const s = 0.85 + 0.15 * easeOutSharp(dt / 1.2);
      r.scale.set(s, s, 1);
      r.rotation.z = dt * (idx % 2 === 0 ? 0.18 : -0.14);
    });

    // 塔吊 0.17 rad 偏航
    if (craneGroup) {
      craneGroup.rotation.y = 0.17 * easeOutSharp(dt / 1.8);
    }

    // GLSL 激光扫描切片（0.5s - 2.3s 由底扫至 6.5 层）
    if (rootGroup) {
      const sp = rootGroup.getObjectByName('scanPlane');
      const scanP = easeOutSharp((dt - 0.5) / 1.8);
      const scanY = -0.1 + scanP * 3.85;
      if (sp) sp.position.y = scanY;
      crewNodes.forEach(n => {
        const lit = scanY >= (n.userData.floorY || 0);
        n.material.color.setRGB(lit ? 0.42 : 0.10, lit ? 2.1 : 0.35, lit ? 2.35 : 0.45);
      });
    }

    if (composer) composer.render();
    else renderer.render(scene, camera);
  };
})();
