"""Key a subject off a flat studio backdrop (no matting model needed).

usage: cutout.py IN OUT [--shadow-below Y] [--lo N] [--hi N] [--hole N]

The two cut-outs in art-src/ were made with:
  python3 -P scripts/cutout.py art-src/ronin-stance.png art-src/ronin-cut.png --shadow-below 930 --lo 12 --hole 14
  python3 -P scripts/cutout.py art-src/katana.png art-src/katana-cut.png --lo 4 --hi 11
"""
import argparse

import numpy as np
from PIL import Image
from scipy import ndimage

p = argparse.ArgumentParser()
p.add_argument("src")
p.add_argument("out")
p.add_argument("--shadow-below", type=int, default=0, help="drop the soft neutral floor shadow under this row")
p.add_argument("--lo", type=float, default=9, help="colour distance that is certainly backdrop")
p.add_argument("--hi", type=float, default=26, help="colour distance that is certainly subject")
p.add_argument("--hole", type=int, default=60, help="smallest enclosed backdrop gap to open, in pixels")
args = p.parse_args()

rgb = np.asarray(Image.open(args.src).convert("RGB"), dtype=np.float32)
h, w, _ = rgb.shape
yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
u, v = xx / w - 0.5, yy / h - 0.5
basis = np.stack([u**i * v**j for i in range(5) for j in range(5 - i)], axis=-1)

# Backdrop model: a smooth surface fitted to the frame, refined on whatever matches it.
keep = np.zeros((h, w), bool)
keep[:24] = keep[-24:] = keep[:, :24] = keep[:, -24:] = True
for tol in (30, 18, 12, 10, 10):
    sample = np.flatnonzero(keep.ravel())[::7]
    a = basis.reshape(-1, basis.shape[-1])[sample]
    coef, *_ = np.linalg.lstsq(a, rgb.reshape(-1, 3)[sample], rcond=None)
    bg = basis @ coef
    dist = np.linalg.norm(rgb - bg, axis=2)
    keep = dist < tol

candidate = dist < args.hi
if args.shadow_below:
    lum = rgb.mean(axis=2)
    chroma = rgb.max(axis=2) - rgb.min(axis=2)
    bg_lum = bg.mean(axis=2)
    mean = ndimage.uniform_filter(lum, 5)
    smooth = np.sqrt(np.maximum(ndimage.uniform_filter(lum * lum, 5) - mean * mean, 0)) < 7  # boots are textured, shadow is not
    shadow = (yy > args.shadow_below) & (chroma < 16) & (lum > bg_lum - 100) & (lum <= bg_lum + 8) & smooth
    candidate |= shadow

labels, n = ndimage.label(candidate)
edge = np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))
backdrop = np.isin(labels, edge[edge > 0])
# enclosed gaps (between arm and body, inside hair and tassel loops): only very flat ones
flat, m = ndimage.label((dist < args.lo * 1.4) & ~backdrop)
sizes = np.bincount(flat.ravel())
backdrop |= np.isin(flat, np.flatnonzero(sizes >= args.hole)[1:])

solid = ~backdrop
# drop specks that are not attached to the subject
parts, k = ndimage.label(solid)
area = np.bincount(parts.ravel())
solid = np.isin(parts, np.flatnonzero(area >= 120)[1:])

# Soft edge: within a few pixels of the outline, opacity follows how far the colour is from backdrop.
core = ndimage.binary_erosion(solid, iterations=3)
band = ndimage.binary_dilation(solid, iterations=1) & ~core
nearest = ndimage.distance_transform_edt(~core, return_distances=False, return_indices=True)
fg = rgb[nearest[0], nearest[1]]
span = fg - bg
est = np.sum((rgb - bg) * span, axis=2) / np.maximum(np.sum(span * span, axis=2), 1)
alpha = core.astype(np.float32)
alpha[band] = np.clip(est[band], 0, 1) * np.clip((dist[band] - args.lo * 0.5) / (args.hi - args.lo), 0, 1)
alpha[backdrop & ~band] = 0

if args.shadow_below:  # leftover slivers: pale neutral pixels where only dark cloth and leather belong
    pale = (chroma < 18) & (((yy > args.shadow_below + 20) & (lum > 80)) |
                            ((yy > 700) & (lum > 115) & ndimage.binary_dilation(backdrop, iterations=6)))
    alpha[pale] = 0

# remove the backdrop colour bleeding into edge pixels
a3 = np.maximum(alpha, 0.05)[..., None]
clean = np.where(band[..., None], (rgb - (1 - a3) * bg) / a3, rgb)
clean = np.where((band & (alpha < 0.5))[..., None], fg, clean)

Image.fromarray(np.dstack([np.clip(clean, 0, 255), alpha * 255]).astype(np.uint8), "RGBA").save(args.out)
print(args.out, f"{(alpha > 0.5).mean():.1%} opaque")
