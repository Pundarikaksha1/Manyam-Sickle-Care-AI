"""Phase 15 checks (stdlib unittest).  From ml/:  python -m unittest -v tests.test_pipeline"""
import io
import time
import unittest

import numpy as np
import pandas as pd
from fastapi.testclient import TestClient
from PIL import Image

from api.app import app
from src.augmentation import augment
from src.common import load_config, load_rgb, resolve
from src.data_loader import load_images, load_split
from src.predict import MAX_BYTES
from src.preprocessing import preprocess

CFG = load_config()
CLEAN = resolve(CFG, "processed") / "clean"


def encode(arr, fmt):
    b = io.BytesIO()
    Image.fromarray(arr).save(b, fmt)
    return b.getvalue()


class Data(unittest.TestCase):
    def test_no_field_or_file_in_two_splits(self):
        df = load_split(CFG)
        self.assertEqual(df.groupby("field").split.nunique().max(), 1)
        self.assertFalse(df.duplicated("sha256").any())
        self.assertEqual(df.groupby("field").label.nunique().max(), 1)

    def test_originals_unchanged(self):
        import hashlib
        inv = pd.read_csv(resolve(CFG, "results") / "eda/image_inventory.csv")
        raw = resolve(CFG, "raw_dataset")
        self.assertEqual(sum(1 for p in raw.rglob("*") if p.is_file()), len(inv))
        for r in inv.itertuples():
            self.assertEqual(hashlib.sha256((raw / r.path).read_bytes()).hexdigest(), r.sha256)

    def test_preprocess_shape_and_determinism(self):
        im = load_rgb(CLEAN / load_split(CFG, "train").path[0])
        a, b = preprocess(im, 384), preprocess(im, 384)
        self.assertEqual((a.shape, a.dtype), ((384, 384, 3), np.uint8))
        np.testing.assert_array_equal(a, b)
        with self.assertRaises(ValueError):
            preprocess(im[..., 0], 384)

    def test_augment_keeps_shape_and_input(self):
        x = np.random.default_rng(0).integers(0, 255, (96, 96, 3), np.uint8)
        c = x.copy()
        y = augment(x, CFG["augmentation"], np.random.default_rng(1))
        self.assertEqual((y.shape, y.dtype), (x.shape, x.dtype))
        np.testing.assert_array_equal(x, c)


class Api(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.ctx = TestClient(app)
        cls.client = cls.ctx.__enter__()
        cls.test = pd.read_csv(resolve(CFG, "results") / "evaluation/test_predictions.csv")

    @classmethod
    def tearDownClass(cls):
        cls.ctx.__exit__(None, None, None)

    def send(self, data, name="x.jpg"):
        return self.client.post("/predict", files={"file": (name, data)})

    def rejected(self, data, text, name="x.jpg"):
        r = self.send(data, name)
        self.assertEqual(r.status_code, 422, r.text)
        self.assertEqual(r.json()["status"], "error")
        self.assertIn(text, r.json()["error"])

    def test_health_and_info(self):
        self.assertEqual(self.client.get("/health").json()["status"], "ok")
        self.assertEqual(self.client.get("/model-info").json()["model_version"], CFG["model_version"])

    def test_api_matches_offline_evaluation(self):
        """Training/evaluation and the API must preprocess identically (6 images of each class)."""
        for r in self.test.groupby("label").head(6).itertuples():
            j = self.send((CLEAN / r.path).read_bytes()).json()
            self.assertEqual(j["status"], "success")
            self.assertAlmostEqual(j["class_probabilities"]["positive"], r.prob, delta=2e-3)
            self.assertAlmostEqual(sum(j["class_probabilities"].values()), 1, delta=1e-3)
            self.assertEqual(j["predicted_class"], "positive" if r.predicted else "negative")
            self.assertIn("does not diagnose", j["disclaimer"])

    def test_bad_inputs(self):
        good = (CLEAN / self.test.path[0]).read_bytes()
        self.rejected(b"", "empty")
        self.rejected(b"not an image", "not a readable image")
        self.rejected(good[: len(good) // 2], "corrupted")
        self.rejected(encode(np.zeros((300, 300, 3), np.uint8), "GIF"), "Unsupported format", "x.jpg")
        self.rejected(encode(np.full((300, 300, 3), 200, np.uint8), "PNG"), "blank")
        self.rejected(encode(np.zeros((50, 50, 3), np.uint8), "PNG"), "too small")
        self.rejected(good + b"0" * MAX_BYTES, "10 MB")
        self.assertEqual(self.client.post("/predict").status_code, 422)

    def test_png_gray_and_alpha_are_accepted(self):
        im = Image.open(CLEAN / self.test.path[0])
        for mode in ("L", "RGBA"):
            b = io.BytesIO()
            im.convert(mode).save(b, "PNG")
            self.assertEqual(self.send(b.getvalue(), "x.png").status_code, 200)

    def test_uncropped_photo_gives_warning(self):
        noise = np.random.default_rng(0).integers(0, 255, (400, 400, 3), np.uint8)
        self.assertTrue(self.send(encode(noise, "PNG")).json()["warnings"])

    def test_speed(self):
        data = (CLEAN / self.test.path[0]).read_bytes()
        self.send(data)
        t = time.perf_counter()
        for _ in range(10):
            self.send(data)
        ms = (time.perf_counter() - t) * 100
        print(f"\nmean request time: {ms:.0f} ms")
        self.assertLess(ms, 3000)


if __name__ == "__main__":
    unittest.main()
