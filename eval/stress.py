"""Synthetic transfer tests. Labels remain separate from every feature matrix."""
import sys,json,random
from pathlib import Path
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT))
from pipeline import analyse,fit,np,pd,xgb,precision_recall_curve,generate,cols
from sklearn.metrics import confusion_matrix

def scenario(seed,offset):
    r=random.Random(seed)
    ids=[f'S{seed}_{i}' for i in range(500)]
    r.shuffle(ids)
    rows=[]
    def pay(a,b,v,t,device=None):
        rows.append([a,b,round(v,2),t,device or 'D'+a,'P'+b])
    for _ in range(4400):
        a,b=r.sample(ids,2)
        pay(a,b,min(9000,r.lognormvariate(6,1)),r.randrange(20000))
    # Legitimate large purchases, household devices, business disbursements and refunds.
    for a in ids[50:150]:
        pay(a,r.choice(ids[300:]),r.randint(9000,80000),r.randrange(20000,22000))
    for j,a in enumerate(ids[150:175]):
        pay(a,ids[301],800,21000+j,'Family'+str(j//4))
    for j,a in enumerate(ids[200:220]):
        pay(ids[180],a,20000+j*50,21500+j)
        pay(a,ids[181],1200,21800+j)
        pay(ids[181],a,1200,21850+j)
    for j in range(6):
        a,b,c,d=ids[4*j:4*j+4]
        t=22000+120*j
        v=r.randint(400,18000)
        delay=r.randint(2,6) if not offset else r.randint(16,28)
        for k,(u,w,ratio) in enumerate([(a,b,1),(b,c,.97),(c,d,.94),(d,a,.9)]):
            pay(u,w,v*ratio,t+k*delay,'Joint'+str(j) if j%2 and not offset else None)
    for j in range(3):
        a,b,c,d,e=ids[24+j*5:29+j*5]
        t=23000+120*j
        for k,(u,w,v) in enumerate([(a,b,9000),(b,c,4000),(b,d,4900),(c,e,3920),(d,e,4800)]):
            pay(u,w,v,t+k*(16 if offset else 3))
    df=pd.DataFrame(rows,columns='source target amount minute device beneficiary'.split()).sort_values('minute',kind='stable')
    return df,set(ids[:39]),set(ids[50:150])

def report(y,p):
    tn,fp,fn,tp=map(int,confusion_matrix(y,p).ravel())
    return dict(tp=tp,fp=fp,fn=fn,tn=tn)

if __name__=='__main__':
    old=xgb.XGBClassifier();old.load_model(ROOT/'graph.json')
    cut=json.loads((ROOT/'metrics.json').read_text())['models']['Graph + behaviour']['threshold']
    # Retrain without absolute amount, device or community features.
    features=['velocity','passThrough','dwell','partners','newPayees','fanIn','fanOut','cycle','hops','propagation']
    groups={}
    df,labels=generate(seed=41,ring_ids=groups);labels=labels.set_index('account')
    def part(l,h):
        x=analyse(df[df.minute.between(l*1440,h*1440-1)])[0]
        return x,labels.loc[x.index,'label']
    tr,y=part(0,24);va,z=part(24,42)
    alt=fit(tr[features],y)
    p,r,t=precision_recall_curve(z,alt.predict_proba(va[features])[:,1])
    limit=float(t[np.argmax((2*p*r/(p+r+1e-9))[:-1])])
    test,truth=part(42,60)
    alt.save_model(ROOT/'challenger.json')
    results=[]
    def compare(name,x,y,big):
        a=old.predict_proba(x)[:,1]>=cut
        b=alt.predict_proba(x[features])[:,1]>=limit
        results.append(dict(name=name,original=report(y,a),challenger=report(y,b),large=[int(a[big].sum()),int(b[big].sum()),int(big.sum())]))
    compare('Original holdout',test,truth,test.index.isin([]))
    for slow in [False,True]:
        xs=[];ys=[];bs=[]
        for seed in [723,881,997]:
            data,truth,big=scenario(seed,slow)
            x=analyse(data)[0]
            xs.append(x);ys.extend(x.index.isin(truth));bs.extend(x.index.isin(big))
            if seed==723 and not slow:
                data.to_csv(ROOT/'stress.csv',index=False)
                pd.DataFrame({'account':x.index,'label':x.index.isin(truth).astype(int)}).to_csv(ROOT/'stress-labels.csv',index=False)
        compare('Mixed activity' if not slow else 'Slower transfers, no shared ring devices',pd.concat(xs),ys,np.array(bs))
    print(results)
    (ROOT/'eval/stress.json').write_text(json.dumps(dict(results=results,features=features,threshold=limit,groups={a:groups[a] for a in test.index if a in groups}),indent=2))
