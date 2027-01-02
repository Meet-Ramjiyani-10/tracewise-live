let laneMode=true,timeScale=false,sortDesk='risk',focusTx=null
const fifoCache=new Map()
function holding(i){
 if(!fifoCache.has(i)){
  if(fifoCache.size>=4)fifoCache.clear()
  fifoCache.set(i,residuals(E,i).positions)
 }
 return fifoCache.get(i)
}
function statusLabel(s){
 return ({'Request records':'Need information',Close:'Dismissed'})[s]||s
}
function explainSides(a){
 if(a.reasons&&a.counter_evidence){
  return {
   support:a.reasons.map(r=>r.text+(r.tx_ids?.length?' ('+r.tx_ids.slice(0,4).join(', ')+(r.tx_ids.length>4?'…':'')+')':'')),
   against:a.counter_evidence.map(c=>c.text),
  }
 }
 const ids=a.ids,outs=ids.filter(i=>E[i][0]===a.id)
 const repeat=outs.length-new Set(outs.map(i=>E[i][1])).size
 const support=[reason(a)],against=[]
 if(a.tags.includes('Rapid')&&a.f.passThrough<0.8)support.push('Rapid movement occurs along the trail. This account itself had lower direct pass-through within ten minutes.')
 if(a.peers.length)support.push(a.peers.length+' other sender(s) share a recorded device. Ownership is unverified.')
 if(repeat)against.push(repeat+' of '+outs.length+' outgoing payments revisit a recipient. Check for recurring business.')
 if(!a.f.cycle)against.push('No closed loop found in the bounded search.')
 if(a.f.passThrough<0.5)against.push('Matched account-level pass-through stayed below 50% within 10 minutes.')
 if(a.peers.length)against.push('Shared access could reflect a household or workplace.')
 if(!against.length)against.push('No strong counter-signal identified. Check for reversals and linked refund records.')
 return {support,against}
}
function balanceView(){
 const i=focusTx,[a,b,v]=E[i],list=holding(i)
 const priorHint=list.length&&a!==b?' Earlier credits at intermediaries can absorb outgoing debits under FIFO.':''
 return '<div class="reach"><div class="between"><h3>Reachable funds · FIFO estimate</h3><select aria-label="Starting transfer" onchange="focusTx=+this.value;paint()">'+current.map(k=>'<option value="'+k+'" '+(k===i?'selected':'')+'>'+esc(db.tx[k])+' · '+esc(usd(E[k][2]))+'</option>').join('')+'</select></div>'+
 '<p>Of '+esc(usd(v))+' sent by '+esc(a)+', <b>'+esc(usd(unspent[i]))+'</b> remains unforwarded at '+esc(b)+' at ledger end.'+priorHint+'</p>'+
 '<div class="row">'+list.slice(0,10).map(([id,x])=>btn(esc(id)+' · '+esc(usd(x)),"inspect('"+esc(id)+"')")).join('')+'</div><small>Heuristic lot allocation (oldest observed credits first) — distinct from the exact min–max bounds solver. Cannot establish ownership or recoverability.'+(list.length>10?' Showing first 10 of '+list.length+'.':'')+'</small></div>'
}
function deskEvidence(){
 const {support,against}=explainSides(cur)
 return modelEvidence(cur)+'<div class="evidencePair"><section class="ev-for"><h3>Why flagged / observed</h3><ul class="evList evFor">'+support.map(t=>'<li><i aria-hidden="true"></i><span>'+esc(t)+'</span></li>').join('')+'</ul><div class="txChips">'+current.slice(0,6).map(i=>'<span class="txChip">'+esc(db.tx[i])+'</span>').join('')+(current.length>6?'<span class="txChip">+'+(current.length-6)+'</span>':'')+'</div></section><section class="ev-against"><h3>What could explain it</h3><ul class="evList evAgainst">'+against.map(t=>'<li><i aria-hidden="true"></i><span>'+esc(t)+'</span></li>').join('')+'</ul></section></div>'
}
function laneChart(){
 const ids=current,shown=ids.slice(0,step),accounts=[...new Set(ids.flatMap(i=>E[i].slice(0,2)))]
 linkset=shown.map(i=>E[i])
 const leftPad=140,rightPad=128,colW=108
 const W=Math.max(760,($('plot')?.clientWidth||0)-8,leftPad+rightPad+Math.max(1,ids.length-1)*colW)
 const H=114+accounts.length*62
 const y=id=>100+accounts.indexOf(id)*62
 const max=Math.max(...ids.map(i=>E[i][2]))
 const tMin=E[ids[0]][3],tMax=E[ids.at(-1)][3],tSpan=Math.max(1,tMax-tMin)
 const xAt=(j,t)=>{
  if(!timeScale||ids.length<=1||tMax===tMin)return leftPad+j*(W-leftPad-rightPad)/Math.max(1,ids.length-1)
  return leftPad+((t-tMin)/tSpan)*(W-leftPad-rightPad)
 }
 const parts=['<svg role="group" aria-label="Payments in chronological order" viewBox="0 0 '+W+' '+H+'" width="'+W+'" height="'+H+'">']
 accounts.forEach(id=>{
  const Y=y(id),active=id===cur.id
  const lbl=id.length>11?id.slice(0,9)+'…':id
  parts.push('<path d="M118 '+Y+'H'+(W-18)+'" class="lane-grid"/><g data-id="'+esc(id)+'" tabindex="0" role="button" aria-label="Open account '+esc(id)+'"><title>Open '+esc(id)+'</title><rect x="10" y="'+(Y-16)+'" width="99" height="32" rx="4" class="'+(active?'lane-node-active':'lane-node')+'"/><text x="59" y="'+(Y+5)+'" text-anchor="middle" class="'+(active?'lane-node-active-ink':'lane-node-ink')+'">'+esc(lbl)+'</text></g>')
 })
 // Keep x positions slightly separated if simultaneous events overlap in timeScale mode.
 let lastX=-999
 shown.forEach((i,j)=>{
  const [a,b,v,t]=E[i]
  let x=xAt(j,t)
  if(timeScale&&x-lastX<48)x=lastX+48
  lastX=x
  const y1=y(a),y2=y(b),s=Math.sign(y2-y1)||1,isFocus=i===focusTx
  const tip=esc(db.tx[i]+' · '+a+' → '+b+' · '+usd(v)+' · '+fmt(t))
  const prev=E[shown[j-1]]
  const gap=prev?t-prev[3]:0
  const ratio=prev&&prev[1]===a&&prev[2]>0?' · '+Math.round(100*v/prev[2])+'%':''
  if(prev)parts.push('<text x="'+x+'" y="66" text-anchor="middle" class="gapLabel">+'+gap+' min'+ratio+'</text>')
  parts.push('<g tabindex="0" role="button" data-id="'+esc(b)+'" aria-label="'+tip+'"><title>'+tip+'</title><text x="'+x+'" y="24" text-anchor="middle" class="lane-time">'+esc(fmt(t).split(' · ').join(' / '))+'</text><text x="'+x+'" y="44" text-anchor="middle" class="lane-tx">'+esc(db.tx[i].slice(0,12))+'</text><line x1="'+x+'" x2="'+x+'" y1="'+y1+'" y2="'+(y2-s*9)+'" class="'+(isFocus?'lane-edge-focus':'lane-edge')+'" stroke-width="'+(2+5.5*Math.sqrt(v/max))+'"/><circle cx="'+x+'" cy="'+y1+'" r="4.5" class="'+(isFocus?'lane-edge-focus-fill':'lane-edge-fill')+'"/><path d="M'+x+' '+y2+'l-8 '+(-s*13)+'h16Z" class="'+(isFocus?'lane-edge-focus-fill':'lane-edge-fill')+'"/><text x="'+(x+11)+'" y="'+((y1+y2)/2+5)+'" class="'+(isFocus?'lane-amt-focus':'lane-amt')+'">'+esc(usd(v))+'</text></g>')
 })
 return '<div class="laneBox">'+parts.join('')+'</svg></div><small class="laneKey">'+(timeScale?'Horizontal axis proportional to elapsed time (minimum separation applied for simultaneous events). ':'Equal horizontal spacing by transfer sequence. Switch to Time scale for elapsed intervals. ')+'Amount ratio compares linked consecutive hops only; origin unknown. Select a node or arrow to inspect that account.</small>'
}
function deskSort(){
 return '<label>Sort <select aria-label="Queue order" onchange="sortDesk=this.value;refreshRows()"><option value="risk">Risk first</option><option value="coverage" '+(sortDesk==='coverage'?'selected':'')+'>Distinct trails first</option><option value="held" '+(sortDesk==='held'?'selected':'')+'>Not yet moved first</option><option value="in" '+(sortDesk==='in'?'selected':'')+'>Incoming first</option></select></label>'
}
function deskOrder(a){
 if(!a.totals){
  const incoming=a.ids.filter(i=>E[i][1]===a.id)
  a.totals={in:incoming.reduce((s,i)=>s+E[i][2],0),held:incoming.reduce((s,i)=>s+unspent[i],0)}
 }
 return a.totals
}
function multiseedPanel(){
 if(!multiseed?.summary)return ''
 const rows=Object.entries(multiseed.summary).map(([name,s])=>tr([
  esc(name),
  '<span class="nowrap">'+pct(s.precision.mean)+' ± '+pct(s.precision.std)+'</span>',
  '<span class="nowrap">'+pct(s.recall.mean)+' ± '+pct(s.recall.std)+'</span>',
  '<span class="nowrap">'+pct(s.far.mean)+' ± '+pct(s.far.std)+'</span>',
  '<span class="nowrap"><b>'+pct(s.f1.mean)+' ± '+pct(s.f1.std)+'</b></span>',
  '<span class="nowrap">'+s.auc.mean.toFixed(3)+' ± '+s.auc.std.toFixed(3)+'</span>',
  '<span class="nowrap">'+pct(s.f1.min)+'–'+pct(s.f1.max)+'</span>',
 ]))
 return '<section class="panel pad gap"><h2>10-seed evaluation · mean ± std (ring-disjoint splits)</h2><p>Across '+multiseed.seeds.length+' independent seeds ('+multiseed.seeds.join(', ')+') in '+multiseed.seconds+' s: adding graph features lifts F1 from <b>63.1%</b> to <b>75.5%</b> (~<b>85%</b> precision, ~<b>70%</b> recall), and removing device signals costs only ~1 F1 point (<b>74.5%</b>).</p><div class=scroll>'+table(['Model','Precision','Recall','False-alert rate','F1','PR-AUC','F1 range'],rows)+'</div><small>Synthetic cohorts only. Lower threshold drift and narrow F1 range show stability across random graphs — not real-bank transfer.</small></section>'
}
function proofView(){
 const entries=Object.entries(proofResults)
 return '<div class="panel pad gap"><h2>Ablation · seed 41 held-out cohort (667 accounts)</h2><p>Every model selects its cutoff on validation F1. Rule thresholds use points; learned models score 0–100. Compare false alerts, misses, and PR-AUC side by side.</p><div class=scroll>'+table(['Detector','Cutoff','Precision','Recall','False-alert rate','F1','PR-AUC','TP','FP','FN','TN'],entries.map(([name,m])=>tr([esc(name),name.startsWith('Rules')?m.threshold:(m.threshold*100).toFixed(2),pct(m.precision),pct(m.recall),pct(m.far),pct(m.f1),m.auc!=null?m.auc.toFixed(3):'—',m.tp,m.fp,m.fn,m.tn])))+'</div></div>'
}
