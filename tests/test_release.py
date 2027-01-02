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
