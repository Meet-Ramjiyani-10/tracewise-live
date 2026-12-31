import random, pandas as pd
from pathlib import Path
def generate(seed=27,n=2000,count=40000,ring_ids=None):
 r=random.Random(seed); rows=[]; truth=[];all_devices={}
 for period,(start,end) in enumerate([(0,24),(24,42),(42,60)]):
  ids=[f'A{j+1000}' for j in range(n*period//3,n*(period+1)//3)]
  devices={a:'D'+a[1:] for a in ids}
  groups={a:('ordinary','peer') for a in ids}
  def add(a,b,v,t,ben=None):
   rows.append([a,b,round(v,2),t,ben or 'B'+b[1:]])
  t0=start*1440
  for k in range(count//3-340):
   a,b=r.sample(ids,2)
   add(a,b,r.choice([r.randrange(100,3000),r.randrange(40,650),r.randrange(50,1400)]),r.randrange(t0,(end-1)*1440))
  for g in range(25):
   q=ids[g*8:g*8+8]
   kind=['ring','split','merge','rapid','chain'][g%5]
   t=(end-1)*1440+540+g*18 if g<2 else r.randrange(t0+1440,(end-1)*1440-60)
   v=r.randrange(9000,32000)
   flows=[[(0,1,1),(1,2,.98),(2,3,.96),(3,0,.92)],[(0,1,1),(1,2,.38),(1,3,.32),(1,4,.28),(2,5,.37),(3,5,.31),(4,5,.27)],[(2,1,.3),(3,1,.3),(4,1,.4),(1,5,.97)],[(0,1,1),(1,2,.96)],[(0,1,1),(1,2,.97),(2,3,.95),(3,4,.93),(4,5,.91)]][g%5]
   if g==0:v=10000
   # Two lookalike groups per pattern use the same transaction topology.
   planted=g<15
   if planted and ring_ids is not None:
    for u,vv,_ in flows:
     for index in (u,vv):ring_ids[q[index]]=f"{period}-{g}"
   for j,(a,b,f) in enumerate(flows):
    add(q[a],q[b],v*f,t+2*j+(2 if j==3 and g==0 else 0))
    for z in [a,b]:
     groups[q[z]]=(kind if planted else 'lookalike','member' if planted else 'peer')
     if g<10 or g==18:devices[q[z]]='D'+q[0][1:]
   if g<10 or g==17:
    for j in [1,2,3]: add(q[j],ids[500+g],75,t-30+j,'B'+ids[500+g][1:])
  for i,kind in enumerate(['merchant','payroll','landlord','family']):
   a=ids[240+i];groups[a]=(kind,'control')
   for j in range(32):
    b=ids[300+j];t=t0+1440*3+10*j
    if i==0:add(b,a,950+j,t)
    if i==1:add(a,b,18000+j*31,t0+5*1440+j)
    if i==2:
     for day in [1,9,16]:add(ids[300+j%5],a,8000,t0+day*1440+j)
    if i==3:
     devices[ids[350+j%4]]=devices[a];add(a,ids[350+j%4],150+j,t)
  all_devices.update(devices)
  for a in ids:truth.append([a,*groups[a],int(groups[a][1]=='member')])
 df=pd.DataFrame(rows,columns='source target amount minute beneficiary'.split()).sort_values('minute')
 df['device']=df.source.map(all_devices)
 return df,pd.DataFrame(truth,columns='account scenario role label'.split())


