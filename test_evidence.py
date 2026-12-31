import json
import pytest
from fastapi import HTTPException
from server import P,Import,EvidenceQuery,evidence

def test_case_replay():
    def check(action,tx=None):
        return evidence(EvidenceQuery(account="A2333",action=action,tx=tx))
    assert check("before","T13318")["score"] == pytest.approx(.615775,abs=.001)
    assert check("through","T13318")["score"] == pytest.approx(66.95,abs=.01)
    assert check("omit","T13321")["features"]["cycle"]==0
    assert check("devices")["features"]["devicePeers"]==0
    assert check("window",None)["score"]>=0
    assert check("compare")["score"]>=0

def test_labels_refused_and_no_history():
    csv=(P/"challenge.csv").read_text()
    q=EvidenceQuery(account='001',action='before',tx='T0',ledger=Import(csv=csv))
    assert evidence(q)["score"] is None
    q.ledger.labels='account,label\n001,1'
    with pytest.raises(HTTPException):evidence(q)

def test_demo_claims():
    d=json.loads((P/'casebook.json').read_text())
    assert not d['accounts'][d['controls']['merchant']]['alert']
    assert d['accounts']['A2342']['split']['n']==3
    assert d['accounts']['A2333']['f']['passThrough']==0
    stress=json.loads((P/'eval/stress.json').read_text())
    hold=json.loads((P/'metrics.json').read_text())['models']['Graph + behaviour']
    assert set(stress['groups'])=={i for i,p,y in hold['predictions'] if y}
    assert all(hold[k]==v for k,v in stress['results'][0]['original'].items())
