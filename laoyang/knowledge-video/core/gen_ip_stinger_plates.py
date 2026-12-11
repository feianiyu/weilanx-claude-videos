#!/usr/bin/env python3
"""老杨魔方 · 电影级暗室光门无缝底图物理渲染器（core/gen_ip_stinger_plates.py）
零外部依赖（仅 numpy + ffmpeg），确定性生成 100% 像素锁定、零门缝的 9:16 电影级暗室底图：
  - core/assets/ip_stinger/door_slit.jpg（初开微光：仅单侧开门处漏出细长银蓝雾光）
  - core/assets/ip_stinger/door_open.jpg（完全敞开：银蓝月光雾气斜洒地面 + 悬浮微尘）
"""
import os
import subprocess
import numpy as np

W, H = 1080, 1920
CORE = os.path.dirname(os.path.abspath(__file__))
OUT_DIR = os.path.join(CORE, "assets", "ip_stinger")


def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0 + 1e-9), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def value_noise_2d(h, w, grid_h, grid_w, rng):
    """平滑双三次/余弦插值 2D 噪声，用于体积雾气与地面微纹理"""
    g = rng.random((grid_h + 1, grid_w + 1), dtype=np.float32)
    ys = np.linspace(0, grid_h, h, endpoint=False, dtype=np.float32)
    xs = np.linspace(0, grid_w, w, endpoint=False, dtype=np.float32)
    yi = np.floor(ys).astype(np.int32)
    xi = np.floor(xs).astype(np.int32)
    yf = ys - yi
    xf = xs - xi
    # quintic fade
    wy = yf * yf * yf * (yf * (yf * 6.0 - 15.0) + 10.0)
    wx = xf * xf * xf * (xf * (xf * 6.0 - 15.0) + 10.0)
    g00 = g[yi[:, None], xi[None, :]]
    g10 = g[yi[:, None], xi[None, :] + 1]
    g01 = g[yi[:, None] + 1, xi[None, :]]
    g11 = g[yi[:, None] + 1, xi[None, :] + 1]
    top = g00 * (1.0 - wx[None, :]) + g10 * wx[None, :]
    bot = g01 * (1.0 - wx[None, :]) + g11 * wx[None, :]
    return top * (1.0 - wy[:, None]) + bot * wy[:, None]


def fbm(h, w, seed=42):
    rng = np.random.default_rng(seed)
    acc = np.zeros((h, w), dtype=np.float32)
    amp = 0.55
    for gh, gw in ((6, 4), (12, 7), (24, 14), (48, 28)):
        acc += value_noise_2d(h, w, gh, gw, rng) * amp
        amp *= 0.5
    acc = (acc - acc.min()) / (acc.max() - acc.min() + 1e-6)
    return acc


def box_blur_sep(img, radius):
    """快速可分离均值模糊（3 遍逼近电影级高斯光学辉晕）"""
    if radius <= 1:
        return img
    k = int(radius)
    out = img.copy()
    for _ in range(3):
        # 水平
        pad_x = np.pad(out, ((0, 0), (k, k)), mode="edge")
        cs = np.cumsum(pad_x, axis=1, dtype=np.float64)
        out = ((cs[:, 2 * k:] - cs[:, :-2 * k]) / (2 * k)).astype(np.float32)
        # 垂直
        pad_y = np.pad(out, ((k, k), (0, 0)), mode="edge")
        cs = np.cumsum(pad_y, axis=0, dtype=np.float64)
        out = ((cs[2 * k:, :] - cs[:-2 * k, :]) / (2 * k)).astype(np.float32)
    return out


def render_plate(open_frac, mist_field, floor_tex, dust_specs):
    """
    open_frac: 0.11 (初开微光) 或 1.0 (完全敞开)
    门洞锚定在画面中右（与 v3.0 透明冷蓝方框 boxX=186, boxY=608, boxW=626, boxH=632 咬合）：
      - 左侧开门边固定在 x_left = 618
      - 右侧随 open_frac 展开：x_right = 618 + 168 * open_frac（完全敞开时 x_right = 786）
      - 上下门沿固定：y_top = 678, y_bot = 1196（略带轻微透视倾斜）
    """
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

    x_left = 684.0
    door_w = 98.0 * float(open_frac)  # 半开门意境比例（峰值宽 98px，克制留白、深邃空灵）
    x_right = x_left + door_w
    y_top_l = 808.0
    y_top_r = 802.0  # 轻微透视高差，门洞锚定在冷蓝方框右下方，为框内左上标题留出纯净暗区
    y_bot_l = 1216.0
    y_bot_r = 1222.0

    # 按 x 插值门顶与门底 y
    u_door = np.clip((xx - x_left) / max(1.0, door_w), 0.0, 1.0)
    y_top = y_top_l + (y_top_r - y_top_l) * u_door
    y_bot = y_bot_l + (y_bot_r - y_bot_l) * u_door

    # 1. 纯黑无缝底色 (#010204)
    r = np.full((H, W), 0.004, dtype=np.float32)
    g = np.full((H, W), 0.008, dtype=np.float32)
    b = np.full((H, W), 0.016, dtype=np.float32)

    # 2. 门内实光区（柔和羽化边缘，绝无锐利矢量锯齿，且内部叠加流动冷银雾气）
    edge_soft = 5.5 if open_frac > 0.5 else 3.2
    in_x = smoothstep(x_left - edge_soft, x_left + edge_soft, xx) * (
        1.0 - smoothstep(x_right - edge_soft, x_right + edge_soft, xx)
    )
    in_y = smoothstep(y_top - edge_soft, y_top + edge_soft, yy) * (
        1.0 - smoothstep(y_bot - 6.0, y_bot + 6.0, yy)
    )
    door_mask = in_x * in_y

    # 门内雾光亮度分布：左侧开门边最亮、向右侧门扇内侧自然渐暗，呈现真实半开门深邃层次
    v_norm = np.clip((yy - y_top) / (y_bot - y_top + 1e-6), 0.0, 1.0)
    h_fade = 1.0 - 0.34 * (u_door ** 1.35)
    portal_grad = (0.64 + 0.36 * (1.0 - v_norm * 0.50) + 0.24 * mist_field) * h_fade
    portal_core = door_mask * portal_grad * (0.90 if open_frac > 0.5 else 0.86)

    # 3. 门芯多尺度光学辉晕（Halation & Bloom：近雾 + 远雾）
    bloom_near = box_blur_sep(portal_core, 18)
    bloom_mid = box_blur_sep(portal_core, 58)
    bloom_far = box_blur_sep(portal_core, 130)

    # 4. 向左斜洒的体积光束（Volumetric God-Ray Cone）
    # 光束从门左侧开口 (x_left, y_top_l..y_bot_l) 向左下方扩散
    dx_left = np.maximum(0.0, x_left - xx)
    # 光束上下边界随距离向左缓慢张开并略向下斜
    cone_top = y_top_l + dx_left * 0.42
    cone_bot = y_bot_l + dx_left * 0.14
    in_cone_y = smoothstep(cone_top - 95.0, cone_top + 65.0, yy) * (
        1.0 - smoothstep(cone_bot - 45.0, cone_bot + 75.0, yy)
    )
    in_cone_x = smoothstep(x_left + 12.0, x_left - 8.0, xx)
    # 距离衰减（初开时衰减更快，敞开时洒得更深远）
    decay_len = 360.0 if open_frac > 0.5 else 210.0
    dist_atten = np.exp(-dx_left / decay_len)
    # 条纹状丁达尔光束 + 多尺度雾气起伏
    angle = (yy - (y_top_l + y_bot_l) * 0.5) / (dx_left + 140.0)
    rays = 0.78 + 0.22 * np.sin(angle * 19.0 + 0.8) * np.cos(angle * 7.0 - 0.3)
    mist_mod = 0.52 + 0.78 * mist_field
    vol_beam = in_cone_x * in_cone_y * dist_atten * rays * mist_mod * (0.42 if open_frac > 0.5 else 0.24)
    vol_beam = box_blur_sep(vol_beam, 10)

    # 5. 地面冷银透视漫反射光斑（仅在门槛 y >= y_bot 之下斜向左前铺开）
    dy_floor = np.maximum(0.0, yy - y_bot_l)
    # 地面透视光带左右边界：左边界向左前斜切，右边界也向左微斜
    fl_left = x_left - dy_floor * 2.55 - 20.0
    fl_right = x_right - dy_floor * 0.55 + 14.0
    fl_x = smoothstep(fl_left - 110.0, fl_left + 70.0, xx) * (
        1.0 - smoothstep(fl_right - 45.0, fl_right + 65.0, xx)
    )
    fl_y = smoothstep(y_bot_l - 14.0, y_bot_l + 18.0, yy) * np.exp(-dy_floor / (195.0 if open_frac > 0.5 else 135.0))
    # 地面微粗糙度（细腻水泥/暗石质感，绝不生硬）
    rough = 0.82 + 0.32 * floor_tex
    floor_glow = fl_x * fl_y * rough * (0.46 if open_frac > 0.5 else 0.23)
    # 门槛近处柔和反光加强
    thresh_glow = (
        smoothstep(x_left - 35.0, x_left + 10.0, xx)
        * (1.0 - smoothstep(x_right - 10.0, x_right + 35.0, xx))
        * np.exp(-((yy - y_bot_l) / 36.0) ** 2)
        * (0.38 if open_frac > 0.5 else 0.22)
    )
    floor_total = box_blur_sep(floor_glow, 6) + thresh_glow

    # 6. 合成冷银蓝电影级光色（高光偏银白 #E4EFF8，中调冷雾蓝 #7EA8C8，暗部深邃青黑 #1B344A）
    # 门内高光
    r += portal_core * 0.78 + bloom_near * 0.24 + bloom_mid * 0.14 + bloom_far * 0.08
    g += portal_core * 0.86 + bloom_near * 0.32 + bloom_mid * 0.22 + bloom_far * 0.14
    b += portal_core * 0.94 + bloom_near * 0.42 + bloom_mid * 0.32 + bloom_far * 0.22

    # 体积光束（清冷银蓝雾气）
    r += vol_beam * 0.40
    g += vol_beam * 0.62
    b += vol_beam * 0.82

    # 地面反射光斑
    r += floor_total * 0.42
    g += floor_total * 0.60
    b += floor_total * 0.76

    # 7. 悬浮发光微尘（严格局限在光门左侧的斜射雾气光锥内）
    dust_gain = 1.0 if open_frac > 0.5 else 0.52
    for px, py, rad, inten in dust_specs:
        x0 = max(0, int(px - rad * 3.5))
        x1 = min(W, int(px + rad * 3.5) + 1)
        y0 = max(0, int(py - rad * 3.5))
        y1 = min(H, int(py + rad * 3.5) + 1)
        if x1 <= x0 or y1 <= y0:
            continue
        sub_y = yy[y0:y1, x0:x1] - py
        sub_x = xx[y0:y1, x0:x1] - px
        d2 = sub_x * sub_x + sub_y * sub_y
        # 亮核 + 柔焦散景圈
        spot = np.exp(-d2 / (2.0 * rad * rad)) * inten * dust_gain
        r[y0:y1, x0:x1] += spot * 0.82
        g[y0:y1, x0:x1] += spot * 0.93
        b[y0:y1, x0:x1] += spot * 1.00

    # 8. 顶部与底部纯黑暗角护字（确保上下 1/3 彻底融入 #010204 深渊）
    vig_top = smoothstep(220.0, 620.0, yy)
    vig_bot = 1.0 - smoothstep(1340.0, 1740.0, yy)
    vig = vig_top * vig_bot
    r = 0.004 + (r - 0.004) * vig
    g = 0.008 + (g - 0.008) * vig
    b = 0.016 + (b - 0.016) * vig

    # 9. ACES 近似电影色调映射（防止门芯死白，保留柔雾高光滚落）
    rgb = np.stack([r, g, b], axis=-1)
    rgb = (rgb * (2.51 * rgb + 0.03)) / (rgb * (2.43 * rgb + 0.59) + 0.14)

    # 10. 细腻 35mm 电影胶片颗粒（消除暗部 8-bit 色彩断层 / banding）
    grain_rng = np.random.default_rng(777 if open_frac > 0.5 else 778)
    grain = grain_rng.normal(0.0, 0.0065, size=(H, W, 1)).astype(np.float32)
    rgb = np.clip(rgb + grain, 0.0, 1.0)

    # Gamma 校正并转 8-bit RGB
    rgb = np.power(rgb, 1.0 / 1.08)
    return (np.clip(rgb, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8)


def save_jpeg(rgb, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    p = subprocess.run(
        [
            "ffmpeg", "-y", "-v", "error",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-i", "-",
            "-q:v", "2", path,
        ],
        input=rgb.tobytes(),
        check=True,
    )
    return p.returncode == 0


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    mist_field = fbm(H, W, seed=2026)
    floor_tex = fbm(H, W, seed=9091)

    # 生成 160 颗像素锁定的悬浮微尘（集中在半开门左侧 250..668, 820..1205 的雾气光锥里）
    rng = np.random.default_rng(31415)
    dust_specs = []
    for _ in range(160):
        t = rng.random() ** 0.72  # 越靠近光门微尘越密
        px = 668.0 - t * 410.0
        # 落在斜射光锥上下边界内
        y_lo = 820.0 + (684.0 - px) * 0.32
        y_hi = 1198.0 + (684.0 - px) * 0.05
        py = y_lo + rng.random() * max(20.0, y_hi - y_lo)
        rad = float(rng.choice([0.75, 1.05, 1.4, 2.0], p=[0.45, 0.32, 0.17, 0.06]))
        inten = float((0.22 + 0.58 * (1.0 - t * 0.7)) * (0.5 + 0.5 * rng.random()))
        dust_specs.append((float(px), float(py), rad, inten))

    for name, frac in (("door_slit.jpg", 0.11), ("door_open.jpg", 1.0)):
        out_path = os.path.join(OUT_DIR, name)
        rgb = render_plate(frac, mist_field, floor_tex, dust_specs)
        save_jpeg(rgb, out_path)
        print(f"已生成 {out_path} ({W}x{H}, open={frac})")


if __name__ == "__main__":
    main()
