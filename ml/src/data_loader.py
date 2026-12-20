"""Phase 6: cached preprocessed images + Keras batches."""
from concurrent.futures import ThreadPoolExecutor

import keras
import numpy as np
import pandas as pd

from .augmentation import augment
from .common import load_rgb, resolve, workers
from .preprocessing import preprocess


def load_split(cfg, split=None):
    df = pd.read_csv(resolve(cfg, "splits") / "split_manifest.csv")
    return df if split is None else df[df.split.isin(np.atleast_1d(split))].reset_index(drop=True)


def load_images(cfg, df, size=None, mode=None):
    size = size or cfg["preprocessing"]["image_size"]
    mode = mode or cfg["preprocessing"]["field_mode"]
    root = resolve(cfg, "processed") / "clean"
    with ThreadPoolExecutor(workers()) as pool:
        return np.stack(list(pool.map(lambda p: preprocess(load_rgb(root / p), size, mode), df.path)))


def sample_weights(df):
    """Each field counts once (not once per photo) and both classes carry equal total weight."""
    w = 1 / df.groupby("field").path.transform("size")
    w = w / w.groupby(df.label).transform("sum")
    return (w * len(df) / df.label.nunique()).to_numpy(np.float32)


class Batches(keras.utils.PyDataset):
    """Shuffled, augmented training batches."""

    def __init__(self, x, y, w, batch, aug, seed):
        super().__init__(workers=2, use_multiprocessing=False, max_queue_size=6)
        self.x, self.y, self.w, self.batch, self.aug, self.seed, self.epoch = x, y, w, batch, aug, seed, 0
        self.on_epoch_end()

    def __len__(self):
        return int(np.ceil(len(self.x) / self.batch))

    def on_epoch_end(self):
        self.epoch += 1
        self.order = np.random.default_rng([self.seed, self.epoch]).permutation(len(self.x))

    def __getitem__(self, i):
        idx = self.order[i * self.batch:(i + 1) * self.batch]
        rng = np.random.default_rng([self.seed, self.epoch, i])
        return np.stack([augment(self.x[j], self.aug, rng) for j in idx]), self.y[idx], self.w[idx]
