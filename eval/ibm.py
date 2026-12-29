"""Re-run using python eval/ibm.py path/to/HI-Small_Trans.csv"""
import sys,json,time,hashlib
from pathlib import Path
import duckdb
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from adapter import run

start=time.perf_counter()
path=Path(sys.argv[1])
from ibm_input import prepare_ibm
c,tot,n=prepare_ibm(path)
# Score calendar days independently. Count each sender once across all days.
daily=[]
seen={}
for day, in c.execute('select distinct t::date from eligible order by 1').fetchall():
    d=c.execute('''select source,target,amount,date_diff('minute',min(t) over(),t) as minute,truth
                   from eligible where t::date=? order by t,source,target,amount''',[day]).df()
    d['device']=['NO_LINK_'+str(i) for i in d.index]
    d['beneficiary']=d.target
    result=run(d[['source','target','amount','minute','device','beneficiary']],45,3)
    for a,v in d.groupby('source').truth.max().items():
        alert,label=seen.get(a,(False,False))
        seen[a]=(alert or result['accounts'][a]['alert'],label or bool(v))
    daily.append(dict(day=str(day),rows=len(d),positive_transactions=int(d.truth.sum()),inference_ms=result['elapsed'],truncated=result['truncated']))
    print(daily[-1],flush=True)
    del result
pred=list(seen.values())
tp,fp,fn,tn=[pred.count(pair) for pair in [(True,True),(True,False),(False,True),(False,False)]]
def ratio(a,b):return a/b if b else None
assert sum(x['rows'] for x in daily)==n
report=dict(source='IBM HI-Small synthetic, Kaggle ealtman2019',sha256=hashlib.file_digest(path.open('rb'),'sha256').hexdigest(),full_rows=tot[0],full_positive_transactions=tot[1],eligible=n,positive_transactions=sum(x['positive_transactions'] for x in daily),senders=len(seen),tp=tp,fp=fp,fn=fn,tn=tn,precision=ratio(tp,tp+fp),recall=ratio(tp,tp+fn),false_positive_rate=ratio(fp,fp+tn),seconds=round(time.perf_counter()-start,2),daily=daily)
print({k:v for k,v in report.items() if k!='daily'})
(ROOT/'eval/ibm_daily.json').write_text(json.dumps(report,indent=2))
