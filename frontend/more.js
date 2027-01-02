function badges(a,maxShown=0){
 const mapped=a.tags.map(t=>t==='Rapid'?'Rapid trail':t)
 if(!mapped.length)return tag('Behaviour','info')
 if(maxShown>0&&mapped.length>maxShown){
  const rest=mapped.slice(maxShown)
  return '<span class="tagRow" title="'+esc(mapped.join(', '))+'">'+mapped.slice(0,maxShown).map(t=>tag(t,'info')).join('')+'<span class="tagMore">+'+rest.length+'</span></span>'
 }
 return mapped.map(t=>tag(t,'info')).join(' ')
}
function story(a){
 const p=trail(a),s=a.split,span=E[p.at(-1)][3]-E[p[0]][3]
 const line=s&&!a.f.cycle?s.origin+(s.credit?' received '+usd(s.credit)+' and':'')+' sent '+usd(s.sent)+' along '+s.n+' branches. '+usd(s.merged)+' reached '+s.dest+(s.credit?' ('+pct(s.merged/s.credit)+' of the incoming payment)':'')+'.':a.f.cycle?usd(E[p[0]][2])+' left '+E[p[0]][0]+' and '+usd(E[p.at(-1)][2])+' returned.':reason(a)+'.'
 return line+' Trail '+db.tx[p[0]]+' to '+db.tx[p.at(-1)]+' spans '+span+' min. Gross amounts do not prove attribution. Check settlement or refund records.'
}
function hopStrip(ids){
 const list=ids.slice(0,6)
 if(!list.length)return ''
 const items=list.map((i,j)=>{const [a,b,v]=E[i];return (j===0?'<span class="hopNode'+(a===cur.id?' focus':'')+'">'+esc(a)+'</span>':'')+'<span class="hopArrow" aria-hidden="true">─ '+esc(usd(v))+' →</span><span class="hopNode'+(b===cur.id?' focus':'')+'">'+esc(b)+'</span>'}).join('')
 return '<div class="hopStrip" aria-label="Transfer sequence summary">'+items+(ids.length>6?'<span class="hopArrow">+'+(ids.length-6)+' more</span>':'')+'</div>'
}
let fundState={account:null,bal:0,unknown:true,scope:'trail'}
function fundEdges(){
 const rows=E.map(([from,to,amount,time],i)=>({id:db.tx[i],from,to,amount,time}))
 const ids=current.slice().sort((a,b)=>rows[a].time-rows[b].time)
 const paths=new Map(),options=[]
 for(const i of ids){
  const r=rows[i],prior=paths.get(r.from)
  const p=prior&&prior.at(-1).time<r.time?[...prior,r]:[r]
  if(p.length>1)options.push(p)
  if(p.length>(paths.get(r.to)?.length||0))paths.set(r.to,p)
 }
 if(!options.length)for(const i of ids.slice(0,100)){
  const r=rows[i],credit=rows.findLast(e=>e.to===r.from&&e.time<r.time)
  if(credit)options.push([credit,r])
 }
 options.sort((a,b)=>b.length-a.length)
 return {rows,edges:options[0]||null}
}
function computeFloor(history,edges){
 const delta=new Map(),floor=new Map()
 const stop=edges.at(-1).time
 for(const r of history){
  if(r.time>stop)break
  const v=Math.round(r.amount*100)
  delta.set(r.from,(delta.get(r.from)||0)-v)
  delta.set(r.to,(delta.get(r.to)||0)+v)
  floor.set(r.from,Math.max(floor.get(r.from)||0,-delta.get(r.from)))
 }
 return floor
}
function inlineFundsCard(){
 const ids=current.slice()
 if(!ids.length)return ''
 const {edges}=fundEdges()
 const accounts=[...new Set(ids.flatMap(i=>E[i].slice(0,2)))]
 const maxT=E[ids.at(-1)][3]
 const delta=new Map(),floor=new Map()
 for(const [from,to,amount,time] of E){
  if(time>maxT)break
  const v=Math.round(amount*100)
  delta.set(from,(delta.get(from)||0)-v)
  delta.set(to,(delta.get(to)||0)+v)
  floor.set(from,Math.max(floor.get(from)||0,-delta.get(from)))
 }
 const chips=accounts.slice(0,6).map(a=>'<span class="floorChip">'+esc(a)+': min '+esc(usd((floor.get(a)||0)/100))+'</span>').join('')
 let explorer=''
 if(edges){
  const target=edges.at(-1),seed=edges[0],maxBal=Math.round(target.amount*100)/100
  if(fundState.account!==cur.id){
   // Safe default: ALWAYS start at Unknown so investigators never mistake an assumed balance for fact.
   fundState={account:cur.id,bal:0,unknown:true,scope:'trail'}
  }
  const bal=Math.min(maxBal,Math.max(0,fundState.bal))
  const label='Hypothetical extra cash at '+target.from+' before '+seed.id
  explorer='<div class="fundExplorer">'+
   '<div class="fundControls"><span class="over">'+esc(label)+'</span><div class="fundVal" id="fundVal">'+(fundState.unknown?'Unknown':esc(usd(bal)))+'</div>'+
   '<input type="range" id="fundSlider" class="fundSlider" aria-label="'+esc(label)+'" min="0" max="'+maxBal+'" step="1" value="'+bal+'" '+(fundState.unknown?'disabled':'')+' oninput="onFundSlide(+this.value)">'+
   '<div class="fundScale"><span>₹0.00</span><span>'+esc(usd(maxBal))+'</span></div>'+
   '<div class="fundPresets" role="group" aria-label="What-if balance presets">'+
   '<button type="button" id="fp0" onclick="setFundPreset(0)">₹0</button>'+
   '<button type="button" id="fpMid" onclick="setFundPreset('+Math.round(maxBal/2)+')">'+esc(usd(Math.round(maxBal/2)))+'</button>'+
   '<button type="button" id="fpFull" onclick="setFundPreset('+maxBal+')">'+esc(usd(maxBal))+'</button>'+
   '<button type="button" id="fpUnk" class="warnBtn active" onclick="setFundUnknown()">Unknown</button></div></div>'+
   '<div class="fundResult"><div class="fundHead"><span class="over">'+esc(target.id)+' · '+esc(target.from)+' → '+esc(target.to)+' ('+esc(usd(maxBal))+')</span><span class="muted" id="fundScopeNote"></span></div>'+
   '<div class="fundRangeText is-unknown" id="fundRange">Withheld — balance unknown</div>'+
   '<div class="attrBar" id="attrBar" role="img" aria-label="Attribution range bar"></div>'+
   '<div class="attrLegend"><div class="row" style="gap:10px"><span class="attrKey"><i class="attrSwatch sw-must"></i>From '+esc(seed.id)+'</span><span class="attrKey"><i class="attrSwatch sw-maybe"></i>Could be either</span><span class="attrKey"><i class="attrSwatch sw-not"></i>Earlier funds</span></div><span class="statusLabel is-mid" id="fundVerdict"></span></div></div></div>'
 }
 return '<section class="fundsCard" id="fundsSection"><div class="between"><div><h3>Source of funds · attribution explorer'+infoTip('Starts at Unknown on purpose. Click a preset or drag the slider to test what-if opening cash at the sending intermediary using ledger.js integer-paise max-flow. Other path accounts are held at their minimum no-overdraft floor.')+'</h3><small>Exact bounds require verified opening balances (separate from the FIFO estimate above). Minimum no-overdraft floors below are not true balances.</small></div><div class="row">'+(edges?'<div class="modeSwitch" role="group" aria-label="Ledger scope"><button type="button" class="'+(fundState.scope==='trail'?'active':'')+'" onclick="setFundScope(\'trail\')">Selected trail</button><button type="button" class="'+(fundState.scope==='full'?'active':'')+'" onclick="setFundScope(\'full\')">Full ledger</button></div>':'')+(webMode?btn('Evidence lab','openLab()'):'')+btn('Multi-path solver','checkFunds()','primary')+'</div></div>'+explorer+'<div class="fundsFloors">'+chips+(accounts.length>6?'<span class="floorChip">+'+(accounts.length-6)+' more</span>':'')+'</div></section>'
}
function updateFundExplorer(){
 const bar=$('attrBar');if(!bar)return
 const {rows,edges}=fundEdges();if(!edges)return
 const target=edges.at(-1),seed=edges[0],total=target.amount
 const bal=Math.min(total,Math.max(0,fundState.bal))
 const valEl=$('fundVal'),slider=$('fundSlider'),rangeEl=$('fundRange'),verdictEl=$('fundVerdict'),noteEl=$('fundScopeNote')
 valEl.textContent=fundState.unknown?'Unknown':usd(bal)
 slider.disabled=fundState.unknown
 slider.value=String(bal)
 $('fp0').classList.toggle('active',!fundState.unknown&&bal===0)
 $('fpMid').classList.toggle('active',!fundState.unknown&&bal===Math.round(total/2))
 $('fpFull').classList.toggle('active',!fundState.unknown&&bal===total)
 $('fpUnk').classList.toggle('active',fundState.unknown)
 if(fundState.unknown){
  rangeEl.textContent='Withheld — balance unknown'
  rangeEl.className='fundRangeText is-unknown'
  bar.innerHTML='<div class="attrSeg attrUnknown">Select a what-if preset or request verified balance for '+esc(target.from)+'</div>'
  verdictEl.className='statusLabel is-mid'
  verdictEl.innerHTML='<i class="statusDot" aria-hidden="true"></i>Safeguard active · no guess made'
  noteEl.textContent='Statement required'
  return
 }
 const history=fundState.scope==='trail'?edges:rows
 const floor=computeFloor(history,edges)
 const accts=[...new Set(history.filter(r=>r.time<=target.time).flatMap(r=>[r.from,r.to]))]
 const balances=Object.fromEntries(accts.map(a=>[a,(floor.get(a)||0)/100]))
 balances[target.from]=((floor.get(target.from)||0)/100)+bal
 const res=trace(history,edges,balances,true)
 noteEl.textContent=fundState.scope==='trail'?'What-if · other accounts at pre-trail min':'What-if · other accounts at full-ledger min'
 if(res.status!=='ok'){
  rangeEl.textContent='Unknown'
  rangeEl.className='fundRangeText is-unknown'
  bar.innerHTML='<div class="attrSeg attrUnknown">'+esc(res.reason)+'</div>'
  verdictEl.className='statusLabel is-mid'
  verdictEl.innerHTML='<i class="statusDot" aria-hidden="true"></i>Solver halted · verify records'
  return
 }
 const mustPct=total?Math.max(0,Math.min(100,(res.min/total)*100)):0
 const maybePct=total?Math.max(0,Math.min(100-mustPct,((res.max-res.min)/total)*100)):0
 const notPct=Math.max(0,100-mustPct-maybePct)
 rangeEl.textContent=usd(res.min)+' – '+usd(res.max)
 rangeEl.className='fundRangeText'
 bar.innerHTML='<div class="attrSeg attrMust" style="width:'+mustPct.toFixed(2)+'%">'+(mustPct>=24?esc(usd(res.min)):'')+'</div><div class="attrSeg attrMaybe" style="width:'+maybePct.toFixed(2)+'%">'+(maybePct>=26?'± '+esc(usd(res.max-res.min)):'')+'</div><div class="attrSeg attrNot" style="width:'+notPct.toFixed(2)+'%"></div>'
 if(res.min===res.max){
  verdictEl.className='statusLabel is-high'
  verdictEl.innerHTML='<i class="statusDot" aria-hidden="true"></i>Exact under what-if assumption'
 }else if(res.min===0){
  verdictEl.className='statusLabel is-low'
  verdictEl.innerHTML='<i class="statusDot" aria-hidden="true"></i>Could be 100% earlier funds'
 }else{
  verdictEl.className='statusLabel is-mid'
  verdictEl.innerHTML='<i class="statusDot" aria-hidden="true"></i>Partial range · confirm statement'
 }
}
function onFundSlide(v){fundState.unknown=false;fundState.bal=v;updateFundExplorer()}
function setFundPreset(v){fundState.unknown=false;fundState.bal=v;updateFundExplorer()}
function setFundUnknown(){fundState.unknown=true;updateFundExplorer()}
function setFundScope(s){fundState.scope=s;document.querySelectorAll('.modeSwitch button').forEach((b,i)=>b.classList.toggle('active',(i===0)===(s==='trail')));updateFundExplorer()}
function caseTitle(c){
 const events=c.ids.map(i=>E[i]),n=new Set(events.flatMap(e=>e.slice(0,2))).size
 const times=events.map(e=>e[3]),v=events.reduce((s,e)=>s+Math.round(e[2]*100),0)/100
 return n+' accounts · '+usd(v)+' gross in '+(Math.max(...times)-Math.min(...times))+' min'
}
function cases(){return title('Network cases','Trails sharing transfer IDs form a case. Open any account to replay its trail.')+db.cases.map(c=>{const ev=c.ids.map(i=>E[i]),times=ev.map(e=>e[3]),span=Math.max(...times)-Math.min(...times),n=new Set(ev.flatMap(e=>e.slice(0,2))).size,gross=ev.reduce((s,e)=>s+Math.round(e[2]*100),0)/100,peak=A[c.members[0]].score;return '<details class="panel pad gap spotlight"><summary><span class="caseHead"><span><b>'+esc(usd(gross))+' gross in '+span+' min</b></span><span class="metaLine" style="margin-top:0"><span>'+n+' accounts</span><span class="metaSep">·</span><span>'+c.ids.length+' transfers</span><span class="metaSep">·</span><span class="'+(peak>=db.threshold?'red':'sea')+'"><b>Peak '+peak.toFixed(2)+'</b></span></span></span></summary><div class="txChips">'+c.ids.map(i=>'<span class="txChip">'+esc(db.tx[i])+'</span>').join('')+'</div><div class="scroll gap">'+table(['Account','Role','Signals','Score'],c.members.map(x=>tr([esc(x),esc(A[x].role),badges(A[x],2),'<span class="numCol"><b class="'+(A[x].alert?'red':'sea')+'">'+A[x].score.toFixed(2)+'</b></span>'],x)))+'</div></details>'}).join('')}
function influence(a){
 const d=new Map()
 for(const i of a.ids){const [x,y]=E[i],b=x===a.id?y:x;if(!d.has(b))d.set(b,[]);d.get(b).push(i)}
 // Update linkset so GraphML exports the exact 1-hop neighbourhood currently shown.
 linkset=a.ids.map(i=>E[i])
 const rows=[...d].map(([b,ids])=>{const f=A[b].f,seed=f.cycle>=3||(f.hops>=3&&f.passThrough>=0.8)||(f.fanOut>=3&&f.passThrough>=0.8),w=ids.length/a.ids.length;return [b,ids,w,seed?12*w:0]}).sort((x,y)=>y[3]-x[3])
 const delta=(a.score-a.without)
 return '<div class=pad><h2>Feature sensitivity · one-hop propagation'+infoTip('Sets only the one-hop propagation input to zero while leaving all other features fixed. Monotonic constraints ensure propagation never lowers risk.')+'</h2><p>Score '+a.score.toFixed(2)+' → '+a.without.toFixed(2)+' with propagation set to zero (delta '+(delta>=0?'−':'+')+Math.abs(delta).toFixed(2)+' pts; '+((a.without>=db.threshold)!=a.alert?'crosses':'does not cross')+' cutoff '+db.threshold.toFixed(2)+').</p><p>Raw feature '+a.f.propagation+' / 12. High-degree hub neighbours are damped to 25% weight. TreeSHAP effects are separate log odds.</p><div class=scroll>'+table(['Neighbour','Transfer IDs','Weight','Units'],rows.map(([b,ids,w,u])=>tr([esc(b),ids.map(i=>esc(db.tx[i])).join(', '),pct(w),'<span class="nowrap">'+u.toFixed(3)+' <progress max="12" value="'+u+'"></progress></span>'],b)))+'</div></div>'
}
let cutoff=null
function evaluation(){
 return '<section class="panel pad gap"><div class=between><h2>Interactive threshold explorer · seed 41 holdout</h2>'+btn('Reset threshold','cutoff=null;go(\'Validation\')')+'</div><label class=flex>Graph cutoff <input aria-label="Graph model cutoff" class=range type=range min=0 max=100 step=.01 value="'+(cutoff??metrics.models['Graph + behaviour'].threshold*100)+'" oninput="cutoff=+this.value;evaluateCut()"><b id=cut class=nowrap></b></label><div id=result></div></section>'
}
function evaluateCut(){
 let buttons='',counts=[]
 $('cut').textContent=cutoff===null?'Validation default':cutoff.toFixed(2)+' · exploratory'
 const rows=Object.entries(metrics.models).map(([name,m],i)=>{
  const r=m.predictions,isGraph=(name==='Graph + behaviour'),limit=isGraph&&cutoff!==null?cutoff/100:m.threshold
  const tp=r.filter(x=>x[2]&&x[1]>=limit),fp=r.filter(x=>!x[2]&&x[1]>=limit),fn=r.filter(x=>x[2]&&x[1]<limit),tn=r.length-tp.length-fp.length-fn.length
  counts.push({name,tp:tp.length,fp:fp.length,fn:fn.length})
  if(isGraph&&!db.custom)for(const [t,id] of [['False alert',fp[0]?.[0]],['Miss',fn[0]?.[0]],['Merchant control',db.controls.merchant],['Planted',tp[0]?.[0]]])if(id)buttons+=btn(t+' · '+esc(id),"inspect('"+esc(id)+"')")
  const div=(n,d)=>d?pct(n/d):'—'
  return tr([esc(name),'<span class="nowrap">'+(limit*100).toFixed(2)+'</span>',tp.length,fp.length,fn.length,tn,'<span class="nowrap">'+div(tp.length,tp.length+fp.length)+'</span>','<span class="nowrap">'+div(tp.length,tp.length+fn.length)+'</span>','<span class="nowrap">'+div(2*tp.length,2*tp.length+fp.length+fn.length)+'</span>','<span class="nowrap">'+div(fp.length,fp.length+tn)+'</span>'])
 })
 const base=counts.find(c=>c.name==='Behaviour')||counts[0]
 const g=counts.find(c=>c.name==='Graph + behaviour')||counts.at(-1)
 $('result').innerHTML=metricStory(g.tp,g.fp,g.fn,base)+'<div class=scroll>'+table(['Model','Cut','TP','FP','FN','TN','Precision','Recall','F1','FPR'],rows)+'</div><small>Slider adjusts only the Graph + behaviour row. Queue alerts stay at the validation-selected cutoff.</small><div class="row gap">'+buttons+'</div>'
}
function metricStory(tp,fp,fn,base){
 const change=(a,b)=>a===b?'stay at '+a:(b<a?'fall':'rise')+' from '+a+' to '+b
 return '<section class="panel pad gap"><h3>'+(tp+fp)+' alerts · '+tp+' correct · '+fp+' false · '+fn+' planted accounts missed</h3>'+
 (base?'<p>Compared with Behaviour alone, false alerts '+change(base.fp,fp)+' and missed accounts '+change(base.fn,fn)+'.</p>':'')+
 '<small>Precision = correct / flagged. Recall = caught / all planted. False-alert rate = false alerts / all legitimate accounts.</small></section>'
}
function speedPanel(){
 const d=diagnosis
 return '<h3>Measured pipeline timings</h3><p><b>Full synthetic pipeline</b> (seed 41, 40k transfers: generation + graph + Louvain + paths + 3 XGBoost models + SHAP + evidence): <b>'+(metrics.pipeline_seconds||'—')+' s</b>.</p><p><b>Full IBM HI-Small daily scoring</b> ('+num(externalTest.eligible)+' eligible INR transfers): <b>'+externalTest.seconds.toFixed(2)+' s end-to-end</b>.</p><p><b>Analytical graph build only</b> (DuckDB '+esc(d.duckdb)+', '+num(d.rows)+' IBM rows, '+num(d.nodes)+' accounts, '+num(d.pairs)+' directed pairs): '+d.edge_seconds+' s edge build / '+d.seconds+' s incl. counts (excludes community detection, path search, scoring, and UI).</p>'
}
function diagnosisPanel(){
 const d=diagnosis,x=d[45],y=d[90]
 return '<h3>Why the historical model missed these senders</h3><p>IBM labels individual payments; Tracewise learned account-level roles. On the prior run, highest daily score among '+x.positive+' proxy-positive senders was '+x.peak+' / 100. Across days, '+d.prior[3]+' of '+x.positive+' had an earlier credit before a labelled payment ('+d.prior[0]+' within 10 min, '+d.prior[1]+' within 45 min, '+d.prior[2]+' within 1 day).</p>'+
 '<p>Expanding search and burst windows from 45 to 90 min kept TP at '+y.tp+' and moved FP from '+x.fp+' to '+y.fp+'. Device sharing was unavailable (unique placeholder per row). External generalization remains unproven.</p>'+speedPanel()
}
function checkFunds(){
 const rows=E.map(([from,to,amount,time],i)=>({id:db.tx[i],from,to,amount,time}))
 const ids=trail(cur).slice().sort((a,b)=>rows[a].time-rows[b].time)
 const paths=new Map(),options=[]
 for(const i of ids){
  const r=rows[i],prior=paths.get(r.from)
  const p=prior&&prior.at(-1).time<r.time?[...prior,r]:[r]
  if(p.length>1)options.push(p)
  if(p.length>(paths.get(r.to)?.length||0))paths.set(r.to,p)
 }
 if(!options.length)for(const i of ids.slice(0,100)){
  const r=rows[i],credit=rows.findLast(e=>e.to===r.from&&e.time<r.time)
  if(credit)options.push([credit,r])
 }
 options.sort((a,b)=>b.length-a.length)
 const pick=options.map((p,k)=>'<option value="'+k+'">'+esc(p[0].id)+' → '+esc(p.at(-1).id)+' · '+(p.length)+' hops · '+esc(usd(p.at(-1).amount))+'</option>').join('')
 modal('<h3>How much could be the same money?</h3><p>'+num(rows.length)+' active transfers · '+(db.custom?'Imported':'Benchmark')+' ledger. Exact integer-paise max-flow bounds (distinct from the FIFO heuristic). Opening balances stay unknown unless provided below.</p>'+
 (pick?'<label>Compare transfers <select id=pair>'+pick+'</select></label><div id=boundForm></div>':'<p>Unknown. No strictly ordered credit-to-debit chain in this selection. Request earlier credits and posting timestamps.</p><div class=scroll>'+ledger(ids)+'</div>'))
 if(!pick)return
 const draw=()=>{
  const edges=options[+$('pair').value],z=trace(rows,edges,{},true)
  const delta=new Map(),floor=new Map()
  for(const r of rows){
   if(r.time>edges.at(-1).time)break
   const v=Math.round(r.amount*100)
   delta.set(r.from,(delta.get(r.from)||0)-v)
   delta.set(r.to,(delta.get(r.to)||0)+v)
   floor.set(r.from,Math.max(floor.get(r.from)||0,-delta.get(r.from)))
  }
  const nextRec=z.missing.length?'Next record to request: verified opening balance(s) for '+z.missing.join(', ')+' plus complete external statements.':'All path opening balances supplied.'
  $('boundForm').innerHTML='<div class="scroll gap">'+table(['ID','Transfer','Time','Amount'],edges.map(r=>tr([esc(r.id),esc(r.from+' → '+r.to),esc(fmt(r.time)),esc(usd(r.amount))])))+'</div>'+
  '<p>Enter INR balances before the first active transfer. Blank = unknown. <i>No-overdraft floor</i> is the minimum required by recorded debits, NOT the true balance.</p>'+
  z.missing.map((a,i)=>'<label class=kv><span>'+esc(a)+'<small>No-overdraft floor '+esc(usd((floor.get(a)||0)/100))+'</small></span><input type=number min=0 step=.01 id=b'+i+' placeholder="Unknown"></label>').join('')+
  '<p><label><input type=checkbox id=complete> Assume complete INR records and no overdrafts</label></p><button class=primary id=calc>Calculate bounds</button><p class=reason role=status id=answer>Unknown · '+esc(z.reason)+'</p><small>'+esc(nextRec)+'</small>'
  $('boundForm').oninput=()=>{$('answer').textContent='Unknown · recalculate with the current assumptions.'}
  $('calc').onclick=()=>{
   const balances=Object.fromEntries(z.missing.map((x,i)=>[x,$('b'+i).value===''?null:+$('b'+i).value]))
   const result=trace(rows,edges,balances,true)
   $('answer').textContent=!$('complete').checked?'Unknown · confirm ledger assumptions first.':result.status==='ok'?usd(result.min)+' – '+usd(result.max)+' possible. '+result.reason+' This range cannot prove origin.':'Unknown · '+result.reason
  }
 }
 $('pair').onchange=draw
 draw()
}
