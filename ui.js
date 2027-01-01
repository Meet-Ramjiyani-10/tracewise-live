const $=id=>document.getElementById(id)
const esc=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const xmlEsc=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;')
const csvCell=v=>{const s=String(v);return /^[=+\-@\t\r]/.test(s)?"'"+s.replaceAll('"','""'):(/[",\n]/.test(s)?'"'+s.replaceAll('"','""')+'"':s)}
const plural=(n,w)=>num(n)+' '+w+(n===1?'':'s')
let A=db.accounts,E=db.events,all=Object.values(A).sort((a,b)=>b.score-a.score),alerts=all.filter(a=>a.alert)
const usd=x=>'₹'+Number(x).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2})
const pct=x=>(100*x).toFixed(1)+'%'
const num=x=>Number(x).toLocaleString('en-IN')
const fmt=t=>'Day '+(1+Math.floor(t/1440))+' · '+String(Math.floor(t/60)%24).padStart(2,'0')+':'+String(t%60).padStart(2,'0')
const round=x=>Number(x.toFixed(2))
let unspent=residuals(E).remaining
let page='Queue',backPage='Queue',cur=db.custom?all[0]:(A.A2333||all[0]),step=0,mode='Trail',timer,idx=-1,notes={},show=40
let filter=['',db.custom?'All accounts':'Review','','',0],current=[],linkset=[]
const tag=(s,c='')=>'<span class="tag '+c+'">'+esc(s)+'</span>'
const btn=(t,fn,c='')=>'<button class="'+c+'" onclick="'+fn+'">'+t+'</button>'
const kv=(k,v)=>'<div class=kv><span>'+k+'</span><strong class=nowrap>'+v+'</strong></div>'
const stats=items=>'<div class="panel stats gap">'+items.map(([a,b,c])=>'<div><div class=over>'+a+'</div><div class=big>'+b+'</div><small>'+c+'</small></div>').join('')+'</div>'
const title=(t,d,act='',crumb='')=>'<div class=between><div>'+crumb+'<h1>'+t+'</h1><div class=muted>'+d+'</div></div><div class=row>'+act+'</div></div>'
const table=(hs,rows)=>'<table><thead><tr>'+hs.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table>'
const tr=(cells,id)=>'<tr '+(id?'tabindex=0 data-id="'+esc(id)+'"':'')+'>'+cells.map(x=>'<td>'+x+'</td>').join('')+'</tr>'
const opts=(list,val)=>list.map(([v,lbl])=>'<option value="'+esc(v)+'" '+(v==val?'selected':'')+'>'+esc(lbl)+'</option>').join('')
function download(name,body,type='text/plain'){const el=document.createElement('a');el.href=URL.createObjectURL(new Blob([body],{type}));el.download=name;el.click();setTimeout(()=>URL.revokeObjectURL(el.href),2000)}
function reason(a){
 const f=a.f
 if(a.split)return a.split.n+' routes converge at '+a.split.dest
 if(f.cycle)return f.cycle+' transfers form a loop in '+(E[a.path.at(-1)][3]-E[a.path[0]][3])+' min'
 if(f.fanOut>=(db.fan??3))return 'Paid '+f.fanOut+' recipients within the search window'
 if(f.fanIn>=(db.fan??3))return 'Received from '+f.fanIn+' senders within the window'
 if(f.hops>=3)return 'Linked to a '+f.hops+'-step payment chain'
 if(a.tags.includes('Rapid'))return f.passThrough>=0.8?'Matched amount forwarded within ten minutes':'Linked to a rapid forwarding trail'
 return 'Latest transfer '+round(f.deviation)+'× prior median'
}
function queue(){
 const statusOpts=[['Review','Review'],['All accounts','All accounts'],['Below cutoff','Below cutoff']]
 const patOpts=[['','Any pattern'],['Circular flow','Circular flow'],['Split and merge','Split and merge'],['Chain','Chain'],['Rapid','Rapid trail'],['Fan-in','Fan-in'],['Fan-out','Fan-out']]
 const grpOpts=[['','All groups'],...db.communities.map((_,i)=>['C'+i,'C'+i])]
 const sharedDevs=new Set(all.filter(a=>a.peers.length).flatMap(a=>a.devices)).size
 return '<div class="queueHead"><div><h1 style="display:inline">Review queue</h1><span class="sub">'+(db.custom?'Imported synthetic ledger':'Held-out period · Days 43–60')+'</span></div><div class=row>'+btn('Clear filters','reset()')+btn('Open first match →','openTop()','primary')+'</div></div>'+
 '<div class="kpiLine" aria-label="Dataset summary">'+
 '<span><b>'+num(all.length)+'</b> accounts · '+plural(E.length,'transfer')+'</span><i class="kpiSep" aria-hidden="true"></i>'+
 '<span class="kpiHot"><b>'+num(alerts.length)+'</b> above cutoff ('+db.threshold.toFixed(2)+')</span><i class="kpiSep" aria-hidden="true"></i>'+
 '<span><b>'+num(db.communities.length)+'</b> linked groups</span><i class="kpiSep" aria-hidden="true"></i>'+
 '<span><b>'+num(sharedDevs)+'</b> shared devices (unverified)</span></div>'+
 focusStrip()+'<section class="panel gap"><div class="row filter"><input id="qSearch" type=search placeholder="Search account ID  (/)" aria-label="Search account ID" value="'+esc(filter[0])+'" oninput="filter[0]=this.value;debouncedRefresh()">'+
 '<select aria-label="Filter by Status" onchange="filter[1]=this.value;refreshRows()">'+opts(statusOpts,filter[1])+'</select>'+
 '<select aria-label="Filter by Pattern" onchange="filter[2]=this.value;refreshRows()">'+opts(patOpts,filter[2])+'</select>'+
 '<select aria-label="Filter by Linked group" onchange="filter[3]=this.value;refreshRows()">'+opts(grpOpts,filter[3])+'</select>'+
 '<label>Min score <input type=number min=0 max=100 value="'+esc(filter[4])+'" oninput="filter[4]=Math.max(0,Math.min(100,Number(this.value)||0));refreshRows()"></label>'+deskSort()+'<span class=muted id=counter aria-live=polite></span></div><div class=scroll id=rows></div></section>'
}
function reset(){sortDesk='risk';filter=['',db.custom?'All accounts':'Review','','',0];show=40;go('Queue')}
let matches=[],searchTimer,kbIdx=-1
function debouncedRefresh(){clearTimeout(searchTimer);searchTimer=setTimeout(refreshRows,120)}
function refreshRows(){
 matches=all.filter(a=>a.id.toLowerCase().includes(filter[0].toLowerCase())&&(filter[1]==='All accounts'||a.alert===(filter[1]==='Review'))&&(!filter[2]||a.tags.includes(filter[2]))&&(!filter[3]||filter[3]==='C'+a.group)&&a.score>=filter[4])
 // Break ties between equal displayed scores (e.g. 98.5) by money not yet moved (estimate), then incoming.
 if(sortDesk==='coverage')matches=diversify(matches)
 else if(sortDesk==='risk')matches.sort((a,b)=>(Number(b.score.toFixed(1))-Number(a.score.toFixed(1)))||(deskOrder(b).held-deskOrder(a).held)||(deskOrder(b).in-deskOrder(a).in)||a.id.localeCompare(b.id))
 else matches.sort((a,b)=>deskOrder(b)[sortDesk]-deskOrder(a)[sortDesk]||(b.score-a.score)||a.id.localeCompare(b.id))
 kbIdx=-1
 $('counter').textContent=plural(matches.length,'result')
 if(!matches.length){
  $('rows').innerHTML='<div class="emptyState">No accounts match these filters. <button onclick="reset()">Clear filters</button></div>'
  return
 }
 const body=matches.slice(0,show).map(a=>{
  const st=notes[a.id]?.status
  const lbl=st?statusLabel(st):(a.alert?'Review':'Below cutoff')
  const cls=st==='Close'?'info':st==='Request records'?'caution':st==='Escalate'?'hot':(a.alert?'hot':'')
  const barCls=a.score>=75?'':(a.alert?'mid':'low')
  const rTxt=reason(a)
  return tr([esc(a.id),'<span class="nowrap"><b class="'+(a.alert?'red':'sea')+'">'+a.score.toFixed(1)+'</b><span class=track><i class="'+barCls+'" style="width:'+a.score+'%"></i></span></span>',badges(a,2),'<span title="'+esc(rTxt)+'">'+esc(rTxt)+'</span>','<span class="mono">'+usd(deskOrder(a).in)+'</span>','<span class="mono">'+usd(deskOrder(a).held)+'</span>',tag(lbl,cls),'→'],a.id)
 })
 const hdrs=['Account','<span class="numCol">Risk / 100</span>','Signals','Reason to inspect','Incoming','Not yet moved (estimate)','Status','']
 $('rows').innerHTML=table(hdrs,body)+(matches.length>show?'<div class="k">'+btn('Show more ('+(matches.length-show)+' remaining)','show+=40;refreshRows()')+'</div>':'')
 $('rows').querySelectorAll('th:nth-child(2),td:nth-child(2),th:nth-child(5),td:nth-child(5),th:nth-child(6),td:nth-child(6)').forEach(el=>el.classList.add('numCol'))
 $('rows').querySelectorAll('td:nth-child(4)').forEach(el=>el.classList.add('reasonCell'))
}
function openTop(){if(matches.length)inspect(matches[0].id)}
function inspect(id){if(page!=='Case')backPage=page;laneMode=true;cur=A[id];mode='Trail';go('Case')}
function trail(a){
 if(a.path.length)return a.path
 let ids=a.ids.slice(-5)
 if(a.tags.includes('Fan-out')&&!a.tags.includes('Circular flow')){
  const outgoing=a.ids.filter(i=>E[i][0]===a.id)
  const burst=outgoing.map(i=>outgoing.filter(k=>E[k][3]>=E[i][3]&&E[k][3]<=E[i][3]+10)).sort((x,y)=>y.length-x.length)[0]
  if(burst?.length>=3)ids=burst
 }
 if(!ids.length)return []
 const seed=ids.map(i=>E[i]),start=seed[0][3],end=seed.at(-1)[3]
 const group=new Set(seed.flatMap(e=>e.slice(0,2)))
 const extra=E.map((_,i)=>i).filter(i=>{const e=E[i];return e[3]>=start-12&&e[3]<=end+12&&(group.has(e[0])||group.has(e[1]))})
 return [...new Set([...ids,...extra.slice(0,12)])].sort((x,y)=>x-y).slice(0,22)
}
function graph(){
 if(mode==='Trail'&&laneMode)return laneChart()
 if(mode==='Influence')return influence(cur)
 const ids=current,shown=ids.slice(0,step)
 let nodes=[...new Set(ids.flatMap(i=>E[i].slice(0,2)))],extra=[]
 let edges=shown
 if(mode==='Links'){
  const p=cur.devices[0],friends=p?all.filter(a=>a.devices.includes(p)).map(a=>a.id).slice(0,7):[]
  if(p)for(const a of friends)extra.push([a,'Device '+p])
  const payees=new Set(cur.ids.filter(i=>E[i][0]===cur.id).map(i=>E[i][5]))
  const h=[...payees].map(hh=>[hh,[...new Set(E.filter(e=>e[5]===hh).map(e=>e[0]))]]).sort((a,b)=>b[1].filter(x=>friends.includes(x)).length-a[1].filter(x=>friends.includes(x)).length)[0]
  if(h)for(const a of [cur.id,...h[1].filter(x=>x!==cur.id)].slice(0,6))extra.push([a,'Payee '+h[0]])
  nodes=[...new Set([cur.id,...extra.flat()])];edges=[]
 }
 if(mode==='Community'){
  const group=all.filter(a=>a.group===cur.group).sort((a,b)=>Number(b.ids.some(i=>E[i].slice(0,2).includes(cur.id)))-Number(a.ids.some(i=>E[i].slice(0,2).includes(cur.id))))
  nodes=[...new Set([cur.id,...cur.cross.slice(-3).flatMap(i=>E[i].slice(0,2)),...group.map(a=>a.id)])].slice(0,16)
  edges=E.map((_,i)=>i).filter(i=>nodes.includes(E[i][0])&&nodes.includes(E[i][1])).slice(-60)
 }
 const pos=Object.create(null),n=nodes.length
 nodes.forEach((a,i)=>{const k=i*2*Math.PI/Math.max(1,n)-Math.PI/2;pos[a]=[450+340*Math.cos(k),192+134*Math.sin(k)]})
 if(n===4&&mode==='Trail')nodes.forEach((a,i)=>pos[a]=[[210,80],[690,80],[690,295],[210,295]][i])
 if(mode==='Links'){
  const ac=nodes.filter(a=>A[a]);ac.forEach((a,i)=>pos[a]=[450+(i-(ac.length-1)/2)*Math.min(150,760/Math.max(1,ac.length)),190])
  nodes.filter(a=>!A[a]).forEach(a=>pos[a]=[450,a.startsWith('Device')?46:335])
 }
 if(n===6&&mode==='Trail'&&ids.length===7&&E[ids[1]][0]===nodes[1]&&E[ids[3]][0]===nodes[1])nodes.forEach((a,i)=>pos[a]=[[75,190],[275,190],[550,52],[550,190],[550,328],[822,190]][i])
 let svg='<svg viewBox="0 0 900 384"><defs><marker id="arr-teal" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L10 5L0 10Z" fill="#72d7c6"/></marker><marker id="arr-amber" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L10 5L0 10Z" fill="#ffbc59"/></marker></defs>'
 linkset=[...edges.map(i=>E[i]),...extra]
 for(const [a,b,v,t] of linkset){
  if(!pos[a]||!pos[b])continue
  const [x,y]=pos[a],[u,z]=pos[b],l=Math.hypot(u-x,z-y)
  if(l===0)continue
  const dx=(u-x)/l,dy=(z-y)/l,cross=Boolean(v&&A[a]&&A[b]&&A[a].group!==A[b].group)
  const col=cross?'#ffbc59':'#72d7c6'
  const dash=v?(cross?'stroke-dasharray="7 3"':''):'stroke-dasharray="4 4"'
  const mark=v?(cross?'marker-end="url(#arr-amber)"':'marker-end="url(#arr-teal)"'):''
  svg+='<line x1="'+(x+dx*30)+'" y1="'+(y+dy*30)+'" x2="'+(u-dx*35)+'" y2="'+(z-dy*35)+'" stroke="'+col+'" stroke-opacity="'+(mode==='Community'?0.58:0.88)+'" '+dash+' '+mark+' stroke-width="'+(v?Math.min(5,1.4+v/7000):2)+'"><title>'+esc(a+' → '+b+(v?' '+usd(v)+' '+fmt(t):''))+'</title></line>'
  if(v&&n<=7&&mode==='Trail')svg+='<text x="'+((x+u)/2+(!dx?56:0))+'" y="'+((y+z)/2-9)+'" text-anchor="middle" fill="#ffffff" font-size="14" stroke="#112038" stroke-width="5" paint-order="stroke">'+esc(usd(v))+'</text>'
 }
 for(const a of nodes){
  const [x,y]=pos[a],f=A[a],color=f?(f.alert?'#ff927d':'#63dfc2'):'#f3cb78'
  const lbl=a.length>15?a.slice(0,13)+'…':a
  svg+='<g transform="translate('+x+' '+y+')" '+(f?'tabindex="0" role="button" data-id="'+esc(a)+'"':'')+'><title>'+esc(a+(f?' · risk '+f.score.toFixed(1):''))+'</title>'+(f?'<circle r="30" fill="#13374d" stroke="'+color+'" stroke-width="2.4"/>'+(a===cur.id?'<circle r="36" fill="none" stroke="#ffffff" stroke-width="1.5"/>':''):'<rect x="-86" y="-18" width="172" height="36" rx="6" fill="#403b2b" stroke="#f3cb78" stroke-width="1"/>')+'<text text-anchor="middle" y="5" fill="'+color+'" font-size="14" font-weight="650">'+esc(lbl)+'</text></g>'
 }
 return '<div class=graph><div class=legend><span><i style="background:#ff927d"></i>Review</span><span><i style="background:#63dfc2"></i>Below cutoff</span><span>'+(mode==='Links'?'Dashed lines = shared device or payee (not transfers)':mode==='Community'?nodes.filter(x=>A[x]?.group===cur.group).length+' / '+db.communities[cur.group][0]+' members · dashed amber crosses groups · ≤60 links':'Dashed amber crosses groups · width follows amount')+'</span></div>'+svg+'</svg></div>'
}
function replay(){
 if(timer){clearInterval(timer);timer=null;paint();return}
 step=0
 timer=setInterval(()=>{step++;if(step>=current.length){clearInterval(timer);timer=null}paint()},1050)
 paint()
}
function refreshStep(){
 clearInterval(timer);timer=null
 $('plot').innerHTML=graph()
 $('moment').textContent=step?fmt(E[current[step-1]][3]):'Start'
 $('positions').innerHTML=step===current.length&&current.length?balanceView():''
}
function paint(){
 if($('plot'))$('plot').innerHTML=graph()
 if($('positions'))$('positions').innerHTML=mode==='Trail'&&step===current.length&&current.length?balanceView():''
 const rb=$('replayBtn');if(rb)rb.textContent=timer?'Pause':'▶\uFE0E Replay'
 const lane=document.querySelector('.laneBox')
 if(lane&&timer)lane.scrollLeft=Math.max(0,step*140-lane.clientWidth+180)
 if($('rail'))$('rail').innerHTML=mode==='Trail'?'<div class="flex k">'+btn(timer?'Pause':'Restart','replay()')+'<input aria-label="Replay step" class=range type=range min=0 max="'+current.length+'" value="'+step+'" oninput="step=+this.value;refreshStep()"><b id=moment class=nowrap>'+(step?fmt(E[current[step-1]][3]):'Start')+'</b></div>':''
}
function side(a){
 const f=a.f
 return '<div class="panel pad"><div class=between><h2>Account statistics</h2>'+tag(a.alert?'Review':'Below cutoff',a.alert?'hot':'')+'</div><div class="big '+(a.alert?'red':'sea')+'">'+a.score.toFixed(1)+' <small style="display:inline">/ 100 · threshold '+db.threshold.toFixed(2)+'</small></div>'+
 kv('Incoming / outgoing',a.incoming+' / '+a.outgoing)+kv('Latest transfer',usd(a.latest))+kv('Earlier median',usd(a.median))+kv('Matched pass-through (10m)',pct(f.passThrough))+kv('Median credit→debit delay',f.dwell===99999?'Unavailable':round(f.dwell)+' min')+kv('Peak 10 min activity',f.velocity+' transfers')+kv('Neighbour signal',round(f.propagation)+' / 12')+
 '<div class="line gap">'+btn('Inspect all model reasons','explain()','wide')+'</div></div>'
}
const names={volume:'Total activity',peak:'Largest transfer',age:'Observed span (min)',velocity:'Peak 10 min activity',passThrough:'Matched pass-through (10m)',dwell:'Median credit→debit delay',deviation:'Latest vs prior median',partners:'Distinct counterparties',newPayees:'Unique payee ratio',devicePeers:'Qualifying device peers',sharedPayees:'Shared payees (non-hub)',density:'Community density',internal:'Internal activity share',deviceShare:'Community device sharing',fanIn:'Incoming parties',fanOut:'Outgoing parties',cycle:'Longest short loop',hops:'Path length',propagation:'Neighbour exposure'}
function modal(body){$('modal').innerHTML='<div class=between><h2 id="modalTitle">'+esc(cur.id)+' · Case file</h2>'+btn('Close',"$('modal').close()")+'</div>'+body;$('modal').showModal()}
function explain(){modal('<p>TreeSHAP contributions to model log odds (base '+(cur.base_odds!=null?cur.base_odds.toFixed(2):'—')+'). Positive values raise the screening score. Associations do not prove intent.</p>'+table(['Feature','Value','Effect'],cur.why.map(([k,v])=>tr([esc(names[k]||k),round(cur.f[k]),'<span class="nowrap">'+(v>0?'+':'')+v.toFixed(3)+'</span>'])))+'<p>'+esc(reason(cur))+'. Check underlying bank records before acting.</p>')}
function setMode(m){mode=m;go('Case')}
function copySummary(){
 const text=summary()
 navigator.clipboard?.writeText(text).then(()=>{$('copyHint').textContent='Copied!'}).catch(()=>{$('copyHint').textContent='Select text above to copy.'})
}
function caseview(){
 current=trail(cur);step=current.length;focusTx=current[0]??null
 const s=db.communities[cur.group]
 const saved=notes[cur.id]?.status
 const headTag=saved?tag(statusLabel(saved),saved==='Close'?'info':saved==='Request records'?'caution':'hot'):tag(cur.alert?'Review':'Below cutoff',cur.alert?'hot':'')
 const backLbl=backPage==='Cases'?'Cases':backPage==='Controls'?'Legitimate lookalikes':backPage==='Validation'?'Validation':'Queue'
 const crumb='<div class="crumb"><button onclick="go(\''+backPage+'\')">'+backLbl+'</button><span>/</span><span>'+esc(cur.id)+'</span></div>'
 return title(esc(cur.id)+' · '+(cur.f.cycle?'Circular flow':cur.tags[0]==='Rapid'?'Rapid trail':(cur.tags[0]||'Account review')),esc(story(cur)),btn('← '+backLbl,"go('"+backPage+"')")+btn('GraphML','graphml()')+btn('Review & export','review()','primary'),crumb)+
 '<div class="grid gap caseGrid"><div style="min-width:0"><div class=panel><div class="between k"><div class=row>'+['Trail','Links','Community','Influence'].map(m=>btn(({Trail:'Money Trail',Links:'Linked entities',Community:'Community',Influence:'Influence'})[m],"setMode('"+m+"')",mode===m?'primary':'')).join('')+'</div>'+(mode==='Trail'?'<div class=row>'+btn(timeScale?'Sequence':'Time scale',"timeScale=!timeScale;this.textContent=timeScale?'Sequence':'Time scale';paint()")+btn(laneMode?'Network':'Lanes',"laneMode=!laneMode;this.textContent=laneMode?'Network':'Lanes';paint()")+'<button id=replayBtn class=primary onclick="replay()">▶\uFE0E Replay</button></div>':'')+'</div><div id=plot></div><div id=rail></div></div>'+
 '<div id="positions"></div>'+inlineFundsCard()+
 '<div class="summaryBox"><div class=between><h3>Automatic case summary</h3><div class=row><small id=copyHint role=status></small>'+btn('Copy summary','copySummary()')+'</div></div><p>'+esc(summary())+'</p></div>'+
 '<div class="panel gap"><div class="between k"><h2>Transfer evidence</h2><div class=row>'+badges(cur)+btn('All activity','historyView()')+'</div></div><div class=scroll>'+ledger(current)+'</div></div></div>'+
 '<aside class="panel pad"><div class=between><h2>'+esc(cur.role)+'</h2>'+headTag+'</div><b>'+cur.score.toFixed(2)+' / 100 · cutoff '+db.threshold.toFixed(2)+'</b>'+deskEvidence()+
 '<div class="row gap">'+['Escalate','Need information','Dismiss'].map((t,i)=>btn(t,'decisionFor('+i+')',i===0&&cur.alert?'primary':'')).join(' ')+'</div><details class=gap><summary>Account statistics</summary>'+side(cur)+'</details>'+
 '<div class="line gap"><h3>Group C'+cur.group+' · '+s[0]+' accounts</h3><p>Density '+pct(s[1])+' · '+cur.cross.length+' cross-group transfers.</p><small>Louvain groups accounts by interaction frequency. Membership alone does not indicate coordination.</small></div></aside></div>'
}
function decisionFor(i){review();$('decision').value=['Escalate','Request records','Close'][i];$('remarks').focus()}
function states(status){return ['Investigate','Request records','Escalate','Close'].map(v=>'<option value="'+v+'" '+(v===status?'selected':'')+'>'+statusLabel(v)+'</option>').join('')}
function ledger(ids){return table(['ID','Minute','From','To','Amount','Device','Beneficiary'],ids.map(i=>{const [a,b,v,t,d,h]=E[i];return tr([esc(db.tx[i]),'<span class="nowrap">'+esc(fmt(t))+'</span>',esc(a),esc(b),'<span class="nowrap">'+esc(usd(v))+'</span>',esc(d),esc(h)])}))}
function historyView(){modal('<div class=scroll>'+ledger(cur.ids)+'</div>')}
function review(){const old=notes[cur.id]||{};modal('<p>'+esc(summary())+'</p><select aria-label="Decision status" class=wide id=decision>'+states(old.status)+'</select><p>Analyst notes</p><textarea rows=4 id=remarks>'+esc(old.note||'')+'</textarea><p>'+btn('Save for session','save(false)')+' '+btn('Export case JSON','save(true)','primary')+'</p>'+saveButton())}
function summary(){return story(cur)+' '+cur.id+' scored '+cur.score.toFixed(2)+' / 100 against cutoff '+db.threshold.toFixed(2)+'. '+reason(cur)+'. '+cur.peers.length+' linked device peer(s). Alerts prioritise human review and do not establish wrongdoing.'}
function save(out){
 if(['Close','Escalate'].includes($('decision').value)&&!$('remarks').value.trim()){
  $('remarks').setCustomValidity('Enter a review reason first.');$('remarks').reportValidity();$('remarks').oninput=()=>$('remarks').setCustomValidity('');return
 }
 notes[cur.id]={status:$('decision').value,note:$('remarks').value}
 if(out)download(cur.id+'.json',JSON.stringify({summary:summary(),evidence:explainSides(cur),fifo:focusTx!=null?{assumption:'Oldest observed credits first; estimate only.',seed:db.tx[focusTx],unforwarded:unspent[focusTx],positions:holding(focusTx)}:null,account:cur,decision:notes[cur.id],excluded:db.change?.tx??null,source:db.custom?'Upload':'Synthetic',threshold:db.threshold,role:cur.role,signals:cur.tags.map(t=>t==='Rapid'?'Rapid trail':t),transferIDs:current.map(i=>db.tx[i]),transfers:current.map(i=>E[i])},null,2),'application/json')
 $('modal').close();if(page==='Case')go('Case')
}
function graphml(){
 const nodes=[...new Set(linkset.flatMap(e=>e.slice(0,2)))],id=a=>'n'+nodes.indexOf(a)
 const viewTag=mode.toLowerCase()
 download(cur.id+'-'+viewTag+'.graphml','<?xml version="1.0" encoding="UTF-8"?><graphml xmlns="http://graphml.graphdrawing.org/xmlns"><key id="name" for="node" attr.name="name" attr.type="string"/><key id="view" for="graph" attr.name="view" attr.type="string"/><key id="inr" for="edge" attr.name="INR" attr.type="double"/><key id="time" for="edge" attr.name="minute" attr.type="int"/><graph edgedefault="directed"><data key="view">'+xmlEsc(mode)+'</data>'+nodes.map(a=>'<node id="'+id(a)+'"><data key="name">'+xmlEsc(a)+'</data></node>').join('')+linkset.map(([a,b,v,t])=>'<edge source="'+id(a)+'" target="'+id(b)+'">'+(v?'<data key="inr">'+v+'</data><data key="time">'+t+'</data>':'')+'</edge>').join('')+'</graph></graphml>','application/xml')
}
function metricsPage(){
 const models=Object.entries(metrics.models),m=metrics.models['Graph + behaviour'],nd=metrics.models['Graph + behaviour (no device)'],b=metrics.models['Behaviour']
 const seriesList=[['Behaviour',b,'series-base'],['Graph + behaviour (no device)',nd,'series-nodev'],['Graph + behaviour',m,'series-graph']].filter(([,v])=>v)
 return title('Model validation','Synthetic benchmark only · Train days 1–24 · Validate 25–42 · Test 43–60 · Ring-disjoint cohorts',btn('Download metrics',"download('metrics.json',JSON.stringify(metrics),'application/json')"))+
 multiseedPanel()+
 proofView()+
 '<div class="grid half gap"><div class="panel pad"><h2>Precision-recall curves · seed 41</h2><div class="row gap" style="font-size:12.5px"><span class=sea>● Graph + behaviour (full)</span><span class=amber>● No device</span><span class=muted>● Behaviour</span></div><svg class=plot viewBox="0 0 560 230" role="img" aria-label="Precision-recall curves comparing full, no-device, and behaviour models">'+[0,.25,.5,.75,1].map(x=>'<path class="gridline" d="M44 '+(200-180*x)+'H540"/><text x=2 y="'+(204-180*x)+'">'+pct(x).replace('.0','')+'</text><text x="'+(44+485*x)+'" y=224 text-anchor="middle">'+pct(x).replace('.0','')+'</text>').join('')+seriesList.map(([k,v,cls])=>'<polyline class="'+cls+'" points="'+v.curve.map(([r,p])=>(44+485*r)+','+(200-180*p)).join(' ')+'" fill="none" stroke-width="2.6" stroke-linejoin="round"/>').join('')+'</svg></div><div class="panel pad"><h2>Recall by planted scenario · seed 41</h2>'+Object.entries(metrics.scenarios).map(([k,[x,y]])=>'<div class="line between"><b>'+esc(k.toUpperCase())+'</b><span class="nowrap">'+x+' of '+y+' · '+pct(x/y)+' <span class=track><i style="background:var(--accent);width:'+(x/y*100)+'%"></i></span></span></div>').join('')+'<small class=gap>Merge accounts include feeder senders that do not themselves forward onward; consolidation hubs are detected via cumulative-inflow pass-through.</small></div></div>'+
 evaluation()+coveragePanel()+stressPanel()+ibmPanel()
}
function controls(){
 return title('Legitimate lookalikes','Archetype regression checks (not blind tests — payroll and family informed feature fixes)')+
 '<div class="grid half gap">'+Object.entries(db.controls||{}).map(([k,id])=>{
  const a=A[id],lowDrivers=a.why.filter(([,v])=>v<0).slice(0,3)
  return '<section class="panel pad"><div class=between><h2 style="text-transform:capitalize">'+esc(k)+' · '+esc(id)+'</h2>'+tag(a.alert?'False alert':'Below cutoff',a.alert?'hot':'')+'</div><p>'+({merchant:'Unrelated customers make recurring payments.',family:'Household members share access to a device.',landlord:'The same tenants make repeated payments.',payroll:'A business distributes salaries to employees.'})[k]+'</p>'+kv('Observed signal',esc(a.tags.map(t=>t==='Rapid'?'Rapid trail':t).join(' / ')||'Routine activity'))+kv('Account score',a.score.toFixed(2)+' / 100')+kv('Review threshold',db.threshold.toFixed(2))+(lowDrivers.length?'<div class=drivers><h3>Why below cutoff (log odds)</h3>'+lowDrivers.map(([f,v])=>'<div class=kv><span>'+esc(names[f]||f)+'</span><b class=sea>'+v.toFixed(2)+'</b></div>').join('')+'</div>':'')+'<p class=gap>'+btn('Check evidence →',"inspect('"+esc(id)+"')")+'</p></section>'
 }).join('')+'</div>'
}
function funding(){
 current=trail(cur)
 const topList=all.slice(0,80)
 if(!topList.some(a=>a.id===cur.id))topList.unshift(cur)
 const picker='<select aria-label="Select account" onchange="cur=A[this.value];go(\'Funding\')">'+topList.map(a=>'<option value="'+esc(a.id)+'" '+(a.id===cur.id?'selected':'')+'>'+esc(a.id)+' · '+a.score.toFixed(2)+'</option>').join('')+'</select>'
 return title('Source of funds · '+esc(cur.id),'Exact integer-paise min–max funding bounds vs heuristic FIFO lots.',picker+btn('Open case',"go('Case')"))+
 '<section class="panel pad gap"><h2>Challenge the evidence</h2><p>'+esc(story(cur))+'</p><div class=row>'+(webMode?btn('Evidence lab','openLab()','primary'):'')+btn('How much could be the same money?','checkFunds()')+'</div><div class="scroll gap">'+ledger(current)+'</div></section>'
}
function dataPage(){
 if(db.custom)return title('Imported ledger','Synthetic records only',btn('Download CSV','csv()'))+stats([['Accounts',num(all.length),'Active import'],['Transfers',num(E.length),'INR'],['Processing',db.elapsed+' ms','Full pipeline (parse→score)'],['Window',db.window+' min','Fan threshold '+db.fan]])+'<p>Minutes '+E[0][3]+'–'+E.at(-1)[3]+'. Same-minute transfers traced by row order. Up to six hops and 160 extensions per start. Validation needs matching account labels.</p>'
 return title('Data workspace','Synthetic records only')+stats([['Benchmark accounts',num(metrics.accounts),'Synthetic generator'],['Benchmark transfers',num(metrics.total),'60 days · seed '+metrics.seed],['Active ledger',num(E.length),'Held-out transfers'],['Account graph',num(all.length),'Scored accounts']])+
 '<div class="grid half gap"><section class="panel pad"><h2>Investigation dataset</h2><p>Each transfer records sender, recipient, amount in INR, minute, device and beneficiary. Repeated edges and same-minute transfers retain their own order. Upload any matching synthetic CSV via Import ledger.</p><p>'+btn('Open queue →',"go('Queue')",'primary')+' '+btn('Export active CSV',"csv()")+'</p></section><section class="panel pad"><h2>Scope and limitations</h2><p>Monotonic XGBoost uses account behaviour, linked groups, hub-damped one-hop exposure, and optional device features. Scores are screening priorities, never proof.</p>'+speedPanel()+'</section></div>'
}
function csv(){download('ledger.csv','source,target,amount,minute,device,beneficiary\n'+E.map(e=>e.map(csvCell).join(',')).join('\n'),'text/csv')}
// Queue first, Data last; Source of funds lives inside Case view.
let views={Queue:queue,Cases:cases,Case:caseview,...(db.custom?{}:{Controls:controls}),...(db.change?{Changes:comparison}:{}),Validation:db.custom?validateUpload:metricsPage,Data:dataPage}
function go(p){
 if(p==='Funding'){inspect(cur.id);setTimeout(()=>$('fundsSection')?.scrollIntoView({behavior:'smooth'}),40);return}
 clearTimeout(searchTimer);clearInterval(timer);timer=null;page=p
 $('source').textContent=db.custom?'Imported · synthetic':'Synthetic / local'
 $('nav').innerHTML=Object.keys(views).filter(k=>k!=='Case').map(k=>{const active=k===(p==='Case'?(views[backPage]?backPage:'Queue'):p);return '<button class="'+(active?'on':'')+'" '+(active?'aria-current="page"':'')+' onclick="go(\''+k+'\')">'+(({Controls:'Legitimate lookalikes'})[k]||k)+'</button>'}).join('')
 $('main').innerHTML=(db.truncated?'<p class=notice>Search limit reached. Some paths may be missing.</p>':'')+(db.change?'<div class="notice">What-if scenario · '+esc(db.change.tx)+' excluded · Use Restore original to undo</div>':'')+views[p]()+'<footer><span><strong>Tracewise</strong> · Review support only. Verify source records before escalation.</span><span><kbd>/</kbd> search · <kbd>j</kbd>/<kbd>k</kbd> move · <kbd>Enter</kbd> open · <kbd>Esc</kbd> back</span></footer>'
 if(p==='Validation')db.custom?scoreLabels():evaluateCut()
 if(p==='Queue')refreshRows()
 if(p==='Case')paint()
 window.scrollTo({top:0,behavior:'instant'})
}
function tour(i){
 const stages=[['Queue','Review ranked accounts (7–8 visible above the fold).'],['Case','Trace the return payment.','A2333'],['Case','Check device and beneficiary overlap.','A2333','Links'],['Case','Inspect linked-group crossovers.','A2333','Community'],['Case','Follow the split and merge.','A2342'],['Case','Check Source of funds opening-balance bounds inside the case.','A2333','Trail',true],['Controls','Inspect regression archetype checks.'],['Validation','Compare 10-seed averages (~85% P, ~70% R), no-device gap & limits.'],['Data','Review schema and measured full-pipeline timings.']]
 idx=i;if(!stages[i]){$('coach').innerHTML='';return}
 const [p,d,a,m,scrollFunds]=stages[i];if(a&&A[a]){cur=A[a];mode=m||'Trail'}
 $('coach').innerHTML='<div class=between><b>'+(i+1)+' / 9 · '+esc(d)+'</b><div class=row>'+btn('Exit','tour(-1)')+btn(i===8?'Finish':'Next →','tour('+(i+1)+')')+'</div></div>';go(p)
 if(scrollFunds)setTimeout(()=>$('fundsSection')?.scrollIntoView({behavior:'smooth'}),60)
}
document.addEventListener('click',e=>{const n=e.target.closest('[data-id]');if(n)inspect(n.dataset.id)})
document.addEventListener('keydown',e=>{
 if((e.key==='Enter'||e.key===' ')&&e.target.dataset?.id){e.preventDefault();inspect(e.target.dataset.id);return}
 const tagN=e.target.tagName;const typing=tagN==='INPUT'||tagN==='TEXTAREA'||tagN==='SELECT'||e.target.isContentEditable
 if(e.key==='Escape'&&page==='Case'&&!$('modal').open&&!$('importBox')?.open){go(views[backPage]?backPage:'Queue');return}
 if(typing||$('modal').open||$('importBox')?.open)return
 if(e.key==='/'&&page==='Queue'){e.preventDefault();$('qSearch')?.focus();return}
 if(page==='Queue'&&(e.key==='j'||e.key==='k')){
  const rows=[...document.querySelectorAll('#rows tbody tr[data-id]')]
  if(!rows.length)return
  e.preventDefault()
  kbIdx=e.key==='j'?Math.min(rows.length-1,kbIdx+1):Math.max(0,kbIdx-1)
  rows.forEach((r,i)=>r.classList.toggle('kb-focus',i===kbIdx))
  rows[kbIdx].scrollIntoView({block:'nearest'})
 }else if(page==='Queue'&&e.key==='Enter'&&kbIdx>=0){
  const rows=document.querySelectorAll('#rows tbody tr[data-id]')
  if(rows[kbIdx])inspect(rows[kbIdx].dataset.id)
 }
})
mount()
if(db.custom)$('guide')?.remove()
go(db.change?'Changes':'Queue')
