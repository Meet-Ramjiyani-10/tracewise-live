from pathlib import Path
import json
P=Path(__file__).resolve().parent
def render(data=None):
 s=(P/'ui.html').read_text(encoding='utf-8-sig')
 return s.replace('/*MORE*/',(P/'more.js').read_text(encoding='utf-8-sig')).replace('/*CODE*/',(P/'ui.js').read_text(encoding='utf-8-sig')).replace('/*LEDGER*/',(P/'ledger.js').read_text(encoding='utf-8-sig')).replace('DATA_HERE',json.dumps(data) if data else (P/'casebook.json').read_text()).replace('METRICS_HERE',(P/'metrics.json').read_text())
if __name__=='__main__':(P/'Tracewise.html').write_text(render(),encoding='utf8')

