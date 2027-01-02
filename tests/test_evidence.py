import json
import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient
from server import EvidenceQuery, Import, P, app, evidence


def test_case_replay_and_timeline():
    book = json.loads((P / 'models/casebook.json').read_text(encoding='utf-8'))
    txs = [book['tx'][i] for i in book['accounts']['A2333']['path']]
    # Single transfer alone no longer triggers a false peak-amount shortcut!
    assert evidence(EvidenceQuery(account='A2333', action='before', tx=txs[0]))['score'] == pytest.approx(1.59, abs=0.05)
    assert evidence(EvidenceQuery(account='A2333', action='through', tx=txs[0]))['score'] == pytest.approx(0.58, abs=0.05)
    tl = evidence(EvidenceQuery(account='A2333', action='timeline', tx_ids=txs))
    assert len(tl['snapshots']) == len(txs) + 1
    assert tl['snapshots'][-1]['score'] > 50
    assert evidence(EvidenceQuery(account='A2333', action='nodev'))['score'] > 50
    assert evidence(EvidenceQuery(account='A2333', action='omit', tx=txs[-1]))['features']['cycle'] == 0
    assert evidence(EvidenceQuery(account='A2333', action='devices'))['features']['devicePeers'] == 0
    assert evidence(EvidenceQuery(account='A2333', action='window', minutes=60))['score'] >= 0
    assert evidence(EvidenceQuery(account='A2333', action='compare'))['score'] >= 0


def test_labels_refused_and_no_history():
    csv = (P / 'samples/challenge.csv').read_text(encoding='utf-8')
    q = EvidenceQuery(account='001', action='before', tx='T0', ledger=Import(csv=csv))
    assert evidence(q)['score'] is None
    q.ledger.labels = 'account,label\n001,1'
    with pytest.raises(HTTPException):
        evidence(q)


def test_http_security_and_health():
    client = TestClient(app)
    h = client.get('/api/health')
    assert h.status_code == 200 and h.json()['ok'] is True
    assert h.headers['x-content-type-options'] == 'nosniff'
    assert h.headers['x-frame-options'] == 'DENY'
    assert 'no-store' in h.headers['cache-control']
    # Reject invalid non-UUIDv4 workspace key (when DB configured) or return 503 honestly.
    bad_ws = client.get('/api/cases', headers={'X-Workspace': '0' * 36})
    assert bad_ws.status_code in (403, 503)
    # Expanded label denylist catches target_label / is_mule_flag.
    r_lbl = client.post('/api/investigate', json={
        'csv': 'a,b,amt,m,d,p,target_label\nA1,A2,100,1,D1,P1,1',
        'mapping': {'source': 'a', 'target': 'b', 'amount': 'amt', 'minute': 'm', 'device': 'd', 'beneficiary': 'p', 'tx': 'target_label'},
    })
    assert r_lbl.status_code == 422
    # Reject >10 MB payload before processing.
    big = client.post('/api/inspect', content=b' ' * (10 * 1024 * 1024 + 10), headers={'Content-Type': 'application/json'})
    assert big.status_code == 413


def test_demo_claims():
    d = json.loads((P / 'models/casebook.json').read_text(encoding='utf-8'))
    for k, cid in d['controls'].items():
        assert not d['accounts'][cid]['alert'], f'Control {k} ({cid}) falsely alerted!'
    assert d['accounts']['A2342']['split']['n'] == 3
    assert d['accounts']['A2333']['f']['cycle'] == 4
    stress = json.loads((P / 'eval/stress.json').read_text(encoding='utf-8'))
    hold = json.loads((P / 'models/metrics.json').read_text(encoding='utf-8'))['models']['Graph + behaviour']
    assert set(stress['groups']) == {i for i, p, y in hold['predictions'] if y}
    assert all(hold[k] == v for k, v in stress['results'][0]['original'].items())
    ms = json.loads((P / 'eval/multiseed.json').read_text(encoding='utf-8'))
    assert len(ms['seeds']) == 10

def test_no_device_counterfactual_preserves_model():
    csv = (P / "samples/challenge.csv").read_text(encoding="utf8")
    ledger = Import(csv=csv, use_device=False)
    client = TestClient(app)
    original = client.post("/api/investigate", json=ledger.model_dump()).json()
    changed = client.post("/api/investigate", json={**ledger.model_dump(), "exclude": "T2"}).json()
    assert changed["device_mode"] == original["device_mode"] == "no_device"
    assert changed["threshold"] == original["threshold"]
    omitted = evidence(EvidenceQuery(account="001", ledger=ledger, action="omit", tx="T2"))
    assert omitted["score"] == pytest.approx(changed["accounts"]["001"]["score"])
    replay = evidence(EvidenceQuery(account="001", ledger=ledger, action="timeline", tx_ids=["T7"]))
    assert replay["snapshots"][-1]["score"] == pytest.approx(original["accounts"]["001"]["score"])
