"""Phase 8: four architectures sharing one interface (RGB 0-255 in, class probability out)."""
import keras
from keras import layers

ARCHITECTURES = ("custom_cnn", "mobilenetv2", "mobilenetv3large", "efficientnetb0", "resnet50")


@keras.saving.register_keras_serializable("manyam")
class BackbonePreprocess(layers.Layer):
    """Scaling each pretrained backbone expects; lives in the saved model."""

    def __init__(self, mode, **kw):
        super().__init__(**kw)
        self.mode = mode

    def call(self, x):
        if self.mode == "resnet50":  # BGR, ImageNet mean removed
            return x[..., ::-1] - keras.ops.convert_to_tensor([103.939, 116.779, 123.68], dtype=x.dtype)
        if self.mode in ("efficientnetb0", "mobilenetv3large"):  # Built-in rescaling expects [0, 255]
            return x
        return x / 127.5 - 1.0  # custom_cnn, mobilenetv2

    def compute_output_shape(self, shape):
        return shape

    def get_config(self):
        return {**super().get_config(), "mode": self.mode}


def build_data_augmentation(name="data_augmentation"):
    """On-the-fly augmentation (runs only when training=True)."""
    return keras.Sequential([
        layers.RandomFlip("horizontal_and_vertical"),
        layers.RandomRotation(0.5),   # up to 180° in either direction
        layers.RandomZoom(0.1),       # mild ±10% zoom
        layers.RandomContrast(0.1),   # slight staining/lighting variation
    ], name=name)


def build_model(arch, size, n_classes, dropout=0.3, l2=1e-4, weights="imagenet", use_augmentation=False):
    """Returns (model, backbone layers). Layer 'feature_map' is the Grad-CAM target."""
    if arch not in ARCHITECTURES:
        raise ValueError(f"arch must be one of {ARCHITECTURES}")
    inp = keras.Input((size, size, 3), name="image")
    augmented = build_data_augmentation()(inp) if use_augmentation else inp
    x = BackbonePreprocess(arch, name="preprocess")(augmented)
    if arch == "custom_cnn":
        backbone = []
        for f in (24, 48, 96, 128, 160):
            x = layers.Conv2D(f, 3, padding="same", use_bias=False, kernel_regularizer=keras.regularizers.l2(l2))(x)
            x = layers.BatchNormalization(momentum=0.9)(x)
            x = layers.ReLU()(x)
            x = layers.MaxPooling2D()(x)
    else:
        cls = {
            "mobilenetv2": keras.applications.MobileNetV2,
            "mobilenetv3large": keras.applications.MobileNetV3Large,
            "efficientnetb0": keras.applications.EfficientNetB0,
            "resnet50": keras.applications.ResNet50,
        }[arch]
        base = cls(include_top=False, weights=weights, input_tensor=x)
        backbone, x = [l for l in base.layers if l.name not in ("image", "data_augmentation", "preprocess")], base.output
    x = layers.Activation("linear", name="feature_map")(x)
    x = layers.GlobalAveragePooling2D(name="pool")(x)
    x = layers.Dropout(dropout, name="dropout")(x)
    binary = n_classes == 2
    out = layers.Dense(1 if binary else n_classes, activation="sigmoid" if binary else "softmax",
                       kernel_regularizer=keras.regularizers.l2(l2), name="probability")(x)
    return keras.Model(inp, out, name=arch), backbone


def build_mobilenetv3_augmented_model(num_classes=3, input_size=224, dropout=0.3, weights="imagenet"):
    """Build MobileNetV3-Large with on-the-fly data_augmentation for 3-class RBC morphology."""
    data_augmentation = build_data_augmentation()
    base_model = keras.applications.MobileNetV3Large(
        input_shape=(input_size, input_size, 3),
        include_top=False,
        weights=weights,
    )
    base_model.trainable = False

    inputs = keras.Input(shape=(input_size, input_size, 3), name="image")
    x = data_augmentation(inputs)
    # MobileNetV3 expects [0, 255] pixels and includes its own rescaling
    x = base_model(x, training=False)
    x = layers.GlobalAveragePooling2D(name="pool")(x)
    x = layers.Dropout(dropout, name="dropout")(x)
    outputs = layers.Dense(num_classes, activation="softmax", name="probability")(x)
    return keras.Model(inputs, outputs, name="mobilenetv3large_augmented")


def set_trainable(backbone, fraction):
    """Unfreeze the top `fraction`. BatchNorm stays frozen: batches are too small to re-estimate it."""
    cut = round(len(backbone) * (1 - fraction))
    for i, l in enumerate(backbone):
        l.trainable = i >= cut and not isinstance(l, layers.BatchNormalization)


def compile_model(model, optimizer, lr):
    opts = {"adam": keras.optimizers.Adam, "adamw": keras.optimizers.AdamW,
            "sgd": lambda lr: keras.optimizers.SGD(lr, momentum=0.9, nesterov=True)}
    binary = model.output_shape[-1] == 1
    model.compile(optimizer=opts[optimizer](lr),
                  loss="binary_crossentropy" if binary else "sparse_categorical_crossentropy",
                  metrics=[], weighted_metrics=["accuracy"] + ([keras.metrics.AUC(name="auc")] if binary else []))
    return model
