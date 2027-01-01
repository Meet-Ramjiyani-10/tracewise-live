function modelEvidence(a){
 const effects=a.why.filter(([,v])=>v!==0).slice(0,3)
 return '<div class="drivers"><h3>Model evidence (XGBoost log odds)</h3>'+effects.map(([k,v])=>'<div class=kv><span>'+esc(names[k]||k)+'</span><b class="nowrap '+(v>0?'red':'sea')+'">'+(v>0?'+':'')+v.toFixed(2)+'</b></div>').join('')+
 '<small>Top TreeSHAP contributions in raw log odds (base '+(a.base_odds!=null?a.base_odds.toFixed(2):'—')+'). Positive raises the score; negative lowers it. Associations only, not proof of intent.</small>'+btn('Inspect all top 5','explain()')+'</div>'
}
function stressPanel(){
 const rows=[]
 const totalBig=stress.results[0]?.large?.length===4
 for(const r of stress.results){
  const list=totalBig?[['original','Full (with device)'],['no_device','No-device model'],['challenger','Challenger']]:[['original','Full (with device)'],['challenger','Challenger']]
  for(const [i, [key,label]] of list.entries()){
   if(!r[key])continue
   const {tp,fp,fn,tn}=r[key]
   const bigDen=r.large.at(-1)
   const bigVal=bigDen?r.large[i]+' / '+bigDen:'—'
   const sd=r.seed_recall_std?.[key]
   rows.push(tr([esc(r.name),'<span class="nowrap">'+esc(label)+'</span>',tp,fp,fn,'<span class="nowrap">'+(tp+fp?pct(tp/(tp+fp)):'—')+'</span>','<span class="nowrap">'+pct(tp/(tp+fn))+(sd!=null?' (±'+pct(sd)+')':'')+'</span>','<span class="nowrap">'+pct(fp/(fp+tn))+'</span>','<span class="nowrap">'+bigVal+'</span>']))
  }
 }
 const ctrl=stress.control_scores?Object.entries(stress.control_scores).map(([k,v])=>esc(k)+' ('+esc(v.id)+'): Full '+v.current.toFixed(2)+' / No-device '+v.no_device.toFixed(2)+' / Chall '+v.challenger.toFixed(2)).join(' · '):''
 return '<section class="panel pad gap"><div class=between><h2>Stress tests · decoupled synthetic conditions</h2>'+(webMode?btn('Load stress test','loadStress()','primary'):'')+'</div><p>Planted rings are interleaved inside the active background window (no silent tail). Conditions isolate device availability and transfer speed separately across 3 paired seeds (1,500 accounts).</p><div class=scroll>'+table(['Condition','Model','TP','FP','FN','Precision','Recall (seed ±)','False-alert rate','Large buyers flagged'],rows)+'</div>'+(ctrl?'<small class=gap><b>Legitimate control scores (cutoff Full '+db.threshold.toFixed(2)+' / No-device '+(stress.nodev_threshold*100).toFixed(2)+' / Chall '+(stress.threshold*100).toFixed(2)+'):</b> '+ctrl+'</small>':'')+'<small>Challenger excludes absolute amounts, device and community features. Slower transfers (16–28 min hops) exceed the 10-min rapid window and demonstrate remaining temporal sensitivity.</small></section>'
}
async function loadStress(){
 popup('Synthetic stress test','')
 try{
  const [csv,labels]=await Promise.all(['stress.csv','stress-labels.csv'].map(async name=>{
   const r=await fetch('/sample/'+name)
   if(!r.ok)throw Error('Sample unavailable.')
   return r.text()
  }))
  if($('importBox').open)await loadDesk({name:'Mixed activity · seed 723',csv,labels},null,'Validation')
 }catch(e){$('feedback').textContent=e.message}
}
function openLab(){
 const account=cur,ids=current.slice(),limit=8
 const ledger=activeImport?{...activeImport,exclude:db.change?.tx||null}:null
 if(ledger){delete ledger.labels;delete ledger.name}
 const actions=[['timeline','Rebuild timeline'],['nodev','No-device model'],['devices','Hide device links'],['compare','Compare challenger']]
 modal('<div class="lab"><h2>Evidence lab</h2><p>Original score <b>'+account.score.toFixed(2)+'</b> / 100 · review at '+db.threshold.toFixed(2)+'. Every test uses strictly past transactions where applicable and leaves the saved case unchanged.</p>'+
 '<div class=row>'+actions.map(([k,t])=>'<button data-exp="'+k+'" onclick="experiment(\''+k+'\')">'+t+'</button>').join('')+'</div>'+
 '<div class="row gap"><select aria-label="Transfer to omit" id=labTx>'+ids.map(i=>'<option value="'+esc(db.tx[i])+'">'+esc(db.tx[i])+' · '+esc(usd(E[i][2]))+'</option>').join('')+'</select><button data-exp="omit" onclick="experiment(\'omit\')">Remove payment</button>'+
 '<select aria-label="Path window" id=labWindow>'+[10,30,45,60,90].map(w=>'<option value="'+w+'" '+(w===90?'selected':'')+'>'+w+' min</option>').join('')+'</select><button data-exp="window" onclick="experiment(\'window\')">Test window</button></div>'+
 '<div id=labResult role=status class=gap>Select a test. Counterfactuals rebuild the graph using the active synthetic ledger.</div></div>')
 $('labTx').selectedIndex=Math.max(0,ids.length-1)
 const result=$('labResult'),controls=[...document.querySelectorAll('.lab button,.lab select')]
 const call=body=>post('evidence',{account:account.id,ledger,minutes:+$('labWindow').value,...body})
 const active=()=>result.isConnected&&$('modal').open
 const scale='<div class=labScale><span></span><div><span>0</span><span>50</span><span>100</span></div><span>Score</span><span>Status</span></div>'
 const bar=(name,score,cut)=>'<div class=scoreLine><span>'+esc(name)+'</span>'+(score==null?'<small>Account absent</small><span>—</span><span>—</span>':'<div class=labTrack><i style="width:'+Math.max(0,Math.min(100,score))+'%"></i><em title="Cutoff '+cut.toFixed(2)+'" style="left:'+cut+'%"></em></div><b>'+score.toFixed(2)+'</b><span>'+(score>=cut?'Review':'Below')+'</span>')+'</div>'
 const mark=kind=>document.querySelectorAll('.lab button[data-exp]').forEach(b=>b.classList.toggle('primary',b.dataset.exp===kind))
 window.experiment=async kind=>{
  mark(kind)
  controls.forEach(el=>el.disabled=true)
  result.textContent='Rebuilding graph and scoring…'
  try{
   if(kind==='timeline'){
    // Single batched past-only prefix replay (1 request instead of 9 sequential uploads).
    const steps=ids.filter((i,j)=>!j||E[i][3]!==E[ids[j-1]][3]||i===ids.at(-1))
    const selected=steps.length<=limit?steps:steps.filter((_,i)=>Array.from({length:limit},(_,j)=>Math.round(j*(steps.length-1)/(limit-1))).includes(i))
    const tx_ids=selected.map(i=>db.tx[i])
    const resp=await call({action:'timeline',tx_ids})
    if(!active())return
    let html='<h3>Past-only score timeline</h3><small>Each step uses strictly earlier transactions (including same-minute row order). Vertical line marks cutoff '+db.threshold.toFixed(2)+'.</small>'+scale
    for(const s of resp.snapshots){
     const lbl=s.label==='Before trail'?'Before trail':fmt(s.minute)
     html+=bar(lbl,s.score,db.threshold)+(s.truncated?'<small>Path limit reached at '+esc(lbl)+'</small>':'')
    }
    result.innerHTML=html+bar('Full ledger',account.score,db.threshold)+'<small>Retrospective prefix replay — later unrelated transfers can shift community statistics. Scores are not calibrated probabilities.</small>'
   }else{
    const choice=$('labTx').value
    const v=await call({action:kind,tx:choice})
    if(!active())return
    const cut=kind==='compare'?100*stress.threshold:kind==='nodev'?100*stress.nodev_threshold:db.threshold
    const labels={nodev:'Graph + behaviour (no device features)',devices:'Unique devices per payment',compare:'Challenger (no amount levels, device or community)',omit:'Excluding '+choice,window:'Path and burst window of '+$('labWindow').value+' min'}
    const changes=[['cycle','Loop length'],['peak','Largest transfer'],['devicePeers','Qualifying device peers'],['passThrough','Matched pass-through'],['hops','Path length'],['propagation','Neighbour exposure']]
    const compareCut=kind==='compare'||kind==='nodev'
    result.innerHTML='<h3>'+esc(labels[kind])+'</h3>'+scale+bar('Current',account.score,db.threshold)+bar('Experiment',v.score,cut)+
     '<p>'+num(v.rows)+' transfers · experiment cutoff '+cut.toFixed(2)+' · '+(v.score==null?'No remaining account activity.':compareCut?'Each model uses its own validation F1 cutoff.':'Score change '+(v.score-account.score>=0?'+':'')+round(v.score-account.score)+' points.')+'</p>'+
     (v.score!=null&&!compareCut?table(['Signal','Current','Experiment'],changes.map(([key,name])=>tr([name,round(account.f[key]),round(v.features[key])]))):'')+
     '<small>'+(v.truncated?'Bounded path search reached its limit. ':'')+'Sensitivity analysis tests model dependence, not real-world causation.</small>'
   }
  }catch(e){if(active())result.textContent=e.message}
  finally{controls.forEach(el=>el.disabled=false)}
 }
}
function diversify(accounts){
 const touched=new Set(),first=[],later=[]
 for(const a of accounts){
  const path=a.path.length?a.path:a.ids.slice(-1)
  const nodes=new Set(path.flatMap(i=>E[i].slice(0,2)))
  if(touched.has(a.id)||[...nodes].some(n=>touched.has(n)))later.push(a)
  else{first.push(a);nodes.forEach(n=>touched.add(n))}
 }
 return first.concat(later)
}
function coveragePanel(){
 const n=Math.min(10,alerts.length)
 const totalGroups=new Set(Object.values(stress.groups||{})).size
 const measure=list=>{
  const planted=list.slice(0,n).map(a=>stress.groups[a.id]).filter(Boolean)
  return [new Set(planted).size,planted.length]
 }
 const [a,b]=measure(alerts),[c,d]=measure(diversify(alerts))
 return '<section class="panel pad gap"><div class=between><h2>What can an analyst find in '+n+' reviews?</h2>'+btn('Inspect prioritised queue',"filter=['','Review','','',0];sortDesk='coverage';go('Queue')")+'</div>'+
 table(['Queue order','Planted groups reached'+(totalGroups?' (of '+totalGroups+')':''),'Correct alerts','False alerts'],[tr(['Risk first',a,b,n-b]),tr(['Distinct trails first',c,d,n-d])])+
 '<small>One review opens one account. Overlapping trails are deferred without dropping alerts. Planted group IDs are joined only after ranking to count coverage.</small></section>'
}
