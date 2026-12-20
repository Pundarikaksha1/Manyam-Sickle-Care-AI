"""Phase 3: exploratory plots and a plain-language report (read-only).  Run: python -m src.eda"""
from concurrent.futures import ThreadPoolExecutor

import cv2
import matplotlib
import numpy as np
import pandas as pd

from .common import get_logger, load_config, load_rgb, resolve, workers
from .preprocessing import preprocess

matplotlib.use("Agg")
import matplotlib.pyplot as plt

COL = {"Negatives": "#2a78d6", "Positives": "#eb6834"}
plt.rcParams.update({"axes.spines.top": False, "axes.spines.right": False, "axes.grid": True, "grid.alpha": 0.25,
                     "axes.axisbelow": True, "font.size": 10, "savefig.dpi": 130, "savefig.bbox": "tight"})


def stats(path):
    im = load_rgb(path)
    s = 500 / max(im.shape[:2])
    small = cv2.resize(im, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    g = cv2.cvtColor(small, cv2.COLOR_RGB2GRAY)
    return {"brightness": g.mean(), "contrast": g.std(), "sharpness": cv2.Laplacian(g, cv2.CV_64F).var(),
            "hist": np.stack([np.bincount(small[..., c].ravel(), minlength=256) / g.size for c in range(3)])}


def main():
    cfg, log = load_config(), get_logger("eda")
    root, out = resolve(cfg, "raw_dataset"), resolve(cfg, "results") / "eda"
    df = pd.read_csv(resolve(cfg, "processed") / "clean_manifest.csv", keep_default_na=False)
    with ThreadPoolExecutor(workers()) as pool:
        st = list(pool.map(lambda p: stats(root / p), df.path))
    for k in ("brightness", "contrast", "sharpness"):
        df[k] = [s[k] for s in st]
    hist, classes = np.stack([s["hist"] for s in st]), list(cfg["data"]["classes"])
    rng = np.random.default_rng(cfg["seed"])

    photos, kept = df["class"].value_counts()[classes], df[df.quarantine == ""]
    fields = kept.groupby("class").field.nunique()[classes]
    fig, ax = plt.subplots(1, 2, figsize=(9, 3.6))
    for a, v, t in zip(ax, (photos, fields), ("Photos in the dataset", "Distinct microscope fields after cleaning")):
        b = a.bar(classes, v, color=[COL[c] for c in classes], width=0.55)
        a.bar_label(b, [f"{n} ({n / v.sum():.0%})" for n in v])
        a.set_title(t)
        a.grid(axis="x", visible=False)
    fig.savefig(out / "class_distribution.png")

    for c in classes:  # one grid per class, different fields only
        pick = df[df["class"] == c].drop_duplicates("field").sample(12, random_state=cfg["seed"])
        fig, ax = plt.subplots(3, 4, figsize=(10, 7.8))
        for a, p in zip(ax.flat, pick.path):
            a.imshow(cv2.resize(load_rgb(root / p), (400, 400), interpolation=cv2.INTER_AREA))
            a.set_title(p.split("/")[1], fontsize=8)
            a.axis("off")
        fig.suptitle(f"{c}: 12 random fields")
        fig.savefig(out / f"grid_{c.lower()}.png")
    fig, ax = plt.subplots(2, 5, figsize=(12, 5.2))
    for r, c in enumerate(classes):
        for a, p in zip(ax[r], rng.choice(df.path[df["class"] == c], 5, replace=False)):
            a.imshow(cv2.resize(load_rgb(root / p), (400, 400), interpolation=cv2.INTER_AREA))
            a.set_title(p, fontsize=8)
            a.axis("off")
    fig.savefig(out / "sample_images.png")

    fig, ax = plt.subplots(2, 5, figsize=(13, 5.4))
    for r, c in enumerate(classes):
        im = load_rgb(root / kept.path[kept["class"] == c].iloc[0])
        crop = preprocess(im, 384)
        show = [("original", cv2.resize(im, (384, 384))), ("field crop", crop)] + \
               [(n, crop[..., i]) for i, n in enumerate(("red", "green", "blue"))]
        for a, (n, x) in zip(ax[r], show):
            a.imshow(x, cmap=None if x.ndim == 3 else "gray", vmin=0, vmax=255)
            a.set_title(f"{c}: {n}", fontsize=9)
            a.axis("off")
    fig.savefig(out / "rgb_channels.png")

    fig, ax = plt.subplots(1, 2, figsize=(10, 3.8))
    for c in classes:
        g = df[df["class"] == c]
        ax[0].scatter(g.width, g.height, s=16, alpha=0.5, color=COL[c], label=c)
        ax[1].hist(g.bytes / 1024, bins=np.linspace(0, df.bytes.max() / 1024, 40), alpha=0.6, color=COL[c], label=c)
    ax[0].set(title="Image dimensions", xlabel="width (px)", ylabel="height (px)")
    ax[1].set(title="File size", xlabel="KB", ylabel="images")
    ax[0].legend(frameon=False)
    ax[1].legend(frameon=False)
    fig.savefig(out / "image_dimensions.png")

    fig, ax = plt.subplots(1, 3, figsize=(12, 3.4), sharey=True)
    for i, n in enumerate(("red", "green", "blue")):
        for c in classes:
            ax[i].plot(np.convolve(hist[(df["class"] == c).to_numpy(), i].mean(0), np.ones(5) / 5, "same"), lw=2, color=COL[c], label=c)
        ax[i].set(title=f"{n} channel", xlabel="pixel value")
    ax[0].set_ylabel("share of pixels")
    ax[0].legend(frameon=False)
    fig.savefig(out / "pixel_distribution.png")

    fig, ax = plt.subplots(1, 3, figsize=(12, 3.4))
    for a, k in zip(ax, ("brightness", "contrast", "sharpness")):
        a.hist([df[k][df["class"] == c] for c in classes], bins=25, density=True, color=[COL[c] for c in classes], label=classes)
        a.set(title=k.capitalize(), yticks=[])
    ax[0].legend(frameon=False)
    fig.savefig(out / "image_quality.png")
    plt.close("all")

    size = df.groupby(["class", "width"]).size().sort_values(ascending=False)
    q = df[df.quarantine != ""].quarantine.value_counts()
    cams = df.groupby("class").camera.apply(lambda s: f"{(s != '').sum()} of {len(s)}")
    (out / "dataset_report.txt").write_text("\n".join([
        "DATASET REPORT (all numbers measured from the files)", "",
        f"Photos: {len(df)}; classes: 2; " + "; ".join(f"{c} {n} ({n / len(df):.1%})" for c, n in photos.items()),
        f"Width  min/mean/max: {df.width.min()} / {df.width.mean():.0f} / {df.width.max()} px",
        f"Height min/mean/max: {df.height.min()} / {df.height.mean():.0f} / {df.height.max()} px",
        "Most common widths: " + ", ".join(f"{c} {w}px x{n}" for (c, w), n in size.head(6).items()),
        f"Format: {', '.join(df.format.unique())}, {', '.join(df['mode'].unique())}; unreadable files: 0", "",
        "WHAT THIS MEANS",
        "1. Each image is a whole microscope view with many cells, not one cell. The label describes the whole view.",
        f"2. Many photos show the same view taken again, often with another phone. After cleaning, {len(kept)} photos show",
        f"   only {kept.field.nunique()} distinct views ({', '.join(f'{c} {n}' for c, n in fields.items())}). That is the true sample size.",
        "3. Positives outnumber negatives, so accuracy alone is misleading: always answering 'positive' scores "
        f"{photos['Positives'] / len(df):.0%}.",
        f"4. Camera information is stored in {cams['Negatives']} negatives but {cams['Positives']} positives. The two classes",
        "   were collected or processed differently, so a model may learn the camera instead of the cells",
        "   (see results/evaluation/shortcut_audit.json).",
        "5. Set aside (originals untouched): " + "; ".join(f"{n} x {r}" for r, n in q.items()) + ".",
        "6. There are no patient or slide identifiers, and no licence or source file in the folder.",
    ]) + "\n", encoding="utf-8")
    log.info("EDA written to %s", out)


if __name__ == "__main__":
    main()
