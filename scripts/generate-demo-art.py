#!/usr/bin/env python3
"""从零生成演示请帖的五张抽象插画（不读取、不派生任何真实照片）。

用法（在仓库根目录）：
    python scripts/generate-demo-art.py
    python scripts/generate-demo-art.py --out cloudfunctions/wedding/seed

生成结果：
    cloudfunctions/wedding/seed/{cover,glance,together,hands,spring}.jpg

说明：
- 仅依赖 Pillow；不联网，不读取任何输入照片，所有图形由几何绘制与噪声纹理合成。
- 固定随机种子，重复运行得到相同画面。
- 画面底部标注「示例插画 · 非真实照片」，避免被误认为真实婚礼照片或线上截图。
- 可选使用系统自带的中文宋体渲染标注；找不到中文字体时退回英文标注。
"""

from __future__ import annotations

import argparse
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = ROOT / "cloudfunctions" / "wedding" / "seed"

# 五张图沿用原请帖槽位的尺寸与比例，便于直接替换。
SIZES = {
    "cover": (1320, 1980),    # 竖图 2:3，封面
    "glance": (1320, 880),    # 横图 3:2，拱窗与分享
    "together": (1120, 1721), # 竖图，并肩
    "hands": (1120, 1680),    # 竖图 2:3，牵手
    "spring": (1120, 1680),   # 竖图 2:3，落款
}

CAPTION_ZH = "示例插画 · 非真实照片"
CAPTION_EN = "DEMO ILLUSTRATION - NOT A PHOTO"

WINE_DEEP = (43, 7, 14)
WINE = (92, 21, 28)
WINE_LIGHT = (126, 33, 38)
PAPER = (244, 235, 218)
PAPER_LIGHT = (250, 244, 232)
INK = (58, 40, 36)
INK_SOFT = (92, 73, 64)
GOLD = (214, 174, 108)
GOLD_LIGHT = (243, 218, 166)
GOLD_DEEP = (166, 121, 63)
CINNABAR = (176, 44, 48)
CINNABAR_LIGHT = (214, 84, 74)
BLUSH = (238, 183, 164)


# ---------------------------------------------------------------------------
# 基础工具
# ---------------------------------------------------------------------------

def mix(a, b, t):
    t = max(0.0, min(1.0, t))
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def vertical_gradient(size, stops):
    """按 (位置, 颜色) 列表生成垂直渐变。"""
    w, h = size
    strip = Image.new("RGB", (1, h))
    px = strip.load()
    stops = sorted(stops)
    for y in range(h):
        t = y / max(1, h - 1)
        left, right = stops[0], stops[-1]
        for i in range(len(stops) - 1):
            if stops[i][0] <= t <= stops[i + 1][0]:
                left, right = stops[i], stops[i + 1]
                break
        span = max(1e-6, right[0] - left[0])
        px[0, y] = mix(left[1], right[1], (t - left[0]) / span)
    return strip.resize((w, h), Image.Resampling.BICUBIC)


def radial_mask(size, cx, cy, rx, ry=None, soft=1.0, power=1.0, steps=220):
    """生成柔和径向遮罩 L 图；在低分辨率计算后放大，边缘自然平滑。"""
    w, h = size
    ry = rx if ry is None else ry
    sw = 180
    sh = max(8, int(round(sw * h / w)))
    mask = Image.new("L", (sw, sh), 0)
    px = mask.load()
    for y in range(sh):
        fy = (y + 0.5) / sh * h
        for x in range(sw):
            fx = (x + 0.5) / sw * w
            d = math.sqrt(((fx - cx) / rx) ** 2 + ((fy - cy) / ry) ** 2)
            if d >= 1:
                continue
            value = ((1 - d) / max(1e-6, soft)) ** power
            px[x, y] = int(round(255 * max(0.0, min(1.0, value))))
    return mask.resize((w, h), Image.Resampling.BICUBIC)


def paint_mask(base, color, mask):
    return Image.composite(Image.new("RGB", base.size, color), base, mask)


def soft_glow(base, cx, cy, rx, ry, color, strength, power=2.0, soft=1.0):
    mask = radial_mask(base.size, cx, cy, rx, ry, soft=soft, power=power)
    if strength < 255:
        mask = mask.point(lambda v: int(v * strength / 255))
    return paint_mask(base, color, mask)


def alpha_over(base, layer):
    return Image.alpha_composite(base.convert("RGBA"), layer).convert("RGB")


def _gauss_noise(size, seed, mean=128.0, sigma=48.0):
    """确定性高斯噪声 L 图（不依赖 Pillow 内部随机数状态，--only 与整批生成一致）。"""
    w, h = size
    rnd = random.Random(seed)
    data = bytes(max(0, min(255, int(round(rnd.gauss(mean, sigma))))) for _ in range(w * h))
    return Image.frombytes("L", (w, h), data)


def grain(img, seed=1, alpha=0.04):
    """细颗粒：用固定种子生成均匀噪声，再与底图做轻微混合。"""
    w, h = img.size
    noise = Image.frombytes("L", (w, h), random.Random(seed).randbytes(w * h))
    gray = Image.merge("RGB", (noise, noise, noise))
    return Image.blend(img, gray, alpha)


def mottle(img, strength=0.07, scale=20, seed=1):
    w, h = img.size
    small = _gauss_noise((max(2, w // scale), max(2, h // scale)), seed)
    small = small.resize((w, h), Image.Resampling.BICUBIC)
    # 用偏暖色阶把亮度噪声转成斑驳的纸张肌理。
    tint = Image.merge("RGB", (
        small.point(lambda v: min(255, int(v * 1.04 + 4))),
        small.point(lambda v: int(v * 0.96)),
        small.point(lambda v: int(v * 0.84 + 4)),
    ))
    return Image.blend(img, tint, strength)


def vignette(img, color=(55, 32, 24), strength=110, radius=1.05, power=1.8):
    w, h = img.size
    sw, sh = 140, max(8, int(round(140 * h / w)))
    mask = Image.new("L", (sw, sh), 0)
    px = mask.load()
    for y in range(sh):
        fy = (y + 0.5) / sh * 2 - 1
        for x in range(sw):
            fx = (x + 0.5) / sw * 2 - 1
            d = math.sqrt(fx * fx + fy * fy) / radius
            if d <= 0.62:
                continue
            px[x, y] = int(round(min(1.0, (d - 0.62) / 0.55) ** power * strength))
    mask = mask.resize((w, h), Image.Resampling.BICUBIC)
    return paint_mask(img, color, mask)


def paper_base(size, seed=1, warm=True):
    top = (248, 241, 228) if warm else (240, 234, 224)
    bottom = (236, 222, 199) if warm else (226, 218, 205)
    img = vertical_gradient(size, [(0, top), (1, bottom)])
    img = mottle(img, strength=0.06, scale=22, seed=seed)
    img = grain(img, seed=seed + 1, alpha=0.035)
    w, h = size
    # 中心偏上的暖光，让画面像被灯照过的纸。
    img = soft_glow(img, w * 0.5, h * 0.36, w * 0.72, h * 0.62, (255, 248, 230), 90, power=1.8)
    img = vignette(img, color=(92, 58, 36), strength=78, radius=1.1, power=1.9)
    return img


def dark_cover_base(size, seed=1):
    img = vertical_gradient(size, [
        (0.0, (35, 7, 12)),
        (0.22, (62, 13, 20)),
        (0.48, (104, 24, 30)),
        (0.66, (120, 30, 34)),
        (0.82, (63, 14, 20)),
        (1.0, (26, 5, 10)),
    ])
    img = mottle(img, strength=0.085, scale=26, seed=seed)
    img = grain(img, seed=seed + 1, alpha=0.045)
    w, h = size
    img = soft_glow(img, w * 0.5, h * 0.42, w * 0.62, h * 0.45, (234, 175, 104), 62, power=2.1)
    img = vignette(img, color=(12, 2, 5), strength=128, radius=1.12, power=1.6)
    return img


# ---------------------------------------------------------------------------
# 图形元素
# ---------------------------------------------------------------------------

def mountains(base, base_y, peaks, color, alpha, blur=0.0, seed=1, ridge=None, jag=1.0):
    """平滑山脊剪影；peaks 为 (中心x, 高度, 宽度) 列表。"""
    w, h = base.size
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    pts = []
    for x in range(-8, w + 9, 5):
        y = base_y
        for cx, amp, wid in peaks:
            dx = abs(x - cx) / wid
            bump = 0.58 * math.exp(-dx * 1.55) + 0.42 * math.exp(-(dx * 1.15) ** 2)
            y -= amp * bump
        y += jag * (7 * math.sin(x / 83.0 + seed * 1.7) + 3.4 * math.sin(x / 31.0 + seed))
        pts.append((x, y))
    draw.polygon(pts + [(w + 8, h + 8), (-8, h + 8)], fill=tuple(color) + (int(alpha * 255),))
    if blur > 0:
        layer = layer.filter(ImageFilter.GaussianBlur(blur))
    out = alpha_over(base, layer)
    if ridge:
        line = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        ImageDraw.Draw(line).line(pts, fill=ridge, width=2, joint="curve")
        line = line.filter(ImageFilter.GaussianBlur(0.7))
        out = alpha_over(out, line)
    return out


def mist(base, cx, cy, rx, ry, color=(248, 232, 204), strength=70, blur=28):
    layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    ImageDraw.Draw(layer).ellipse(
        [cx - rx, cy - ry, cx + rx, cy + ry], fill=tuple(color) + (strength,)
    )
    layer = layer.filter(ImageFilter.GaussianBlur(blur))
    return alpha_over(base, layer)


def disc(base, cx, cy, r, color, halo_color, halo_strength=50, halo_scale=2.0, shade=None):
    w, h = base.size
    out = soft_glow(base, cx, cy, r * halo_scale, r * halo_scale, halo_color, halo_strength, power=2.2)
    mask = radial_mask((w, h), cx, cy, r, r, soft=0.045, power=0.55)
    out = paint_mask(out, color, mask)
    if shade:
        smask = radial_mask((w, h), cx + r * 0.24, cy + r * 0.24, r * 0.95, r * 0.95, soft=0.9, power=1.5)
        smask = smask.point(lambda v: int(v * 0.5))
        out = paint_mask(out, shade, smask)
    # 细金边，像工笔里的勾线。
    edge = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(edge).ellipse([cx - r, cy - r, cx + r, cy + r], outline=(246, 222, 172, 95), width=2)
    return alpha_over(out, edge.filter(ImageFilter.GaussianBlur(0.6)))


def cubic(p0, p1, p2, p3, n=48):
    pts = []
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0]
        y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]
        pts.append((x, y))
    return pts


def stroke_path(layer, pts, width_start, width_end, color, taper=True):
    """沿路径逐点画圆，得到自然收尖的枝条/丝线。"""
    draw = ImageDraw.Draw(layer)
    total = max(1, len(pts) - 1)
    for i, (x, y) in enumerate(pts):
        t = i / total
        width = width_start + (width_end - width_start) * t
        if taper and (t < 0.08 or t > 0.9):
            width *= 0.55 + 0.45 * math.sin(math.pi * min(1.0, t / 0.08 if t < 0.08 else (1 - t) / 0.1) * 0.5)
        r = max(0.7, width / 2)
        draw.ellipse([x - r, y - r, x + r, y + r], fill=color)


def polyline(layer, pts, width, color):
    """用连续折线画不透明的丝线，避免逐点叠圆产生珠串感。"""
    ImageDraw.Draw(layer).line([(int(round(x)), int(round(y))) for x, y in pts],
                               fill=color, width=int(round(width)), joint="curve")


def branch_paths(start, bends, seed=1):
    """把起始点和若干相对控制点串成一条流动的枝条。"""
    rnd = random.Random(seed)
    pts = []
    p0 = start
    for b in bends:
        p1 = (p0[0] + b[0] * 0.36 + rnd.uniform(-22, 22), p0[1] + b[1] * 0.34 + rnd.uniform(-24, 24))
        p2 = (p0[0] + b[0] * 0.7 + rnd.uniform(-26, 26), p0[1] + b[1] * 0.72 + rnd.uniform(-26, 26))
        p3 = (p0[0] + b[0], p0[1] + b[1])
        pts += cubic(p0, p1, p2, p3, 46)
        p0 = p3
    return pts


def plum_blossom(layer, cx, cy, r, petal, center=(232, 190, 110, 245), rot=0.0, petals=5, alpha=242):
    draw = ImageDraw.Draw(layer)
    for k in range(petals):
        a = rot + 2 * math.pi * k / petals
        px = cx + math.cos(a) * r * 0.58
        py = cy + math.sin(a) * r * 0.58
        pr = r * 0.5
        draw.ellipse([px - pr, py - pr * 0.94, px + pr, py + pr * 0.94],
                     fill=tuple(petal) + (alpha,))
    # 花心与外圈金蕊
    core = r * 0.26
    draw.ellipse([cx - core, cy - core, cx + core, cy + core], fill=center)
    for k in range(7):
        a = rot * 1.3 + 2 * math.pi * k / 7
        sx = cx + math.cos(a) * r * 0.27
        sy = cy + math.sin(a) * r * 0.27
        draw.ellipse([sx - 2.0, sy - 2.0, sx + 2.0, sy + 2.0], fill=(250, 226, 168, 245))


def blossom_spray(layer, path, seed=1, count=7, scale=1.0, palette=None, start=0.12, end=0.96, buds=5):
    """在枝条路径上安排花朵、花苞和短枝。"""
    palette = palette or [
        (186, 45, 53), (205, 68, 66), (226, 112, 96), (240, 168, 148), (170, 34, 46),
    ]
    rnd = random.Random(seed)
    draw = ImageDraw.Draw(layer)
    total = len(path) - 1
    spots = []
    for i in range(count):
        t = start + (end - start) * (i + rnd.uniform(-0.24, 0.24)) / max(1, count - 1)
        idx = int(max(0, min(total, round(t * total))))
        bx, by = path[idx]
        ang = rnd.uniform(0, 2 * math.pi)
        reach = rnd.uniform(26, 86) * scale
        fx = bx + math.cos(ang) * reach
        fy = by + math.sin(ang) * reach - 6
        stroke_path(layer, [(bx, by), ((bx + fx) / 2 + rnd.uniform(-8, 8), (by + fy) / 2 + rnd.uniform(-8, 8)), (fx, fy)],
                    7 * scale, 2.6 * scale, (66, 36, 31, 240), taper=True)
        spots.append((fx, fy))
    for fx, fy in spots:
        r = rnd.uniform(23, 40) * scale
        petal = rnd.choice(palette)
        plum_blossom(layer, fx, fy, r, petal, rot=rnd.uniform(0, 1.2))
    for i in range(buds):
        t = rnd.uniform(start, end)
        idx = int(max(0, min(total, round(t * total))))
        bx, by = path[idx]
        ang = rnd.uniform(0, 2 * math.pi)
        reach = rnd.uniform(20, 62) * scale
        fx, fy = bx + math.cos(ang) * reach, by + math.sin(ang) * reach
        stroke_path(layer, [(bx, by), (fx, fy)], 4.2 * scale, 2.2 * scale, (70, 37, 32, 235), taper=True)
        r = rnd.uniform(6, 11) * scale
        draw.ellipse([fx - r, fy - r, fx + r, fy + r], fill=tuple(rnd.choice([(160, 30, 42), (200, 72, 66), (226, 125, 108)])) + (245,))


def falling_petals(layer, seed, area, count=18, scale=1.0, colors=None):
    colors = colors or [(206, 78, 68), (232, 140, 112), (246, 186, 155), (176, 42, 48)]
    rnd = random.Random(seed)
    draw = ImageDraw.Draw(layer)
    x0, y0, x1, y1 = area
    for _ in range(count):
        x = rnd.uniform(x0, x1)
        y = rnd.uniform(y0, y1)
        rx = rnd.uniform(5, 13) * scale
        ry = rx * rnd.uniform(0.45, 0.8)
        c = rnd.choice(colors)
        draw.ellipse([x - rx, y - ry, x + rx, y + ry], fill=tuple(c) + (rnd.randint(150, 220),))


def gold_speckles(layer, seed, area, count=70, color=(244, 214, 150), max_alpha=190):
    rnd = random.Random(seed)
    draw = ImageDraw.Draw(layer)
    x0, y0, x1, y1 = area
    for _ in range(count):
        x, y = rnd.uniform(x0, x1), rnd.uniform(y0, y1)
        r = rnd.choice([1.0, 1.4, 1.8, 2.4, 3.0])
        draw.ellipse([x - r, y - r, x + r, y + r], fill=tuple(color) + (rnd.randint(60, max_alpha),))


def gold_frame(base, inset=34, width=3, color=(190, 148, 86), alpha=120, radius=20):
    w, h = base.size
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    draw.rounded_rectangle([inset, inset, w - inset, h - inset], radius=radius,
                           outline=tuple(color) + (alpha,), width=width)
    draw.rounded_rectangle([inset + 9, inset + 9, w - inset - 9, h - inset - 9], radius=max(1, radius - 7),
                           outline=tuple(color) + (int(alpha * 0.55),), width=1)
    return alpha_over(base, layer)


# ---------------------------------------------------------------------------
# 标注
# ---------------------------------------------------------------------------

def find_font():
    candidates = [
        r"C:\Windows\Fonts\STSONG.TTF",
        r"C:\Windows\Fonts\simsun.ttc",
        r"C:\Windows\Fonts\NotoSerifSC-VF.ttf",
        "/System/Library/Fonts/Supplemental/Songti.ttc",
        "/usr/share/fonts/opentype/noto/NotoSerifCJK-Regular.ttc",
        "/usr/share/fonts/truetype/noto/NotoSerifCJK-Regular.ttc",
        "/usr/share/fonts/noto-cjk/NotoSerifCJK-Regular.ttc",
    ]
    for path in candidates:
        if Path(path).is_file():
            return path, True
    return None, False


def draw_caption(img, dark=False):
    """在画面底部画一个明确的演示标注；深色封面与浅色纸本分别配色。"""
    w, h = img.size
    font_path, cjk = find_font()
    text = CAPTION_ZH if cjk else CAPTION_EN
    size = 33 if w >= 1200 else 30
    try:
        font = ImageFont.truetype(font_path, size) if font_path else ImageFont.load_default()
    except OSError:
        font = ImageFont.load_default()
    layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    draw = ImageDraw.Draw(layer)
    try:
        left, top, right, bottom = draw.textbbox((0, 0), text, font=font)
    except Exception:
        right, bottom = draw.textsize(text, font=font)  # 兼容较旧的 Pillow
        left, top = 0, 0
    tw, th = right - left, bottom - top
    pad_x, pad_y = 30, 16
    bw, bh = tw + pad_x * 2, th + pad_y * 2
    x = (w - bw) // 2
    y = int(h * 0.955) - bh
    if dark:
        fill = (22, 5, 8, 168)
        outline = (224, 190, 130, 150)
        ink = (245, 226, 188, 235)
    else:
        fill = (250, 243, 229, 214)
        outline = (150, 104, 64, 150)
        ink = (112, 62, 46, 235)
    draw.rounded_rectangle([x, y, x + bw, y + bh], radius=bh // 2, fill=fill, outline=outline, width=2)
    draw.text((x + pad_x - left, y + pad_y - top), text, font=font, fill=ink)
    return alpha_over(img, layer)


# ---------------------------------------------------------------------------
# 五张画面
# ---------------------------------------------------------------------------

def art_cover(size):
    w, h = size
    img = dark_cover_base(size, seed=11)

    # 月轮：放在画面中部偏上，作为整张封面的视觉锚点。
    img = disc(img, w * 0.5, h * 0.435, w * 0.292, (238, 214, 167),
               halo_color=(238, 184, 112), halo_strength=82, halo_scale=2.05,
               shade=(203, 158, 96))
    # 月面里若隐若现的云纹，全部由圆弧合成。
    cloud = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    cd = ImageDraw.Draw(cloud)
    for i, (cx, cy, rx, ry, a) in enumerate([
        (w * 0.40, h * 0.405, 150, 32, 26), (w * 0.56, h * 0.475, 180, 30, 22),
        (w * 0.47, h * 0.52, 110, 22, 20),
    ]):
        cd.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=(255, 240, 210, a))
    cloud = cloud.filter(ImageFilter.GaussianBlur(12))
    # 只让云纹落在月面范围内。
    cloud.putalpha(Image.composite(cloud.getchannel("A"), Image.new("L", (w, h), 0),
                                   radial_mask((w, h), w * 0.5, h * 0.435, w * 0.293, w * 0.293)))
    img = alpha_over(img, cloud)

    # 三层山：远山偏淡，近山沉入酒红。
    img = mountains(img, h * 0.675, [(160, 120, 210), (500, 170, 250), (840, 140, 230), (1190, 190, 240)],
                    (50, 13, 20), 0.62, blur=9, seed=3, jag=1.0)
    img = mist(img, w * 0.5, h * 0.70, w * 0.62, 46, color=(242, 203, 150), strength=46, blur=30)
    img = mountains(img, h * 0.775, [(220, 180, 260), (610, 235, 230), (980, 160, 280), (1300, 200, 220)],
                    (35, 8, 14), 0.86, blur=4, seed=7, ridge=(232, 189, 128, 96), jag=1.1)
    img = mist(img, w * 0.38, h * 0.805, w * 0.48, 34, color=(238, 196, 144), strength=38, blur=26)
    img = mountains(img, h * 0.885, [(80, 150, 300), (450, 205, 280), (830, 175, 300), (1210, 225, 290)],
                    (21, 4, 9), 0.95, blur=1.5, seed=13, jag=1.2)

    # 金箔碎点，像洒金笺。
    speck = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    gold_speckles(speck, 21, (w * 0.08, h * 0.08, w * 0.92, h * 0.62), count=95, max_alpha=160)
    img = alpha_over(img, speck)

    # 右上探入的梅枝，与月轮、山脊交叉。
    branch = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    path = branch_paths((w * 1.045, h * 0.205), [
        (-w * 0.16, h * 0.035), (-w * 0.135, h * 0.075), (-w * 0.13, h * 0.06),
        (-w * 0.115, h * 0.028), (-w * 0.055, h * 0.035),
    ], seed=31)
    stroke_path(branch, path, 26, 6, (49, 23, 20, 245))
    twig = branch_paths(path[-1], [(-w * 0.06, -h * 0.035), (-w * 0.012, -h * 0.04)], seed=33)
    stroke_path(branch, twig, 9, 3, (49, 23, 20, 240))
    blossom_spray(branch, path, seed=41, count=9, scale=1.35, start=0.18, end=0.98, buds=5)
    blossom_spray(branch, twig, seed=43, count=3, scale=1.1, start=0.15, end=0.9, buds=2)
    falling_petals(branch, 51, (w * 0.24, h * 0.16, w * 0.86, h * 0.56), count=22, scale=1.25)
    branch = branch.filter(ImageFilter.GaussianBlur(0.35))
    img = alpha_over(img, branch)

    # 月下两行细小的题字（只是装饰，不含任何真实姓名）。
    font_path, cjk = find_font()
    if font_path and cjk:
        layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        draw = ImageDraw.Draw(layer)
        font = ImageFont.truetype(font_path, 46)
        for i, ch in enumerate("佳期如梦"):
            draw.text((w * 0.135, h * 0.36 + i * 64), ch, font=font, fill=(230, 194, 132, 190))
        seal = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        sd = ImageDraw.Draw(seal)
        sx, sy, ss = int(w * 0.112), int(h * 0.582), 56
        sd.rounded_rectangle([sx, sy, sx + ss, sy + ss], radius=8, fill=(151, 37, 38, 225))
        sf = ImageFont.truetype(font_path, 38)
        sw = sd.textlength("囍", font=sf)
        sd.text((sx + (ss - sw) / 2, sy + 5), "囍", font=sf, fill=(244, 222, 176, 240))
        img = alpha_over(img, layer)
        img = alpha_over(img, seal)

    img = gold_frame(img, inset=30, width=2, color=(203, 163, 102), alpha=72, radius=24)
    return draw_caption(img, dark=True)


def art_glance(size):
    w, h = size
    img = paper_base(size, seed=61)
    # 朱砂日轮
    img = disc(img, w * 0.235, h * 0.33, w * 0.10, (190, 62, 58),
               halo_color=(230, 152, 110), halo_strength=60, halo_scale=2.25,
               shade=(160, 44, 46))
    # 远、中、近三层山与雾带
    img = mountains(img, h * 0.68, [(120, 150, 240), (480, 215, 280), (850, 150, 270), (1230, 185, 260)],
                    (142, 128, 110), 0.40, blur=7, seed=63)
    img = mist(img, w * 0.5, h * 0.70, w * 0.6, 38, color=(252, 241, 220), strength=112, blur=26)
    img = mountains(img, h * 0.79, [(200, 150, 260), (600, 195, 250), (940, 160, 280), (1260, 130, 250)],
                    (88, 56, 52), 0.66, blur=3, seed=67, ridge=(182, 132, 82, 92))
    img = mist(img, w * 0.56, h * 0.835, w * 0.55, 34, color=(250, 241, 222), strength=105, blur=24)
    img = mountains(img, h * 0.91, [(60, 135, 300), (400, 170, 300), (760, 150, 300), (1100, 190, 300)],
                    (61, 38, 38), 0.84, blur=1.4, seed=69)
    # 回望的梅枝（从左侧伸入，绕开日轮）
    branch = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    path = branch_paths((-w * 0.04, h * 0.3), [
        (w * 0.14, h * 0.16), (w * 0.13, -h * 0.04), (w * 0.11, -h * 0.08),
        (w * 0.09, h * 0.02), (w * 0.07, h * 0.09),
    ], seed=71)
    stroke_path(branch, path, 24, 6, (60, 32, 27, 245))
    twig = branch_paths(path[-1], [(w * 0.07, -h * 0.11), (w * 0.06, -h * 0.02)], seed=73)
    stroke_path(branch, twig, 9, 3, (60, 32, 27, 240))
    blossom_spray(branch, path, seed=81, count=9, scale=1.25, start=0.22, end=0.99, buds=5)
    blossom_spray(branch, twig, seed=83, count=3, scale=1.0, start=0.1, end=0.95, buds=2)
    # 右侧垂枝
    path2 = branch_paths((w * 1.04, h * 0.17), [
        (-w * 0.125, h * 0.08), (-w * 0.09, h * 0.125), (-w * 0.07, h * 0.08),
        (-w * 0.085, h * 0.045), (-w * 0.06, h * 0.05),
    ], seed=75)
    stroke_path(branch, path2, 19, 5, (60, 32, 27, 238))
    blossom_spray(branch, path2, seed=85, count=6, scale=1.05, start=0.2, end=0.98, buds=3)
    falling_petals(branch, 91, (w * 0.12, h * 0.16, w * 0.9, h * 0.64), count=16, scale=1.1)
    img = alpha_over(img, branch.filter(ImageFilter.GaussianBlur(0.3)))

    # 金色小印与细框
    font_path, cjk = find_font()
    if font_path and cjk:
        layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        sd = ImageDraw.Draw(layer)
        sx, sy, ss = int(w * 0.066), int(h * 0.13), 64
        sd.rounded_rectangle([sx, sy, sx + ss, sy + ss], radius=9, fill=(167, 42, 44, 228))
        sf = ImageFont.truetype(font_path, 43)
        sd.text((sx + (ss - sd.textlength("囍", font=sf)) / 2, sy + 6), "囍", font=sf, fill=(246, 228, 188, 242))
        img = alpha_over(img, layer)
    img = gold_frame(img, inset=26, width=2, color=(160, 118, 68), alpha=80, radius=18)
    return draw_caption(img, dark=False)


def art_together(size):
    w, h = size
    img = paper_base(size, seed=101)
    # 圆月偏上，留出大量空白。
    img = disc(img, w * 0.5, h * 0.255, w * 0.18, (236, 215, 174),
               halo_color=(224, 177, 115), halo_strength=70, halo_scale=2.15,
               shade=(202, 166, 114))
    # 两座并肩的主峰 + 两侧远峰：取「并肩」之意，不画人物。
    img = mountains(img, h * 0.70, [(90, 180, 250), (300, 260, 250), (870, 250, 245), (1070, 190, 230)],
                    (158, 139, 116), 0.38, blur=8, seed=103)
    img = mist(img, w * 0.5, h * 0.72, w * 0.66, 42, color=(252, 243, 224), strength=118, blur=30)
    img = mountains(img, h * 0.76, [(70, 260, 300), (395, 420, 250), (760, 450, 250), (1090, 270, 270)],
                    (113, 84, 72), 0.56, blur=4, seed=105, ridge=(190, 146, 94, 96))
    img = mist(img, w * 0.5, h * 0.80, w * 0.64, 40, color=(252, 243, 224), strength=118, blur=30)
    img = mountains(img, h * 0.875, [(60, 300, 310), (360, 480, 235), (740, 510, 225), (1080, 330, 290)],
                    (65, 43, 39), 0.78, blur=2, seed=107, ridge=(194, 153, 102, 82))
    # 山脚留白与水面横纹
    img = mist(img, w * 0.5, h * 0.87, w * 0.7, 46, color=(250, 241, 223), strength=150, blur=34)
    water = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    wd = ImageDraw.Draw(water)
    rnd = random.Random(109)
    for i in range(11):
        yy = h * (0.855 + i * 0.011)
        x0 = w * (0.16 + rnd.uniform(0, 0.16))
        x1 = w * (0.72 + rnd.uniform(0, 0.14))
        wd.line([(x0, yy), (x1, yy)], fill=(120, 85, 63, rnd.randint(26, 62)), width=2)
    water = water.filter(ImageFilter.GaussianBlur(1.3))
    img = alpha_over(img, water)

    # 右上与左下的两组梅枝，形成对角呼应。
    branch = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    path = branch_paths((w * 0.98, h * 0.36), [
        (-w * 0.13, h * 0.03), (-w * 0.11, h * 0.055), (-w * 0.1, h * 0.03),
        (-w * 0.08, h * 0.018), (-w * 0.05, h * 0.022),
    ], seed=111)
    stroke_path(branch, path, 20, 5, (59, 32, 26, 242))
    blossom_spray(branch, path, seed=113, count=7, scale=1.15, start=0.25, end=0.98, buds=4)
    path2 = branch_paths((w * 0.05, h * 0.70), [
        (w * 0.10, h * 0.055), (w * 0.13, h * 0.02), (w * 0.125, -h * 0.035),
        (w * 0.10, -h * 0.060),
    ], seed=115)
    stroke_path(branch, path2, 17, 5, (59, 32, 26, 240))
    blossom_spray(branch, path2, seed=117, count=5, scale=1.05, start=0.25, end=0.98, buds=3)
    falling_petals(branch, 121, (w * 0.12, h * 0.22, w * 0.88, h * 0.66), count=15, scale=1.1)
    img = alpha_over(img, branch.filter(ImageFilter.GaussianBlur(0.3)))

    # 细金线与小印，点到为止。
    font_path, cjk = find_font()
    if font_path and cjk:
        layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        sd = ImageDraw.Draw(layer)
        sx, sy, ss = int(w * 0.105), int(h * 0.60), 58
        sd.rounded_rectangle([sx, sy, sx + ss, sy + ss], radius=8, fill=(164, 41, 43, 215))
        sf = ImageFont.truetype(font_path, 39)
        sd.text((sx + (ss - sd.textlength("囍", font=sf)) / 2, sy + 6), "囍", font=sf, fill=(246, 228, 188, 238))
        img = alpha_over(img, layer)
    img = gold_frame(img, inset=30, width=2, color=(160, 118, 68), alpha=76, radius=20)
    return draw_caption(img, dark=False)


def art_hands(size):
    w, h = size
    img = paper_base(size, seed=141)
    # 一条朱红丝线，从左上迂回至右下，在中部结成双环。
    thread = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    td = ImageDraw.Draw(thread)
    # 主红线：贝塞尔曲线 + 中央双环。
    main = []
    main += cubic((w * 0.02, h * 0.27), (w * 0.22, h * 0.13), (w * 0.36, h * 0.26), (w * 0.41, h * 0.38), 70)
    main += cubic((w * 0.41, h * 0.38), (w * 0.48, h * 0.55), (w * 0.30, h * 0.62), (w * 0.42, h * 0.57), 70)
    main += cubic((w * 0.42, h * 0.57), (w * 0.56, h * 0.50), (w * 0.56, h * 0.36), (w * 0.62, h * 0.36), 60)
    main += cubic((w * 0.62, h * 0.36), (w * 0.74, h * 0.36), (w * 0.66, h * 0.57), (w * 0.56, h * 0.55), 70)
    main += cubic((w * 0.56, h * 0.55), (w * 0.64, h * 0.66), (w * 0.82, h * 0.68), (w * 0.97, h * 0.83), 70)
    # 先垫一层淡淡的投影，再画不透明的朱红丝线与一条贴线的金线。
    shadow = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    polyline(shadow, [(x + 5, y + 7) for x, y in main], 20, (88, 42, 32, 46))
    shadow = shadow.filter(ImageFilter.GaussianBlur(4))
    img = alpha_over(img, shadow)
    polyline(thread, main, 16, (168, 39, 45, 255))
    polyline(thread, [(x - 2, y - 2) for x, y in main], 4, (210, 86, 78, 255))
    polyline(thread, [(x + 4, y - 5) for x, y in main], 2.4, (227, 188, 120, 255))
    # 双环结：两个交叠的金色小环 + 垂穗。
    for cx, cy, rx, ry in [(w * 0.455, h * 0.435, 64, 78), (w * 0.545, h * 0.43, 64, 78)]:
        td.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], outline=(205, 160, 92, 232), width=8)
        td.ellipse([cx - rx + 12, cy - ry + 12, cx + rx - 12, cy + ry - 12], outline=(244, 215, 156, 190), width=2)
    # 结心垂下的流苏
    for i, dx in enumerate([-22, 0, 22]):
        pts = cubic((w * 0.5 + dx * 0.3, h * 0.535), (w * 0.5 + dx * 0.7, h * 0.60),
                    (w * 0.5 + dx * 1.2, h * 0.65), (w * 0.5 + dx * 1.5, h * 0.70), 36)
        for j in range(len(pts) - 1):
            width = 6.5 - 3.2 * j / max(1, len(pts) - 1)
            td.line([pts[j], pts[j + 1]], fill=(181, 52, 52, 255), width=max(2, int(round(width))))
        td.ellipse([pts[-1][0] - 6, pts[-1][1] - 6, pts[-1][0] + 6, pts[-1][1] + 6], fill=(225, 178, 105, 255))
    thread = thread.filter(ImageFilter.GaussianBlur(0.35))
    img = alpha_over(img, thread)

    # 梅枝沿左上角与右下角呼应红线。
    branch = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    path = branch_paths((w * 0.02, h * 0.10), [
        (w * 0.13, h * 0.035), (w * 0.10, h * 0.07), (w * 0.11, h * 0.045),
        (w * 0.08, h * 0.025), (w * 0.07, h * 0.045),
    ], seed=151)
    stroke_path(branch, path, 21, 5, (57, 31, 25, 240))
    blossom_spray(branch, path, seed=153, count=8, scale=1.2, start=0.18, end=0.98, buds=4)
    path2 = branch_paths((w * 0.985, h * 0.61), [
        (-w * 0.11, -h * 0.03), (-w * 0.085, -h * 0.055), (-w * 0.07, -h * 0.02),
        (-w * 0.045, -h * 0.008),
    ], seed=155)
    stroke_path(branch, path2, 17, 5, (57, 31, 25, 238))
    blossom_spray(branch, path2, seed=157, count=5, scale=1.1, start=0.22, end=0.98, buds=3)
    falling_petals(branch, 161, (w * 0.12, h * 0.18, w * 0.9, h * 0.72), count=18, scale=1.1)
    img = alpha_over(img, branch.filter(ImageFilter.GaussianBlur(0.3)))

    font_path, cjk = find_font()
    if font_path and cjk:
        layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        sd = ImageDraw.Draw(layer)
        sx, sy, ss = int(w * 0.115), int(h * 0.265), 58
        sd.rounded_rectangle([sx, sy, sx + ss, sy + ss], radius=8, fill=(164, 41, 43, 215))
        sf = ImageFont.truetype(font_path, 39)
        sd.text((sx + (ss - sd.textlength("囍", font=sf)) / 2, sy + 6), "囍", font=sf, fill=(246, 228, 188, 238))
        img = alpha_over(img, layer)
    img = gold_frame(img, inset=30, width=2, color=(160, 118, 68), alpha=76, radius=20)
    return draw_caption(img, dark=False)


def art_spring(size):
    w, h = size
    img = paper_base(size, seed=181)
    # 回纹团花：用同心圆、放射短线与花瓣组成抽象团花，寓意圆满。
    cx, cy = w * 0.5, h * 0.355
    halo = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    hd = ImageDraw.Draw(halo)
    rnd = random.Random(183)
    base_r = w * 0.285
    hd.ellipse([cx - base_r, cy - base_r, cx + base_r, cy + base_r], fill=(246, 228, 198, 132))
    for ring, alpha, width in [(1.0, 140, 3), (0.93, 78, 1.5), (0.72, 120, 2.2), (0.52, 86, 1.8)]:
        r = base_r * ring
        hd.ellipse([cx - r, cy - r, cx + r, cy + r], outline=(184, 139, 80, alpha), width=int(round(width)))
    for k in range(48):
        a = 2 * math.pi * k / 48
        r1 = base_r * 0.74
        r2 = base_r * (0.91 if k % 2 == 0 else 0.86)
        hd.line([(cx + math.cos(a) * r1, cy + math.sin(a) * r1),
                 (cx + math.cos(a) * r2, cy + math.sin(a) * r2)],
                fill=(190, 146, 84, 105), width=2)
    for k in range(12):
        a = 2 * math.pi * k / 12 + 0.12
        px, py = cx + math.cos(a) * base_r * 0.55, cy + math.sin(a) * base_r * 0.55
        pr = base_r * 0.18
        for j in range(5):
            b = a + 2 * math.pi * j / 5
            hd.ellipse([px + math.cos(b) * pr * 0.58 - pr * 0.48, py + math.sin(b) * pr * 0.58 - pr * 0.48,
                        px + math.cos(b) * pr * 0.58 + pr * 0.48, py + math.sin(b) * pr * 0.58 + pr * 0.48],
                       fill=(243, 218, 180, 132))
        hd.ellipse([px - pr * 0.24, py - pr * 0.24, px + pr * 0.24, py + pr * 0.24], fill=(196, 143, 80, 200))
    # 团花中心的朱砂圆心
    hd.ellipse([cx - base_r * 0.29, cy - base_r * 0.29, cx + base_r * 0.29, cy + base_r * 0.29],
               fill=(190, 62, 58, 214))
    hd.ellipse([cx - base_r * 0.31, cy - base_r * 0.31, cx + base_r * 0.31, cy + base_r * 0.31],
               outline=(238, 200, 142, 170), width=3)
    halo = halo.filter(ImageFilter.GaussianBlur(1.6))
    img = alpha_over(img, halo)

    # 两组梅枝从底部两角向上合抱团花。
    branch = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    path = branch_paths((w * 0.03, h * 0.86), [
        (w * 0.10, -h * 0.15), (w * 0.15, -h * 0.14), (w * 0.12, -h * 0.15),
        (w * 0.11, -h * 0.17), (w * 0.15, -h * 0.15),
    ], seed=185)
    stroke_path(branch, path, 28, 7, (57, 31, 25, 242))
    blossom_spray(branch, path, seed=187, count=9, scale=1.35, start=0.24, end=0.98, buds=5)
    path2 = branch_paths((w * 0.975, h * 0.86), [
        (-w * 0.08, -h * 0.16), (-w * 0.13, -h * 0.12), (-w * 0.10, -h * 0.15),
        (-w * 0.10, -h * 0.16), (-w * 0.13, -h * 0.13),
    ], seed=189)
    stroke_path(branch, path2, 26, 7, (57, 31, 25, 240))
    blossom_spray(branch, path2, seed=191, count=8, scale=1.25, start=0.22, end=0.98, buds=4)
    falling_petals(branch, 193, (w * 0.10, h * 0.14, w * 0.9, h * 0.74), count=22, scale=1.15)
    img = alpha_over(img, branch.filter(ImageFilter.GaussianBlur(0.3)))

    # 团花下方一抹云气，给底部留白。
    img = mist(img, w * 0.5, h * 0.735, w * 0.55, 50, color=(252, 244, 228), strength=120, blur=30)

    font_path, cjk = find_font()
    if font_path and cjk:
        layer = Image.new("RGBA", (w, h), (0, 0, 0, 0))
        sd = ImageDraw.Draw(layer)
        sx, sy, ss = int(w * 0.105), int(h * 0.68), 60
        sd.rounded_rectangle([sx, sy, sx + ss, sy + ss], radius=8, fill=(164, 41, 43, 218))
        sf = ImageFont.truetype(font_path, 40)
        sd.text((sx + (ss - sd.textlength("囍", font=sf)) / 2, sy + 6), "囍", font=sf, fill=(246, 228, 188, 240))
        img = alpha_over(img, layer)
    img = gold_frame(img, inset=30, width=2, color=(160, 118, 68), alpha=76, radius=20)
    return draw_caption(img, dark=False)


ART = {
    "cover": art_cover,
    "glance": art_glance,
    "together": art_together,
    "hands": art_hands,
    "spring": art_spring,
}


def main():
    parser = argparse.ArgumentParser(description="生成演示请帖的五张抽象插画（从零绘制，不使用任何照片）")
    parser.add_argument("--out", default=str(DEFAULT_OUT), help="输出目录（默认 cloudfunctions/wedding/seed）")
    parser.add_argument("--only", choices=sorted(ART), help="只生成其中一张")
    args = parser.parse_args()
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    for key, draw in ART.items():
        if args.only and key != args.only:
            continue
        img = draw(SIZES[key]).convert("RGB")
        path = out_dir / (key + ".jpg")
        # 不写入 EXIF / ICC / 注释：Pillow 默认仅写 JFIF 基础字段。
        img.save(path, "JPEG", quality=88, optimize=True, progressive=True, subsampling=1)
        print(f"wrote {path} ({img.width}x{img.height}, {path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
