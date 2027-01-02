"""Synthetic transfer & decoupled ablation stress tests. Labels stay separate from every feature matrix."""
import sys
import json
import random
from pathlib import Path
import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.metrics import confusion_matrix
ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from pipeline import analyse, fit, generate, cols, NODEV_COLS, best_f1_threshold

CHALL_FEATURES = ['velocity', 'passThrough', 'dwell', 'partners', 'newPayees', 'fanIn', 'fanOut', 'cycle', 'hops', 'propagation']
CHALL_MONO = tuple(1 if c in ('passThrough', 'cycle', 'hops', 'propagation') else 0 for c in CHALL_FEATURES)


def scenario(seed, slow=False, shared_ring_devices=True):
    """Build mixed synthetic ledger with planted groups interleaved inside the active window (no silent tail)."""
    r = random.Random(seed)
    ids = [f'S{seed}_{i}' for i in range(500)]
    r.shuffle(ids)
    rows = []

    def pay(a, b, v, t, device=None):
        rows.append([a, b, round(v, 2), t, device or 'D' + a, 'P' + b])

    # Active background traffic spans [0, 22000).
    for _ in range(4400):
        a, b = r.sample(ids, 2)
        pay(a, b, min(9000, r.lognormvariate(6, 1)), r.randrange(22000))
    # Legitimate large purchases, household devices, business disbursements, and refunds interleaved inside [1000, 21000).
    for a in ids[50:150]:
        pay(a, r.choice(ids[300:]), r.randint(9000, 80000), r.randrange(1000, 21000))
    for j, a in enumerate(ids[150:175]):
        pay(a, ids[301], 800, r.randrange(1000, 21000), 'Family' + str(j // 4))
    for j, a in enumerate(ids[200:220]):
        base_t = r.randrange(1000, 20000)
        pay(ids[180], a, 20000 + j * 50, base_t)
        pay(a, ids[181], 1200, base_t + 300 + j)
        pay(ids[181], a, 1200, base_t + 350 + j)

    # Planted rings interleaved in [1500, 20500) so they do NOT sit in a silent tail.
    for j in range(6):
        a, b, c, d = ids[4 * j:4 * j + 4]
        t = r.randrange(1500, 20500)
        v = r.randint(400, 18000)
        delay = r.randint(16, 28) if slow else r.randint(2, 6)
        dev = ('Joint' + str(j)) if (shared_ring_devices and j % 2 == 1) else None
        for k, (u, w, ratio) in enumerate([(a, b, 1), (b, c, 0.97), (c, d, 0.94), (d, a, 0.90)]):
            pay(u, w, v * ratio, t + k * delay, dev)
    for j in range(3):
        a, b, c, d, e = ids[24 + j * 5:29 + j * 5]
        t = r.randrange(1500, 20500)
        gap = 16 if slow else 3
        for k, (u, w, v) in enumerate([(a, b, 9000), (b, c, 4000), (b, d, 4900), (c, e, 3920), (d, e, 4800)]):
            pay(u, w, v, t + k * gap)

    df = pd.DataFrame(rows, columns='source target amount minute device beneficiary'.split()).sort_values('minute', kind='stable')
    return df, set(ids[:39]), set(ids[50:150])


def report(y, p):
    tn, fp, fn, tp = map(int, confusion_matrix(y, p, labels=[0, 1]).ravel())
    return dict(tp=tp, fp=fp, fn=fn, tn=tn)


def main():
    met = json.loads((ROOT / 'models/metrics.json').read_text(encoding='utf-8'))
    full_m = xgb.XGBClassifier(); full_m.load_model(ROOT / 'models/graph.json')
    full_cut = met['models']['Graph + behaviour']['threshold']
    nodev_m = xgb.XGBClassifier(); nodev_m.load_model(ROOT / 'models/nodev.json')
    nodev_cut = met['models']['Graph + behaviour (no device)']['threshold']

    groups = {}
    df, labels = generate(seed=41, ring_ids=groups)
    labels = labels.set_index('account')

    def part(l, h):
        x = analyse(df[df.minute.between(l * 1440, h * 1440 - 1)])[0]
        return x, labels.loc[x.index, 'label']

    tr, y_tr = part(0, 24)
    va, y_va = part(24, 42)
    alt = fit(tr[CHALL_FEATURES], y_tr, mono=CHALL_MONO)
    alt_cut = best_f1_threshold(y_va, alt.predict_proba(va[CHALL_FEATURES])[:, 1])
    test, y_te = part(42, 60)
    alt.save_model(ROOT / 'models/challenger.json')

    # Verify legitimate control scores across all three models.
    ctrl_scores = {}
    for scenario_name, g in labels.loc[test.index].groupby('scenario'):
        if g.role.iloc[0] == 'control':
            aid = g.index[0]
            ctrl_scores[scenario_name] = dict(
                id=aid,
                current=round(float(full_m.predict_proba(test.loc[[aid], cols])[0, 1]) * 100, 2),
                no_device=round(float(nodev_m.predict_proba(test.loc[[aid], NODEV_COLS])[0, 1]) * 100, 2),
                challenger=round(float(alt.predict_proba(test.loc[[aid], CHALL_FEATURES])[0, 1]) * 100, 2),
            )

    results = []

    def compare(name, x, y, big, per_seed=None):
        p_full = full_m.predict_proba(x[cols])[:, 1] >= full_cut
        p_nodev = nodev_m.predict_proba(x[NODEV_COLS])[:, 1] >= nodev_cut
        p_alt = alt.predict_proba(x[CHALL_FEATURES])[:, 1] >= alt_cut
        row = dict(
            name=name,
            original=report(y, p_full),
            no_device=report(y, p_nodev),
            challenger=report(y, p_alt),
            large=[int(p_full[big].sum()), int(p_nodev[big].sum()), int(p_alt[big].sum()), int(big.sum())],
        )
        if per_seed is not None:
            row['seed_recall_std'] = per_seed
        results.append(row)

    compare('Original holdout', test, y_te, np.zeros(len(test), dtype=bool))

    # Decoupled single-factor stress conditions across 3 paired seeds.
    conditions = [
        ('Mixed activity (fast, shared devices)', False, True),
        ('No shared ring devices (fast)', False, False),
        ('Slower transfers (16–28 min, shared devices)', True, True),
        ('Slower transfers, no shared ring devices', True, False),
    ]
    for cname, slow, shared_dev in conditions:
        xs, ys, bs = [], [], []
        rec_full, rec_nodev, rec_alt = [], [], []
        for seed in (723, 881, 997):
            data, truth, big = scenario(seed, slow=slow, shared_ring_devices=shared_dev)
            x = analyse(data)[0]
            yi = np.array(x.index.isin(truth), dtype=int)
            xs.append(x)
            ys.extend(yi)
            bs.extend(x.index.isin(big))
            rec_full.append(float(((full_m.predict_proba(x[cols])[:, 1] >= full_cut) & (yi == 1)).sum() / max(1, yi.sum())))
            rec_nodev.append(float(((nodev_m.predict_proba(x[NODEV_COLS])[:, 1] >= nodev_cut) & (yi == 1)).sum() / max(1, yi.sum())))
            rec_alt.append(float(((alt.predict_proba(x[CHALL_FEATURES])[:, 1] >= alt_cut) & (yi == 1)).sum() / max(1, yi.sum())))
            if seed == 723 and not slow and shared_dev:
                data.to_csv(ROOT / 'samples/stress.csv', index=False)
                pd.DataFrame({'account': x.index, 'label': yi}).to_csv(ROOT / 'samples/stress-labels.csv', index=False)
        compare(cname, pd.concat(xs), np.array(ys), np.array(bs), dict(
            original=round(float(np.std(rec_full, ddof=1)), 4),
            no_device=round(float(np.std(rec_nodev, ddof=1)), 4),
            challenger=round(float(np.std(rec_alt, ddof=1)), 4),
        ))

    out = dict(
        results=results,
        features=CHALL_FEATURES,
        threshold=alt_cut,
        nodev_threshold=nodev_cut,
        control_scores=ctrl_scores,
        groups={a: groups[a] for a in test.index if a in groups},
    )
    (ROOT / 'eval/stress.json').write_text(json.dumps(out, indent=2), encoding='utf-8')
    print(json.dumps(dict(control_scores=ctrl_scores, alt_cut=round(alt_cut, 4)), indent=2))
    for r in results:
        print(r['name'], 'FULL:', r['original'], 'NODEV:', r['no_device'], 'CHALL:', r['challenger'], 'large:', r['large'])


if __name__ == '__main__':
    main()
