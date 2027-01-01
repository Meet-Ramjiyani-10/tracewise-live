"""Score a synthetic INR CSV with both the release baseline and frozen candidate."""
import argparse
import pandas as pd
from adapter import FIELDS, prepare
from evaluate_flow import load_models, matrix, predict


def compare_csv(path):
    raw = pd.read_csv(path, dtype=str, keep_default_na=False)
    mapping = {k:k for k in FIELDS}
    if 'source' not in raw and 'sender' in raw:
        mapping['source'] = 'sender'
    if 'tx' in raw:
        mapping['tx'] = 'tx'
    missing = set(mapping.values()) - set(raw.columns)
    if missing:
        raise ValueError(f'Missing columns: {sorted(missing)}')
    ledger, errors = prepare(raw,mapping)
    if errors:
        raise ValueError(errors[:5])
    x = matrix(ledger[FIELDS])
    models = load_models(paced=True)
    result = x[['flowMatch10','flowMatch90']].copy()
    for name, p in predict(x,models).items():
        result[name+'_score'] = p*100
        result[name+'_alert'] = p >= models[name][1]
    return result.rename_axis('account')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('ledger')
    parser.add_argument('output')
    args = parser.parse_args()
    compare_csv(args.ledger).to_csv(args.output, mode='x', float_format='%.4f')
