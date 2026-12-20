"""Phase 7: originals next to augmented versions.  Run: python -m src.augmentation_preview"""
import matplotlib
import numpy as np

from .augmentation import augment
from .common import load_config, resolve
from .data_loader import load_images, load_split

matplotlib.use("Agg")
import matplotlib.pyplot as plt

cfg = load_config()
df = load_split(cfg, "train").groupby("label").sample(2, random_state=cfg["seed"])
rng = np.random.default_rng(cfg["seed"])
fig, ax = plt.subplots(4, 6, figsize=(13, 9))
for row, x, p in zip(ax, load_images(cfg, df), df.path):
    for i, a in enumerate(row):
        a.imshow(x if i == 0 else augment(x, cfg["augmentation"], rng))
        a.set_title(p if i == 0 else f"augmented {i}", fontsize=8)
        a.axis("off")
fig.tight_layout()
fig.savefig(resolve(cfg, "results") / "eda/augmentation_preview.png", dpi=110)
