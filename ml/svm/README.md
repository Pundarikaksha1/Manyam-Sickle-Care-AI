# MobileNetV3-Small + RBF SVM Pipeline

Lightweight transfer-learning feature extractor (`MobileNetV3-Small` 576-dim features) paired with `StandardScaler + SVC(kernel="rbf")`.

## Folder Layout

```text
ml/svm/
├── data/
│   ├── train/   # e.g. circular/, elongated/ (gitignored)
│   └── val/     # e.g. circular/, elongated/ (gitignored)
├── models/
│   └── mobilenetv3_svm.joblib
├── train_mobilenetv3_svm.py
├── predict_mobilenetv3_svm.py
└── requirements.txt
```

## Train & Evaluate

```bash
pip install -r ml/svm/requirements.txt
python -m ml.svm.train_mobilenetv3_svm --data-dir ml/svm/data --output ml/svm/models/mobilenetv3_svm.joblib
```

## Predict on a Single Image

```bash
python -m ml.svm.predict_mobilenetv3_svm path/to/smear.jpg
```
