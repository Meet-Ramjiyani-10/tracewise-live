let laneMode=true,sortDesk='risk',focusTx=null
const fifoCache=new Map()
function holding(i){
 if(!fifoCache.has(i)){
  if(fifoCache.size>=4)fifoCache.clear()
  fifoCache.set(i,residuals(E,i).positions)
 }
 return fifoCache.get(i)
}
function explainSides(a){
 const ids=a.ids,outs=ids.filter(i=>E[i][0]===a.id)
 const repeat=outs.length-new Set(outs.map(i=>E[i][1])).size
 const support=[reason(a)],against=[]
 if(a.tags.includes('Rapid')&&a.f.passThrough===0)support.push('Rapid movement occurs along the trail. This account did not itself forward a credit within ten minutes.')
 if(a.peers.length)support.push(a.peers.length+' other sender(s) share a device. Ownership is unverified.')
 if(repeat)against.push(repeat+' of '+outs.length+' outgoing payments revisit a recipient. Check for recurring business.')
 if(!a.f.cycle)against.push('No closed loop found in the bounded search.')
 if(a.f.passThrough<0.5&&!a.tags.includes('Rapid'))against.push('For this account, no next debit within 10 minutes reached half the preceding credit.')
 if(a.peers.length)against.push('Shared access could reflect a household or workplace.')
 if(!against.length)against.push('No strong counter-signal identified. Check for reversals and linked refund records.')
 return {support,against}
}
function balanceView(){
 const i=focusTx,[a,b,v]=E[i],list=holding(i)
 return '<div class="reach"><div class="between"><h3>Reachable funds · FIFO estimate</h3><select aria-label="Starting transfer" onchange="focusTx=+this.value;paint()">'+current.map(k=>'<option value="'+k+'" '+(k===i?'selected':'')+'>'+db.tx[k]+' · '+usd(E[k][2])+'</option>').join('')+'</select></div>'+
 '<p>Of '+usd(v)+' sent by '+a+', <b>'+usd(unspent[i])+'</b> remains unforwarded at '+b+' at ledger end.</p>'+
 '<div class="row">'+list.slice(0,10).map(([id,x])=>btn(id+' · '+usd(x),"inspect('"+id+"')")).join('')+'</div><small>Final locations including onward hops'+(list.length>10?' · first 10 of '+list.length:'')+'. Oldest observed credits spent first. Unobserved funds cover shortfalls. Ties use file order. These are allocations, not recoverable balances or proof of origin.</small></div>'
}
function deskEvidence(){
 const {support,against}=explainSides(cur)
 return modelEvidence(cur)+'<div class="evidencePair"><section><h3>Observed activity</h3>'+support.map(t=>'<p>'+t+'</p>').join('')+'<small>Trail IDs · '+current.slice(0,8).map(i=>db.tx[i]).join(', ')+'</small></section><section><h3>What could explain it</h3>'+against.map(t=>'<p>'+t+'</p>').join('')+'</section></div>'
}
function laneChart(){
 const ids=current,shown=ids.slice(0,step),accounts=[...new Set(ids.flatMap(i=>E[i].slice(0,2)))]
 linkset=shown.map(i=>E[i])
 const H=100+accounts.length*61,W=Math.max(710,($('plot')?.clientWidth||0)-8,160+ids.length*137)
 const y=id=>96+accounts.indexOf(id)*61
 const max=Math.max(...ids.map(i=>E[i][2]))
 let parts=['<svg role="group" aria-label="Payments in chronological order" width="'+W+'" height="'+H+'">']
 accounts.forEach(id=>{
  const Y=y(id)
  parts.push('<path d="M118 '+Y+'H'+(W-12)+'" stroke="#c7d5df" stroke-dasharray="4 4"/><g data-id="'+id+'" tabindex="0" role="button"><title>Open '+id+'</title><rect x="10" y="'+(Y-16)+'" width="99" height="32" rx="4" fill="'+(id===cur.id?'#12364a':'#e4edf2')+'"/><text x="59" y="'+(Y+5)+'" text-anchor="middle" fill="'+(id===cur.id?'white':'#14213d')+'">'+esc(id.length>11?id.slice(0,9)+'…':id)+'</text></g>')
 })
 shown.forEach((i,j)=>{
  const [a,b,v,t]=E[i],x=158+j*(W-237)/Math.max(1,ids.length-1),y1=y(a),y2=y(b),s=Math.sign(y2-y1)
  const color=i===focusTx?'#006b64':'#345979',tip=db.tx[i]+' · '+a+' → '+b+' · '+usd(v)+' · '+fmt(t)
  const prev=E[shown[j-1]]
  const gap=prev?t-prev[3]:0
  const ratio=prev&&gap>0&&prev[1]===a?' · '+Math.round(100*v/prev[2])+'%':''
  if(prev)parts.push('<text x="'+x+'" y="65" text-anchor="middle" class="gapLabel">+'+gap+' min'+ratio+'</text>')
  parts.push('<g tabindex="0" role="button" data-id="'+b+'" aria-label="'+tip+'"><title>'+tip+'</title><text x="'+x+'" y="25" text-anchor="middle">'+fmt(t).split(' · ').join(' / ')+'</text><text fill="#52687b" x="'+x+'" y="45" text-anchor="middle">'+db.tx[i].slice(0,12)+'</text><line x1="'+x+'" x2="'+x+'" y1="'+y1+'" y2="'+(y2-s*9)+'" stroke="'+color+'" stroke-width="'+(2+6*Math.sqrt(v/max))+'"/><circle cx="'+x+'" cy="'+y1+'" r="5" fill="'+color+'"/><path d="M'+x+' '+y2+'l-9 '+(-s*14)+'h18Z" fill="'+color+'"/><text x="'+(x+11)+'" y="'+((y1+y2)/2+5)+'" fill="'+color+'" style="paint-order:stroke;stroke:white;stroke-width:4;font-weight:700">'+usd(v)+'</text></g>')
 })
 return '<div class="laneBox">'+parts.join('')+'</svg></div><small class="laneKey">Gaps from previous transfer · % forwarded compares the next linked debit with the preceding credit. Amount ratio only, origin unknown. Select a recipient to open its case.</small>'
}
function deskSort(){
 return '<label>Sort <select aria-label="Queue order" onchange="sortDesk=this.value;refreshRows()"><option value="risk">Risk first</option><option value="coverage" '+(sortDesk==='coverage'?'selected':'')+'>Distinct trails first</option><option value="held" '+(sortDesk==='held'?'selected':'')+'>Unforwarded first</option><option value="in" '+(sortDesk==='in'?'selected':'')+'>Incoming first</option></select></label>'
}
function deskOrder(a){
 if(!a.totals){
  const incoming=a.ids.filter(i=>E[i][1]===a.id)
  a.totals={in:incoming.reduce((s,i)=>s+E[i][2],0),held:incoming.reduce((s,i)=>s+unspent[i],0)}
 }
 return a.totals
}
function proofView(){
 const entries=Object.entries(proofResults)
 return '<div class="panel pad gap"><h2>Proof · same held-out accounts</h2><p>Each cutoff is chosen on validation F1. Rule thresholds use points. Learned models use scores out of 100.</p><div class=scroll>'+table(['Detector','Cutoff','Precision','Recall','False-alert rate','F1','TP','FP','FN','TN'],entries.map(([name,m])=>tr([name,name.startsWith('Rules')?m.threshold:(m.threshold*100).toFixed(2),pct(m.precision),pct(m.recall),pct(m.far),pct(m.f1),m.tp,m.fp,m.fn,m.tn])))+'</div><p>Compare false alerts and misses together. Test results are synthetic and do not estimate losses prevented.</p></div>'
}
