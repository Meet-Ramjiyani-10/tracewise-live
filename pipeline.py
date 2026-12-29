from pathlib import Path
import json, math, time
from bisect import bisect_right, bisect_left
from collections import defaultdict
import networkx as nx, numpy as np, pandas as pd
import xgboost as xgb
from sklearn.metrics import precision_recall_curve,average_precision_score,confusion_matrix,auc
from generate import generate
ROOT=Path(__file__).resolve().parent
ART=ROOT
cols=['volume','peak','age','velocity','passThrough','dwell','deviation','partners','newPayees','devicePeers','sharedPayees','density','internal','deviceShare','fanIn','fanOut','cycle','hops','propagation']
def ingest(df):
 df=df.copy()
 if not {'source','target','minute','amount','device','beneficiary'}<=set(df):raise ValueError('Use the sample CSV columns.')
 if not 1<=len(df)<=60000:raise ValueError('Expected 1 to 60000 rows.')
 for k in ['source','target','device','beneficiary']:
  if df[k].isna().any() or not df[k].astype(str).str.fullmatch('[a-zA-Z0-9_-]{1,32}').all():raise ValueError('Identifiers must use letters, digits, _ or -.')
  df[k]=df[k].astype(str)
 if (df.source==df.target).any() or not df.amount.between(.01,1e10).all() or not df.minute.between(0,1e8).all() or (df.minute%1!=0).any():raise ValueError('Check transfers, positive INR, integer minutes.')
 return df.sort_values('minute',kind='stable')
def analyse(df,window=45,fan=3):
 df=ingest(df)
 G=nx.MultiDiGraph(); W=nx.Graph(); dev=defaultdict(set);ben=defaultdict(set);inc=defaultdict(list);out=defaultdict(list)
 events=[]
 for a,b,v,t,d,h in df[['source','target','amount','minute','device','beneficiary']].itertuples(index=False,name=None):
  i=len(events);events.append([a,b,float(v),int(t),d,h]);inc[b].append(i);out[a].append(i);dev[d].add(a);ben[h].add(a)
  G.add_edge(('account',a),('account',b),amount=v,minute=t);G.add_edge(('device',d),('account',a));G.add_edge(('account',a),('payee',h))
  W.add_edge(a,b,weight=W.get_edge_data(a,b,{}).get('weight',0)+1)
 communities=nx.community.louvain_communities(W,seed=27)
 group={a:j for j,g in enumerate(communities) for a in g}
 stats=[]
 for g in communities:
  internal=2*W.subgraph(g).size(weight='weight')
  stats.append([len(g),nx.density(W.subgraph(g)),internal/sum(W.degree(a,weight='weight') for a in g),sum(any(len(dev[events[i][4]])>1 for i in out[a]) for a in g)/len(g)])
 times={a:[events[i][3] for i in ids] for a,ids in out.items()}
 paths={};flags=defaultdict(set);cyc=defaultdict(int);hops=defaultdict(int);truncated=False
 def record(ids,tag):
  for a in {x for i in ids for x in events[i][:2]}:
   flags[a].add(tag)
   if tag=='Cycle':cyc[a]=max(cyc[a],len(ids))
   if tag in ('Cycle','Chain','Rapid'):hops[a]=max(hops[a],len(ids))
   if (tag=='Cycle',len(ids))>(bool(cyc[a] and a in paths and events[paths[a][0]][0]==events[paths[a][-1]][1]),len(paths.get(a,[]))):paths[a]=ids
 def walk(ids,seen):
  nonlocal truncated,budget
  last=events[ids[-1]]
  for pos in range(bisect_right(times.get(last[1],()),last[3]),len(out[last[1]])):
   j=out[last[1]][pos]
   _,b,v,t,*_=events[j]
   if t<=last[3]:continue
   if t-events[ids[0]][3]>window:break
   if budget<=0:truncated=True;break
   budget-=1
   more=ids+[j]
   if b==events[ids[0]][0] and len(more)>=3:record(more,'Cycle')
   if b in seen:continue
   if .90<=v/last[2]<=1.1 and t-last[3]<=10:record(ids[-1:]+[j],'Rapid')
   if len(more)>=3:record(more,'Chain')
   if len(more)<6:walk(more,seen|{b})
 for i,e in enumerate(events):
  budget=160;walk([i],set(e[:2]))
 def burst(ids,k,tag):
  left=0;best=0
  for j,i in enumerate(ids):
   while events[i][3]-events[ids[left]][3]>window:left+=1
   n=len({events[z][k] for z in ids[left:j+1]})
   if n>best and n>=fan:record(ids[left:j+1],tag)
   best=max(n,best)
  return best
 accounts={};features={}
 for a in sorted(W):
  ii,oo=inc[a],out[a];allids=sorted(ii+oo);ts=[events[i][3] for i in allids];vs=[events[i][2] for i in allids]
  ds=sorted(set(events[i][4] for i in oo));peers=sorted(set().union(*(dev[d] for d in ds))-{a})
  pays={events[i][5] for i in oo};shared=sum(len(ben[b])>=2 for b in pays)
  gaps=[];ratio=0
  for i in ii:
   pos=bisect_right(times.get(a,()),events[i][3])
   nxt=oo[pos] if pos<len(oo) else None
   if nxt is not None:
    dt=events[nxt][3]-events[i][3];gaps.append(dt)
    if dt<=10:ratio=max(ratio,min(1,events[nxt][2]/events[i][2]))
  fi=burst(ii,0,'Fan-in');fo=burst(oo,1,'Fan-out')
  vel=max(j-bisect_left(ts,t-10)+1 for j,t in enumerate(ts))
  median=float(np.median(vs[:-1] or vs));st=stats[group[a]]
  features[a]=[sum(vs),max(vs),ts[-1]-ts[0],int(vel),ratio,min(gaps or [99999]),vs[-1]/median,W.degree(a),len(pays)/max(1,len(oo)),len(peers),shared,*st[1:],fi,fo,cyc[a],hops[a]]
  accounts[a]=dict(id=a,group=group[a],peers=peers,devices=ds,median=median,latest=vs[-1],incoming=len(ii),outgoing=len(oo),ids=allids)
 seeds={a:float(cyc[a]>=3 or (hops[a]>=3 and features[a][4]>=.9)) for a in W}
 for a in W:
  risk=sum(seeds[b]*W[a][b]['weight'] for b in W[a])/W.degree(a,weight='weight')
  features[a][9]=len(accounts[a]['peers']) if hops[a]>=2 or features[a][4]>=.9 else 0
  features[a].append(round(12*risk,4))
  accounts[a].update(tags=sorted(flags[a]),path=paths.get(a,[]),f=dict(zip(cols,features[a])))
 return pd.DataFrame.from_dict(features,orient='index',columns=cols),dict(accounts=accounts,events=events,communities=stats,truncated=truncated)
def fit(X,y):
 m=xgb.XGBClassifier(max_depth=3,min_child_weight=3,n_estimators=52,learning_rate=.09,n_jobs=3,random_state=27)
 return m.fit(X,y)
def apply(m,X,data,threshold):
 p=m.predict_proba(X)[:,1];sh=m.get_booster().predict(xgb.DMatrix(X),pred_contribs=True)
 for i,a in enumerate(X.index):
  data['accounts'][a].update(score=float(p[i])*100,alert=bool(p[i]>=threshold),why=[[cols[k],round(float(sh[i,k]),3)] for k in np.argsort(-abs(sh[i,:-1]))[:5]])
 data['threshold']=threshold*100
 zero=m.predict_proba(X.assign(propagation=0))[:,1]
 for a,z in zip(X.index,zero):data['accounts'][a]['without']=float(z)*100
 return p
def build():
 (ROOT/'data').mkdir(exist_ok=True)
 t=time.time();df,labels=generate(seed=41);df.to_csv(ROOT/'transfers.csv',index=False);labels.to_csv(ROOT/'data/labels.csv',index=False);labels=labels.set_index('account')
 batches=[analyse(df[df.minute.between(l*1440,r*1440-1)]) for l,r in [(0,24),(24,42),(42,60)]]
 (tr,_),(va,_),(te,data)=batches
 met=dict(seed=41,total=len(df),accounts=len(labels),models={})
 for name,w in [('Behaviour',7),('Graph + behaviour',len(cols))]:
  m=fit(tr.iloc[:,:w],labels.loc[tr.index,'label'])
  pr,re,th=precision_recall_curve(labels.loc[va.index,'label'],m.predict_proba(va.iloc[:,:w])[:,1])
  threshold=float(th[np.argmax((2*pr*re/(pr+re+1e-9))[:-1])])
  y=labels.loc[te.index,'label'];p=m.predict_proba(te.iloc[:,:w])[:,1]
  tn,fp,fn,tp=map(int,confusion_matrix(y,p>=threshold).ravel())
  pr,re,_=precision_recall_curve(y,p)
  met['models'][name]=dict(precision=tp/max(tp+fp,1),recall=tp/(tp+fn),f1=2*tp/(2*tp+fp+fn),far=fp/(fp+tn),auc=float(auc(re,pr)),ap=float(average_precision_score(y,p)),threshold=threshold,tp=tp,fp=fp,fn=fn,tn=tn,curve=list(zip(re.tolist(),pr.tolist())))
  met['models'][name]['predictions']=sorted([[a,float(v),int(l)] for a,v,l in zip(te.index,p,y)],key=lambda x:(-x[1],x[0]))
  if w==7:m.save_model(ART/'baseline.json')
  print(name,tp,fp,fn,tn,threshold)
 m.save_model(ART/'graph.json');apply(m,te,data,threshold)
 data['controls']={};met['scenarios']={}
 for scenario,g in labels.loc[te.index].groupby('scenario'):
  if g.role.iloc[0]=='control':data['controls'][scenario]=g.index[0]
  if g.label.sum():met['scenarios'][scenario]=[sum(data['accounts'][a]['alert'] for a in g.index),len(g)]
 met['controls']={k:data['accounts'][v]['alert'] for k,v in data['controls'].items()}
 print(met['controls'],met['scenarios'],time.time()-t)
 from signals import enrich
 enrich(data)
 (ART/'metrics.json').write_text(json.dumps(met,indent=1));(ART/'casebook.json').write_text(json.dumps(data))
if __name__=='__main__':build()


