"""Reproduce screening comparisons from seed 41 using the same account cohorts."""
from pathlib import Path
import sys,json
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from pipeline import analyse, fit, generate, precision_recall_curve, confusion_matrix, np

df,truth=generate(seed=41)
truth=truth.set_index('account')
parts=[analyse(df[df.minute.between(a*1440,b*1440-1)])[0] for a,b in [(0,24),(24,42),(42,60)]]
train,val,test=parts
assert len(set.union(*(set(x.index) for x in parts)))==sum(map(len,parts))
y=[truth.loc[x.index,'label'] for x in parts]

def rules(x):
    return ((x.passThrough>=.9).astype(int)+(x.dwell<=10)+(x.velocity>=3)+(x.deviation>=3))
def graph_rules(x):
    return rules(x)+2*(x.cycle>=3)+(x.hops>=3)+(x.propagation>=4)
def boosted(width):
    m=fit(train.iloc[:,:width],y[0])
    return lambda x:m.predict_proba(x.iloc[:,:width])[:,1]
results={}
for name,predict in [('Rules',rules),('Rules + graph',graph_rules),('Behaviour',boosted(7)),('Graph + behaviour',boosted(train.shape[1]))]:
    p,r,t=precision_recall_curve(y[1],predict(val))
    cutoff=float(t[np.argmax((2*p*r/(p+r+1e-9))[:-1])])
    tn,fp,fn,tp=map(int,confusion_matrix(y[2],predict(test)>=cutoff).ravel())
    results[name]=dict(threshold=cutoff,tp=tp,fp=fp,fn=fn,tn=tn,precision=tp/(tp+fp),recall=tp/(tp+fn),far=fp/(fp+tn),f1=2*tp/(2*tp+fp+fn))
frozen=json.loads((ROOT/'metrics.json').read_text())['models']
for name in frozen:
    for key,value in results[name].items():
        assert abs(frozen[name][key]-value)<1e-6,(name,key,value)
print(results)
(ROOT/'eval/metrics.json').write_text(json.dumps(results,indent=2))
