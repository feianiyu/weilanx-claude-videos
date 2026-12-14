/**
 * 老杨魔方 · 7号 / 隐喻轨 (metaphor_v1) Canvas 2D 舞台与粒子转场引擎
 *
 * 规范要点：
 * 1. 1080×1920 原生分辨率，100% 对齐 1号轨 shell.html 外框安全区 (stage y: 460..1340)
 * 2. 彻底去方框化（零大框套小框），纯正黑金橙白配色 (#F5A623 / #FFD68A / #FFFFFF / #9AA3AB)
 * 3. 9 大几何/曲线/光学视觉隐喻原语 + 5 种确定性金色粒子转场（支持逐帧无头渲染）
 */
(function (global) {
  'use strict';

  const PAL = {
    orange: '#F5A623',
    orangeRgb: '245,166,35',
    goldLt: '#FFD68A',
    white: '#FFFFFF',
    offwhite: '#E8E4DC',
    gray: '#9AA3AB',
    dimLine: 'rgba(255,255,255,0.28)',
    faintLine: 'rgba(255,255,255,0.12)',
  };

  const FONT_SANS = '"NSC", "PingFang SC", "Noto Sans CJK SC", sans-serif';
  const FONT_SERIF = '"Noto Serif CJK SC", "Songti SC", serif';

  const cl = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
  const eo = (x) => 1 - Math.pow(1 - cl(x), 3.6);
  const rnd = (seed) => {
    const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
    return x - Math.floor(x);
  };

  function drawGlowDot(ctx, x, y, r, color, alpha) {
    if (alpha <= 0.01) return;
    const isOrange = color === PAL.orange || color === PAL.goldLt;
    const rgb = isOrange ? PAL.orangeRgb : '255,255,255';
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = `rgba(${rgb}, 0.16)`;
    ctx.beginPath(); ctx.arc(x, y, r * 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = `rgba(${rgb}, 0.36)`;
    ctx.beginPath(); ctx.arc(x, y, r * 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawDashedLine(ctx, x1, y1, x2, y2, style, width, dash = [16, 12]) {
    ctx.save();
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * 5 种确定性金色粒子转场（局部时间 lt: 0..0.95s 触发）
   */
  function drawParticleTransition(ctx, kind, lt, seedBase = 100) {
    if (!kind || lt < 0 || lt > 1.15) return;
    ctx.save();

    if (kind === 'impact_ring_in' || kind === 'impact_ring') {
      const q = eo(lt / 0.85);
      const a = (1 - cl(lt / 0.85)) * 0.85;
      for (let k = 0; k < 2; k++) {
        const rk = 60 + q * (340 + k * 120);
        ctx.strokeStyle = `rgba(${PAL.orangeRgb}, ${(a * (k === 0 ? 0.9 : 0.45)).toFixed(3)})`;
        ctx.lineWidth = k === 0 ? 4 : 2;
        ctx.beginPath(); ctx.arc(540, 880, rk, 0, Math.PI * 2); ctx.stroke();
      }
      // Subtle radial sparks
      for (let i = 0; i < 28; i++) {
        const ang = rnd(seedBase + i) * Math.PI * 2;
        const dist = 80 + q * (180 + rnd(seedBase + i + 77) * 240);
        const px = 540 + Math.cos(ang) * dist;
        const py = 880 + Math.sin(ang) * dist;
        ctx.fillStyle = `rgba(${PAL.orangeRgb}, ${(a * 0.8).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(px, py, 2 + rnd(seedBase + i * 3) * 3, 0, Math.PI * 2); ctx.fill();
      }
    } else if (kind === 'disperse_gold' || kind === 'disperse_split') {
      const q = eo(lt / 0.95);
      const a = 1 - cl((lt - 0.15) / 0.8);
      const n = 56;
      for (let i = 0; i < n; i++) {
        const sx = 240 + rnd(seedBase + i * 2) * 600;
        const sy = 640 + rnd(seedBase + i * 2 + 1) * 460;
        const ang = (kind === 'disperse_split' ? (i % 2 ? -0.45 : 0.45) : (rnd(seedBase + i * 5) * Math.PI * 2));
        const spd = 140 + rnd(seedBase + i * 7) * 260;
        const px = sx + Math.cos(ang) * spd * q;
        const py = sy + Math.sin(ang) * spd * q - 45 * q;
        const rad = (1.8 + rnd(seedBase + i * 11) * 3.2) * (1 - 0.4 * q);
        ctx.fillStyle = i % 5 === 0
          ? `rgba(255,214,138,${(a * 0.9).toFixed(3)})`
          : `rgba(${PAL.orangeRgb},${(a * 0.78).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(px, py, Math.max(0.5, rad), 0, Math.PI * 2); ctx.fill();
      }
    } else if (kind === 'sparks_stream' || kind === 'sparks_focus' || kind === 'sparks_ascend') {
      const q = cl(lt / 0.85);
      const a = Math.sin(q * Math.PI);
      const n = 36;
      for (let i = 0; i < n; i++) {
        const off = rnd(seedBase + i * 3) * 0.35;
        const u = eo(cl((q - off) / 0.65));
        let x0, y0, x1, y1;
        if (kind === 'sparks_ascend') {
          x0 = 160 + rnd(seedBase + i) * 180; y0 = 1180 + rnd(seedBase + i + 1) * 100;
          x1 = 760 + rnd(seedBase + i + 2) * 180; y1 = 560 + rnd(seedBase + i + 3) * 120;
        } else if (kind === 'sparks_focus') {
          x0 = 120 + rnd(seedBase + i) * 240; y0 = 640 + rnd(seedBase + i + 1) * 520;
          x1 = 440; y1 = 890 + (rnd(seedBase + i + 2) - 0.5) * 40;
        } else {
          x0 = 100; y0 = 700 + rnd(seedBase + i) * 420;
          x1 = 980; y1 = y0 + (rnd(seedBase + i + 1) - 0.5) * 140;
        }
        const px = x0 + (x1 - x0) * u;
        const py = y0 + (y1 - y0) * u;
        const tx = x0 + (x1 - x0) * Math.max(0, u - 0.09);
        const ty = y0 + (y1 - y0) * Math.max(0, u - 0.09);
        ctx.strokeStyle = `rgba(${PAL.orangeRgb},${(a * 0.72).toFixed(3)})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(px, py); ctx.stroke();
        ctx.fillStyle = `rgba(255,214,138,${(a * 0.95).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(px, py, 2.8, 0, Math.PI * 2); ctx.fill();
      }
    } else if (kind === 'smoke_dissolve') {
      const q = cl(lt / 1.0);
      const a = Math.sin(q * Math.PI) * 0.22;
      for (let i = 0; i < 18; i++) {
        const cx = 180 + rnd(seedBase + i * 2) * 720 + (q - 0.5) * 90;
        const cy = 620 + rnd(seedBase + i * 2 + 1) * 520 - q * 70;
        const r = 70 + rnd(seedBase + i * 3) * 110;
        const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
        g.addColorStop(0, `rgba(${PAL.orangeRgb},${a.toFixed(3)})`);
        g.addColorStop(1, 'rgba(245,166,35,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
      }
    } else if (kind === 'sweep_gold') {
      const q = eo(lt / 0.72);
      const a = Math.sin(cl(lt / 0.72) * Math.PI) * 0.55;
      const sx = -180 + q * 1440;
      const grad = ctx.createLinearGradient(sx - 120, 480, sx + 120, 1340);
      grad.addColorStop(0, 'rgba(245,166,35,0)');
      grad.addColorStop(0.5, `rgba(${PAL.orangeRgb},${a.toFixed(3)})`);
      grad.addColorStop(1, 'rgba(245,166,35,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 460, 1080, 900);
    } else if (kind === 'disperse_gather') {
      const q = eo(lt / 0.9);
      const a = (1 - 0.3 * q) * cl(lt / 0.15);
      for (let i = 0; i < 42; i++) {
        const ang = rnd(seedBase + i) * Math.PI * 2;
        const r0 = 360 + rnd(seedBase + i + 50) * 180;
        const r1 = 210;
        const r = r0 + (r1 - r0) * q;
        const px = 540 + Math.cos(ang) * r;
        const py = 865 + Math.sin(ang) * r;
        ctx.fillStyle = `rgba(${PAL.orangeRgb},${(a * 0.75).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(px, py, 2.6, 0, Math.PI * 2); ctx.fill();
      }
    }

    ctx.restore();
  }

  /**
   * 渲染单个去方框视觉隐喻舞台
   * @param {CanvasRenderingContext2D} ctx
   * @param {string} kind - 9 大原语名之一
   * @param {object} data - 分镜 data
   * @param {number} lt   - 本镜局部时间 (秒)
   * @param {number} alpha - 场景整体可见度 (0..1)
   */
  function renderMetaphor(ctx, kind, data, lt, alpha) {
    if (alpha <= 0.01) return;
    const d = data || {};
    const p1 = eo(lt / 0.45);
    const p2 = eo((lt - 0.25) / 0.5);
    const p3 = eo((lt - 0.55) / 0.45);

    ctx.save();
    ctx.globalAlpha = alpha;

    if (kind === 'shift_arc') {
      // Top floating headline
      ctx.fillStyle = PAL.offwhite;
      ctx.font = `700 44px ${FONT_SANS}`;
      ctx.textAlign = 'center';
      ctx.fillText(d.headline || '成熟的真正分水岭', 540, 560);
      ctx.fillStyle = PAL.orange;
      ctx.fillRect(450, 582, 180 * p1, 3);

      // Left gray material blocks
      ctx.save();
      ctx.globalAlpha = alpha * p1;
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 2; col++) {
          const x0 = 150 + col * 72;
          const y0 = 950 - row * 56;
          ctx.fillStyle = `rgba(160,165,175,${0.12 + row * 0.06})`;
          ctx.strokeStyle = 'rgba(180,185,192,0.4)';
          ctx.lineWidth = 2;
          ctx.fillRect(x0, y0, 58, 44);
          ctx.strokeRect(x0, y0, 58, 44);
        }
      }
      ctx.textAlign = 'center';
      ctx.fillStyle = PAL.gray;
      ctx.font = `800 62px ${FONT_SANS}`;
      ctx.fillText(d.left_label || '唯物', 215, 1080);
      ctx.font = `400 30px ${FONT_SANS}`;
      ctx.fillText(d.left_val || '执着外物得失', 215, 1126);
      ctx.restore();

      // Right concentric gold core
      const cx = 800, cy = 855;
      ctx.save();
      ctx.globalAlpha = alpha * p3;
      [165, 115, 65].forEach((r, idx) => {
        ctx.fillStyle = `rgba(${PAL.orangeRgb},${0.08 + idx * 0.08})`;
        ctx.strokeStyle = `rgba(${PAL.orangeRgb},${0.35 + idx * 0.3})`;
        ctx.lineWidth = idx === 0 ? 2 : 3;
        ctx.beginPath(); ctx.arc(cx, cy, r * (0.85 + 0.15 * p3), 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      });
      drawGlowDot(ctx, cx, cy, 14, PAL.orange, alpha * p3);
      ctx.textAlign = 'center';
      ctx.fillStyle = PAL.orange;
      ctx.font = `800 62px ${FONT_SANS}`;
      ctx.fillText(d.right_label || '唯心', cx, 1098);
      ctx.fillStyle = PAL.goldLt;
      ctx.font = `700 30px ${FONT_SANS}`;
      ctx.fillText(d.right_val || '向内锚定心境', cx, 1144);
      ctx.restore();

      // Sweeping arc
      const steps = Math.max(2, Math.floor(44 * p2));
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const u = i / 44;
        const ax = 250 + u * 510;
        const ay = 825 - Math.sin(u * Math.PI) * 215;
        if (i === 0) ctx.moveTo(ax, ay); else ctx.lineTo(ax, ay);
      }
      ctx.strokeStyle = `rgba(${PAL.orangeRgb},0.28)`; ctx.lineWidth = 16; ctx.stroke();
      ctx.strokeStyle = PAL.orange; ctx.lineWidth = 5; ctx.stroke();
      ctx.restore();
    } else if (kind === 'iceberg_geo') {
      const wlY = 770;
      drawDashedLine(ctx, 90, wlY, 90 + 900 * p1, wlY, 'rgba(255,255,255,0.45)', 3);
      ctx.fillStyle = PAL.gray; ctx.font = `400 28px ${FONT_SANS}`; ctx.textAlign = 'left';
      ctx.fillText('表象水面', 100, wlY - 18);

      // Tip
      ctx.save(); ctx.globalAlpha = alpha * p1;
      ctx.beginPath(); ctx.moveTo(540, 545); ctx.lineTo(635, wlY); ctx.lineTo(445, wlY); ctx.closePath();
      ctx.fillStyle = 'rgba(235,240,248,0.18)'; ctx.fill();
      ctx.strokeStyle = 'rgba(235,240,248,0.68)'; ctx.lineWidth = 3; ctx.stroke();
      ctx.restore();

      // Submerged golden polyhedron
      ctx.save(); ctx.globalAlpha = alpha * p2;
      ctx.beginPath();
      ctx.moveTo(445, wlY + 4); ctx.lineTo(635, wlY + 4); ctx.lineTo(795, 965);
      ctx.lineTo(650, 1245); ctx.lineTo(410, 1200); ctx.lineTo(290, 950); ctx.closePath();
      ctx.fillStyle = `rgba(${PAL.orangeRgb},0.16)`; ctx.fill();
      ctx.strokeStyle = PAL.orange; ctx.lineWidth = 4; ctx.stroke();
      ctx.restore();

      // Callouts
      ctx.save(); ctx.globalAlpha = alpha * p3;
      ctx.textAlign = 'left';
      ctx.fillStyle = PAL.white; ctx.font = `800 56px ${FONT_SANS}`;
      ctx.fillText(d.top_pct || '10%', 748, 616);
      ctx.fillStyle = PAL.gray; ctx.font = `400 30px ${FONT_SANS}`;
      ctx.fillText(d.top_label || '与世界打交道', 748, 658);

      ctx.textAlign = 'center';
      ctx.fillStyle = PAL.orange; ctx.font = `900 116px ${FONT_SANS}`;
      ctx.fillText(d.bot_pct || '90%', 540, 955);
      ctx.fillStyle = PAL.white; ctx.font = `800 40px ${FONT_SANS}`;
      ctx.fillText(d.bot_label || '始终与自己的心境打交道', 540, 1030);
      ctx.restore();
    } else if (kind === 'amplifier_wave') {
      const cy = 930;
      ctx.strokeStyle = PAL.faintLine; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(90, cy); ctx.lineTo(990, cy); ctx.stroke();

      // Left calm wave
      ctx.beginPath();
      for (let x = 100; x <= 415; x += 4) {
        const y = cy + Math.sin((x - 100) * 0.055 - lt * 3.2) * 26;
        if (x === 100) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = PAL.gray; ctx.lineWidth = 4; ctx.stroke();

      // Center prism
      ctx.beginPath(); ctx.moveTo(455, 695); ctx.lineTo(495, cy); ctx.lineTo(455, 1165); ctx.lineTo(415, cy); ctx.closePath();
      ctx.fillStyle = `rgba(${PAL.orangeRgb},0.17)`; ctx.fill();
      ctx.strokeStyle = PAL.orange; ctx.lineWidth = 3; ctx.stroke();

      // Right amplified wave
      const endX = 495 + 485 * p2;
      ctx.beginPath();
      for (let x = 495; x <= endX; x += 4) {
        const amp = 42 + ((x - 495) / 485) * 155;
        const y = cy + Math.sin((x - 495) * 0.045 - lt * 4.5) * amp;
        if (x === 495) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(${PAL.orangeRgb},0.28)`; ctx.lineWidth = 16; ctx.stroke();
      ctx.strokeStyle = PAL.orange; ctx.lineWidth = 5; ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = PAL.orange; ctx.font = `900 130px ${FONT_SANS}`;
      ctx.fillText(d.stat || '90%', 575, 620);
      ctx.fillStyle = PAL.white; ctx.font = `800 38px ${FONT_SANS}`;
      ctx.fillText('内耗来自焦虑放大', 575, 678);
    } else if (kind === 'editorial_quote') {
      ctx.fillStyle = `rgba(${PAL.orangeRgb},0.35)`;
      ctx.font = `700 190px ${FONT_SERIF}`;
      ctx.textAlign = 'left';
      ctx.fillText('“', 120, 670);
      ctx.fillStyle = PAL.orange;
      ctx.fillRect(156, 680, 8, 430 * p1);
      const lines = d.lines || ['人其实是活在', '自己的心境里', '而不是活在环境里。'];
      ctx.fillStyle = PAL.white; ctx.font = `800 64px ${FONT_SANS}`;
      ctx.fillText(lines[0] || '', 206, 745);
      ctx.fillStyle = PAL.orange; ctx.font = `900 78px ${FONT_SANS}`;
      ctx.fillText(lines[1] || '', 206, 845);
      ctx.fillStyle = PAL.offwhite; ctx.font = `700 44px ${FONT_SANS}`;
      ctx.fillText(lines[2] || '', 206, 940);
    } else if (kind === 'cycle_mirror') {
      ctx.strokeStyle = PAL.dimLine; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(120, 910); ctx.lineTo(960, 910); ctx.stroke();
      const maxI = Math.max(2, Math.floor(99 * p2));
      ctx.beginPath();
      for (let i = 0; i <= maxI; i++) {
        const u = i / 99;
        const x = 120 + u * 840;
        const y = 910 - Math.sin(u * Math.PI * 1.48) * 240;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = `rgba(${PAL.orangeRgb},0.26)`; ctx.lineWidth = 16; ctx.stroke();
      ctx.strokeStyle = PAL.orange; ctx.lineWidth = 5; ctx.stroke();
    } else if (kind === 'scissors_diverge') {
      const ox = 140, oy = 920;
      drawDashedLine(ctx, ox, 550, ox, 1220, PAL.dimLine, 2);
      const maxI = Math.max(2, Math.floor(69 * p2));
      const up = [], dn = [];
      for (let i = 0; i <= maxI; i++) {
        const u = i / 69;
        const x = ox + u * 800;
        up.push([x, oy + 40 * Math.sin(u * Math.PI * 0.7) - Math.pow(u, 1.65) * 300]);
        dn.push([x, oy + Math.pow(u, 1.35) * 255]);
      }
      ctx.beginPath();
      up.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      for (let i = dn.length - 1; i >= 0; i--) ctx.lineTo(dn[i][0], dn[i][1]);
      ctx.closePath();
      ctx.fillStyle = `rgba(${PAL.orangeRgb},0.14)`; ctx.fill();

      ctx.beginPath(); up.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.strokeStyle = PAL.orange; ctx.lineWidth = 6; ctx.stroke();
      ctx.save(); ctx.setLineDash([12, 10]);
      ctx.beginPath(); dn.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.strokeStyle = PAL.gray; ctx.lineWidth = 4; ctx.stroke();
      ctx.restore();

      ctx.fillStyle = PAL.white; ctx.font = `800 40px ${FONT_SANS}`; ctx.textAlign = 'left';
      ctx.fillText(d.gap_note || '心境剪刀差', 640, 915);
    } else if (kind === 'optical_filter') {
      const fx = 440;
      for (let i = 0; i < 42; i++) {
        const rx = 115 + rnd(42 + i * 2) * 245;
        const ry = 670 + rnd(42 + i * 2 + 1) * 440;
        ctx.fillStyle = 'rgba(165,173,184,0.45)';
        ctx.beginPath(); ctx.arc(rx, ry, 4 + rnd(i) * 5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = `rgba(${PAL.orangeRgb},0.3)`; ctx.lineWidth = 18;
      ctx.beginPath(); ctx.moveTo(fx, 560); ctx.lineTo(fx, 560 + 650 * p1); ctx.stroke();
      ctx.strokeStyle = PAL.orange; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(fx, 560); ctx.lineTo(fx, 560 + 650 * p1); ctx.stroke();

      const outputs = d.outputs || ['× 果断砍掉失血业务', '● 坚决留住高回款客户', '↗ 精准接盘洗牌筹码'];
      const ys = [690, 890, 1090];
      const cols = [PAL.gray, PAL.white, PAL.orange];
      outputs.slice(0, 3).forEach((txt, i) => {
        ctx.save(); ctx.globalAlpha = alpha * eo((lt - 0.2 - i * 0.14) / 0.35);
        ctx.strokeStyle = cols[i]; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(fx, 890); ctx.lineTo(545, ys[i]); ctx.lineTo(585, ys[i]); ctx.stroke();
        ctx.fillStyle = cols[i]; ctx.font = `800 40px ${FONT_SANS}`; ctx.textAlign = 'left';
        ctx.fillText(txt, 610, ys[i] + 12);
        ctx.restore();
      });
    } else if (kind === 'ascending_orbit') {
      const pts = [[215, 1150], [430, 965], [645, 780], [860, 595]];
      const steps = d.steps || [['01 心境变了', '从焦虑切回定力'], ['02 意义变了', '危机变为洗牌窗口'], ['03 动作变了', '砍冗余 · 保现金'], ['04 结局转变', '企业穿越周期']];
      ctx.beginPath();
      pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
      ctx.strokeStyle = `rgba(${PAL.orangeRgb},0.28)`; ctx.lineWidth = 18; ctx.stroke();
      ctx.strokeStyle = PAL.orange; ctx.lineWidth = 5; ctx.stroke();

      pts.forEach(([nx, ny], i) => {
        const aN = alpha * eo((lt - i * 0.15) / 0.35);
        const isLast = i === 3;
        drawGlowDot(ctx, nx, ny, isLast ? 20 : 13, isLast ? PAL.orange : PAL.goldLt, aN);
        ctx.save(); ctx.globalAlpha = aN;
        const [h1, h2] = steps[i] || ['', ''];
        ctx.font = `800 ${isLast ? 48 : 44}px ${FONT_SANS}`;
        ctx.fillStyle = isLast ? PAL.orange : PAL.white;
        ctx.textAlign = i < 2 ? 'left' : 'right';
        ctx.fillText(h1, i < 2 ? nx + 44 : nx - 50, ny);
        ctx.font = `400 28px ${FONT_SANS}`;
        ctx.fillStyle = isLast ? PAL.goldLt : PAL.gray;
        ctx.fillText(h2, i < 2 ? nx + 44 : nx - 50, ny + 40);
        ctx.restore();
      });
    } else if (kind === 'control_circles') {
      const cx = 540, cy = 865;
      ctx.save(); ctx.setLineDash([16, 12]);
      ctx.strokeStyle = 'rgba(255,255,255,0.42)'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy, 340 * p1, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();

      ctx.fillStyle = `rgba(${PAL.orangeRgb},0.14)`;
      ctx.strokeStyle = PAL.orange; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.arc(cx, cy, 210 * p2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      ctx.textAlign = 'center';
      ctx.fillStyle = PAL.gray; ctx.font = `400 32px ${FONT_SANS}`;
      ctx.fillText(d.outer || '不可控 · 外部周期与寒冬', cx, 578);
      ctx.fillStyle = PAL.orange; ctx.font = `900 62px ${FONT_SANS}`;
      ctx.fillText(d.inner || '心境与定力', cx, cy + 16);
      ctx.fillStyle = PAL.offwhite; ctx.font = `700 34px ${FONT_SANS}`;
      ctx.fillText(d.question || '经营最难时，你靠什么让自己定下来？', cx, 1280);
    }

    ctx.restore();
  }

  global.LAOYANG_METAPHOR_V1 = {
    PAL,
    renderMetaphor,
    drawParticleTransition,
  };
})(typeof window !== 'undefined' ? window : globalThis);
