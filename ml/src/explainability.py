"""Phase 12: Grad-CAM heatmaps for the final model.  Run: python -m src.explainability
Heatmaps show where the network looked. They do not prove that it looked for the right reason."""
import cv2
import matplotlib
import numpy as np
import pandas as pd

from .common import get_logger, load_config, resolve

matplotlib.use("Agg")
import matplotlib.pyplot as plt


def grad_cam(model, image):
    """Evidence FOR the positive class, 0..1, at input resolution."""
    import keras
    import tensorflow as tf
    tap = keras.Model(model.input, [model.get_layer("feature_map").output, model.output])
    with tf.GradientTape() as tape:
        fmap, prob = tap(image[None].astype(np.float32), training=False)
        tape.watch(fmap)
        p = tf.clip_by_value(prob[0, 0], 1e-6, 1 - 1e-6)
        score = tf.math.log(p / (1 - p))  # logit: avoids vanishing gradients at p near 0 or 1
    g = tape.gradient(score, fmap)
    if g is None:
        raise RuntimeError("no gradient reached the feature map")
    cam = np.maximum((fmap[0].numpy() * g[0].numpy().mean((0, 1))).sum(-1), 0)
    cam = cv2.resize(cam / (cam.max() + 1e-9), image.shape[1::-1], interpolation=cv2.INTER_CUBIC)
    return np.clip(cam, 0, 1), float(prob[0, 0])


def main():
    from .data_loader import load_images
    from .predict import Predictor
    cfg, log = load_config(), get_logger("explainability")
    pr = Predictor()
    run_cfg = {**cfg, "preprocessing": pr.meta["preprocessing"]}
    df = pd.read_csv(resolve(cfg, "results") / "evaluation/test_predictions.csv").drop_duplicates(["field", "predicted"])
    out = resolve(cfg, "results") / "interpretability"
    out.mkdir(parents=True, exist_ok=True)
    groups = {"true_positive": (1, 1), "false_negative": (1, 0), "true_negative": (0, 0), "false_positive": (0, 1)}
    for name, (lab, pred) in groups.items():
        g = df[(df.label == lab) & (df.predicted == pred)]
        (out / f"gradcam_{name}.png").unlink(missing_ok=True)
        if g.empty:
            log.info("%s: none in the test set", name)
            continue
        g = g.sample(min(4, len(g)), random_state=cfg["seed"])
        fig, ax = plt.subplots(2, len(g), figsize=(3.4 * len(g), 7), squeeze=False)
        for col, x, p in zip(ax.T, load_images(run_cfg, g), g.path):
            cam, prob = grad_cam(pr.model, x)
            col[0].imshow(x)
            col[0].set_title(f"{p}\nP(positive)={prob:.2f}", fontsize=8)
            col[1].imshow(x)
            col[1].imshow(cam, cmap="inferno", alpha=0.45, vmin=0, vmax=1)
            for a in col:
                a.axis("off")
        fig.suptitle(f"{name.replace('_', ' ')}: evidence for 'positive' (not proof of correct reasoning)", fontsize=9)
        fig.tight_layout()
        fig.savefig(out / f"gradcam_{name}.png", dpi=110)
        plt.close(fig)
    log.info("saved to %s", out)


if __name__ == "__main__":
    main()
