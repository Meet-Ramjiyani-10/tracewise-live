function badges(a){return a.tags.map(t=>tag(t,'info')).join(' ')||tag('Behaviour','info')}
function story(a){
 const p=trail(a),s=a.split,span=E[p.at(-1)][3]-E[p[0]][3]
 let line=s&&!a.f.cycle?s.origin+(s.credit?' received '+usd(s.credit)+' and':'')+' sent '+usd(s.sent)+' along '+s.n+' branches. '+usd(s.merged)+' reached '+s.dest+(s.credit?' ('+pct(s.merged/s.credit)+' of the incoming payment)':'')+'.':a.f.cycle?usd(E[p[0]][2])+' left '+E[p[0]][0]+' and '+usd(E[p.at(-1)][2])+' returned.':reason(a)+'.'
 return line+' Trail '+db.tx[p[0]]+' to '+db.tx[p.at(-1)]+' spans '+span+' min. Gross amounts do not prove attribution. Check settlement or refund records. Account totals cover the full window.'
}
function caseTitle(c){
 const events=c.ids.map(i=>E[i]),n=new Set(events.flatMap(e=>e.slice(0,2))).size
 const times=events.map(e=>e[3]),v=events.reduce((s,e)=>s+Math.round(e[2]*100),0)/100
 return n+' accounts · '+usd(v)+' gross in '+(Math.max(...times)-Math.min(...times))+' min'
}
function cases(){return title('Network cases','Trails sharing transfer IDs form a case. Open any account to replay its trail.')+db.cases.map(c=>{const ev=c.ids.map(i=>E[i]),times=ev.map(e=>e[3]),span=Math.max(...times)-Math.min(...times),n=new Set(ev.flatMap(e=>e.slice(0,2))).size,gross=ev.reduce((s,e)=>s+Math.round(e[2]*100),0)/100,peak=A[c.members[0]].score;return '<details class="panel pad gap"><summary><span class="caseHead"><span><b>'+usd(gross)+' gross in '+span+' min</b></span><span class="metaLine" style="margin-top:0"><span>'+n+' accounts</span><span class="metaSep">·</span><span>'+c.ids.length+' transfers</span><span class="metaSep">·</span><span class="'+(peak>=db.threshold?'red':'sea')+'"><b>Peak '+peak.toFixed(1)+'</b></span></span></span></summary><div class="txChips">'+c.ids.map(i=>'<span class="txChip">'+db.tx[i]+'</span>').join('')+'</div><div class="scroll gap">'+table(['Account','Role','Signals','Score'],c.members.map(x=>tr([x,A[x].role,sigText(A[x]),'<b class="'+(A[x].alert?'red':'sea')+'">'+A[x].score.toFixed(2)+'</b>'],x)))+'</div></details>'}).join('')}
function influence(a){
 let d=new Map
 for(let i of a.ids){let [x,y]=E[i],b=x===a.id?y:x;if(!d.has(b))d.set(b,[]);d.get(b).push(i)}
 let rows=[...d].map(([b,ids])=>{let f=A[b].f,seed=f.cycle>=3||f.hops>=3&&f.passThrough>=.9,w=ids.length/a.ids.length;return [b,ids,w,seed?12*w:0]}).sort((x,y)=>y[3]-x[3])
 return '<div class=pad><h2>Feature sensitivity · one hop</h2><p>Score '+a.score.toFixed(2)+' → '+a.without.toFixed(2)+' with propagation set to zero. '+((a.without>=db.threshold)!=a.alert?'Crosses':'Does not cross')+' cutoff '+db.threshold.toFixed(2)+'. Other features stay fixed.</p><p>Raw feature '+a.f.propagation+' / 12. Cycle or active chain neighbours contribute 12 × their transfer share. TreeSHAP effects are separate log odds.</p><div class="scroll gap">'+table(['Neighbour','Transfer IDs','Weight','Units'],rows.map(([b,ids,w,u])=>tr([b,ids.map(i=>db.tx[i]).join(', '),pct(w),u.toFixed(3)+' <progress max="12" value="'+u+'"></progress>'],b)))+'</div></div>'
}
let cutoff=null
function evaluation(){
 return '<section class="panel pad gap evalPanel"><div class=between><h2>Explore the synthetic holdout'+infoTip('Same 50 reviews per model. Ties use ascending account ID. The slider changes only the Graph + behaviour row. Case decisions stay at the saved cutoff.')+'</h2>'+btn('Reset thresholds','cutoff=null;go(\'Validation\')')+'</div><label class="controlRow">Graph cutoff <input class=range type=range min=0 max=100 step=.01 value="'+(cutoff??metrics.models['Graph + behaviour'].threshold*100)+'" oninput="cutoff=+this.value;evaluateCut()"><b id=cut></b></label><div id=result></div></section><h2 class=gap>Frozen benchmark · original thresholds</h2>'
}
function evaluateCut(){
 let buttons='',counts=[]
 $('cut').textContent=cutoff===null?'Validation default':cutoff.toFixed(2)+' · exploratory'
 let rows=Object.entries(metrics.models).map(([name,m],i)=>{
 let r=m.predictions,limit=i&&cutoff!==null?cutoff/100:m.threshold
 let tp=r.filter(x=>x[2]&&x[1]>=limit),fp=r.filter(x=>!x[2]&&x[1]>=limit),fn=r.filter(x=>x[2]&&x[1]<limit),tn=r.length-tp.length-fp.length-fn.length
 counts.push({tp:tp.length,fp:fp.length,fn:fn.length})
 let hits=r.slice(0,50).filter(x=>x[2]).length,total=tp.length+fn.length
 if(i&&!db.custom)for(let [t,id] of [['False alert',fp[0]?.[0]],['Miss',fn[0]?.[0]],['Merchant control',db.controls.merchant],['Planted',tp[0]?.[0]]])if(id)buttons+=btn(t+' · '+id,"inspect('"+id+"')")
 let div=(n,d)=>d?pct(n/d):'—'
 return tr([name,(limit*100).toFixed(2),tp.length,fp.length,fn.length,tn,div(tp.length,tp.length+fp.length),div(tp.length,total),div(2*tp.length,2*tp.length+fp.length+fn.length),div(fp.length,fp.length+tn),div(hits,50),div(hits,total)])
 })
 const [base,g]=counts
 $('result').innerHTML=metricStory(g.tp,g.fp,g.fn,base)+'<div class="scroll gap">'+table(['Model','Cut','TP','FP','FN','TN','Precision','Recall','F1','FPR','P@50','R@50'],rows)+'</div><div class="row gap">'+buttons+'</div>'
}
function metricStory(tp,fp,fn,base){
 const tip=infoTip('Precision: how many alerts match planted accounts. Recall: how many planted accounts were caught. False-alert rate: how many legitimate accounts were flagged. Each model uses its displayed cutoff.')
 return '<div class="metricBar" aria-label="Evaluation summary"><span class="metricSeg"><b>'+(tp+fp)+' alerts</b></span><span class="metricSeg good"><b>'+tp+'</b> correct</span><span class="metricSeg bad"><b>'+fp+'</b> false</span><span class="metricSeg warn"><b>'+fn+'</b> missed</span>'+(base?'<span class="metricSeg good">FP <b>'+base.fp+' to '+fp+'</b></span><span class="metricSeg">FN <b>'+base.fn+' to '+fn+'</b></span>':'')+tip+'</div>'
}
function speedPanel(){
 const d=diagnosis
 return '<h3>Measured graph build · IBM HI-Small</h3><p>'+num(d.rows)+' dated transfers · '+num(d.nodes)+' accounts · '+num(d.pairs)+' directed pairs.</p><p>DuckDB '+d.duckdb+' built the edge table in '+d.edge_seconds+' s. Including grouping and node counts, the total was '+d.seconds+' s.</p><small>One local run, three threads, after reading the file earlier. Includes all currencies and self-transfers. Excludes detection, scoring and browser rendering.</small>'
}
function diagnosisPanel(){
 const d=diagnosis,x=d[45],y=d[90]
 return '<h3>Why the model missed these senders</h3><p>IBM labels payments. Our model learned planted account roles. The highest daily score among proxy-positive senders was '+x.peak+' / 100, below the '+(metrics.models["Graph + behaviour"].threshold*100).toFixed(2)+' cutoff.</p>'+
 '<p>Across days, '+d.prior[3]+' of '+x.positive+' had an earlier visible credit before a labelled payment. Only '+d.prior[0]+' did within 10 minutes, '+d.prior[1]+' within 45 minutes and '+d.prior[2]+' within a day. The rapid forwarding feature looks for a debit within 10 minutes.</p>'+
 '<p>Daily search found '+x.cycle+' positive senders in loops and '+x.chains+' on paths of three or more transfers. Increasing the path and burst window from 45 to 90 minutes kept detections at '+y.tp+' and changed false alerts from '+x.fp+' to '+y.fp+'. The 10-minute feature stayed fixed.</p>'+
 '<p>We used a distinct placeholder device per transfer and the recipient as beneficiary. Missing links, currency filters and the account label mismatch limit interpretation. Their individual effects are unknown.</p>'+speedPanel()
}
function checkFunds(){
 const rows=E.map(([from,to,amount,time],i)=>({id:db.tx[i],from,to,amount,time}))
 const ids=trail(cur).slice().sort((a,b)=>rows[a].time-rows[b].time)
 // Prefer the longest ordered sequence. Allow incoming credits outside a fan-out slice.
 const paths=new Map(),options=[]
 for(const i of ids){
  const r=rows[i]
  const prior=paths.get(r.from)
  const p=prior&&prior.at(-1).time<r.time?[...prior,r]:[r]
  if(p.length>1)options.push(p)
  if(p.length>(paths.get(r.to)?.length||0))paths.set(r.to,p)
 }
 if(!options.length)for(const i of ids.slice(0,100)){
  const r=rows[i],credit=rows.findLast(e=>e.to===r.from&&e.time<r.time)
  if(credit)options.push([credit,r])
 }
 options.sort((a,b)=>b.length-a.length)
 const pick=options.map((p,k)=>'<option value="'+k+'">'+p[0].id+' → '+p.at(-1).id+' · '+usd(p.at(-1).amount)+'</option>').join('')
 modal('<h3>How much could be the same money?</h3><p>'+num(rows.length)+' active transfers · '+(db.custom?'Imported':'Benchmark')+' ledger. Opening balances are unknown unless entered below.</p>'+
 (pick?'<label>Compare transfers <select id=pair>'+pick+'</select></label><div id=boundForm></div>':'<p>Unknown. No linked credit and later debit in this selection. Request earlier credits and posting times.</p><div class=scroll>'+ledger(ids)+'</div>'))
 if(!pick)return
 const draw=()=>{
  const edges=options[+$('pair').value],z=trace(rows,edges,{},true)
  // Largest cumulative deficit is a necessary floor under no overdraft.
  // It is never substituted for an unknown balance.
  const delta=new Map(),floor=new Map()
  for(const r of rows){
   if(r.time>edges.at(-1).time)break
   const v=Math.round(r.amount*100)
   delta.set(r.from,(delta.get(r.from)||0)-v)
   delta.set(r.to,(delta.get(r.to)||0)+v)
   floor.set(r.from,Math.max(floor.get(r.from)||0,-delta.get(r.from)))
  }
  $('boundForm').innerHTML='<div class="scroll gap">'+table(['ID','Transfer','Time','Amount'],edges.map(r=>tr([r.id,r.from+' → '+r.to,fmt(r.time),usd(r.amount)])))+'</div>'+
  '<p>All routes count, including splits and merges. Enter INR balances before the first active row. Blank means unknown. The minimum shown covers prior shortfalls through the selected debit without overdrafts. Actual balances remain unknown.</p>'+
  z.missing.map((a,i)=>'<label class=kv><span>'+a+'<small>Minimum '+usd((floor.get(a)||0)/100)+'</small></span><input type=number min=0 step=.01 id=b'+i+' placeholder="Unknown"></label>').join('')+
  '<p><label><input type=checkbox id=complete> Assume complete INR records and no overdrafts</label></p><button class=primary id=calc>Calculate bounds</button><p class=reason role=status id=answer>Unknown · '+esc(z.reason)+'</p>'
  $('boundForm').oninput=()=>{$('answer').textContent='Unknown · recalculate with the current assumptions.'}
  $('calc').onclick=()=>{
   const balances=Object.fromEntries(z.missing.map((x,i)=>[x,$('b'+i).value===''?null:+$('b'+i).value]))
   const result=trace(rows,edges,balances,true)
   $('answer').textContent=!$('complete').checked?'Unknown · confirm ledger assumptions first.':result.status==='ok'?usd(result.min)+' – '+usd(result.max)+' possible. '+result.reason+' This range cannot establish origin.':'Unknown · '+result.reason
  }
 }
 $('pair').onchange=draw
 draw()
}
