"""Paired 45/90-minute sensitivity check on fixed synthetic fixtures."""
import json
from pathlib import Path

import pandas as pd
from stress import scenario, ROOT
from adapter import load_model, load_threshold
from pipeline import analyse, cols


def run():
    model = load_model(ROOT / "models/graph.json")
    cutoff = load_threshold(ROOT / "models/metrics.json")

    def compare(data, positives):
        result = {}
        for window in (45, 90):
            features, graph = analyse(data, window=window, fan=3)
            scores = model.predict_proba(features[cols])[:, 1]
            alerts = set(features.index[scores >= cutoff])
            assert positives <= set(features.index)
            result[str(window)] = dict(tp=len(alerts & positives), fp=len(alerts - positives),
                                       fn=len(positives - alerts), tn=len(features)-len(positives | alerts),
                                       truncated=graph["truncated"])
        return result

    samples = ROOT / "samples"
    ledger = pd.read_csv(samples / "Tracewise-Demo-Ledger.csv").drop(columns="tx")
    labels = pd.read_csv(samples / "Tracewise-Demo-Labels.csv")
    results = {"threshold": float(cutoff), "demo": compare(ledger, set(labels[labels.label == 1].account))}
    for name, seeds in [("original", [723, 881, 997]), ("additional", range(9201, 9211))]:
        results[name] = {}
        for pace in ("fast", "slow"):
            by_seed = {}
            for seed in seeds:
                data, positives, _ = scenario(seed, slow=pace == "slow", shared_ring_devices=True)
                by_seed[seed] = compare(data, positives)
            totals = {w: {key: sum(item[w][key] for item in by_seed.values())
                          for key in ("tp", "fp", "fn", "tn")} for w in ("45", "90")}
            results[name][pace] = {"totals": totals, "seeds": by_seed}
            print(name, pace, totals, flush=True)
    return results


if __name__ == "__main__":
    Path(__file__).with_suffix(".json").write_text(json.dumps(run(), indent=2)+"\n", encoding="utf8")
