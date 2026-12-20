import pandas as pd, re, math
FIELDS=['source','target','amount','minute','device','beneficiary']
def prepare(raw,mapping):
 if len(set(mapping.values()))!=len(mapping):raise ValueError('Map distinct columns.')
 if not 1<=len(raw)<=60000:raise ValueError('Use 1–60,000 transfers.')
 d=raw[list(mapping.values())].copy();d.columns=list(mapping)
 errors=[]
 for k in set(mapping)-{'minute','amount'}:
  bad=~d[k].str.fullmatch('[A-Za-z0-9_-]{1,32}',na=False)|d[k].isin(['__proto__','constructor','prototype'])
  errors.extend((i+2,k,'Invalid identifier') for i in d.index[bad])
 for k in ['minute','amount']:
  v=pd.to_numeric(d[k],errors='coerce')
  ok=(v.between(0,1e8)&(v%1==0)) if k=='minute' else v.between(.01,1e10)&((v*100-v.mul(100).round()).abs()<1e-5)
  errors.extend((i+2,k,'Expected whole minute or positive INR with up to two decimals') for i in d.index[~ok])
  d[k]=v
 for i in d.index[d.source==d.target]:errors.append((i+2,'target','Self payment'))
 if 'tx' in d:
  for i in d.index[d.tx.duplicated(False)]:errors.append((i+2,'tx','Repeated transaction ID'))
 return d,errors
def run(d,w,k):
 from pipeline import analyse,apply,ART
 import xgboost as xgb,json,time
 start=time.perf_counter();x,data=analyse(d[FIELDS],w,k)
 model=xgb.XGBClassifier();model.load_model(ART/'graph.json')
 apply(model,x,data,json.loads((ART/'metrics.json').read_text())['models']['Graph + behaviour']['threshold'])
 data.update(custom=True,window=w,fan=k,tx=list(d.sort_values('minute',kind='stable').tx) if 'tx' in d else ['R'+str(i+2) for i in d.sort_values('minute',kind='stable').index],elapsed=round((time.perf_counter()-start)*1000,1))
 from signals import enrich
 enrich(data);data["elapsed"]=round((time.perf_counter()-start)*1000,1)
 return data

