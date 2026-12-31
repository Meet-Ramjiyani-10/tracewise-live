from pathlib import Path
import json
P = Path(__file__).resolve().parent

def read(name):
    return (P/name if (P/name).exists() else P/name.replace("/","_")).read_text(encoding="utf-8-sig")

def render(data=None, website=False):
    page = read("ui.html").replace("</style>",read("design.css")+read("theme.css")+"</style>")
    scripts = "\n".join(read(name) for name in ("fifo.js","records.js","web.js","desk.js","lab.js","explore.js","ui.js"))
    page = page.replace("/*MORE*/",read("more.js")).replace("/*LEDGER*/",read("ledger.js")).replace("/*CODE*/",scripts)
    page = page.replace("const db=", "const stress="+read("eval/stress.json")+";const diagnosis="+read("eval/diagnosis.json")+";const proofResults="+read("eval/metrics.json")+";const db=")
    page = page.replace("const db=", "const externalTest="+read("eval/ibm_daily.json")+";const webMode="+json.dumps(website)+";let db=")
    return page.replace("METRICS_HERE",read("metrics.json")).replace("DATA_HERE",json.dumps(data) if data else read("casebook.json"))

if __name__ == "__main__":
    (P/"Tracewise.html").write_text(render(),encoding="utf8")
