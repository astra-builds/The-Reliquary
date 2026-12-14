"""Find the true centre of the concentric rings in the vault-door art."""
import numpy as np
from PIL import Image

img = np.asarray(Image.open("art-src/door.png").convert("L"), dtype=np.float32)
angles = np.linspace(0, 2 * np.pi, 360, endpoint=False)
radii = np.arange(40, 300)
cos, sin = np.cos(angles)[None, :], np.sin(angles)[None, :]
r = radii[:, None].astype(np.float32)


def score(cx: float, cy: float) -> float:
    xs = np.clip((cx + r * cos).round().astype(int), 0, img.shape[1] - 1)
    ys = np.clip((cy + r * sin).round().astype(int), 0, img.shape[0] - 1)
    profile = img[ys, xs].mean(axis=1)
    return float((np.diff(profile) ** 2).sum())


best = max((score(cx, cy), cx, cy) for cx in range(475, 531) for cy in range(485, 541))
print("centre", best[1], best[2], "score", round(best[0], 1))

# Radial profile at the best centre, to pick ring boundaries.
cx, cy = best[1], best[2]
rr = np.arange(20, 500)[:, None].astype(np.float32)
xs = np.clip((cx + rr * cos).round().astype(int), 0, img.shape[1] - 1)
ys = np.clip((cy + rr * sin).round().astype(int), 0, img.shape[0] - 1)
profile = img[ys, xs].mean(axis=1)
peaks = [
    (int(20 + i), round(float(profile[i]), 1))
    for i in range(3, len(profile) - 3)
    if profile[i] == profile[i - 3 : i + 4].max() and profile[i] > profile[i - 3 : i + 4].min() + 5
]
print("bright ring radii", peaks)
