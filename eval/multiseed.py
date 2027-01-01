"""Evaluate Behaviour, Graph+behaviour (no device), and Graph+behaviour (with device) across 10 seeds."""
from pathlib import Path
import sys
import json
import time
import numpy as np
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from pipeline import analyse, fit, generate, cols, NODEV_COLS, MONO_NODEV, MONO_FULL, best_f1_threshold, score_dict

SEEDS = [7, 13, 21, 27, 33, 41, 55, 67, 81, 99]


def run_multiseed(seeds=SEEDS):
    t0 = time.perf_counter()
    model_specs = [
        ('Behaviour', cols[:7], None),
        ('Graph + behaviour (no device)', NODEV_COLS, MONO_NODEV),
        ('Graph + behaviour', cols, MONO_FULL),
    ]
    per_model = {name: [] for name, _, _ in model_specs}
    # Also check feature importance & monotonicity on seed=41 (or last) + no-device ablation on full model.
    for seed in seeds:
        ring_ids = {}
        df, truth = generate(seed=seed, ring_ids=ring_ids)
        truth = truth.set_index('account')
        tr, _ = analyse(df[df.minute.between(0, 24 * 1440 - 1)])
        va, _ = analyse(df[df.minute.between(24 * 1440, 42 * 1440 - 1)])
        te, _ = analyse(df[df.minute.between(42 * 1440, 60 * 1440 - 1)])
        ring_sets = [{ring_ids[a] for a in x.index if a in ring_ids} for x in (tr, va, te)]
        assert not (ring_sets[0] & ring_sets[1] or ring_sets[0] & ring_sets[2] or ring_sets[1] & ring_sets[2])
        y_tr, y_va, y_te = [truth.loc[x.index, 'label'] for x in (tr, va, te)]
        for name, fcols, mono in model_specs:
            m = fit(tr[fcols], y_tr, mono=mono)
            cut = best_f1_threshold(y_va, m.predict_proba(va[fcols])[:, 1])
            p_te = m.predict_proba(te[fcols])[:, 1]
            s = score_dict(y_te, p_te, cut)
            per_model[name].append(dict(
                seed=seed, threshold=round(cut, 4),
                precision=s['precision'], recall=s['recall'], far=s['far'],
                f1=s['f1'], auc=s['auc'], tp=s['tp'], fp=s['fp'], fn=s['fn'], tn=s['tn'],
            ))
        print(f'Seed {seed} done ({time.perf_counter() - t0:.1f}s)', flush=True)

    summary = {}
    for name, rows in per_model.items():
        stats = {}
        for k in ('precision', 'recall', 'far', 'f1', 'auc', 'threshold'):
            vals = [r[k] for r in rows]
            stats[k] = dict(
                mean=float(np.mean(vals)),
                std=float(np.std(vals, ddof=1)),
                min=float(np.min(vals)),
                max=float(np.max(vals)),
            )
        summary[name] = stats

    out = dict(seeds=seeds, seconds=round(time.perf_counter() - t0, 2), summary=summary, per_seed=per_model)
    (ROOT / 'eval/multiseed.json').write_text(json.dumps(out, indent=2), encoding='utf-8')
    print(json.dumps(summary, indent=2))
    return out


if __name__ == '__main__':
    run_multiseed()
