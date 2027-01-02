"""Validate the saved experiment summaries without downloading third-party data."""
import json
from pathlib import Path

from server import Import

ROOT = Path(__file__).resolve().parents[1]


def read(name):
    return json.loads((ROOT / name).read_text(encoding="utf8"))


def test_paired_windows_and_release_defaults():
    experiment = read("eval/window_comparison.json")
    release = read("eval/metrics.json")["Graph + behaviour"]
    defaults = Import(csv="header")
    assert defaults.window == 45 and defaults.use_device and defaults.fan == 3
    assert experiment["threshold"] == release["threshold"]
    for key in ("tp", "fp", "fn", "tn"):
        assert experiment["demo"]["45"][key] == release[key]
    for cohort, size in [("original", 3), ("additional", 10)]:
        for pace in ("fast", "slow"):
            group = experiment[cohort][pace]
            assert len(group["seeds"]) == size
            for window in ("45", "90"):
                total = group["totals"][window]
                assert sum(total.values()) == 500 * size
                assert total["tp"] + total["fn"] == 39 * size
                for key, value in total.items():
                    assert value == sum(run[window][key] for run in group["seeds"].values())


def test_paysim_counts_and_cutoffs():
    report = read("eval/paysim.json")
    assert sum(b["rows"] for b in report["blocks"]) == report["eligible"]
    assert len(report["blocks"]) == 12
    models = read("models/metrics.json")["models"]
    for name, result in report["results"].items():
        key = "Graph + behaviour" + (" (no device)" if name == "no_device" else "")
        assert result["cutoff"] == models[key]["threshold"]
        assert result["tp"] + result["fn"] == report["positive_senders"]
        assert sum(result[k] for k in ("tp", "fp", "fn", "tn")) == report["senders"]
        if result["max_score"] < result["cutoff"]:
            assert result["tp"] + result["fp"] == 0
            assert result["precision"] is None
