import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONFIG_DIR = ROOT / "config"
DATA_DIR = ROOT / "data"


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def save_json(path, obj):
    with open(path, "w", encoding="utf-8") as f:
        json.dump(obj, f, ensure_ascii=False, indent=2)
        f.write("\n")


def load_jsonl(path):
    rows = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line:
                rows.append(json.loads(line))
    return rows


def load_kols(directory=None):
    directory = Path(directory or DATA_DIR / "kols")
    kols = []
    for p in sorted(directory.glob("*.json")):
        k = load_json(p)
        k.setdefault("_path", str(p))
        kols.append(k)
    return kols


def load_pricing(path=None):
    return load_json(path or CONFIG_DIR / "pricing.json")


def load_collab(path=None):
    return load_json(path or CONFIG_DIR / "collab_types.json")


def load_funnel(path=None):
    return load_json(path or CONFIG_DIR / "funnel.json")


def load_weight(path=None):
    return load_json(path or CONFIG_DIR / "weight.json")
