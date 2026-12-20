"""Phase 8/10: run the documented experiments, N at a time, skipping any already finished.
python -m src.run_experiments --stage compare     (4 architectures + one-factor-at-a-time tuning + probes)
python -m src.run_experiments --stage cv --runs base lr_3e-4   (5-fold grouped CV of finalists)"""
import argparse
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor

from .common import ML_ROOT

EXPERIMENTS = {  # everything not listed keeps the value in configs/config.yaml
    "base": [],
    "arch_custom_cnn": ["--set", "architecture=custom_cnn"],
    "arch_efficientnetb0": ["--set", "architecture=efficientnetb0"],
    "arch_resnet50": ["--set", "architecture=resnet50"],
    "size_224": ["--size", "224"],
    "size_512": ["--size", "512"],
    "lr_3e-4": ["--set", "finetune_learning_rate=0.0003"],
    "lr_3e-5": ["--set", "finetune_learning_rate=0.00003"],
    "dropout_0.5": ["--set", "dropout=0.5"],
    "batch_8": ["--set", "batch_size=8"],
    "optimizer_sgd": ["--set", "optimizer=sgd", "finetune_learning_rate=0.003", "head_learning_rate=0.01"],
    "finetune_all": ["--set", "finetune_fraction=1.0"],
}
PROBES = ("mobilenetv2", "efficientnetb0", "resnet50")


def execute(job):
    name, args, done = job
    if done.exists():
        return name, 0, 0.0
    start = time.time()
    with open(ML_ROOT / f"logs/console_{name}.log", "w", encoding="utf-8") as f:
        code = subprocess.run([sys.executable, *args], cwd=ML_ROOT, stdout=f, stderr=f).returncode
    print(f"{name}: exit {code}, {time.time() - start:.0f}s", flush=True)
    return name, code, time.time() - start


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--stage", choices=["compare", "cv"], required=True)
    ap.add_argument("--runs", nargs="*", default=[], choices=list(EXPERIMENTS))
    ap.add_argument("--parallel", type=int, default=2, help="use 1 with 8 GB RAM or less")
    a = ap.parse_args()
    res = ML_ROOT / "results/training"
    (ML_ROOT / "logs").mkdir(exist_ok=True)
    if a.stage == "compare":
        jobs = [(n, ["-m", "src.train", "--run", n, *x], res / n / "summary.json") for n, x in EXPERIMENTS.items()]
        jobs += [(f"probe_{p}", ["-m", "src.feature_probe", "--arch", p], res / f"probes/{p}.json") for p in PROBES]
    else:
        jobs = [(f"cv_{n}_fold{k}", ["-m", "src.train", "--run", f"cv_{n}_fold{k}", "--fold", str(k), *EXPERIMENTS[n]],
                 res / f"cv_{n}_fold{k}/summary.json") for n in a.runs for k in range(5)]
    with ThreadPoolExecutor(a.parallel) as pool:
        failed = [n for n, code, _ in pool.map(execute, jobs) if code]
    print("FAILED: " + ", ".join(failed) if failed else "all experiments finished")
    sys.exit(bool(failed))


if __name__ == "__main__":
    main()
