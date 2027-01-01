import json
import time
from decimal import Decimal, InvalidOperation
from functools import lru_cache
import pandas as pd
import xgboost as xgb

FIELDS = ['source', 'target', 'amount', 'minute', 'device', 'beneficiary']
BAD_IDS = {'__proto__', 'constructor', 'prototype'}


def _valid_inr_amount(val: str) -> tuple[bool, float]:
    try:
        dec = Decimal(str(val).strip())
    except (InvalidOperation, ValueError):
        return False, 0.0
    if not dec.is_finite():
        return False, 0.0
    if dec < Decimal('0.01') or dec > Decimal('10000000000'):
        return False, 0.0
    if dec.as_tuple().exponent < -2:
        return False, 0.0
    return True, float(dec)


def prepare(raw, mapping):
    if len(set(mapping.values())) != len(mapping):
        raise ValueError('Map distinct columns.')
    if not 1 <= len(raw) <= 60000:
        raise ValueError('Use 1–60,000 transfers.')
    d = raw[list(mapping.values())].copy()
    d.columns = list(mapping)
    errors = []
    for k in set(mapping) - {'minute', 'amount'}:
        bad = ~d[k].str.fullmatch(r'[A-Za-z0-9_-]{1,32}', na=False) | d[k].isin(BAD_IDS)
        errors.extend((i + 2, k, 'Invalid identifier') for i in d.index[bad])

    v_min = pd.to_numeric(d['minute'], errors='coerce')
    ok_min = v_min.between(0, 1e8) & (v_min % 1 == 0) & ~d['minute'].str.lower().isin(['true', 'false'])
    errors.extend((i + 2, 'minute', 'Expected whole minute or positive INR with up to two decimals') for i in d.index[~ok_min])
    d['minute'] = v_min

    # Exact Decimal check avoids float rounding artifacts for 2-decimal INR amounts.
    parsed_amt = []
    for i, raw_amt in zip(d.index, d['amount']):
        ok, num = _valid_inr_amount(raw_amt)
        if not ok:
            errors.append((i + 2, 'amount', 'Expected whole minute or positive INR with up to two decimals'))
        parsed_amt.append(num)
    d['amount'] = parsed_amt

    for i in d.index[d.source == d.target]:
        errors.append((i + 2, 'target', 'Self payment'))
    if 'tx' in d:
        for i in d.index[d.tx.duplicated(False)]:
            errors.append((i + 2, 'tx', 'Repeated transaction ID'))
    return d, errors


@lru_cache(maxsize=8)
def _load_model_cached(path_str: str, mtime_ns: int):
    m = xgb.XGBClassifier()
    m.load_model(path_str)
    return m


def load_model(path):
    st = path.stat()
    return _load_model_cached(str(path), st.st_mtime_ns)


@lru_cache(maxsize=4)
def _load_threshold_cached(path_str: str, mtime_ns: int):
    return json.loads(open(path_str, encoding='utf-8').read())['models']['Graph + behaviour']['threshold']


def load_threshold(path):
    st = path.stat()
    return _load_threshold_cached(str(path), st.st_mtime_ns)


def run(d, w, k, use_device=True):
    from pipeline import analyse, apply, ART, NODEV_COLS, cols
    from signals import enrich
    start = time.perf_counter()
    x, data = analyse(d[FIELDS], w, k)
    if use_device:
        model = load_model(ART / 'graph.json')
        threshold = load_threshold(ART / 'metrics.json')
        fcols = cols
    else:
        model = load_model(ART / 'nodev.json')
        met = json.loads((ART / 'metrics.json').read_text(encoding='utf-8'))
        threshold = met['models']['Graph + behaviour (no device)']['threshold']
        fcols = NODEV_COLS
    apply(model, x[fcols], data, threshold)
    sorted_d = d.sort_values('minute', kind='stable')
    data.update(
        custom=True, window=w, fan=k,
        tx=list(sorted_d.tx) if 'tx' in sorted_d else ['R' + str(i + 2) for i in sorted_d.index],
        device_mode='with_device' if use_device else 'no_device',
    )
    enrich(data)
    data['elapsed'] = round((time.perf_counter() - start) * 1000, 1)
    return data
