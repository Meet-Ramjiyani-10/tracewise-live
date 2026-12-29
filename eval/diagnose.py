"""Profile the frozen IBM sender proxy and time the full multigraph build separately."""
import platform

import sys,json,time
from pathlib import Path
import duckdb
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from adapter import run

from ibm_input import prepare_ibm
path=Path(sys.argv[1])
c,tot,n=prepare_ibm(path)
tic=time.perf_counter()
c.execute("""create temp table edges as select from_bank||'_'||account src,to_bank||'_'||account_1 dst,
strptime(timestamp,'%Y/%m/%d %H:%M') t,amount_paid::double amount,payment_currency currency from raw_aml""")
edge_time=time.perf_counter()-tic
network=c.execute("""with pairs as (select src,dst,count(*) w from edges group by src,dst)
select sum(w),count(*),(select count(*) from (select src from edges union select dst from edges)) from pairs""").fetchone()
out=dict(rows=network[0],pairs=network[1],nodes=network[2],edge_seconds=round(edge_time,3),seconds=round(time.perf_counter()-tic,3),cpu=platform.processor(),duckdb=duckdb.__version__)
print(out,flush=True)
gaps=c.execute("""with g as (select p.source,p.t,min(date_diff('minute',i.t,p.t)) gap from eligible p
asof left join eligible i on p.source=i.target and p.t>i.t where p.truth=1 group by p.source,p.t)
select count(distinct source) filter(where gap<=10),count(distinct source) filter(where gap<=45),count(distinct source) filter(where gap<=1440),count(distinct source) filter(where gap is not null) from g""").fetchone()
out['prior']=gaps
for w in [45,90]:
    seen={}
    for day, in c.execute('select distinct t::date from eligible order by 1').fetchall():
        d=c.execute("""select source,target,amount,date_diff('minute',min(t) over(),t) as minute,truth
                   from eligible where t::date=? order by t,source,target,amount""",[day]).df()
        d['device']=['NO_LINK_'+str(i) for i in d.index]
        d['beneficiary']=d.target
        result=run(d.drop(columns='truth'),w,3)
        for a,v in d.groupby('source').truth.max().items():
            r=result['accounts'][a]
            info=seen.setdefault(a,[False,False,0.,0,0,0])
            info[0]|=bool(v)
            info[1]|=bool(r['alert'])
            info[2]=max(info[2],r['score'])
            info[3]=max(info[3],r['f']['cycle'])
            info[4]=max(info[4],r['f']['passThrough'])
            info[5]=max(info[5],r['f']['hops'])
        del result
    pos=[r for r in seen.values() if r[0]]
    out[str(w)]=dict(positive=len(pos),tp=sum(r[1] for r in pos),fp=sum(r[1] for r in seen.values() if not r[0]),peak=round(max(r[2] for r in pos),3),cycle=sum(r[3]>0 for r in pos),rapid=sum(r[4]>=.9 for r in pos),chains=sum(r[5]>=3 for r in pos))
    print(out,flush=True)
    (ROOT/'eval/diagnosis.json').write_text(json.dumps(out,indent=2))

