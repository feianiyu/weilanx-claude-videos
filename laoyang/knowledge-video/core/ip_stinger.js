// =====================================================================
// 老杨魔方 · 3 秒固定强化 IP 电影级空灵过场（core/ip_stinger.js v3.0）
// 视觉基准：无缝深渊纯黑虚空 → 单侧开门银蓝雾光斜洒与微尘浮游
//          → 100% 透明底冷蓝发光方框（#48B5F2）顺时针直接套住光门与微尘
//          → 框内左上左对齐纯白两行短标题 + 框内左下微距签名 + 框外左上 104px 魔方徽标
//          → UI 先行退场 0.25s，再由暗室月光丝滑溶入正片
// 依赖资产：core/assets/ip_stinger/door_slit.jpg & door_open.jpg（由 build.py 自动注入）
// 100% 确定性时间纯函数，完全兼容 render.py snap / final --jobs 8
// =====================================================================
(function () {
  const W = 1080, H = 1920;
  const cl = x => (x < 0 ? 0 : x > 1 ? 1 : x);
  const eo = x => { x = cl(x); return 1 - Math.pow(1 - x, 3); };
  const io = x => { x = cl(x); return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2; };
  const lerp = (a, b, p) => a + (b - a) * p;
  const rnd = i => { const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453; return x - Math.floor(x); };

  const _imgCache = {};
  const _imgPromises = [];

  function loadPlate(src) {
    if (!src) return null;
    if (_imgCache[src]) return _imgCache[src];
    const im = new Image();
    const pr = new Promise(resolve => {
      im.onload = () => resolve();
      im.onerror = () => resolve();
    });
    im.src = src;
    _imgCache[src] = im;
    _imgPromises.push(pr);
    return im;
  }

  window.IP_STINGER_WAIT = function () {
    const cfg = (window.DATA || {}).ipStinger;
    if (!cfg) return null;
    if (cfg.imgSlit) loadPlate(cfg.imgSlit);
    if (cfg.imgOpen) loadPlate(cfg.imgOpen);
    return _imgPromises.length ? Promise.all(_imgPromises) : null;
  };

  function drawCover(g, im, scale, dx, dy) {
    if (!im || !im.complete || !im.naturalWidth) return false;
    const iw = im.naturalWidth, ih = im.naturalHeight;
    const baseScale = Math.max(W / iw, H / ih) * scale;
    const dw = iw * baseScale, dh = ih * baseScale;
    const x = (W - dw) * 0.5 + dx;
    const y = (H - dh) * 0.5 + dy;
    g.drawImage(im, x, y, dw, dh);
    return true;
  }

  function wrapShortTitle(g, text, maxW, fontSpec) {
    const clean = String(text || '').replace(/<br\s*\/?>/gi, '\n').trim();
    if (!clean) return [];
    g.font = fontSpec;
    if (clean.includes('\n')) {
      return clean.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 2);
    }
    if (g.measureText(clean).width <= maxW) return [clean];
    const sepRe = /[ ·，、：；？！\s]/;
    let bestIdx = -1, bestDiff = 1e9;
    for (let i = 2; i < clean.length - 1; i++) {
      if (sepRe.test(clean[i])) {
        const l1 = clean.slice(0, i).trim();
        const l2 = clean.slice(i + 1).trim();
        if (!l1 || !l2) continue;
        const diff = Math.abs(g.measureText(l1).width - g.measureText(l2).width);
        if (diff < bestDiff) { bestDiff = diff; bestIdx = i; }
      }
    }
    if (bestIdx > 0) return [clean.slice(0, bestIdx).trim(), clean.slice(bestIdx + 1).trim()];
    const mid = Math.ceil(clean.length / 2);
    return [clean.slice(0, mid), clean.slice(mid)];
  }

  function drawMiniCube(g, cx, cy, scale, alpha) {
    g.save();
    g.globalAlpha *= alpha;
    g.translate(cx, cy);
    g.scale(scale, scale);
    g.lineJoin = 'round';
    g.lineCap = 'round';
    g.strokeStyle = '#3EF09A';
    g.lineWidth = 11.5;
    const poly = pts => {
      g.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? g.moveTo(x, y) : g.lineTo(x, y)));
      g.stroke();
    };
    poly([[-29, -33], [0, -50], [29, -33]]);
    poly([[-45, -24], [0, 2], [45, -24]]);
    poly([[-41, -8], [-41, 24], [-12, 41]]);
    poly([[41, -8], [41, 24], [12, 41]]);
    g.fillStyle = '#3EF09A';
    g.beginPath();
    g.moveTo(-5.75, 2); g.lineTo(5.75, 2); g.lineTo(5.75, 46.7);
    g.lineTo(0, 50); g.lineTo(-5.75, 46.7); g.closePath();
    g.fill();
    g.restore();
  }

  // 顺时针绘制 100% 透明底冷蓝发光方框（#48B5F2）
  function drawLuminousPortalBox(g, x, y, w, h, p) {
    const prog = eo(cl(p));
    if (prog <= 0.002) return;
    const perim = 2 * (w + h);
    let rem = perim * prog;

    const segs = [
      [x, y, x + w, y, w],
      [x + w, y, x + w, y + h, h],
      [x + w, y + h, x, y + h, w],
      [x, y + h, x, y, h],
    ];

    const tracePath = () => {
      g.beginPath();
      g.moveTo(x, y);
      let left = rem;
      for (let i = 0; i < segs.length && left > 0; i++) {
        const [x0, y0, x1, y1, len] = segs[i];
        const frac = Math.min(1, left / len);
        g.lineTo(lerp(x0, x1, frac), lerp(y0, y1, frac));
        left -= len;
      }
    };

    g.save();
    g.lineJoin = 'miter';
    g.lineCap = 'square';

    // 外层冷蓝柔光辉晕 + 主描边
    tracePath();
    g.strokeStyle = '#48B5F2';
    g.lineWidth = 4.0;
    g.shadowColor = 'rgba(72, 181, 242, 0.78)';
    g.shadowBlur = 16;
    g.stroke();

    // 内层极细高光芯线，增强锐利设计感
    tracePath();
    g.shadowBlur = 0;
    g.strokeStyle = 'rgba(218, 244, 255, 0.52)';
    g.lineWidth = 1.0;
    g.stroke();

    g.restore();
  }

  window.renderIpStinger = function (t) {
    const D = window.DATA || {};
    const cfg = D.ipStinger;
    const cv = document.getElementById('ip-stinger');
    if (!cv) return;
    const isOutro = cfg && cfg.pos === 'outro';
    if (!cfg || t < cfg.t0 - 0.005 || (!isOutro && t > cfg.t1 + 0.005)) {
      cv.style.display = 'none';
      return;
    }
    cv.style.display = 'block';
    const g = cv.getContext('2d');
    const dur = Math.max(1.0, cfg.dur || 3.0);
    const lt = Math.max(0, Math.min(dur, t - cfg.t0));

    // 丝滑进出黑幕包络（UI 提前 0.25s 隐去；outro 模式下纯黑底幕保持不透明，门光与文字收进纯黑避免末尾闪回底层卡片）
    const inA = eo(cl(lt / 0.24));
    const outA = 1 - io(cl((lt - (dur - 0.38)) / 0.38));
    const masterA = cl(inA * outA);
    const uiOutA = 1 - io(cl((lt - (dur - 0.62)) / 0.28));

    g.save();
    g.clearRect(0, 0, W, H);

    // 1. 深渊纯黑底色（outro 模式淡入后锁定 1.0 不透明，彻底收黑）
    g.globalAlpha = isOutro ? inA : masterA;
    g.fillStyle = '#010204';
    g.fillRect(0, 0, W, H);

    if (masterA <= 0.002) {
      g.restore();
      return;
    }
    g.globalAlpha = masterA;

    // 2. 缓慢电影推轨镜头（Dolly-In：1.00 -> 1.045，克制沉稳）
    const dollyP = eo(cl(lt / dur));
    const dolly = lerp(1.0, 1.045, dollyP);
    const panX = lerp(0, -6, dollyP);
    const panY = lerp(3, -3, dollyP);

    // 真实缓慢半开门物理轨迹（0.14s -> 2.10s，历时 1.96s，S 型缓入缓出：重门缓缓推开并停在半开意境态）
    const openP = io(cl((lt - 0.14) / 1.96));
    // 门缝从 6px 极细一线缓慢推开至半开门峰值（98px），绝非整块淡入“消失”
    const imSlit = loadPlate(cfg.imgSlit);
    const imOpen = loadPlate(cfg.imgOpen);

    let hasPlates = false;
    if (imSlit && imSlit.complete && imSlit.naturalWidth) {
      drawCover(g, imSlit, dolly, panX, panY);
      hasPlates = true;
    }
    if (imOpen && imOpen.complete && imOpen.naturalWidth && openP > 0.002) {
      // 随门扇开启角度渐次释放左向体积雾光与地面反光
      g.save();
      g.globalAlpha = masterA * cl(Math.pow(openP, 0.85));
      drawCover(g, imOpen, dolly, panX, panY);
      g.restore();
      hasPlates = true;
    }

    // 2.5 真实物理门扇遮罩（黑门由左向右缓慢推开，向右无缝延展至画右边界，彻底杜绝门右溢光与黑块轮廓）
    if (hasPlates) {
      const toScreen = (px, py) => [
        W * 0.5 + (px - W * 0.5) * dolly + panX,
        H * 0.5 + (py - H * 0.5) * dolly + panY,
      ];
      // 底图门洞：x=684..782（宽 98px 半开门），y=808..1216
      const revealW = lerp(7.0, 98.0, openP);
      const leafLeftX = 684.0 + revealW;
      if (openP < 0.995) {
        const [x0, yTop] = toScreen(leafLeftX, 792);
        const [, yBot] = toScreen(leafLeftX, 1234);

        g.save();
        g.globalAlpha = masterA;
        // 右侧无缝黑墙 + 门扇本体（延展至右侧画面边缘，底部柔和过渡不切地面光带）
        const wallGr = g.createLinearGradient(0, yBot - 12, 0, yBot + 64);
        wallGr.addColorStop(0, '#010204');
        wallGr.addColorStop(0.65, 'rgba(1, 2, 4, 0.92)');
        wallGr.addColorStop(1, 'rgba(1, 2, 4, 0)');
        g.fillStyle = '#010204';
        g.fillRect(x0, 0, W - x0, yBot - 10);
        g.fillStyle = wallGr;
        g.fillRect(x0, yBot - 12, W - x0, 76);

        // 门扇左侧被门缝光打亮的极细立面边沿（让观众清晰感知“实木/暗门在缓慢推开”）
        const rimA = cl(0.16 + 0.44 * Math.sin(openP * Math.PI * 0.9));
        const rimGr = g.createLinearGradient(x0, 0, x0 + 5 * dolly, 0);
        rimGr.addColorStop(0, `rgba(195, 224, 245, ${(rimA * 0.85).toFixed(3)})`);
        rimGr.addColorStop(0.5, `rgba(110, 158, 194, ${(rimA * 0.30).toFixed(3)})`);
        rimGr.addColorStop(1, 'rgba(1, 2, 4, 0)');
        g.fillStyle = rimGr;
        g.fillRect(x0, yTop + 14 * dolly, 5 * dolly, (yBot - yTop) - 28 * dolly);
        g.restore();
      }
    }

    // 3. 门芯月光呼吸与斜射微尘
    const lightPower = cl(0.24 + 0.76 * openP);
    const breath = 0.94 + 0.06 * Math.sin(lt * 2.4);

    if (!hasPlates) {
      g.save();
      g.globalCompositeOperation = 'lighter';
      const coreX = 720, coreY = 960;
      const g1 = g.createRadialGradient(coreX, coreY, 10, coreX - 110, coreY + 40, lerp(220, 520, openP));
      g1.addColorStop(0, `rgba(218,236,248,${(0.32 * lightPower).toFixed(3)})`);
      g1.addColorStop(0.38, `rgba(120,170,210,${(0.14 * lightPower).toFixed(3)})`);
      g1.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = g1;
      g.fillRect(0, 0, W, H);
      g.restore();
    }

    g.save();
    g.globalCompositeOperation = 'screen';
    const glowX = lerp(688, 718, openP) + panX;
    const glowY = 1005 + panY;
    const bloomR = lerp(160, 420, openP) * breath;
    const bloom = g.createRadialGradient(glowX, glowY, 8, glowX - 90, glowY + 45, bloomR);
    bloom.addColorStop(0, `rgba(215,235,250,${(0.11 * lightPower).toFixed(3)})`);
    bloom.addColorStop(0.42, `rgba(120,175,215,${(0.055 * lightPower).toFixed(3)})`);
    bloom.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = bloom;
    g.fillRect(0, 0, W, H);

    // 36 颗极细微悬浮微尘（在斜射雾气光锥内缓慢漂浮）
    for (let i = 0; i < 36; i++) {
      const r1 = rnd(i * 3.71 + 0.8);
      const r2 = rnd(i * 6.93 + 2.4);
      const r3 = rnd(i * 11.47 + 5.1);
      const life = ((r1 + lt * (0.05 + r2 * 0.07)) % 1 + 1) % 1;
      const px = lerp(672 - r2 * 400, 636 - r2 * 420, life) + Math.sin(lt * (0.9 + r3) + i) * 9;
      const py = lerp(1155 - r1 * 300, 1075 - r1 * 320, life) + Math.cos(lt * 0.7 + i * 1.7) * 7;
      const twinkle = 0.35 + 0.65 * Math.sin(lt * (1.8 + r3 * 2.2) + i * 2.3);
      const pa = Math.sin(life * Math.PI) * twinkle * lightPower * (0.28 + r3 * 0.42);
      if (pa <= 0.02) continue;
      const rad = 0.9 + r3 * 1.8;
      const dustGr = g.createRadialGradient(px, py, 0, px, py, rad * 2.4);
      dustGr.addColorStop(0, `rgba(232,244,252,${pa.toFixed(3)})`);
      dustGr.addColorStop(0.45, `rgba(170,210,236,${(pa * 0.45).toFixed(3)})`);
      dustGr.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = dustGr;
      g.beginPath();
      g.arc(px, py, rad * 2.4, 0, Math.PI * 2);
      g.fill();
    }
    g.restore();

    // 4. 框外左上品牌徽标（严守 104px 左对齐，0.65s -> 1.15s 浮现）
    const ipP = eo(cl((lt - 0.65) / 0.50));
    if (ipP > 0.01 && uiOutA > 0.01) {
      const cy = lerp(528, 520, ipP);
      g.save();
      g.globalAlpha = masterA * ipP * uiOutA * 0.94;
      drawMiniCube(g, 138, cy, 0.72, 1.0);
      g.font = '800 32px "NSC", sans-serif';
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillStyle = 'rgba(243,242,238,0.92)';
      g.fillText(cfg.brand || '老杨魔方', 184, cy + 2);
      g.restore();
    }

    // 5. 半开门展开过程中套上 100% 透明冷蓝发光方框（1.12s -> 1.72s 顺时针勾勒）
    const boxX = 186, boxY = 608, boxW = 616, boxH = 632;
    const frameP = cl((lt - 1.12) / 0.60);
    if (frameP > 0.005 && uiOutA > 0.01) {
      g.save();
      g.globalAlpha = masterA * uiOutA;
      drawLuminousPortalBox(g, boxX, boxY, boxW, boxH, frameP);

      // 6. 框内左上左对齐纯白两行短标题（1.30s -> 1.80s 浮现）
      const titleP = eo(cl((lt - 1.30) / 0.50));
      const padX = 34;
      const padTop = 44;
      if (titleP > 0.01) {
        const rawTitle = cfg.title || (D.series && D.series.title) || '';
        const maxTitleW = boxW - padX * 2;
        let fs = 54;
        let lines = wrapShortTitle(g, rawTitle, maxTitleW, `900 ${fs}px "NSC", sans-serif`);
        while (fs > 40 && lines.some(ln => g.measureText(ln).width > maxTitleW)) {
          fs -= 2;
          lines = wrapShortTitle(g, rawTitle, maxTitleW, `900 ${fs}px "NSC", sans-serif`);
        }

        const lineGap = Math.round(fs * 1.28);
        const driftY = lerp(10, 0, titleP);
        g.save();
        g.globalAlpha = masterA * titleP * uiOutA;
        g.font = `900 ${fs}px "NSC", sans-serif`;
        g.textAlign = 'left';
        g.textBaseline = 'top';
        g.fillStyle = '#F3F2EE';
        g.shadowColor = 'rgba(0, 6, 14, 0.82)';
        g.shadowBlur = 14;
        lines.forEach((ln, idx) => {
          g.fillText(ln, boxX + padX, boxY + padTop + idx * lineGap + driftY);
        });
        g.restore();
      }

      // 7. 框内左下微距签名（1.44s -> 1.86s 浮现）
      const sigP = eo(cl((lt - 1.44) / 0.42));
      if (sigP > 0.01) {
        const en = (cfg.en || 'LAOYANG CUBE').toUpperCase();
        const sigText = cfg.ep ? `${en} · ${cfg.ep}` : en;
        g.save();
        g.globalAlpha = masterA * sigP * uiOutA * 0.78;
        g.font = '600 20px "NSC", sans-serif';
        g.textAlign = 'left';
        g.textBaseline = 'bottom';
        g.fillStyle = '#DCEBF7';
        g.shadowColor = 'rgba(0, 6, 14, 0.75)';
        g.shadowBlur = 8;
        g.fillText(sigText, boxX + padX, boxY + boxH - 28);
        g.restore();
      }

      g.restore();
    }

    g.restore();
  };
})();
