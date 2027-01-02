from pathlib import Path
import pytest
from flow_features import flow_features
from score_flow import compare_csv


@pytest.mark.parametrize('minutes,expected', [(0, [0.95,0.95]),(10,[0.95,0.95]),(11,[0,0.95]),(90,[0,0.95]),(91,[0,0])])
def test_boundaries(minutes,expected):
    x = flow_features([('a','b',100,0),('b','c',95,minutes)],list('abc'))
    for row in x.values:
        assert row == pytest.approx(expected)


def test_split_merge():
    events = [('a','b',100,1),('b','c',60,2),('b','d',40,3),
              ('c','e',60,4),('d','e',40,5),('e','f',100,6)]
    assert (flow_features(events,list('abcdef')) == 1).all().all()


def test_refund_and_reversed_order():
    for events in [[('a','b',100,1),('b','a',100,2)],
                   [('b','c',100,1),('a','b',100,2)]]:
        assert not flow_features(events,list('abc')).values.any()


def test_csv_keeps_leading_zeroes_and_ignores_labels(tmp_path):
    path = Path(__file__).resolve().parents[1] / 'samples/challenge.csv'
    import pandas as pd
    expected = compare_csv(path)
    assert '001' in expected.index
    copy = tmp_path/'example.csv'
    pd.read_csv(path,dtype=str).assign(label=1).to_csv(copy,index=False)
    pd.testing.assert_frame_equal(expected,compare_csv(copy))
