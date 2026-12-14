"""Turn the generated source art in art-src/ into optimised web assets in public/art/.

Run from the project root:  python3 -P scripts/build_assets.py
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

SRC = Path("art-src")
OUT = Path("public/art")
OUT.mkdir(parents=True, exist_ok=True)
RNG = np.random.default_rng(7)


def load(name: str, mode: str = "RGB") -> Image.Image:
    return Image.open(SRC / f"{name}.png").convert(mode)


def save(img: Image.Image, name: str, q: int = 80) -> None:
    path = OUT / f"{name}.webp"
    img.save(path, "WEBP", quality=q, method=6, alpha_quality=90)
    print(f"  {path.name:22s} {img.width:>4}x{img.height:<4} {path.stat().st_size / 1024:7.1f} KB")


def to_width(img: Image.Image, width: int, sharpen: bool = False) -> Image.Image:
    out = img.resize((width, round(img.height * width / img.width)), Image.LANCZOS)
    if sharpen:
        out = out.filter(ImageFilter.UnsharpMask(radius=1.4, percent=60, threshold=2))
    return out


def smooth(x: np.ndarray, lo: float, hi: float) -> np.ndarray:
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def clone_patch(img: Image.Image, box: tuple[int, int, int, int], dx: int, dy: int = 0) -> None:
    """Cover a signature/seal by cloning a neighbouring region with a feathered edge."""
    x0, y0, x1, y1 = box
    patch = img.crop((x0 + dx, y0 + dy, x1 + dx, y1 + dy))
    mask = Image.new("L", patch.size, 0)
    ImageDraw.Draw(mask).rectangle((5, 5, patch.width - 6, patch.height - 6), fill=255)
    img.paste(patch, (x0, y0), mask.filter(ImageFilter.GaussianBlur(3)))


def crop_alpha(img: Image.Image, pad: int = 8) -> Image.Image:
    box = img.getchannel("A").point(lambda a: 255 if a > 6 else 0).getbbox()
    assert box is not None
    x0, y0, x1, y1 = box
    return img.crop((max(0, x0 - pad), max(0, y0 - pad), min(img.width, x1 + pad), min(img.height, y1 + pad)))


# ---------------------------------------------------------------- backgrounds
def lower(img: Image.Image, dy: int) -> Image.Image:
    """Slide a painting down inside its own frame, growing more night sky above it."""
    sky = img.crop((0, 0, img.width, dy + 24)).transpose(Image.FLIP_TOP_BOTTOM)
    out = Image.new("RGB", img.size)
    out.paste(img.crop((0, 0, img.width, img.height - dy)), (0, dy))
    seam = np.linspace(0, 1, 24)[:, None] * np.ones((1, img.width))
    top = sky.crop((0, 0, img.width, dy))
    out.paste(top, (0, 0))
    blend = Image.fromarray((255 * (1 - seam)).astype(np.uint8))
    out.paste(sky.crop((0, dy, img.width, dy + 24)), (0, dy), blend)
    return out


def backgrounds() -> None:
    field = lower(load("bg-field"), 66)
    save(to_width(field, 1920, True), "field", 78)
    save(to_width(field, 960), "field-sm", 74)

    hands = load("hands-draw")
    clone_patch(hands, (1340, 668, 1430, 712), -120)
    save(to_width(hands, 1800, True), "hands", 78)
    save(to_width(hands, 960), "hands-sm", 74)

    for name in ("storm", "vault"):
        bg = load(f"bg-{name}")
        save(to_width(bg, 1920, True), name, 76)
        save(to_width(bg, 960), f"{name}-sm", 72)

    ink_field = load("ink-field")
    save(to_width(ink_field, 1800, True), "ink-field", 78)
    save(to_width(ink_field, 960), "ink-field-sm", 74)


# ---------------------------------------------------------------- the swordsman
def ronin() -> None:
    img = load("ronin-cut", "RGBA")
    rgb = np.asarray(img.convert("RGB"), dtype=np.float32)
    a = np.asarray(img.getchannel("A").filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.7)), dtype=np.float32) / 255
    a = smooth(a, 0.1, 0.92)  # gentle: hair and torn hems are thin
    h, w = a.shape

    # Remove the pale studio fringe: edge pixels borrow colour from the interior.
    core = np.asarray(Image.fromarray(((a > 0.97) * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(5))) / 255
    prem = Image.fromarray(np.clip(rgb * core[..., None], 0, 255).astype(np.uint8))
    spread = np.asarray(prem.filter(ImageFilter.GaussianBlur(4)), dtype=np.float32)
    weight = np.asarray(Image.fromarray((core * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(4)), dtype=np.float32) / 255
    interior = spread / np.maximum(weight, 1e-3)[..., None]
    fringe = ((1 - core) * (weight > 0.02))[..., None]
    rgb = rgb * (1 - fringe * 0.7) + np.minimum(interior, rgb) * fringe * 0.7

    red = np.clip((rgb[..., 0] - rgb[..., 1:].max(axis=2) - 14) / 45, 0, 1)[..., None]
    cool = ((rgb - 50) * 1.1 + 50) * np.array([0.88, 0.95, 1.12])
    rgb = cool * (1 - red) + rgb * np.array([1.12, 0.9, 0.95]) * red
    rgb *= np.linspace(1.06, 0.8, h)[:, None, None]

    # Backlight from the moon behind the figure: strongest on edges that face up.
    hard = Image.fromarray((a * 255).astype(np.uint8))
    inner = np.asarray(hard.filter(ImageFilter.MinFilter(5)), dtype=np.float32) / 255
    around = np.clip(a - inner, 0, 1)
    upward = np.clip(a - np.roll(a, 6, axis=0), 0, 1)
    rim = np.clip(around * 0.28 + upward * 0.75, 0, 1)
    rim = np.asarray(Image.fromarray((rim * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.1)), dtype=np.float32) / 255
    weight = (1 - 0.55 * np.linspace(0, 1, h))[:, None]
    light = np.clip(rim * weight * a, 0, 0.55)[..., None]
    moon = np.array([158, 182, 236], dtype=np.float32)
    rgb = np.clip(rgb, 0, 255)
    rgb = rgb + (moon - rgb) * light * (1 - red)

    out = np.dstack([np.clip(rgb, 0, 255), a * 255]).astype(np.uint8)
    cut = crop_alpha(Image.fromarray(out, "RGBA"), 4)
    save(cut, "ronin", 86)


# ---------------------------------------------------------------- ink impact frame
def ink() -> None:
    src = load("ink-slash")
    for seal in ((1204, 2, 1262, 54), (1204, 616, 1262, 668)):
        clone_patch(src, seal, -70)
    rgb = np.asarray(src, dtype=np.float32)
    h, w, _ = rgb.shape

    # A clean paper plate: take the speck-free patch of the painting and remove its
    # low-frequency shading so mirrored tiling shows no seams.
    grey = np.asarray(src.convert("L"), dtype=np.float32)
    best = max(
        (float(np.percentile(grey[y:y + 160, x:x + 160], 0.3)), x, y)
        for y in range(80, h - 240, 20) for x in range(160, w - 260, 20)
    )
    _, tx, ty = best
    tile = src.crop((tx, ty, tx + 160, ty + 160))
    t = np.asarray(tile, dtype=np.float32)
    low = np.asarray(tile.filter(ImageFilter.GaussianBlur(28)), dtype=np.float32)
    base = np.median(np.asarray(src, dtype=np.float32)[grey > np.percentile(grey, 40)], axis=0)
    t = np.clip(t - low + base, 0, 255)
    quad = np.concatenate([t, t[:, ::-1]], axis=1)
    quad = np.concatenate([quad, quad[::-1]], axis=0)
    plate_arr = np.tile(quad, (h // quad.shape[0] + 1, w // quad.shape[1] + 1, 1))[:h, :w]
    plate = Image.fromarray(plate_arr.astype(np.uint8))
    # soft, non-repeating mottling so the sheet does not look tiled
    mottle = fbm(w, h, 2.2)[..., None] * 18 - 9
    plate = Image.fromarray(np.clip(plate_arr + mottle, 0, 255).astype(np.uint8))
    paper = np.asarray(plate, dtype=np.float32)

    # The painted swordsman lives inside this box; everything dark outside it is the arc.
    keep = Image.new("L", (w, h), 0)
    ImageDraw.Draw(keep).polygon([(140, 215), (660, 215), (800, 175), (850, 215), (840, 710), (140, 710)], fill=255)
    keep_f = np.asarray(keep.filter(ImageFilter.GaussianBlur(14)), dtype=np.float32)[..., None] / 255
    figure = src.copy()
    figure = Image.fromarray((rgb * keep_f + paper * (1 - keep_f)).astype(np.uint8))
    save(figure, "ink-figure", 84)

    lum = rgb @ np.array([0.299, 0.587, 0.114])
    paper_lum = float(np.median(paper @ np.array([0.299, 0.587, 0.114])))
    ink_a = smooth((paper_lum - lum) / paper_lum, 0.07, 0.62) * (1 - keep_f[..., 0])
    stroke = np.dstack([np.full((h, w, 3), (24, 18, 14), dtype=np.float32), ink_a * 255])
    save(Image.fromarray(stroke.astype(np.uint8), "RGBA"), "ink-stroke", 84)
    save(to_width(plate, 640), "paper", 80)


# ---------------------------------------------------------------- relics
def flood_key(name: str, seeds: list[tuple[int, int]] | None = None, crop: tuple[int, int, int, int] | None = None,
              thresh: int = 17, close: int = 3, erase: tuple[tuple[int, int, int, int], ...] = (),
              soft: tuple[tuple[int, int, int, int], ...] = ()) -> Image.Image:
    """Key a relic off pure black: only darkness connected to the border becomes transparent."""
    img = load(name)
    if crop:
        img = img.crop(crop)
    arr = np.asarray(img, dtype=np.float32)
    peak = arr.max(axis=2)
    for x0, y0, x1, y1 in erase:  # floor reflections that are not part of the relic
        arr[y0:y1, x0:x1] = 0
        peak[y0:y1, x0:x1] = 0
    mask = Image.fromarray(np.where(peak > thresh, 255, 0).astype(np.uint8)).filter(ImageFilter.MaxFilter(close))
    if close > 3:  # morphological close: seal hairline gaps in near-black leather
        mask = mask.filter(ImageFilter.MinFilter(close - 2))
    w, h = img.size
    border = [(x, 0) for x in range(0, w, 8)] + [(x, h - 1) for x in range(0, w, 8)]
    border += [(0, y) for y in range(0, h, 8)] + [(w - 1, y) for y in range(0, h, 8)]
    for seed in border + (seeds or []):
        if mask.getpixel(seed) == 0:
            ImageDraw.floodfill(mask, seed, 128)
    bg = np.asarray(mask) == 128
    solid = Image.fromarray(np.where(bg, 0, 255).astype(np.uint8))
    solid = solid.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.9))
    a = np.asarray(solid, dtype=np.float32) / 255
    glow = smooth(peak, 14, 120) * bg  # keep halos and floating sparks as soft light
    alpha = np.maximum(a, glow)
    for x0, y0, x1, y1 in soft:  # smoke and light: opacity follows brightness
        fade = np.linspace(0, 1, 24)[:, None]
        lit = smooth(peak[y0:y1, x0:x1], 12, 110)
        lit[-24:] = lit[-24:] * (1 - fade) + alpha[y1 - 24:y1, x0:x1] * fade
        alpha[y0:y1, x0:x1] = lit
    # un-premultiply the glow so it does not composite grey
    rgb = np.where((bg & (glow > 0.02))[..., None], arr / np.maximum(glow, 0.08)[..., None], arr)
    out = np.dstack([np.clip(rgb, 0, 255), alpha * 255]).astype(np.uint8)
    return crop_alpha(Image.fromarray(out, "RGBA"))


def fit(img: Image.Image, longest: int) -> Image.Image:
    scale = longest / max(img.size)
    return img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS) if scale < 1 else img


HABAKI_X = 972                    # where the steel ends in art-src/katana-cut.png
TASSEL_BOX = (1150, 291, 1262, 648)  # everything hanging below the grip
TASSEL_KNOT = (1196, 293)
TASSEL_SCALE = (0.72, 0.56)          # the render's tassel is far too long for the blade
# where the knot sits inside the resized tassel
GRIP = (round((TASSEL_KNOT[0] - TASSEL_BOX[0]) * TASSEL_SCALE[0]), round((TASSEL_KNOT[1] - TASSEL_BOX[1]) * TASSEL_SCALE[1]))


def edge_down(img: Image.Image) -> Image.Image:
    """Put the cutting edge and temper line on the outside of the curve, as on a real katana.

    Mirrors the blade's cross-section about its own curved centre line, so the
    curve is kept and the point lands on the spine side.
    """
    arr = np.asarray(img, dtype=np.float32)
    h = arr.shape[0]
    solid = arr[..., 3] > 128
    xs = [x for x in range(140, HABAKI_X - 12) if solid[:, x].any()]
    mids = [(np.flatnonzero(solid[:, x])[0] + np.flatnonzero(solid[:, x])[-1]) / 2 for x in xs]
    centre = np.poly1d(np.polyfit(xs, mids, 3))
    pre = arr.copy()
    pre[..., :3] *= pre[..., 3:] / 255
    out = pre.copy()
    rows = np.arange(h)
    for x in range(HABAKI_X):
        src = 2 * centre(x) - rows
        for c in range(4):
            out[:, x, c] = np.interp(src, rows, pre[:, x, c], left=0, right=0)
    out[..., :3] /= np.maximum(out[..., 3:], 1) / 255
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8), "RGBA")


def shape_point(img: Image.Image) -> Image.Image:
    """Round the edge into the point (fukura) and mark the line where the point begins (yokote)."""
    arr = np.asarray(img).copy()
    solid = arr[..., 3] > 128
    tip = int(np.flatnonzero(solid.any(axis=0))[0])
    rows = lambda x: np.flatnonzero(solid[:, x])
    p0 = np.array([tip, rows(tip + 1).mean()])
    p1 = np.array([tip + 36, rows(tip + 46)[-1] + 1.5])
    p2 = np.array([tip + 120, rows(tip + 120)[-1] + 1.5])
    t = np.linspace(0, 1, 200)[:, None]
    curve = (1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t**2 * p2
    k = 4
    cut = Image.new("L", (img.width * k, img.height * k), 0)
    ImageDraw.Draw(cut).polygon(
        [tuple(p * k) for p in curve] + [((tip + 120) * k, img.height * k), ((tip - 4) * k, img.height * k), ((tip - 4) * k, p0[1] * k)],
        fill=255)
    keep = 1 - np.asarray(cut.resize(img.size, Image.LANCZOS), dtype=np.float32) / 255
    arr[..., 3] = (arr[..., 3] * keep).astype(np.uint8)
    out = Image.fromarray(arr, "RGBA")

    x = tip + 74
    column = np.flatnonzero(arr[:, x, 3] > 128)
    line = Image.new("RGBA", (img.width * k, img.height * k), (0, 0, 0, 0))
    ImageDraw.Draw(line).line([((x + 5) * k, column[0] * k), (x * k, column[-1] * k)], fill=(226, 234, 250, 62), width=k)
    line = line.resize(img.size, Image.LANCZOS)
    line.putalpha(ImageChops.multiply(line.getchannel("A"), out.getchannel("A")))
    out.alpha_composite(line)
    return out


def hang(sword: Image.Image, tassel: Image.Image, knot: tuple[int, int], turn: float) -> Image.Image:
    """Composite the tassel so it still hangs straight after the sword is later turned by -turn degrees."""
    reach = tassel.height + 20
    wheel = Image.new("RGBA", (reach * 2, reach * 2), (0, 0, 0, 0))
    wheel.paste(tassel, (reach - GRIP[0], reach - GRIP[1]))
    wheel = wheel.rotate(turn, resample=Image.BICUBIC)
    canvas = Image.new("RGBA", (sword.width + reach * 2, sword.height + reach * 2), (0, 0, 0, 0))
    canvas.alpha_composite(wheel, (knot[0], knot[1]))
    canvas.alpha_composite(sword, (reach, reach))
    return crop_alpha(canvas, 8)


def relics() -> None:
    cuts: dict[str, Image.Image] = {}

    whole = load("katana-cut", "RGBA")
    tassel = whole.crop(TASSEL_BOX)
    tassel = tassel.resize((round(tassel.width * TASSEL_SCALE[0]), round(tassel.height * TASSEL_SCALE[1])), Image.LANCZOS)
    silk = np.asarray(tassel, dtype=np.float32) * np.array([0.82, 0.8, 0.9, 1], np.float32)  # moonlit, not plastic
    tassel = Image.fromarray(silk.astype(np.uint8), "RGBA")
    bare = shape_point(edge_down(whole))
    bare.paste((0, 0, 0, 0), (TASSEL_BOX[0], TASSEL_BOX[1] + 2, TASSEL_BOX[2], TASSEL_BOX[3]))
    box = bare.getchannel("A").point(lambda a: 255 if a > 6 else 0).getbbox()
    assert box is not None
    x0, y0, x1, y1 = box[0] - 10, box[1] - 10, box[2] + 10, box[3] + 10
    sword = bare.crop((x0, y0, x1, y1))
    knot = (TASSEL_KNOT[0] - x0, TASSEL_KNOT[1] - y0)
    save(sword, "katana-blade", 90)
    save(tassel, "tassel", 90)
    print(f"  CSS: .sword {sword.width}/{sword.height}; tassel left {(knot[0] - GRIP[0]) / sword.width:.3%} "
          f"top {(knot[1] - GRIP[1]) / sword.height:.3%} width {tassel.width / sword.width:.3%} "
          f"pivot {GRIP[0] / tassel.width:.1%}")

    # moonlight runs along the steel only, never across the cord-wrapped grip
    shine = sword.copy()
    shine.paste((0, 0, 0, 0), (HABAKI_X - x0, 0, sword.width, sword.height))
    save(shine, "katana-shine", 70)

    # a baked soft shadow, so no CSS filter has to run while the blade turns
    soft = sword.getchannel("A").filter(ImageFilter.GaussianBlur(9)).point(lambda a: int(a * 0.55))
    shadow = Image.new("RGBA", sword.size, (0, 0, 0, 0))
    shadow.putalpha(soft)
    save(shadow, "katana-shadow", 60)

    # the dais copy has its 38 degree tilt baked in: it fits tightly and the tassel hangs true
    leaning = sword.rotate(38, expand=True, resample=Image.BICUBIC)
    turn = np.deg2rad(38)
    dx, dy = knot[0] - sword.width / 2, knot[1] - sword.height / 2
    pinned = (round(leaning.width / 2 + dx * np.cos(turn) + dy * np.sin(turn)),
              round(leaning.height / 2 - dx * np.sin(turn) + dy * np.cos(turn)))
    cuts["katana"] = hang(leaning, tassel, pinned, 0)
    save(cuts["katana"], "katana", 90)

    # Spear: the cut-out plus the lightning the cut-out discarded.
    cut = np.asarray(load("spear-cut", "RGBA"), dtype=np.float32)
    orig = np.asarray(load("spear"), dtype=np.float32)
    blue = np.clip(orig[..., 2] - orig[..., 0] * 0.35, 0, 255)
    glow = smooth(blue, 14, 150)
    a_cut = cut[..., 3] / 255
    alpha = np.maximum(a_cut, glow)
    glow_rgb = np.clip(orig / np.maximum(glow, 0.1)[..., None], 0, 255)
    rgb = np.where((a_cut > 0.5)[..., None], cut[..., :3], glow_rgb)
    spear = crop_alpha(Image.fromarray(np.dstack([rgb, alpha * 255]).astype(np.uint8), "RGBA"))
    cuts["spear"] = spear
    save(fit(spear, 1100), "spear", 88)

    cuts["helm"] = flood_key("helm", thresh=15, erase=((0, 600, 318, 1024), (706, 600, 1024, 1024), (0, 945, 1024, 1024)))
    cuts["shield"] = flood_key("shield", thresh=15)
    cuts["grimoire"] = flood_key("grimoire", thresh=10, close=9, erase=((0, 842, 1024, 1024),),
                                  soft=((180, 0, 850, 372),))
    # One limb of the mirrored render plus its string makes a correct strung bow.
    cuts["bow"] = flood_key("bow", crop=(196, 0, 438, 1152), seeds=[(190, 576), (200, 400), (200, 760)], thresh=22)
    for key in ("helm", "shield", "grimoire", "bow"):
        save(fit(cuts[key], 900), key, 86)

    for key, img in cuts.items():
        thumb = Image.new("RGBA", (160, 160), (0, 0, 0, 0))
        if key == "katana":
            img = hang(sword, tassel, knot, 42)
        t = img.rotate(-42, expand=True, resample=Image.BICUBIC) if key in ("katana", "spear", "bow") else img
        t = fit(crop_alpha(t, 2), 150)
        thumb.paste(t, ((160 - t.width) // 2, (160 - t.height) // 2), t)
        save(thumb, f"thumb-{key}", 82)

    # Out-of-focus swords for the foreground of the field (depth without runtime blur):
    # planted point down, each with its tassel still hanging.
    planted = hang(sword, tassel, knot, -90).rotate(90, expand=True, resample=Image.BICUBIC)
    planted = planted.resize((round(planted.width * 0.8), round(planted.height * 0.8)), Image.LANCZOS)
    rgb = np.asarray(planted.convert("RGB"), dtype=np.float32)
    red = np.clip((rgb[..., 0] - rgb[..., 1:].max(axis=2) - 14) / 45, 0, 1)[..., None]
    tone = np.array([7, 9, 18], np.float32) * (1 - red) + np.array([54, 11, 20], np.float32) * red
    canvas = Image.new("RGBA", (planted.width + 60, planted.height + 60), (0, 0, 0, 0))
    canvas.paste(Image.fromarray(tone.astype(np.uint8)), (30, 30))
    a = Image.new("L", canvas.size, 0)
    a.paste(planted.getchannel("A"), (30, 30))
    canvas.putalpha(a.filter(ImageFilter.GaussianBlur(4)))
    save(canvas, "fg-sword", 70)


# ---------------------------------------------------------------- vault door rings
def door_rings() -> None:
    src = np.asarray(load("door"), dtype=np.float32)
    cx, cy = 493.0, 506.0
    n_theta = 1024
    theta = np.linspace(0, 2 * np.pi, n_theta, endpoint=False)
    radius = np.arange(0, 512, dtype=np.float32)

    def sample(img: np.ndarray, xs: np.ndarray, ys: np.ndarray) -> np.ndarray:
        xs = np.clip(xs, 0, img.shape[1] - 1.001)
        ys = np.clip(ys, 0, img.shape[0] - 1.001)
        x0, y0 = xs.astype(int), ys.astype(int)
        fx, fy = (xs - x0)[..., None], (ys - y0)[..., None]
        return (img[y0, x0] * (1 - fx) * (1 - fy) + img[y0, x0 + 1] * fx * (1 - fy)
                + img[y0 + 1, x0] * (1 - fx) * fy + img[y0 + 1, x0 + 1] * fx * fy)

    polar = sample(src, cx + radius[:, None] * np.cos(theta), cy + radius[:, None] * np.sin(theta))
    lum = polar @ np.array([0.299, 0.587, 0.114])

    def track(points: list[tuple[int, int]], window: int = 9) -> np.ndarray:
        """Follow one raised ring line across the unwrapped door (dynamic programming)."""
        xs, ys = zip(*points)
        guess = np.interp(np.arange(n_theta), xs, ys)
        offs = np.arange(-window, window + 1)
        rows = (guess[None, :] + offs[:, None]).round().astype(int)
        cost = -lum[rows, np.arange(n_theta)]
        acc, back = cost[:, 0].copy(), np.zeros(cost.shape, dtype=int)
        for t in range(1, n_theta):
            jump = np.abs(offs[:, None] - offs[None, :]) * 12.0
            total = acc[None, :] + jump
            back[:, t] = total.argmin(axis=1)
            acc = total.min(axis=1) + cost[:, t]
        path = np.zeros(n_theta, dtype=int)
        path[-1] = int(acc.argmin())
        for t in range(n_theta - 1, 0, -1):
            path[t - 1] = back[path[t], t]
        return guess + offs[path]

    l1 = track([(0, 166), (200, 172), (500, 178), (1023, 168)])
    l2 = track([(0, 303), (150, 290), (300, 275), (450, 265), (650, 255), (850, 247), (1023, 240)])
    l3 = track([(0, 390), (200, 375), (400, 355), (600, 345), (830, 338), (950, 320), (1023, 305)])
    l4 = track([(0, 455), (200, 435), (400, 410), (600, 400), (850, 400), (1023, 395)])

    def band(top: np.ndarray, bot: np.ndarray, cols: tuple[int, int], height: int) -> np.ndarray:
        """Rectify a painted band between two tracked lines and tile it seamlessly round the circle."""
        c = np.arange(*cols)
        t = np.linspace(0, 1, height)[:, None]
        rows = top[c] * (1 - t) + bot[c] * t
        seg = sample(polar, np.broadcast_to(c, rows.shape).astype(np.float32), rows)
        both = np.concatenate([seg, seg[:, ::-1]], axis=1)
        return np.asarray(Image.fromarray(both.astype(np.uint8)).resize((n_theta, height), Image.LANCZOS), dtype=np.float32)

    bevel_rows = l1[None, :] + np.arange(-6, 7)[:, None]
    bevel = sample(polar, np.broadcast_to(np.arange(n_theta), bevel_rows.shape).astype(np.float32), bevel_rows.astype(np.float32))

    def bevel_of(h: int) -> np.ndarray:
        return np.asarray(Image.fromarray(bevel.astype(np.uint8)).resize((n_theta, h), Image.LANCZOS), dtype=np.float32)

    size = 1024
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32) - (size - 1) / 2
    rr = np.hypot(xx, yy)
    tt = (np.arctan2(yy, xx) % (2 * np.pi)) / (2 * np.pi) * n_theta

    def ring(strip: np.ndarray, r0: float, r1: float, gain: float = 1.0) -> Image.Image:
        h = strip.shape[0]
        wrap = np.concatenate([strip, strip[:, :1]], axis=1)
        v = (rr - r0) / (r1 - r0) * (h - 1)
        col = sample(wrap, tt, np.clip(v, 0, h - 1)) * gain
        alpha = np.clip(rr - r0 + 0.5, 0, 1) * np.clip(r1 - rr + 0.5, 0, 1)
        return Image.fromarray(np.dstack([np.clip(col, 0, 255), alpha * 255]).astype(np.uint8), "RGBA")

    def stack(*layers: Image.Image) -> Image.Image:
        base = layers[0]
        for layer in layers[1:]:
            base = Image.alpha_composite(base, layer)
        return base

    moons = band(l1 + 7, l2 - 6, (480, 1023), 72)
    crosses = band(l2 + 7, l3 - 6, (330, 830), 76)
    fine = band(l3 + 7, l4 - 6, (350, 800), 52)

    save(stack(ring(moons, 176, 250, 1.75), ring(bevel_of(10), 250, 260, 1.05)), "door-r1", 84)
    save(stack(ring(crosses, 258, 336, 1.9), ring(bevel_of(10), 334, 344)), "door-r2", 84)
    save(stack(ring(fine, 342, 398, 2.05), ring(bevel_of(14), 396, 410)), "door-r3", 84)
    plain = band(np.full(n_theta, 104.0), np.full(n_theta, 160.0), (0, n_theta - 1), 56)
    save(stack(ring(plain, 408, 500, 1.05), ring(bevel_of(16), 494, 511, 0.9)), "door-rim", 82)

    # The painted centre: boss, crescent and sword.
    ys_, xs_ = yy + cy, xx + cx
    col = sample(src, xs_, ys_) * 1.7
    alpha = np.clip(171 - rr + 0.5, 0, 1)
    disc = Image.fromarray(np.dstack([np.clip(col, 0, 255), alpha * 255]).astype(np.uint8), "RGBA")
    disc = Image.alpha_composite(disc, ring(bevel_of(12), 168, 180, 1.1))
    save(disc, "door-core", 88)


# ---------------------------------------------------------------- textures
def fbm(w: int, h: int, beta: float) -> np.ndarray:
    """Periodic (seamlessly tiling) fractal noise in 0..1 via spectral synthesis."""
    fy = np.fft.fftfreq(h)[:, None] * h
    fx = np.fft.fftfreq(w)[None, :] * w
    f = np.hypot(fx, fy)
    f[0, 0] = 1
    spec = np.fft.fft2(RNG.standard_normal((h, w))) / f**beta
    spec[0, 0] = 0
    n = np.fft.ifft2(spec).real
    lo, hi = np.percentile(n, (1, 99))
    return np.clip((n - lo) / (hi - lo), 0, 1)


def textures() -> None:
    mist = smooth(fbm(1024, 384, 1.9), 0.34, 0.95)
    fade = np.sin(np.linspace(0, np.pi, 384))[:, None] ** 1.4
    a = (mist * fade * 255).astype(np.uint8)
    img = Image.new("RGBA", (1024, 384), (176, 190, 222, 0))
    img.putalpha(Image.fromarray(a))
    save(img, "mist", 60)

    grain = np.clip(128 + RNG.standard_normal((200, 200)) * 34, 0, 255).astype(np.uint8)
    Image.fromarray(grain).save(OUT / "grain.png", optimize=True)
    print(f"  grain.png {(OUT / 'grain.png').stat().st_size / 1024:.1f} KB")

    burn = (fbm(512, 512, 1.55) * 255).astype(np.uint8)
    save(Image.fromarray(burn).convert("RGB"), "noise", 90)


# ---------------------------------------------------------------- the moon
def moon(size: int = 900) -> None:
    """A moon with maria, craters, rays and limb darkening, lit slightly from upper left."""
    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)
    r = size / 2 - 1
    nx, ny = (xx - size / 2) / r, (yy - size / 2) / r
    rr = np.hypot(nx, ny)
    tex = np.full((size, size), 0.86, dtype=np.float32)

    seas = fbm(size, size, 2.3)
    # maria gather in the upper left, as they do on the real thing
    bias = np.exp(-(((nx + 0.22) ** 2) / 0.34 + ((ny + 0.2) ** 2) / 0.26))
    tex -= smooth(seas + bias * 0.55, 0.72, 1.12) * 0.3
    tex += (fbm(size, size, 1.45) - 0.5) * 0.2
    tex += (fbm(size, size, 0.9) - 0.5) * 0.08

    def crater(cx: float, cy: float, cr: float, depth: float) -> None:
        x0, x1 = max(0, int(cx - cr * 2)), min(size, int(cx + cr * 2) + 1)
        y0, y1 = max(0, int(cy - cr * 2)), min(size, int(cy + cr * 2) + 1)
        dx, dy = xx[y0:y1, x0:x1] - cx, yy[y0:y1, x0:x1] - cy
        d = np.hypot(dx, dy) / cr
        slope = (dx + dy) / (cr * 1.414)
        bowl = np.clip(1 - d, 0, 1) ** 0.4 * (slope * 0.9)
        rim = np.exp(-((d - 1.05) / 0.2) ** 2) * (-slope * 1.0 + 0.25)
        tex[y0:y1, x0:x1] += (bowl + rim) * depth

    for _ in range(520):
        cr = float(2 + RNG.pareto(2.1) * 3.4)
        if cr > 44:
            continue
        crater(RNG.uniform(0, size), RNG.uniform(0, size), cr, float(RNG.uniform(0.05, 0.13)))

    # one young crater with bright ejecta rays near the bottom
    cx, cy = size * 0.57, size * 0.79
    ang = np.arctan2(yy - cy, xx - cx)
    dist = np.hypot(xx - cx, yy - cy) / size
    rays = np.clip(np.sin(ang * 13) * np.sin(ang * 7 + 1.7), 0, 1) ** 1.5
    tex += rays * np.exp(-dist / 0.19) * 0.22 + np.exp(-dist / 0.025) * 0.25
    crater(cx, cy, 16, 0.2)

    z = np.sqrt(np.clip(1 - rr**2, 0, 1))
    shade = 0.62 + 0.38 * z**0.55
    shade *= 0.93 + 0.12 * np.clip(-(nx * 0.6 + ny * 0.5), -0.6, 1)
    v = np.clip(tex * shade, 0, 1)
    cold, warm = np.array([92, 108, 162], np.float32), np.array([250, 251, 255], np.float32)
    k = smooth(v, 0.3, 0.98)[..., None]
    rgb = cold * (1 - k) + warm * k
    alpha = np.clip((1 - rr) * r + 0.5, 0, 1)
    save(Image.fromarray(np.dstack([rgb, alpha * 255]).astype(np.uint8), "RGBA"), "moon", 84)


if __name__ == "__main__":
    for step in (backgrounds, ronin, ink, relics, door_rings, textures, moon):
        print(step.__name__)
        step()
    total = sum(p.stat().st_size for p in OUT.iterdir())
    print(f"total public/art: {total / 1024 / 1024:.2f} MB")
