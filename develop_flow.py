"""Fit on training data only. Choose feature set and threshold on validation."""
import json
import sys
from pathlib import Path
import pandas as pd
from pipeline import analyse, generate, fit, cols, MONO_FULL, best_f1_threshold, score_dict
from flow_features import flow_features, EXTRA

OUT = Path(__file__).parent / 'experiment'
SPECS = {'baseline': [], 'short': EXTRA[:1], 'extended': EXTRA[1:], 'both': EXTRA}


def matrix(df):
    x, data = analyse(df)
    return x.join(flow_features(data['events'], x.index))


def cohorts(seed, stages):
    rings = {}
    df, truth = generate(seed=seed, ring_ids=rings)
    labels = truth.set_index('account').label
    seen = set()
    for start, end in stages:
        x = matrix(df[df.minute.between(start*1440, end*1440-1)])
        ids = {rings[a] for a in x.index if a in rings}
        assert not seen.intersection(ids)
        seen.update(ids)
        yield x, labels.loc[x.index]


def develop():
    OUT.mkdir(exist_ok=True)
    (tr, y), (va, v) = cohorts(41, [(0,24),(24,42)])
    results = {}
    for name, extra in SPECS.items():
        features = cols + extra
        model = fit(tr[features], y, mono=MONO_FULL + (1,)*len(extra))
        p = model.predict_proba(va[features])[:,1]
        cut = best_f1_threshold(v,p)
        s = score_dict(v,p,cut)
        s.pop('curve')
        results[name] = s
        print(name, s)
        model.save_model(OUT / (name+'.json'))
    best = max(SPECS, key=lambda n: (results[n]['f1'],results[n]['auc']))
    (OUT/'selection.json').write_text(json.dumps(dict(selected=best,validation=results),indent=2))


if __name__ == '__main__':
    develop()
