"""Frozen-model PaySim check. Run python eval/paysim.py /path/to/paysim1.zip."""
import hashlib
import json
import sys
from pathlib import Path

import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from pipeline import analyse, cols, NODEV_COLS
from adapter import load_model, load_threshold


def evaluate(path):
    with path.open("rb") as f:
        digest = hashlib.file_digest(f, "sha256").hexdigest()
    chunks = []
    total = 0
    for chunk in pd.read_csv(path, chunksize=200_000,
                             usecols=["step", "type", "amount", "nameOrig", "nameDest", "isFraud"]):
        total += len(chunk)
        keep = chunk.step.between(1, 24) & chunk.type.isin(["TRANSFER", "CASH_OUT"])
        chunks.append(chunk.loc[keep].copy())
    raw = pd.concat(chunks, ignore_index=True)
    valid = raw.amount.between(0.01, 1e10) & raw.nameOrig.ne(raw.nameDest)
    rows = raw.loc[valid].copy()
    # Labels are never part of the graph, features, thresholds or model choice.
    data = rows[["nameOrig", "nameDest", "amount"]].rename(
        columns={"nameOrig": "source", "nameDest": "target"})
    data["minute"] = (rows.step - 1) * 60
    data["beneficiary"] = data.target
    data["device"] = "unknown_" + data.index.astype(str)
    artifacts = ROOT / "models"
    metrics = json.loads((artifacts / "metrics.json").read_text(encoding="utf8"))
    configs = {
        "release": (load_model(artifacts / "graph.json"), cols, load_threshold(artifacts / "metrics.json")),
        "no_device": (load_model(artifacts / "nodev.json"), NODEV_COLS,
                      metrics["models"]["Graph + behaviour (no device)"]["threshold"]),
    }
    flagged = {name: set() for name in configs}
    blocks = []
    maxima = {name: 0.0 for name in configs}
    for i, part in data.groupby(data.minute // 120):
        x, graph = analyse(part, window=45, fan=3)
        senders = x.loc[part.source.unique()]
        for name, (model, features, cutoff) in configs.items():
            scores = model.predict_proba(senders[features])[:, 1]
            maxima[name] = max(maxima[name], float(scores.max()))
            flagged[name].update(senders.index[scores >= cutoff])
        blocks.append(dict(start_step=int(2*i+1), rows=len(part), truncated=graph["truncated"]))
        print(blocks[-1], flush=True)
        del x, graph, senders
    truth = rows.groupby("nameOrig").isFraud.max()
    pos = set(truth.index[truth == 1])
    results = {}
    for name, ids in flagged.items():
        tp, fp = len(pos & ids), len(ids - pos)
        results[name] = dict(cutoff=float(configs[name][2]), max_score=maxima[name], tp=tp, fp=fp, fn=len(pos)-tp,
                             tn=len(truth)-len(pos)-fp, precision=tp/len(ids) if ids else None,
                             recall=tp/len(pos), false_positive_rate=fp/(len(truth)-len(pos)))
    return dict(source="https://www.kaggle.com/datasets/ealaxi/paysim1", sha256=digest,
                full_rows=total, selected_rows=len(raw), eligible=len(rows), senders=len(truth),
                positive_senders=len(pos), positive_transactions=int(rows.isFraud.sum()),
                repeat_senders=int((rows.nameOrig.value_counts() > 1).sum()),
                senders_also_receiving=len(set(rows.nameOrig) & set(rows.nameDest)),
                positive_senders_also_receiving=len(pos & set(rows.nameDest)),
                results=results, blocks=blocks)


if __name__ == "__main__":
    result = evaluate(Path(sys.argv[1]))
    print(result["results"])
    Path(__file__).with_suffix(".json").write_text(json.dumps(result, indent=2)+"\n", encoding="utf8")
