"""Reproduce seed=41 ablation (rules / rules+graph / behaviour / no-device / full graph+behaviour) with ring-split checks."""
from pathlib import Path
import sys
import json
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from pipeline import analyse, fit, generate, cols, NODEV_COLS, MONO_NODEV, MONO_FULL, best_f1_threshold, score_dict

ring_ids = {}
df, truth = generate(seed=41, ring_ids=ring_ids)
truth = truth.set_index('account')
parts = [analyse(df[df.minute.between(a * 1440, b * 1440 - 1)])[0] for a, b in [(0, 24), (24, 42), (42, 60)]]
train, val, test = parts
assert len(set.union(*(set(x.index) for x in parts))) == sum(map(len, parts)), 'Account overlap across cohorts!'
ring_sets = [{ring_ids[a] for a in x.index if a in ring_ids} for x in parts]
assert not (ring_sets[0] & ring_sets[1] or ring_sets[0] & ring_sets[2] or ring_sets[1] & ring_sets[2]), 'Ring leaked across split!'
y = [truth.loc[x.index, 'label'] for x in parts]


def rules(x):
    return ((x.passThrough >= 0.8).astype(int) + (x.dwell <= 10) + (x.velocity >= 3) + (x.deviation >= 3)).to_numpy(dtype=float)


def graph_rules(x):
    return rules(x) + (2 * (x.cycle >= 3) + (x.hops >= 3) + (x.propagation >= 3)).to_numpy(dtype=float)


def boosted(fcols, mono):
    m = fit(train[fcols], y[0], mono=mono)
    return lambda x: m.predict_proba(x[fcols])[:, 1]


results = {}
specs = [
    ('Rules', rules),
    ('Rules + graph', graph_rules),
    ('Behaviour', boosted(cols[:7], None)),
    ('Graph + behaviour (no device)', boosted(NODEV_COLS, MONO_NODEV)),
    ('Graph + behaviour', boosted(cols, MONO_FULL)),
]
for name, predict in specs:
    cutoff = best_f1_threshold(y[1], predict(val))
    s = score_dict(y[2], predict(test), cutoff)
    results[name] = {k: s[k] for k in ('threshold', 'tp', 'fp', 'fn', 'tn', 'precision', 'recall', 'far', 'f1', 'auc')}

frozen = json.loads((ROOT / 'models/metrics.json').read_text(encoding='utf-8'))['models']
for name in frozen:
    for key in ('threshold', 'tp', 'fp', 'fn', 'tn', 'precision', 'recall', 'far', 'f1'):
        assert abs(frozen[name][key] - results[name][key]) < 1e-6, (name, key, results[name][key], frozen[name][key])

print(json.dumps(results, indent=2))
(ROOT / 'eval/metrics.json').write_text(json.dumps(results, indent=2), encoding='utf-8')
