from pathlib import Path
import json

P = Path(__file__).resolve().parent


def read(name):
    if name.startswith("eval/"):
        path = P / name
    else:
        folder = "models" if name.endswith(".json") else "frontend"
        path = P / folder / name
    return path.read_text(encoding="utf-8-sig")


def render(data=None, website=False):
    page = read("ui.html").replace("</style>", read("design.css") + read("theme.css") + "</style>")
    scripts = "\n".join(read(name) for name in ("fifo.js", "records.js", "web.js", "desk.js", "lab.js", "explore.js", "network.js", "ui.js"))
    page = page.replace("/*MORE*/", read("more.js")).replace("/*LEDGER*/", read("ledger.js")).replace("/*CODE*/", scripts)
    multiseed = read("eval/multiseed.json") if (P / "eval/multiseed.json").exists() else "{}"
    inject = (
        f"const stress={read('eval/stress.json')};"
        f"const diagnosis={read('eval/diagnosis.json')};"
        f"const proofResults={read('eval/metrics.json')};"
        f"const multiseed={multiseed};"
        f"const externalTest={read('eval/ibm_daily.json')};"
        f"const webMode={json.dumps(website)};"
        "let db="
    )
    page = page.replace("const db=", inject)
    return page.replace("METRICS_HERE", read("metrics.json")).replace("DATA_HERE", json.dumps(data) if data else read("casebook.json"))


if __name__ == "__main__":
    (P / "Tracewise.html").write_text(render(), encoding="utf8")
