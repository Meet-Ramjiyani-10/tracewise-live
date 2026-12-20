from collections import defaultdict
from itertools import combinations
import networkx as nx

def enrich(data):
 E=data['events'];A=data['accounts'];window=data.get('window',45)
 data.setdefault('tx',[f'T{i+1}' for i in range(len(E))])
 graph=nx.Graph();splits={}
 for a,v in A.items():
  ids=v['ids']
  v['cross']=[i for i in ids if A[E[i][0]]['group']!=A[E[i][1]]['group']]
  if not v['f']['fanOut']>=2:continue
  outs=[i for i in ids if E[i][0]==a]
  for i in outs:
   t=E[i][3];routes=defaultdict(dict)
   for j in outs:
    b=E[j][1]
    if not t<=E[j][3]<=t+window:continue
    for k in A[b]['ids']:
     x,y,_,u,*_=E[k]
     if x==b and y!=a and E[j][3]<u<=t+window:routes[y].setdefault(b,(j,k))
   for dest,branches in routes.items():
    if len(branches)<2:continue
    pairs=list(branches.values());start=min(E[j][3] for j,k in pairs);end=max(E[k][3] for j,k in pairs)
    prior=[z for z in ids if E[z][1]==a and end-window<=E[z][3]<start]
    seed=prior[-1:] 
    route=sorted(seed+[z for pair in pairs for z in pair])
    obj=dict(ids=route,origin=a,dest=dest,n=len(pairs),credit=E[seed[0]][2] if seed else None,sent=round(sum(E[j][2] for j,k in pairs),2),merged=round(sum(E[k][2] for j,k in pairs),2))
    for x in {z for idx in route for z in E[idx][:2]}:
     if x not in splits or splits[x]['n']<obj['n']:splits[x]=obj
 for a,v in A.items():
  f=v['f'];tags=v['tags']
  if 'Cycle' in tags:tags[tags.index('Cycle')]='Circular flow'
  if a in splits:
   v['split']=splits[a];tags.insert(0,'Split and merge')
   if not f['cycle']:v['path']=splits[a]['ids']
  v['role']='Distributor' if a in splits and splits[a]['origin']==a else 'Collector' if a in splits and splits[a]['dest']==a else 'Loop participant' if f['cycle'] else 'Relay candidate' if f['hops'] and f['passThrough']>=.9 else 'Fan-out source' if f['fanOut']>=data.get('fan',3) else 'Receiving hub' if f['fanIn']>=data.get('fan',3) else 'Counterparty'
  if v['path']:
   graph.add_edges_from((a,i) for i in v['path'])
   if a in splits:graph.add_edges_from((a,i) for i in splits[a]['ids'])
 data['cases']=[]
 for g in nx.connected_components(graph):
  ids=sorted(i for i in g if isinstance(i,int));members=sorted({x for i in ids for x in E[i][:2]},key=lambda x:(-A[x]['score'],x))
  data['cases'].append(dict(key=data['tx'][ids[0]],ids=ids,members=members))
 data['cases'].sort(key=lambda c:-A[c['members'][0]]['score'])

