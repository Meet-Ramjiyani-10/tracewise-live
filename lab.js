function modelEvidence(a){
 const effects=a.why.filter(([,v])=>v!==0).slice(0,3)
 return '<div class="drivers"><h3>Model evidence</h3>'+effects.map(([k,v])=>'<div class=kv><span>'+names[k]+'</span><b>'+(v>0?'+':'')+v.toFixed(2)+'</b></div>').join('')+
 '<small>Largest contributions in log odds. Positive values raise the score. These are associations, not proof.</small>'+btn('Inspect model reasons','explain()')+'</div>'
}
function stressPanel(){
 const rows=[]
 for(const r of stress.results){
  for(const [i,key] of ['original','challenger'].entries()){
   const {tp,fp,fn,tn}=r[key]
   rows.push(tr([r.name,i?'Challenger':'Current',tp,fp,fn,pct(tp/(tp+fp)),pct(tp/(tp+fn)),pct(fp/(fp+tn)),r.large[2]?r.large[i]+' / '+r.large[2]:'—']))
  }
 }
 return '<section class="panel pad gap"><div class=between><h2>Stress tests · model trade-offs</h2>'+(webMode?btn('Load stress test','loadStress()','primary'):'')+'</div><p>The challenger excludes absolute amounts, device and community features. It reduces false alerts on large purchases but misses more slow transfers. It has no effect on the review queue.</p><div class=scroll>'+table(['Synthetic data','Model','Correct','False','Missed','Precision','Recall','False-alert rate','Large buyers flagged'],rows)+'</div><small>Each stress condition pools three paired seeds. Load seed 723 from mixed activity to inspect individual errors. Labels are joined after scoring. Loading replaces unsaved session notes.</small></section>'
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
 modal('<div class="lab"><h2>Evidence lab</h2><p>Original score <b>'+account.score.toFixed(2)+'</b> / 100 · review at '+db.threshold.toFixed(2)+'. These experiments leave the case unchanged.</p>'+
 '<div class=row>'+btn('Rebuild timeline',"experiment(0)",'primary')+btn('Hide device links','experiment(1)')+btn('Compare models','experiment(2)')+'</div>'+
 '<div class="row gap"><select aria-label="Transfer to omit" id=labTx>'+ids.map(i=>'<option value="'+db.tx[i]+'">'+db.tx[i]+' · '+usd(E[i][2])+'</option>').join('')+'</select>'+btn('Remove payment','experiment(3)')+
 '<select aria-label="Path window" id=labWindow>'+[10,30,45,60,90].map(w=>'<option value="'+w+'" '+(w===90?'selected':'')+'>'+w+' min</option>').join('')+'</select>'+btn('Test window','experiment(4)')+'</div>'+
 '<div id=labResult role=status class=gap>Select a test. Each run rebuilds the account graph using the active synthetic ledger.</div></div>')
 $('labTx').selectedIndex=ids.length-1
 const result=$('labResult'),controls=[...document.querySelectorAll('.lab button,.lab select')]
 const call=(action,tx)=>post('evidence',{action,tx,account:account.id,ledger,minutes:+$('labWindow').value})
 const active=()=>result.isConnected&&$('modal').open
 const bar=(name,score,cut)=>'<div class=scoreLine><span>'+name+'</span>'+(score==null?'<small>Account absent</small>':'<div class=labTrack><i style="width:'+score+'%"></i><em style="left:'+cut+'%"></em></div><b>'+score.toFixed(2)+'</b><span>'+(score>=cut?'Review':'Below')+'</span>')+'</div>'
 window.experiment=async index=>{
  controls.forEach(el=>el.disabled=true)
  result.textContent='Rebuilding the ledger and scoring…'
  try{
   if(index===0){
    const steps=ids.filter((i,j)=>!j||E[i][3]!==E[ids[j-1]][3])
    const selected=steps.length<=limit?steps:steps.filter((_,i)=>Array.from({length:limit},(_,j)=>Math.round(j*(steps.length-1)/(limit-1))).includes(i))
    let html='<h3>Retrospective score timeline</h3><small>Each snapshot includes the entire minute. The vertical marker shows the cutoff. '+(steps.length>limit?'Sampled eight timestamps. ':'')+'This is a replay, not a live alert log.</small>'
    for(const [n,i] of [ids[0],...selected].entries()){
     if(!active())return
     result.innerHTML=html+'<p>Scoring snapshot '+(n+1)+' of '+(selected.length+1)+'…</p>'
     const v=await call(n?'through':'before',db.tx[i])
     html+=bar(n?fmt(E[i][3]):'Before trail',v.score,db.threshold)+(v.truncated?'<small>Path limit reached</small>':'')
    }
    result.innerHTML=html+bar('Full ledger',account.score,db.threshold)+'<small>Later activity elsewhere can change communities and scores. A crossing may precede a complete loop.</small>'
   }else{
    const choice=$('labTx').value,alt=index===2
    const v=await call(['','devices','compare','omit','window'][index],choice)
    const cut=alt?100*stress.threshold:db.threshold
    const label=['','Unique devices per payment','Challenger without amount levels, device or community features','Excluding '+choice,'Path and burst window of '+$('labWindow').value+' min'][index]
    const changes=[['cycle','Loop length'],['peak','Largest transfer'],['devicePeers','Qualifying device peers'],['hops','Path length'],['propagation','Neighbour exposure']]
    result.innerHTML='<h3>'+label+'</h3>'+bar('Current',account.score,db.threshold)+bar('Experiment',v.score,cut)+
     '<p>'+num(v.rows)+' transfers · test cutoff '+cut.toFixed(2)+' · '+(v.score==null?'No remaining account activity.':alt?'Each model uses its own validation cutoff. Scores are not calibrated probabilities.':'Score change '+round(v.score-account.score)+' points. Other graph features may also change.')+'</p>'+
     (v.score!=null&&!alt?table(['Signal','Current','Experiment'],changes.map(([key,name])=>tr([name,round(account.f[key]),round(v.features[key])]))):'')+
     '<small>'+(v.truncated?'Bounded path search reached its limit. ':'')+'Sensitivity analysis cannot establish causality or intent.</small>'
   }
  }catch(e){result.textContent=e.message}
  finally{controls.forEach(el=>el.disabled=false)}
 }
}

// Ranking uses only observed transfers. Evaluation IDs are consulted afterwards.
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
 const measure=list=>{
  const planted=list.slice(0,n).map(a=>stress.groups[a.id]).filter(Boolean)
  return [new Set(planted).size,planted.length]
 }
 const [a,b]=measure(alerts),[c,d]=measure(diversify(alerts))
 return '<section class="panel pad gap"><div class=between><h2>What can an analyst find in '+n+' reviews?</h2>'+btn('Inspect prioritised queue',"filter=['','Review','','',0];sortDesk='coverage';go('Queue')")+'</div>'+
 table(['Queue order','Planted groups reached','Correct alerts','False alerts'],[tr(['Risk first',a,b,n-b]),tr(['Distinct trails first',c,d,n-d])])+
 '<small>One review opens one account. We postpone overlapping trails without dropping alerts. Accounts without a path use their latest payment. Injected group IDs are used only to count results. This measures coverage, not time saved or funds recovered.</small></section>'
}
