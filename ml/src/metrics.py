"""Binary metrics at image level and at microscope-field level (mean over photos of a field)."""
import numpy as np
from sklearn.metrics import average_precision_score, confusion_matrix, roc_auc_score


def to_fields(df, prob):
    g = df.assign(prob=prob).groupby("field").agg(label=("label", "first"), prob=("prob", "mean"))
    return g.label.to_numpy(), g.prob.to_numpy()


def binary_metrics(y, p, thr):
    tn, fp, fn, tp = confusion_matrix(y, p >= thr, labels=[0, 1]).ravel()
    div = lambda a, b: float(a / b) if b else float("nan")
    return {"n": len(y), "threshold": float(thr), "accuracy": div(tp + tn, len(y)), "precision": div(tp, tp + fp),
            "recall_sensitivity": div(tp, tp + fn), "specificity": div(tn, tn + fp), "f1": div(2 * tp, 2 * tp + fp + fn),
            "balanced_accuracy": (div(tp, tp + fn) + div(tn, tn + fp)) / 2,
            "roc_auc": float(roc_auc_score(y, p)), "pr_auc": float(average_precision_score(y, p)),
            "tp": int(tp), "tn": int(tn), "fp": int(fp), "fn": int(fn)}


def pick_threshold(y, p):
    """Threshold with best balanced accuracy; ties go to the lower one (fewer false negatives)."""
    u = np.unique(p)
    cand = np.r_[(u[:-1] + u[1:]) / 2, 0.5]
    score = [((p[y == 1] >= t).mean() + (p[y == 0] < t).mean()) / 2 for t in cand]
    return float(cand[np.flatnonzero(np.isclose(score, max(score)))].min())


def bootstrap_ci(y, p, thr, seed=42, n=2000):
    """95% intervals from resampling (use on field-level data, where rows are independent)."""
    rng, rows = np.random.default_rng(seed), []
    pos, neg = np.flatnonzero(y == 1), np.flatnonzero(y == 0)
    for _ in range(n):
        i = np.r_[rng.choice(pos, len(pos)), rng.choice(neg, len(neg))]
        m = binary_metrics(y[i], p[i], thr)
        rows.append([m[k] for k in ("accuracy", "recall_sensitivity", "specificity", "f1", "roc_auc")])
    lo, hi = np.percentile(rows, [2.5, 97.5], axis=0)
    return {k: [round(float(a), 3), round(float(b), 3)]
            for k, a, b in zip(("accuracy", "recall_sensitivity", "specificity", "f1", "roc_auc"), lo, hi)}
