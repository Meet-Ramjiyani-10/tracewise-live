"""Smoke tests for a clean checkout, including links, bundled assets and upload."""
import re

from fastapi.testclient import TestClient

from build import P, render
from server import app


def test_document_links():
    for doc in [*P.glob("*.md"), *(P / "docs").glob("*.md")]:
        for link in re.findall(r"\]\(([^)]+)\)", doc.read_text(encoding="utf8")):
            if not link.startswith(("https:", "http:", "#")):
                assert (doc.parent / link.split("#")[0]).exists(), (doc, link)


def test_dashboard_and_sample_upload():
    with TestClient(app) as client:
        page = client.get("/")
        assert page.status_code == 200
        assert page.text == render(website=True)
        assert "A2333" in page.text
        assert "DATA_HERE" not in page.text
        for sample in (P / "samples").glob("*.csv"):
            assert client.get("/sample/" + sample.name).content == sample.read_bytes()
        csv = client.get("/sample/challenge.csv").content.decode()
        result = client.post("/api/investigate", json={"csv": csv})
        assert result.status_code == 200
        data = result.json()
        assert len(data["accounts"]) == 7
        assert len(data["events"]) == 8
        assert data["accounts"]["001"]["alert"]


def test_video_ledger_reproduces_holdout():
    import csv
    import json

    ledger = (P / "samples/Tracewise-Demo-Ledger.csv").read_text(encoding="utf8")
    with TestClient(app) as client:
        data = client.post("/api/investigate", json={"csv": ledger}).json()
    accounts = data["accounts"]
    assert len(data["events"]) == 13325
    assert len(accounts) == 667
    with (P / "samples/Tracewise-Demo-Labels.csv").open(encoding="utf8") as f:
        truth = {r["account"]: int(r["label"]) for r in csv.DictReader(f)}
    assert accounts.keys() == truth.keys()
    alerts = {k for k, v in accounts.items() if v["alert"]}
    assert len(alerts) == 85
    assert sum(truth.values()) == 72
    assert sum(truth[k] for k in alerts) == 59
    assert accounts["A2333"]["alert"] and not accounts["A2574"]["alert"]
    models = json.loads((P / "models/metrics.json").read_text(encoding="utf8"))["models"]
    for name, hits in [("Behaviour", 35), ("Graph + behaviour (no device)", 38),
                       ("Graph + behaviour", 41)]:
        ranked = sorted(models[name]["predictions"], key=lambda row: -row[1])
        assert ranked[49][1] > ranked[50][1]
        assert sum(truth[row[0]] for row in ranked[:50]) == hits
