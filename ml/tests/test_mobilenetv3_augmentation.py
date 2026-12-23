"""Unit tests for on-the-fly Keras data augmentation and MobileNetV3Large integration."""

from __future__ import annotations

import os
import sys
import unittest
from pathlib import Path

os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "2")
os.environ.setdefault("TF_ENABLE_ONEDNN_OPTS", "0")

import numpy as np

ML_ROOT = Path(__file__).resolve().parents[1]
if str(ML_ROOT) not in sys.path:
    sys.path.insert(0, str(ML_ROOT))

from src.model import (
    ARCHITECTURES,
    build_data_augmentation,
    build_mobilenetv3_augmented_model,
    build_model,
)


class TestMobileNetV3Augmentation(unittest.TestCase):
    def test_augmentation_is_training_only(self):
        aug = build_data_augmentation()
        x = np.random.default_rng(7).uniform(0.0, 255.0, size=(2, 224, 224, 3)).astype(np.float32)

        eval_a = np.asarray(aug(x, training=False))
        eval_b = np.asarray(aug(x, training=False))
        np.testing.assert_allclose(eval_a, x, atol=1e-5)
        np.testing.assert_allclose(eval_b, x, atol=1e-5)

        train_a = np.asarray(aug(x, training=True))
        self.assertEqual(train_a.shape, x.shape)
        self.assertFalse(np.allclose(train_a, x))

    def test_build_model_supports_mobilenetv3large_with_augmentation(self):
        self.assertIn("mobilenetv3large", ARCHITECTURES)
        model, backbone = build_model("mobilenetv3large", 224, 3, dropout=0.3, weights=None, use_augmentation=True)
        self.assertTrue(len(backbone) > 0)
        self.assertEqual(model.output_shape, (None, 3))
        self.assertIn("feature_map", [layer.name for layer in model.layers])

        x = np.random.default_rng(1).uniform(0.0, 255.0, size=(2, 224, 224, 3)).astype(np.float32)
        probs = np.asarray(model(x, training=False))
        self.assertEqual(probs.shape, (2, 3))
        np.testing.assert_allclose(probs.sum(axis=-1), np.ones(2), atol=1e-5)

    def test_augmented_3class_mobilenetv3_helper(self):
        model = build_mobilenetv3_augmented_model(num_classes=3, input_size=224, dropout=0.3, weights=None)
        x = np.random.default_rng(2).uniform(0.0, 255.0, size=(1, 224, 224, 3)).astype(np.float32)
        p1 = np.asarray(model(x, training=False))
        p2 = np.asarray(model(x, training=False))
        np.testing.assert_allclose(p1, p2, atol=1e-6)
        self.assertEqual(p1.shape, (1, 3))
        self.assertAlmostEqual(float(p1.sum()), 1.0, places=5)


if __name__ == "__main__":
    unittest.main()
