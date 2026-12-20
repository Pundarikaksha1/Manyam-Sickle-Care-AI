"""Phase 5: 70/15/15 split, stratified by class, keeping each microscope field in ONE split.
Run: python -m src.data_splitting"""
import pandas as pd
from sklearn.model_selection import StratifiedGroupKFold

from .common import get_logger, load_config, resolve, save_json


def main():
    cfg, log = load_config(), get_logger("data_splitting")
    df = pd.read_csv(resolve(cfg, "processed") / "clean_manifest.csv", keep_default_na=False)
    df = df[df.quarantine == ""].reset_index(drop=True)
    df["label"] = df["class"].map({c: i for i, c in enumerate(cfg["data"]["classes"])})
    s, k = cfg["split"], 20
    n_test, n_val = round(s["test"] * k), round(s["val"] * k)
    df["split"] = "train"
    folds = StratifiedGroupKFold(k, shuffle=True, random_state=cfg["seed"]).split(df, df.label, df.field)
    for i, (_, idx) in enumerate(folds):
        if i < n_test + n_val:
            df.loc[idx, "split"] = "test" if i < n_test else "val"
    assert df.groupby("field").split.nunique().max() == 1, "field leaked across splits"
    assert not df.duplicated("sha256").any()
    out = resolve(cfg, "splits")
    out.mkdir(parents=True, exist_ok=True)
    cols = ["path", "class", "label", "field", "split", "sha256"]
    df[cols].to_csv(out / "split_manifest.csv", index=False)
    for name, g in df.groupby("split"):
        g[cols].to_csv(out / f"{name}.csv", index=False)
    summary = {"seed": cfg["seed"], "method": f"StratifiedGroupKFold({k}) grouped by microscope field",
               "limitation": "No patient/slide IDs exist; different fields of one patient may still cross splits.",
               "splits": {n: {"images": len(g), "fields": g.field.nunique(),
                              "images_per_class": g["class"].value_counts().to_dict(),
                              "fields_per_class": g.groupby("class").field.nunique().to_dict()}
                          for n, g in df.groupby("split")}}
    save_json(summary, out / "split_summary.json")
    log.info("%s", summary)


if __name__ == "__main__":
    main()
