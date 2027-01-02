"""Unit tests for detection primitives, security guards, and contract invariants."""
import json
from pathlib import Path
import pandas as pd
import pytest
import xgboost as xgb
from adapter import FIELDS, prepare, run
from investigation import challenge, labels_for, read_csv, suggest, validate
from pipeline import ART, analyse, apply, generate
from report import make_report
from signals import enrich


def fixture():
    return pd.DataFrame(
        [
            ['001', '02', '100', '1', 'D', 'B'],
            ['02', '03', '95', '2', 'D', 'C'],
            ['03', '001', '94', '3', 'D', 'A'],
            ['001', '02', '100', '1', 'D', 'B'],
            ['04', '05', '60', '4', 'F', 'Z'],
            ['04', '06', '40', '5', 'F', 'Y'],
            ['05', '07', '60', '6', 'G', 'X'],
            ['06', '07', '40', '7', 'H', 'X'],
        ],
        columns=FIELDS,
    )


def _df(rows):
    return pd.DataFrame(rows, columns=FIELDS)


def test_dynamic_and_validation():
    d = fixture()
    m = dict(zip(FIELDS, FIELDS))
    x, e = prepare(d, m)
    assert not e
    assert run(x, 45, 3)['accounts']['001']['f']['cycle'] == 3
    assert not run(x.drop(2), 45, 3)['accounts']['001']['f']['cycle']
    # Same-minute cycle is now detected via (minute, event_index) ordering!
    assert run(x.assign(minute=1), 45, 3)['accounts']['001']['f']['cycle'] == 3
    assert prepare(d.assign(amount='inf'), m)[1]
    assert prepare(d.assign(amount='10.005'), m)[1]
    assert prepare(d.assign(minute='true'), m)[1]
    assert prepare(d.assign(tx='X'), dict(m, tx='tx'))[1]


def test_tiny_fan_in_fan_out_chain_and_same_minute_cycle():
    # Fan-in
    x_in, _ = analyse(_df([['S1', 'H', 100, 1, 'D1', 'BH'], ['S2', 'H', 100, 2, 'D2', 'BH'], ['S3', 'H', 100, 3, 'D3', 'BH']]))
    assert x_in.loc['H', 'fanIn'] == 3
    # Fan-out
    x_out, _ = analyse(_df([['H', 'R1', 100, 1, 'DH', 'B1'], ['H', 'R2', 100, 2, 'DH', 'B2'], ['H', 'R3', 100, 3, 'DH', 'B3']]))
    assert x_out.loc['H', 'fanOut'] == 3
    # Chain
    x_ch, _ = analyse(_df([['A', 'B', 1000, 1, 'D1', 'BB'], ['B', 'C', 970, 2, 'D2', 'BC'], ['C', 'D', 940, 3, 'D3', 'BD']]))
    assert x_ch.loc['B', 'hops'] >= 3 and x_ch.loc['B', 'passThrough'] == pytest.approx(0.97, abs=0.01)
    # Same-minute 3-hop cycle
    x_cyc, _ = analyse(_df([['A', 'B', 1000, 10, 'D1', 'BB'], ['B', 'C', 980, 10, 'D2', 'BC'], ['C', 'A', 960, 10, 'D3', 'BA']]))
    assert x_cyc.loc['A', 'cycle'] == 3 and x_cyc.loc['B', 'passThrough'] == pytest.approx(0.98, abs=0.01)


def test_busy_legitimate_merchant_does_not_alert():
    rows = [[f'C{i}', 'MERCH', 500 + i, 100 + i * 5, f'DC{i}', 'BMERCH'] for i in range(30)]
    res = run(_df(rows), 45, 3)
    assert not res['accounts']['MERCH']['alert']
    assert res['accounts']['MERCH']['score'] < res['threshold']


def test_decoy_bypass_and_coffee_split_guard_and_idempotency():
    # Decoy Rs 10 transfer between Rs 10,000 credit and Rs 9,900 forward must NOT bypass passThrough.
    d_dec = _df([['S', 'M', 10000, 1, 'D1', 'BM'], ['M', 'X', 10, 2, 'D2', 'BX'], ['M', 'T', 9900, 3, 'D2', 'BT']])
    x_dec, _ = analyse(d_dec)
    assert x_dec.loc['M', 'passThrough'] >= 0.98
    # Unrelated small/large cafe payments must NOT trigger Split and merge.
    d_cafe = _df([
        ['S', 'F1', 50, 1, 'DS', 'BF1'], ['S', 'F2', 50, 1, 'DS', 'BF2'],
        ['F1', 'CAFE', 500, 2, 'DF1', 'BC'], ['F2', 'CAFE', 1200, 2, 'DF2', 'BC'],
    ])
    x_c, g_c = analyse(d_cafe)
    for v in g_c['accounts'].values():
        v.setdefault('score', 0)
    enrich(g_c)
    assert 'Split and merge' not in g_c['accounts']['S']['tags']
    # Idempotency check: calling enrich twice does not duplicate tags.
    d = fixture()
    x, g = analyse(d.assign(amount=d.amount.astype(float), minute=d.minute.astype(int)))
    for v in g['accounts'].values():
        v.setdefault('score', 0)
    enrich(g)
    first_tags = {k: list(v['tags']) for k, v in g['accounts'].items()}
    enrich(g)
    assert {k: v['tags'] for k, v in g['accounts'].items()} == first_tags


def test_case_and_label_independence():
    a = json.loads((ART / 'casebook.json').read_text(encoding='utf-8'))['accounts']
    assert a['A2342']['split']['n'] == 3
    assert a['A2342']['split']['merged'] > 0
    assert all(not a[k]['alert'] for k in json.loads((ART / 'casebook.json').read_text(encoding='utf-8'))['controls'].values())
    # No non-monotonic propagation cases anywhere in holdout!
    assert sum(1 for v in a.values() if v['without'] > v['score'] + 1e-6) == 0

    d = prepare(fixture(), dict(zip(FIELDS, FIELDS)))[0].assign(label=1)
    x, data = analyse(d)
    m = xgb.XGBClassifier()
    m.load_model(ART / 'graph.json')
    apply(m, x, data, 0.35)
    assert (analyse(d.assign(label=0))[0] == x).all().all()
    assert abs(m.predict_proba(x.assign(propagation=0))[0, 1] * 100 - data['accounts']['001']['without']) < 0.0001


def test_exclusion_and_challenge_alerts():
    raw = read_csv(Path('samples/challenge.csv').read_bytes())
    d, errors = validate(raw, suggest(raw.columns))
    assert not errors
    base = run(d, 45, 3)
    # Try a case now genuinely alerts on the 3-account loop!
    assert base['accounts']['001']['alert']
    assert base['accounts']['02']['alert']
    assert base['accounts']['03']['alert']
    after = challenge(d, base, 'T2')
    assert 'T2' in base['tx'] and 'T2' not in after['tx']
    assert 'Circular flow' in base['accounts']['001']['tags']
    assert 'Circular flow' not in after['accounts']['001']['tags']
    assert len(after['change']['trail']) == 3


def test_labels_and_ring_disjointness():
    a = read_csv(b'account,label\n001,0\nXYZ,1\n')
    assert labels_for(a, {'001'}) == {'values': {'001': 0}, 'unmatched': 1}
    with pytest.raises(ValueError):
        labels_for(a.assign(account='001'), {'001'})
    with pytest.raises(ValueError):
        labels_for(a.assign(label='2'), {'001'})
    rings = {}
    df, _ = generate(seed=41, ring_ids=rings)
    parts = [set(df[df.minute.between(l * 1440, r * 1440 - 1)].source) for l, r in [(0, 24), (24, 42), (42, 60)]]
    rsets = [{rings[k] for k in p if k in rings} for p in parts]
    assert not (rsets[0] & rsets[1] or rsets[0] & rsets[2] or rsets[1] & rsets[2])


def test_device_gate_is_per_account():
    d = fixture().iloc[:2].copy()
    d.loc[2] = ['004', '005', '20', '4', 'D', 'X']
    x, _ = analyse(d.assign(amount=d.amount.astype(float), minute=d.minute.astype(int)))
    assert x.loc['004', 'devicePeers'] == 0
    assert x.loc['02', 'devicePeers'] == 2


def test_pdf_control_chars_and_frozen_counts():
    pdf = make_report([{
        'id': '00000000-0000-4000-8000-000000000001', 'rev': 1, 'at': '2027-01-01T00:00:00Z',
        'record': {
            'account': 'A1', 'status': 'Close', 'analyst': 'qa\x00user', 'note': 'Safe\x07 note <script>alert(1)</script>',
            'summary': 'Sum\x0b ₹100 → A2 • देवनागरी', 'context': 'Synthetic', 'score': 10.0, 'threshold': 35.0,
            'checks': ['ok'], 'trail': ['T1'],
        },
    }])
    assert pdf.startswith(b'%PDF-')
    m = json.loads(Path('models/metrics.json').read_text(encoding='utf-8'))['models']['Graph + behaviour']
    assert [m[k] for k in ('tp', 'fp', 'fn', 'tn')] == [59, 26, 13, 569]
