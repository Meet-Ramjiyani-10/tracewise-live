from pathlib import Path
import json
import time
from bisect import bisect_left
from collections import Counter, defaultdict
import networkx as nx
import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.metrics import precision_recall_curve, average_precision_score, confusion_matrix, auc
from generate import generate

ROOT = Path(__file__).resolve().parent
ART = ROOT

cols = [
    'volume', 'peak', 'age', 'velocity', 'passThrough', 'dwell', 'deviation',
    'partners', 'newPayees', 'devicePeers', 'sharedPayees', 'density', 'internal',
    'deviceShare', 'fanIn', 'fanOut', 'cycle', 'hops', 'propagation',
]
NODEV_COLS = [c for c in cols if c not in ('devicePeers', 'deviceShare')]
MONO_FULL = tuple(1 if c in ('passThrough', 'devicePeers', 'cycle', 'hops', 'propagation') else 0 for c in cols)
MONO_NODEV = tuple(1 if c in ('passThrough', 'cycle', 'hops', 'propagation') else 0 for c in NODEV_COLS)

HUB_DEG = 20
DEVICE_SHARE_CAP = 12
BAD_IDS = {'__proto__', 'constructor', 'prototype'}


def ingest(df):
    df = df.copy()
    if not {'source', 'target', 'minute', 'amount', 'device', 'beneficiary'} <= set(df):
        raise ValueError('Use the sample CSV columns.')
    if not 1 <= len(df) <= 60000:
        raise ValueError('Expected 1 to 60000 rows.')
    for k in ('source', 'target', 'device', 'beneficiary'):
        if df[k].isna().any():
            raise ValueError('Identifiers must use letters, digits, _ or -.')
        vals = df[k].astype(str)
        if not vals.str.fullmatch(r'[a-zA-Z0-9_-]{1,32}').all() or vals.isin(BAD_IDS).any():
            raise ValueError('Identifiers must use letters, digits, _ or -.')
        df[k] = vals
    if pd.api.types.is_bool_dtype(df.minute) or pd.api.types.is_bool_dtype(df.amount):
        raise ValueError('Check transfers, positive INR, integer minutes.')
    if (df.source == df.target).any() or not df.amount.between(0.01, 1e10).all() or not df.minute.between(0, 1e8).all() or (df.minute % 1 != 0).any():
        raise ValueError('Check transfers, positive INR, integer minutes.')
    return df.sort_values('minute', kind='stable')


def analyse(df, window=45, fan=3):
    """Build temporal transaction graph and compute account behaviour + network features.

    Handles same-minute transfers via stable (minute, event_index) ordering,
    down-weights high-degree hubs/merchants, uses O(deg) burst windows, and
    computes amount-matched cumulative pass-through + median dwell.
    """
    df = ingest(df)
    W = nx.Graph()
    dev = defaultdict(set)
    ben = defaultdict(set)
    inc = defaultdict(list)
    out = defaultdict(list)
    events = []
    for a, b, v, t, d, h in df[['source', 'target', 'amount', 'minute', 'device', 'beneficiary']].itertuples(index=False, name=None):
        i = len(events)
        events.append([a, b, float(v), int(t), d, h])
        inc[b].append(i)
        out[a].append(i)
        dev[d].add(a)
        ben[h].add(a)
        W.add_edge(a, b, weight=W.get_edge_data(a, b, {}).get('weight', 0) + 1)

    communities = nx.community.louvain_communities(W, seed=27) if len(W) else []
    group = {a: j for j, g in enumerate(communities) for a in g}
    stats = []
    for g in communities:
        sub = W.subgraph(g)
        internal = 2 * sub.size(weight='weight')
        deg_sum = sum(W.degree(a, weight='weight') for a in g)
        shared_cnt = sum(
            any(1 < len(dev[events[i][4]]) <= DEVICE_SHARE_CAP for i in out[a])
            for a in g
        )
        stats.append([
            len(g),
            nx.density(sub) if len(g) > 1 else 0.0,
            internal / deg_sum if deg_sum else 0.0,
            shared_cnt / len(g),
        ])

    times = {a: [events[i][3] for i in ids] for a, ids in out.items()}
    paths = {}
    flags = defaultdict(set)
    cyc = defaultdict(int)
    hops = defaultdict(int)
    truncated = False

    def record(ids, tag):
        for a in {x for i in ids for x in events[i][:2]}:
            flags[a].add(tag)
            if tag == 'Cycle':
                cyc[a] = max(cyc[a], len(ids))
            if tag in ('Cycle', 'Chain', 'Rapid'):
                hops[a] = max(hops[a], len(ids))
            cur_p = paths.get(a)
            cur_is_cyc = bool(cur_p and events[cur_p[0]][0] == events[cur_p[-1]][1] and len(cur_p) >= 3)
            if (tag == 'Cycle', len(ids)) > (cur_is_cyc, len(cur_p or ())):
                paths[a] = ids

    def walk(ids, seen):
        nonlocal truncated, budget
        last_idx = ids[-1]
        last = events[last_idx]
        nxt_node = last[1]
        nxt_outs = out.get(nxt_node)
        if not nxt_outs:
            return
        # Skip massive broadcast/payroll hubs during bounded relay search to prevent budget starvation.
        if len(nxt_outs) > 120:
            truncated = True
            return
        # bisect_left + j > last_idx preserves strict (minute, event_index) ordering for same-minute transfers.
        pos = bisect_left(times[nxt_node], last[3])
        t_start = events[ids[0]][3]
        for j in nxt_outs[pos:]:
            if j <= last_idx:
                continue
            _, b, v, t, _, _ = events[j]
            if t - t_start > window:
                break
            if budget <= 0:
                truncated = True
                break
            budget -= 1
            ratio_hop = v / last[2]
            # Require plausible value continuity on multi-hop chains/cycles so unrelated micro-to-macro traffic isn't tagged.
            if not (0.2 <= ratio_hop <= 1.25):
                continue
            more = ids + [j]
            if b == events[ids[0]][0] and len(more) >= 3:
                record(more, 'Cycle')
            if b in seen:
                continue
            if 0.85 <= ratio_hop <= 1.15 and t - last[3] <= 10:
                record(ids[-1:] + [j], 'Rapid')
            if len(more) >= 3:
                record(more, 'Chain')
            if len(more) < 6:
                walk(more, seen | {b})

    for i, e in enumerate(events):
        budget = 160
        walk([i], {e[0], e[1]})

    def burst(ids, k, tag):
        """O(deg) sliding-window count of distinct counterparties."""
        counts = Counter()
        left = 0
        best = 0
        for j, i in enumerate(ids):
            counts[events[i][k]] += 1
            t_j = events[i][3]
            while t_j - events[ids[left]][3] > window:
                key = events[ids[left]][k]
                counts[key] -= 1
                if counts[key] == 0:
                    del counts[key]
                left += 1
            n_uniq = len(counts)
            if n_uniq > best and n_uniq >= fan:
                record(ids[left:j + 1], tag)
            if n_uniq > best:
                best = n_uniq
        return best

    # High-degree merchant/payroll hubs are excluded from shared-payee & device-peer inflation.
    def is_hub(a):
        return len(inc[a]) >= HUB_DEG or len(out[a]) >= HUB_DEG

    accounts = {}
    features = {}
    for a in sorted(W):
        ii, oo = inc[a], out[a]
        allids = sorted(ii + oo)
        ts = [events[i][3] for i in allids]
        vs = [events[i][2] for i in allids]
        ds = sorted({events[i][4] for i in oo})
        # Count device peers only across non-giant devices (<= DEVICE_SHARE_CAP accounts).
        peers = sorted({p for d in ds if len(dev[d]) <= DEVICE_SHARE_CAP for p in dev[d]} - {a})
        pays = {events[i][5] for i in oo}
        # Down-weight / ignore shared beneficiaries that belong to high-degree hubs (> HUB_DEG senders).
        shared = sum(2 <= len(ben[b]) <= HUB_DEG for b in pays)

        # Amount-matched cumulative pass-through within 10 min (immune to decoy tx & handles multi-branch splits).
        # Uses (minute, event_index) ordering so same-minute forwarding is counted.
        gaps = []
        ratio = 0.0
        out_times = times.get(a, ())
        for i in ii:
            t_in = events[i][3]
            v_in = events[i][2]
            pos = bisect_left(out_times, t_in)
            cum_out = 0.0
            first_gap = None
            best_sim = 0.0
            for j in oo[pos:]:
                if j <= i:
                    continue
                dt = events[j][3] - t_in
                if dt > window:
                    break
                if first_gap is None:
                    first_gap = dt
                if dt <= 10:
                    cum_out += events[j][2]
                    sim = min(v_in, cum_out) / max(v_in, cum_out)
                    if sim > best_sim:
                        best_sim = sim
            if first_gap is not None:
                gaps.append(first_gap)
            if best_sim > ratio:
                ratio = best_sim

        # Also catch fan-in consolidation (merge): cumulative inflows within 10 min before an outgoing debit.
        in_times = [events[i][3] for i in ii]
        for j in oo:
            t_out = events[j][3]
            v_out = events[j][2]
            lo = bisect_left(in_times, t_out - 10)
            cum_in = 0.0
            for i in reversed(ii[lo:]):
                if i >= j:
                    continue
                if t_out - events[i][3] > 10:
                    break
                cum_in += events[i][2]
                sim = min(cum_in, v_out) / max(cum_in, v_out)
                if sim > ratio:
                    ratio = sim
                if cum_in >= v_out:
                    break

        fi = burst(ii, 0, 'Fan-in')
        fo = burst(oo, 1, 'Fan-out')
        vel = max(j - bisect_left(ts, t - 10) + 1 for j, t in enumerate(ts))
        median = float(np.median(vs[:-1] or vs))
        st = stats[group[a]]
        # Median dwell avoids a single accidental 1-minute gap triggering payroll/merchant accounts.
        dwell_val = float(np.median(gaps)) if gaps else 99999.0
        features[a] = [
            sum(vs), max(vs), ts[-1] - ts[0], int(vel), ratio, dwell_val,
            vs[-1] / median, W.degree(a), len(pays) / max(1, len(oo)),
            len(peers), shared, *st[1:], fi, fo, cyc[a], hops[a],
        ]
        accounts[a] = dict(
            id=a, group=group[a], peers=peers, devices=ds, median=median,
            latest=vs[-1], incoming=len(ii), outgoing=len(oo), ids=allids,
        )

    # Seeds exclude obvious high-degree hubs without strong pass-through so merchants do not smear neighbours.
    seeds = {
        a: float(
            (cyc[a] >= 3)
            or (hops[a] >= 3 and features[a][4] >= 0.8)
            or (features[a][15] >= 3 and features[a][4] >= 0.8 and not is_hub(a))
        )
        for a in W
    }
    for a in W:
        # Down-weight hub neighbours so a busy merchant/payroll link doesn't dominate propagation.
        weighted_risk = 0.0
        total_w = 0.0
        for b in W[a]:
            w_ab = W[a][b]['weight']
            damp = 1.0 if not is_hub(b) else 0.25
            weighted_risk += seeds[b] * w_ab * damp
            total_w += w_ab
        risk = weighted_risk / total_w if total_w else 0.0
        # Qualifying device peers require corroborated chain/cycle or pass-through activity.
        features[a][9] = len(accounts[a]['peers']) if (hops[a] >= 2 or features[a][4] >= 0.8) else 0
        features[a].append(round(12.0 * risk, 4))
        accounts[a].update(tags=sorted(flags[a]), path=paths.get(a, []), f=dict(zip(cols, features[a])))

    return pd.DataFrame.from_dict(features, orient='index', columns=cols), dict(
        accounts=accounts, events=events, communities=stats, truncated=truncated, window=window, fan=fan,
    )


def fit(X, y, mono=None):
    params = dict(
        max_depth=3, min_child_weight=3, n_estimators=52,
        learning_rate=0.09, n_jobs=3, random_state=27,
    )
    if mono is not None:
        params['monotone_constraints'] = mono
    return xgb.XGBClassifier(**params).fit(X, y)


def apply(m, X, data, threshold):
    p = m.predict_proba(X)[:, 1]
    sh = m.get_booster().predict(xgb.DMatrix(X), pred_contribs=True)
    feat_names = list(X.columns)
    for i, a in enumerate(X.index):
        data['accounts'][a].update(
            score=float(p[i]) * 100,
            alert=bool(p[i] >= threshold),
            why=[[feat_names[k], round(float(sh[i, k]), 3)] for k in np.argsort(-abs(sh[i, :-1]))[:5]],
            base_odds=round(float(sh[i, -1]), 3),
        )
    data['threshold'] = threshold * 100
    if 'propagation' in X.columns:
        zero = m.predict_proba(X.assign(propagation=0))[:, 1]
        for a, z in zip(X.index, zero):
            data['accounts'][a]['without'] = float(z) * 100
    return p


def best_f1_threshold(y_true, probs):
    pr, re, th = precision_recall_curve(y_true, probs)
    if len(th) == 0:
        return 0.5
    f1s = (2 * pr * re / (pr + re + 1e-9))[:-1]
    return float(th[int(np.argmax(f1s))])


def score_dict(y_true, probs, threshold):
    tn, fp, fn, tp = map(int, confusion_matrix(y_true, probs >= threshold, labels=[0, 1]).ravel())
    pr, re, _ = precision_recall_curve(y_true, probs)
    return dict(
        precision=tp / max(tp + fp, 1),
        recall=tp / max(tp + fn, 1),
        f1=2 * tp / max(2 * tp + fp + fn, 1),
        far=fp / max(fp + tn, 1),
        auc=float(auc(re, pr)),
        ap=float(average_precision_score(y_true, probs)),
        threshold=float(threshold),
        tp=tp, fp=fp, fn=fn, tn=tn,
        curve=list(zip(re.tolist(), pr.tolist())),
    )


def build():
    (ROOT / 'data').mkdir(exist_ok=True)
    t0 = time.perf_counter()
    ring_ids = {}
    df, labels = generate(seed=41, ring_ids=ring_ids)
    df.to_csv(ROOT / 'transfers.csv', index=False)
    labels.to_csv(ROOT / 'data/labels.csv', index=False)
    labels = labels.set_index('account')

    batches = [analyse(df[df.minute.between(l * 1440, r * 1440 - 1)]) for l, r in [(0, 24), (24, 42), (42, 60)]]
    (tr, _), (va, _), (te, data) = batches

    # Verify strict ring disjointness across train / val / test.
    ring_sets = [{ring_ids[a] for a in x.index if a in ring_ids} for x in (tr, va, te)]
    assert not (ring_sets[0] & ring_sets[1] or ring_sets[0] & ring_sets[2] or ring_sets[1] & ring_sets[2]), 'Ring leaked across split!'

    met = dict(seed=41, total=len(df), accounts=len(labels), models={})
    specs = [
        ('Behaviour', cols[:7], None),
        ('Graph + behaviour (no device)', NODEV_COLS, MONO_NODEV),
        ('Graph + behaviour', cols, MONO_FULL),
    ]
    full_model = None
    full_th = 0.5
    for name, fcols, mono in specs:
        m = fit(tr[fcols], labels.loc[tr.index, 'label'], mono=mono)
        val_p = m.predict_proba(va[fcols])[:, 1]
        threshold = best_f1_threshold(labels.loc[va.index, 'label'], val_p)
        y = labels.loc[te.index, 'label']
        p = m.predict_proba(te[fcols])[:, 1]
        res = score_dict(y, p, threshold)
        res['predictions'] = sorted([[a, float(v), int(l)] for a, v, l in zip(te.index, p, y)], key=lambda z: (-z[1], z[0]))
        met['models'][name] = res
        if name == 'Behaviour':
            m.save_model(ART / 'baseline.json')
        elif name == 'Graph + behaviour (no device)':
            m.save_model(ART / 'nodev.json')
        else:
            m.save_model(ART / 'graph.json')
            full_model, full_th = m, threshold
        print(name, res['tp'], res['fp'], res['fn'], res['tn'], f"cut={threshold:.4f}", f"F1={res['f1']:.4f}")

    apply(full_model, te[cols], data, full_th)
    data['controls'] = {}
    met['scenarios'] = {}
    for scenario, g in labels.loc[te.index].groupby('scenario'):
        if g.role.iloc[0] == 'control':
            data['controls'][scenario] = g.index[0]
        if g.label.sum():
            met['scenarios'][scenario] = [sum(data['accounts'][a]['alert'] for a in g.index), len(g)]
    met['controls'] = {k: data['accounts'][v]['alert'] for k, v in data['controls'].items()}
    met['pipeline_seconds'] = round(time.perf_counter() - t0, 2)
    print(met['controls'], met['scenarios'], f"{met['pipeline_seconds']}s")

    from signals import enrich
    enrich(data)
    (ART / 'metrics.json').write_text(json.dumps(met, indent=1))
    (ART / 'casebook.json').write_text(json.dumps(data))


if __name__ == '__main__':
    build()
