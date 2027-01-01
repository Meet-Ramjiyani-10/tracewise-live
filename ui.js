let $=id=>document.getElementById(id),A=db.accounts,E=db.events,all=Object.values(A).sort((a,b)=>b.score-a.score),alerts=all.filter(a=>a.alert),usd=x=>'₹'+x.toLocaleString('en-IN',{minimumFractionDigits:Number.isInteger(x)?0:2,maximumFractionDigits:2}),pct=x=>(100*x).toFixed(1)+'%',num=x=>x.toLocaleString('en-IN'),fmt=t=>'Day '+(1+Math.floor(t/1440))+' · '+String(Math.floor(t/60)%24).padStart(2,0)+':'+String(t%60).padStart(2,0),round=x=>Number(x.toFixed(2)),esc=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
let unspent=residuals(E).remaining
let page='Queue',cur=db.custom?all[0]:A.A2333,step=0,mode='Trail',timer,idx=-1,notes={},bounds=4000,show=40,filter=['',db.custom?'All accounts':'Review','','',0],current=[],linkset=[],last=''
const tags=a=>a.tags.join(' / ')||'Activity change',tag=(s,c='')=>'<span class="tag '+c+'">'+s+'</span>',btn=(t,fn,c='')=>'<button class="'+c+'" onclick="'+fn+'">'+t+'</button>',kv=(k,v)=>'<div class=kv><span>'+k+'</span><strong>'+v+'</strong></div>',stats=items=>'<div class="panel stats gap">'+items.map(([a,b,c])=>'<div><div class=over>'+a+'</div><div class=big>'+b+'</div><small>'+c+'</small></div>').join('')+'</div>',title=(t,d,act='')=>'<div class=between><div><h1>'+t+'</h1><div class=muted>'+d+'</div></div><div class=row>'+act+'</div></div>',table=(hs,rows)=>'<table><thead><tr>'+hs.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table>',tr=(cells,id)=>'<tr '+(id?'tabindex=0 data-id="'+id+'"':'')+'>'+cells.map(x=>'<td>'+x+'</td>').join('')+'</tr>',opts=(list,val)=>list.map(x=>'<option '+(x==val?'selected':'')+'>'+x+'</option>').join('')
function download(name,body,type='text/plain'){const el=document.createElement('a');el.href=URL.createObjectURL(new Blob([body],{type}));el.download=name;el.click();setTimeout(()=>URL.revokeObjectURL(el.href),2000)}
function reason(a){
 let f=a.f
 if(a.split)return a.split.n+' routes converge at '+a.split.dest
 if(f.cycle)return f.cycle+' transfers form a loop in '+(E[a.path.at(-1)][3]-E[a.path[0]][3])+' min'
 if(f.fanOut>=(db.fan??3))return 'Paid '+f.fanOut+' recipients within the search window'
 if(f.fanIn>=(db.fan??3))return 'Received from '+f.fanIn+' senders within the window'
 if(f.hops>=3)return 'Linked to a '+f.hops+'-step payment chain'
 if(a.tags.includes('Rapid'))return 'Similar amount sent within ten minutes'
 return 'Latest transfer '+round(f.deviation)+'× prior median'
}
function reasonShort(a){
 let f=a.f
 if(a.split)return 'Split→merge · '+a.split.n+' routes'
 if(f.cycle)return 'Loop · '+f.cycle+' steps · '+(E[a.path.at(-1)][3]-E[a.path[0]][3])+'m'
 if(f.fanOut>=(db.fan??3))return 'Fan-out · '+f.fanOut+' payees'
 if(f.fanIn>=(db.fan??3))return 'Fan-in · '+f.fanIn+' senders'
 if(f.hops>=3)return 'Chain · '+f.hops+' steps'
 if(a.tags.includes('Rapid'))return 'Rapid pass-through · ≤10m'
 return 'Size spike · '+round(f.deviation)+'× median'
}
function flowStrip(stepNum){
 const steps=[[1,'Pick account in Queue'],[2,'Trace trail & check funds'],[3,'Decide & export PDF']]
 return '<div class="flowStrip" aria-label="Investigation workflow">'+steps.map(([n,t],i)=>(i?'<span aria-hidden="true">›</span>':'')+'<span class="flowStep'+(n===stepNum?' active':'')+'"><b>'+n+'</b>'+t+'</span>').join('')+'</div>'
}
function riskTier(a){
 return a.score>=70?'high':a.alert?'mid':'low'
}
function riskStrip(){
 const high=all.filter(a=>a.score>=70).length
 const mid=all.filter(a=>a.alert&&a.score<70).length
 const low=all.length-high-mid
 const w=n=>((n/Math.max(1,all.length))*100).toFixed(2)+'%'
 const cut=Math.floor(db.threshold)
 return '<div class="panel riskDist gap" aria-label="Risk distribution"><div class="riskBar" role="img" aria-label="'+high+' high risk, '+mid+' moderate review, '+low+' below cutoff"><span class="rb-high" style="width:'+w(high)+'"></span><span class="rb-mid" style="width:'+w(mid)+'"></span><span class="rb-low" style="width:'+w(low)+'"></span></div><div class="riskLegend"><div class="row"><button class="'+(filter[1]==='High (≥70)'?'active':'')+'" onclick="filter=[\'\',\'High (≥70)\',\'\',\'\',0];show=40;go(\'Queue\')"><i style="background:var(--alert)"></i>High (≥70) · <b>'+high+'</b></button><button class="'+(filter[1]==='Moderate'?'active':'')+'" onclick="filter=[\'\',\'Moderate\',\'\',\'\',0];show=40;go(\'Queue\')"><i style="background:#d49622"></i>Moderate ('+cut+'–69) · <b>'+mid+'</b></button><button class="'+(filter[1]==='Below cutoff'?'active':'')+'" onclick="filter=[\'\',\'Below cutoff\',\'\',\'\',0];show=40;go(\'Queue\')"><i style="background:var(--edge-strong)"></i>Below cutoff · <b>'+low+'</b></button></div><span>Click any group to filter</span></div></div>'
}
function queue(){
 return title('Review queue','Account-level screening · '+(db.custom?'Imported ledger':'Held-out period · Days 43–60'),btn('Clear filters','reset()')+btn('Open first match →','openTop()','primary'))+
 flowStrip(1)+
 stats([['Accounts',num(all.length),num(E.length)+' transfers'],['Above threshold',alerts.length,'Cutoff '+db.threshold.toFixed(2)+' / 100'],['Communities',db.communities.length,'Louvain clusters'],['Shared devices',new Set(all.filter(a=>a.peers.length).flatMap(a=>a.devices)).size,'Context only']])+
 riskStrip()+
 focusStrip()+'<section class="panel gap"><div class="row filter"><input placeholder="Search account ID" aria-label="Search account ID" value="'+esc(filter[0])+'" oninput="filter[0]=this.value;debouncedRefresh()">'+[['Status',['Review','High (≥70)','Moderate','All accounts','Below cutoff']],['Pattern',['Any pattern','Circular flow','Split and merge','Chain','Rapid','Fan-in','Fan-out']],['Community group',['All groups',...db.communities.map((_,i)=>'C'+i)]]].map(([label,ar],i)=>'<select aria-label="Filter by '+label+'" onchange="filter['+(i+1)+']=this.value;refreshRows()">'+opts(ar,filter[i+1])+'</select>').join('')+'<label>Min score <input type=number min=0 max=100 value="'+filter[4]+'" oninput="filter[4]=+this.value;refreshRows()"></label>'+deskSort()+'<span class=muted id=counter aria-live=polite></span></div><div class=scroll id=rows></div></section>'
}
function reset(){sortDesk="risk";filter=['',db.custom?'All accounts':'Review','','',0];show=40;go('Queue')}
let matches,searchTimer
function debouncedRefresh(){clearTimeout(searchTimer);searchTimer=setTimeout(refreshRows,120)}
function statusCell(a){
 const tier=riskTier(a),txt=notes[a.id]?.status||(tier==='high'?'High':tier==='mid'?'Review':'Below cutoff')
 return '<span class="statusLabel is-'+tier+'"><i class="statusDot" aria-hidden="true"></i>'+esc(txt)+'</span>'
}
function sigText(a){
 return '<span class="sigText">'+esc(a.tags.length?a.tags.join(' · '):'Behaviour')+'</span>'
}
function refreshRows(){
 matches=all.filter(a=>a.id.toLowerCase().includes(filter[0].toLowerCase())&&(filter[1]=='All accounts'||(filter[1]=='Review'?a.alert:filter[1]=='High (≥70)'?a.score>=70:filter[1]=='Moderate'?(a.alert&&a.score<70):!a.alert))&&(!filter[2]||filter[2]=='Any pattern'||a.tags.includes(filter[2]))&&(!filter[3]||filter[3]=='All groups'||filter[3]=='C'+a.group)&&a.score>=filter[4])
 if(sortDesk!=='risk') matches.sort((a,b)=>deskOrder(b)[sortDesk]-deskOrder(a)[sortDesk]||b.score-a.score)
 $('counter').textContent=matches.length+' results'
 $('rows').innerHTML=table(['Account','Risk / 100','Signal','Key clue','Incoming','FIFO left','Status',''],matches.slice(0,show).map(a=>{const tier=riskTier(a),txtCls=tier==='high'?'red':tier==='mid'?'amber':'sea',barCls='bar-'+tier;return tr([a.id,'<b class="'+txtCls+'">'+a.score.toFixed(1)+'</b><span class=track><i class="'+barCls+'" style="width:'+a.score+'%"></i></span>',sigText(a),'<span class=reasonChip>'+reasonShort(a)+'</span>',usd(deskOrder(a).in),usd(deskOrder(a).held),statusCell(a),'<span class=rowGo aria-hidden="true">→</span>'],a.id)}))+(matches.length>show?btn('Show more','show+=40;refreshRows()'):'')
 animateListRows()
}
function openTop(){if(matches.length)inspect(matches[0].id)}
function inspect(id){laneMode=true;cur=A[id];mode='Trail';go('Case')}
function trail(a){
 if(a.path.length)return a.path;let ids=a.path.length?a.path:a.ids.slice(-5)
 if(a.tags.includes('Fan-out')&&!a.tags.includes('Circular flow')){
 let outgoing=a.ids.filter(i=>E[i][0]==a.id)
 let burst=outgoing.map(i=>outgoing.filter(k=>E[k][3]>=E[i][3]&&E[k][3]<=E[i][3]+10)).sort((x,y)=>y.length-x.length)[0]
 if(burst?.length>=3)ids=burst
 }
 let seed=ids.map(i=>E[i]),start=seed[0][3],end=seed.at(-1)[3]
 let group=new Set(seed.flatMap(e=>e.slice(0,2)))
 let extra=E.map((e,i)=>i).filter(i=>{let e=E[i];return e[3]>=start-12&&e[3]<=end+12&&(group.has(e[0])||group.has(e[1]))})
 return [...new Set([...ids,...extra.slice(0,12)])].sort((x,y)=>x-y).slice(0,22)
}
function graph(){if(mode==='Trail'&&laneMode)return laneChart();if(mode=='Influence')return influence(cur);
 let ids=current,shown=ids.slice(0,step),nodes=[...new Set(ids.flatMap(i=>E[i].slice(0,2)))],extra=[]
 if(mode=='Links'){
  let p=cur.devices[0],friends=p?all.filter(a=>a.devices.includes(p)).map(a=>a.id).slice(0,7):[]
  if(p)for(let a of friends)extra.push([a,'Device '+p])
  let payees=new Set(cur.ids.filter(i=>E[i][0]==cur.id).map(i=>E[i][5]))
  let h=[...payees].map(h=>[h,[...new Set(E.filter(e=>e[5]==h).map(e=>e[0]))]]).sort((a,b)=>b[1].filter(x=>friends.includes(x)).length-a[1].filter(x=>friends.includes(x)).length)[0]
  if(h)for(let a of [cur.id,...h[1].filter(x=>x!=cur.id)].slice(0,6))extra.push([a,'Payee '+h[0]])
  nodes=[...new Set([cur.id,...extra.flat()])];shown=[]
 }
 if(mode=='Community'){
  let group=all.filter(a=>a.group===cur.group).sort((a,b)=>Number(b.ids.some(i=>E[i].slice(0,2).includes(cur.id)))-Number(a.ids.some(i=>E[i].slice(0,2).includes(cur.id))))
  nodes=[...new Set([cur.id,...cur.cross.slice(-3).flatMap(i=>E[i].slice(0,2)),...group.map(a=>a.id)])].slice(0,16)
  shown=E.map((_,i)=>i).filter(i=>nodes.includes(E[i][0])&&nodes.includes(E[i][1])).slice(-60)
 }
 let pos=Object.create(null),n=nodes.length,w=900,H=370
 nodes.forEach((a,i)=>{let k=i*2*Math.PI/n-Math.PI/2;pos[a]=[450+340*Math.cos(k),186+129*Math.sin(k)]})
 if(n==4&&mode=='Trail')nodes.forEach((a,i)=>pos[a]=[[210,75],[690,75],[690,290],[210,290]][i])
 if(mode=='Links'){
  let ac=nodes.filter(a=>A[a]);ac.forEach((a,i)=>pos[a]=[450+(i-(ac.length-1)/2)*Math.min(150,760/ac.length),182])
  nodes.filter(a=>!A[a]).forEach(a=>pos[a]=[450,a.startsWith('Device')?42:325])
 }
 if(n==6&&mode=='Trail'&&ids.length==7&&E[ids[1]][0]==nodes[1]&&E[ids[3]][0]==nodes[1])nodes.forEach((a,i)=>pos[a]=[[69,185],[277,185],[552,48],[552,185],[552,322],[823,185]][i])
 let svg='<svg viewBox="0 0 900 370"><defs><marker id="arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto" markerUnits="userSpaceOnUse"><path d="M0 0L10 5L0 10Z" fill="#79dfcc"/></marker></defs>'
 linkset=[...shown.map(i=>E[i]),...extra]
 for(let [a,b,v,t] of linkset){
  let [x,y]=pos[a],[u,z]=pos[b],l=Math.hypot(u-x,z-y),dx=(u-x)/l,dy=(z-y)/l
  svg+='<line x1="'+(x+dx*30)+'" y1="'+(y+dy*30)+'" x2="'+(u-dx*35)+'" y2="'+(z-dy*35)+'" stroke="'+(v&&A[a].group!==A[b].group?'#ffbc59':'#72d7c6')+'"  stroke-opacity="'+(mode=='Community'?.55:.86)+'" '+(v?'marker-end="url(#arr)"':'stroke-dasharray="5 4"')+' stroke-width="'+(v?Math.min(5,1.4+v/7000):2)+'"><title>'+a+' → '+b+(v?' '+usd(v)+' '+fmt(t):'')+'</title></line>'
  if(v&&n<=7&&mode=='Trail')svg+='<text x="'+((x+u)/2+(!dx?56:0))+'" y="'+((y+z)/2-9)+'" text-anchor="middle" fill="white" font-size="16" stroke="#102a3d" stroke-width="5" paint-order="stroke">'+usd(v)+'</text>'
 }
 for(let a of nodes){
  let [x,y]=pos[a],f=A[a],color=f?f.alert?'#ff927d':'#63dfc2':'#f3cb78'
  svg+='<g transform="translate('+x+' '+y+')" '+(f?'tabindex="0" data-id="'+a+'"':'')+'><title>'+a+(f?' · risk '+f.score.toFixed(1):'')+'</title>'+(f?'<circle r="30" fill="#13374d" stroke="'+color+'" stroke-width="2.4"/>'+(a==cur.id?'<circle r="36" fill="none" stroke="white" stroke-width="1.5"/>':''):'<rect x="-80" y="-18" width="160" height="36" rx="6" fill="#403b2b"/>')+'<text text-anchor="middle" y="5" fill="'+color+'" font-size="15" font-weight="650">'+a+'</text></g>'
 }
 return '<div class=graph><div class=legend><span><i style="background:#ff927d"></i>Review</span><span><i style="background:#63dfc2"></i>Below cutoff</span><span>'+(mode=='Links'?'Dashed lines show associations, not payments':mode=='Community'?nodes.filter(x=>A[x].group==cur.group).length+' / '+db.communities[cur.group][0]+' members · amber crosses groups · ≤60 links':'Amber crosses groups · width follows amount')+'</span></div>'+svg+'</svg></div>'
}
function replay(){if(timer){clearInterval(timer);timer=null;paint();return}step=0;timer=setInterval(()=>{step++;if(step>=current.length){clearInterval(timer);timer=null}paint()},1050);paint()}
function refreshStep(){
 clearInterval(timer);timer=null
 $('plot').innerHTML=graph()
 $('moment').textContent=step?fmt(E[current[step-1]][3]):'Start'
 $('positions').innerHTML=step===current.length?balanceView():''
}
function paint(){
 $('plot').innerHTML=graph()
 $('positions').innerHTML=mode==='Trail'&&step===current.length?balanceView():''
 const lane=document.querySelector('.laneBox')
 if(lane&&timer)lane.scrollLeft=Math.max(0,step*140-lane.clientWidth+160)
 $('rail').innerHTML=mode=='Trail'?'<div class="flex k">'+btn(timer?'Pause':'Restart','replay()')+'<input class=range type=range min=0 max="'+current.length+'" value="'+step+'" oninput="step=+this.value;refreshStep()"><b id=moment>'+(step?fmt(E[current[step-1]][3]):'Start')+'</b></div>':''
}
function side(a){
 let f=a.f
 return '<div class="panel pad"><div class=between><h2>Evidence review</h2>'+tag(a.alert?'Review':'Below cutoff',a.alert?'hot':'')+'</div><div class="big '+(a.alert?'red':'sea')+'">'+a.score.toFixed(1)+' <small style="display:inline">/ 100 · threshold '+db.threshold.toFixed(2)+'</small></div><div class=reason><p>'+reason(a)+'. '+(a.peers.length?a.peers.length+' other accounts used a linked device.':'No shared device observed.')+'</p></div>'+
 kv('Incoming / outgoing',a.incoming+' / '+a.outgoing)+kv('Latest transfer',usd(a.latest))+kv('Earlier median',usd(a.median))+kv('Credit to debit · min',f.dwell===99999?'Unavailable':f.dwell+' min')+kv('Peak 10 min activity',f.velocity+' transfers')+kv('Neighbour signal',round(f.propagation)+' / 12')+
 '<div class="line gap"><h3>'+(a.alert?'Before escalation':'Why below cutoff?')+'</h3><p>'+(a.alert?'Check for refunds and known business relationships. Shared access alone is inconclusive.':'The combined signal stayed below the review threshold. '+(f.cycle?'A loop still merits context.':'No 3–6 step cycle was found within the window.'))+'</p>'+btn('Inspect model reasons','explain()','wide')+'</div></div>'
}
const names={volume:'Total activity',peak:'Largest transfer',age:'Observed span in minutes',velocity:'Peak 10 min activity',passThrough:'Fast onward ratio',dwell:'Shortest delay in minutes',deviation:'Latest vs prior median',partners:'Distinct counterparties',newPayees:'Unique payee ratio',devicePeers:'Peers with transfer context',sharedPayees:'Shared payees',density:'Density · share of possible account pairs linked',internal:'Internal activity share',deviceShare:'Device sharing rate',fanIn:'Incoming parties',fanOut:'Outgoing parties',cycle:'Longest short loop',hops:'Path length',propagation:'Neighbour signal'}
function modal(body){$('modal').innerHTML='<div class=between><h2 id="modalTitle">'+cur.id+' · Case file</h2>'+btn('Close',"$('modal').close()")+'</div>'+body;$('modal').showModal()}
function explain(){modal('<p>TreeSHAP contributions to model log odds. Positive values raise the score. Associations cannot establish intent.</p>'+table(['Feature','Value','Effect'],cur.why.map(([k,v])=>tr([names[k],round(cur.f[k]),(v>0?'+':'')+v])))+'<p>'+reason(cur)+'. Check the underlying records before acting.</p>')}
function setMode(m){mode=m;go('Case')}
function hopStrip(ids){
 const list=ids.slice(0,5)
 if(!list.length)return ''
 const nodes=list.map((i,j)=>{const [a,b,v]=E[i];return (j===0?'<span class="hopNode'+(a===cur.id?' focus':'')+'">'+esc(a)+'</span>':'')+'<span class="hopArrow" aria-hidden="true">─ '+usd(v)+' →</span><span class="hopNode'+(b===cur.id?' focus':'')+'">'+esc(b)+'</span>'}).join('')
 const span=E[ids.at(-1)][3]-E[ids[0]][3]
 return '<div class="hopStrip" aria-label="Money flow preview">'+nodes+(ids.length>5?'<span class="hopArrow">+'+(ids.length-5)+' more</span>':'')+tag(span+' min','info')+'</div>'
}
function caseview(){
 current=trail(cur);step=current.length;focusTx=current[0]
 let s=db.communities[cur.group]
 return title(cur.id+' · '+(cur.f.cycle?'Circular flow':cur.tags[0]||'Account review'),reasonShort(cur),btn('← Cases',"go('Cases')")+btn('GraphML','graphml()')+btn('Review & export','review()','primary'))+
 flowStrip(2)+
 hopStrip(current)+
 '<details class="compactSummary"><summary>Full summary & limits</summary><p>'+story(cur)+'</p></details>'+
 '<div class="grid gap caseGrid"><div style="min-width:0"><div class=panel><div class="between k"><div class=row>'+['Trail','Links','Community','Influence'].map(m=>btn(({Trail:'Money Trail',Links:'Linked entities',Community:'Community',Influence:'Influence'})[m],"setMode('"+m+"')",mode==m?'primary':'')).join('')+'</div>'+(mode=='Trail'?'<div class=row>'+btn(laneMode?'Network':'Lanes',"laneMode=!laneMode;this.textContent=laneMode?'Network':'Lanes';paint()")+btn('▶ Replay','replay()','primary')+'</div>':'')+'</div><div id=plot></div><div id=rail></div></div>'+
 '<div class="between gap">'+btn('How much could be the same money?','checkFunds()','primary')+'<div class=row>'+badges(cur)+'</div></div><div id="positions"></div><div class="panel gap"><div class="between k"><h2>Transfer evidence</h2>'+btn('All activity','historyView()')+'</div><div class=scroll>'+ledger(current)+'</div></div></div>'+
 '<aside class="panel pad"><div class=between><h2>'+cur.role+'</h2>'+tag(cur.alert?'Review':'Below cutoff',cur.alert?'hot':'')+'</div><div class="scoreMeter"><div class="between"><b class="'+(cur.alert?'red':'sea')+'" style="font-size:20px">'+cur.score.toFixed(1)+' <small style="display:inline">/ 100</small></b><small>Cutoff '+db.threshold.toFixed(2)+'</small></div><div class="scoreTrack" role="img" aria-label="Score '+cur.score.toFixed(1)+' against cutoff '+db.threshold.toFixed(2)+'"><div class="scoreFill'+(cur.alert?' hotFill':'')+'" style="width:'+Math.min(100,cur.score)+'%"></div><div class="cutMark" style="left:'+Math.min(100,db.threshold)+'%" title="Cutoff '+db.threshold.toFixed(2)+'"></div></div></div>'+deskEvidence()+
 '<div class="row gap">'+['Escalate','Need information','Dismiss'].map((t,i)=>btn(t,'decisionFor('+i+')',i?'':'primary')).join(' ')+'</div><details class=gap><summary>Account activity and model</summary>'+side(cur)+'</details>'+
 '<div class="line gap"><h3>Group C'+cur.group+' · '+s[0]+' accounts</h3><div class="row" style="margin-top:6px">'+tag('Density '+pct(s[1]),'info')+tag(cur.cross.length+' cross-group','info')+'</div><details class="compactSummary"><summary>About Louvain groups</summary><p>Groups accounts by payment links. Membership alone does not establish coordination.</p></details></div></aside></div>'
}
function decisionFor(i){review();$('decision').value=['Escalate','Request records','Close'][i];$('remarks').focus()}
function states(status){return ['Investigate','Request records','Escalate','Close'].map(v=>'<option value="'+v+'" '+(v===status?'selected':'')+'>'+({'Request records':'Need information',Close:'Dismiss'}[v]||v)+'</option>').join('')}
function ledger(ids){return table(['ID','Minute','From','To','Amount','Device','Beneficiary'],ids.map(i=>{let [a,b,v,t,d,h]=E[i];return tr([db.tx[i],fmt(t),a,b,usd(v),d,h])}))}
function historyView(){modal('<div class=scroll>'+ledger(cur.ids)+'</div>')}
function review(){let old=notes[cur.id]||{};modal('<p>'+summary()+'</p><select class=wide id=decision>'+states(old.status)+'</select><p>Analyst notes</p><textarea rows=4 id=remarks>'+esc(old.note||'')+'</textarea><p>'+btn('Save for session','save(false)')+' '+btn('Export case JSON','save(true)','primary')+'</p>'+saveButton())}
function summary(){return story(cur)+' '+cur.id+' scored '+cur.score.toFixed(1)+' against a cutoff of '+db.threshold.toFixed(2)+'. '+reason(cur)+'. '+cur.peers.length+' linked device peers. Review original records. A score is not proof of wrongdoing.'}
function save(out){
 if(['Close','Escalate'].includes($('decision').value)&&!$('remarks').value.trim()){
  $('remarks').setCustomValidity('Enter a review reason first.');$('remarks').reportValidity();$('remarks').oninput=()=>$('remarks').setCustomValidity('');return
 }
 notes[cur.id]={status:$('decision').value,note:$('remarks').value};if(out)download(cur.id+'.json',JSON.stringify({summary:summary(),evidence:explainSides(cur),fifo:{assumption:'Oldest observed credits first, stable file order, unobserved coverage of shortfalls. Estimate only.',seed:db.tx[focusTx],unforwarded:unspent[focusTx],positions:holding(focusTx)},account:cur,decision:notes[cur.id],excluded:db.change?.tx??null,source:db.custom?'Upload':'Synthetic',threshold:db.threshold,role:cur.role,signals:cur.tags,transferIDs:current.map(i=>db.tx[i]),transfers:current.map(i=>E[i])},null,2),'application/json');$('modal').close()}
function graphml(){
 let nodes=[...new Set(linkset.flatMap(e=>e.slice(0,2)))],id=a=>'n'+nodes.indexOf(a)
 download(cur.id+'.graphml','<?xml version="1.0" encoding="UTF-8"?><graphml xmlns="http://graphml.graphdrawing.org/xmlns"><key id="name" for="node" attr.name="name" attr.type="string"/><key id="inr" for="edge" attr.name="INR" attr.type="double"/><key id="time" for="edge" attr.name="minute" attr.type="int"/><graph edgedefault="directed">'+nodes.map(a=>'<node id="'+id(a)+'"><data key="name">'+a+'</data></node>').join('')+linkset.map(([a,b,v,t])=>'<edge source="'+id(a)+'" target="'+id(b)+'">'+(v?'<data key="inr">'+v+'</data><data key="time">'+t+'</data>':'')+'</edge>').join('')+'</graph></graphml>','application/xml')
}
const infoTip=text=>'<span class="infoWrap"><button type="button" class="infoBtn" aria-label="Show explanation" onclick="event.stopPropagation();this.parentElement.classList.toggle(\'open\')">i</button><span class="infoPop" role="tooltip">'+text+'</span></span>'
const metaLine=items=>'<div class="metaLine">'+items.map((t,i)=>(i?'<span class="metaSep" aria-hidden="true">·</span>':'')+'<span>'+t+'</span>').join('')+'</div>'
document.addEventListener('click',e=>{document.querySelectorAll('.infoWrap.open').forEach(w=>{if(!w.contains(e.target))w.classList.remove('open')})})
function metricsPage(){
 let models=Object.entries(metrics.models),m=models[1][1],b=models[0][1]
 return '<div class=between><div><h1>Model validation</h1>'+metaLine(['Synthetic only','Train D1–24','Val D25–42','Test D43–60','Separate cohorts'])+'</div><div class=row>'+btn('Download metrics',"download('metrics.json',JSON.stringify(metrics),'application/json')")+'</div></div>'+
 evaluation()+ibmPanel()+proofView()+stats([['Precision',pct(m.precision),m.tp+' correct alerts'],['Recall',pct(m.recall),m.fn+' planted accounts missed'],['False-alert rate',pct(m.far),m.fp+' of '+(m.tn+m.fp)+' legitimate accounts'],['PR area',m.auc.toFixed(3),'Trapezoidal integration']])+
 '<div class="panel pad gap"><h2>False alerts comparison (lower is better)</h2><div class="fpBars">'+Object.entries(proofResults).filter(([k])=>!k.includes('+ graph')).map(([k,v])=>'<div class="fpRow"><span><b>'+k+'</b></span><div class="fpTrack"><div class="fpFill'+(k.startsWith('Graph')?' best':k==='Rules'?' worst':'')+'" style="width:'+Math.min(100,(v.fp/90)*100).toFixed(1)+'%"></div></div><span class="mono" style="text-align:right">'+v.fp+' FP</span></div>').join('')+'</div></div>'+
 '<div class="panel gap">'+table(['Account model','Threshold','Precision','Recall','F1','False alerts','PR area'],models.map(([k,v])=>tr([k,(100*v.threshold).toFixed(2),pct(v.precision),pct(v.recall),pct(v.f1),v.fp+' / '+(v.fp+v.tn),v.auc.toFixed(3)])))+
 '<div class="k reason">Compared with behaviour alone, adding graph features changed false alerts from <b>'+b.fp+' to '+m.fp+'</b> and missed accounts from <b>'+b.fn+' to '+m.fn+'</b>. Each threshold maximizes validation F1.</div></div>'+
 '<div class="grid half gap"><div class="panel pad"><h2>Precision by recall</h2><div class="row" style="font-size:12.5px"><span class=sea>● Graph + behaviour</span><span class=muted>● Behaviour</span></div><svg class=plot viewBox="0 0 560 230" role="img" aria-label="Precision-recall curve comparing Graph + behaviour with Behaviour baseline">'+[0,.25,.5,.75,1].map(x=>'<path class="gridline" d="M44 '+(200-180*x)+'H540"/><text x=2 y="'+(204-180*x)+'">'+pct(x).replace('.0','')+'</text><text x="'+(44+485*x)+'" y=224 text-anchor="middle">'+pct(x).replace('.0','')+'</text>').join('')+models.map(([k,v],i)=>'<polyline class="'+(i?'series-graph':'series-base')+'" points="'+v.curve.map(([r,p])=>(44+485*r)+','+(200-180*p)).join(' ')+'" fill="none" stroke-width="2.8" stroke-linejoin="round"/>').join('')+'</svg></div><div class="panel pad"><h2>Recall by planted scenario</h2>'+Object.entries(metrics.scenarios).map(([k,[x,y]])=>'<div class="line between"><b>'+k.toUpperCase()+'</b><span>'+x+' of '+y+' accounts · '+pct(x/y)+' <span class=track><i style="background:var(--accent);width:'+x/y*100+'%"></i></span></span></div>').join('')+'</div></div>'
}
function controls(){
 return title('Legitimate lookalikes','Four benign controls — all scored against the same cutoff line')+
 '<div class="grid half gap">'+Object.entries(db.controls||{}).map(([k,id])=>{let a=A[id];return '<section class="panel pad spotlight"><div class=between><h2 style="text-transform:capitalize">'+k+' · '+id+'</h2>'+tag(a.alert?'False alert':'Below cutoff',a.alert?'hot':'')+'</div><p>'+({merchant:'Unrelated customers paying one shop.',family:'Household members sharing a device.',landlord:'Repeat rent payments from tenants.',payroll:'Regular salaries paid to staff.'})[k]+'</p><div class="scoreMeter"><div class="between"><b class="'+(a.alert?'red':'sea')+'">'+a.score.toFixed(2)+' <small style="display:inline">/ 100</small></b><small>Cutoff '+db.threshold.toFixed(2)+'</small></div><div class="scoreTrack" role="img" aria-label="'+a.score.toFixed(2)+' against cutoff '+db.threshold.toFixed(2)+'"><div class="scoreFill'+(a.alert?' hotFill':'')+'" style="width:'+Math.max(2,Math.min(100,a.score))+'%"></div><div class="cutMark" style="left:'+Math.min(100,db.threshold)+'%"></div></div></div><div class="between"><span class="muted">'+tags(a)+'</span>'+btn('Check evidence →',"inspect('"+id+"')")+'</div></section>'}).join('')+'</div>'
}
let fundState={account:null,bal:0,unknown:false,scope:'trail'}
function fundEdges(){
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
function explorerMarkup(){
 const {rows,edges}=fundEdges()
 if(!edges)return ''
 const target=edges.at(-1),seed=edges[0],maxBal=Math.round(target.amount*100)/100
 if(fundState.account!==cur.id){
  fundState={account:cur.id,bal:Math.round(maxBal*0.435/100)*100||Math.round(maxBal/2),unknown:false,scope:'trail'}
 }
 const sliderMax=maxBal,bal=Math.min(sliderMax,Math.max(0,fundState.bal))
 const label='Own cash at '+target.from+' before '+seed.id
 return '<section class="panel gap" style="overflow:visible"><div class="between k" style="border-bottom:1px solid var(--edge)"><div class="flex" style="gap:8px"><h2>Attribution explorer'+infoTip('Drag the slider to test how much cash '+target.from+' already held before '+seed.id+'. Runs the real flow solver (ledger.js) in integer paise. Assumes complete INR records and no overdrafts.')+'</h2></div><div class="modeSwitch" role="group" aria-label="Ledger scope"><button type="button" class="'+(fundState.scope==='trail'?'active':'')+'" onclick="setFundScope(\'trail\')">Selected trail</button><button type="button" class="'+(fundState.scope==='full'?'active':'')+'" onclick="setFundScope(\'full\')">Full ledger</button></div></div>'+
 '<div class="fundExplorer" style="margin:0;border:0;border-radius:0">'+
 '<div class="fundControls"><span class="over">'+esc(label)+'</span><div class="fundVal" id="fundVal">'+(fundState.unknown?'Unknown':usd(bal))+'</div>'+
 '<input type="range" id="fundSlider" class="fundSlider" aria-label="'+esc(label)+'" min="0" max="'+sliderMax+'" step="1" value="'+bal+'" '+(fundState.unknown?'disabled':'')+' oninput="onFundSlide(+this.value)">'+
 '<div class="fundScale"><span>₹0</span><span>'+usd(sliderMax)+'</span></div>'+
 '<div class="fundPresets" role="group" aria-label="Quick balance presets">'+
 '<button type="button" id="fp0" onclick="setFundPreset(0)">₹0</button>'+
 '<button type="button" id="fpMid" onclick="setFundPreset('+Math.round(sliderMax/2)+')">'+usd(Math.round(sliderMax/2))+'</button>'+
 '<button type="button" id="fpFull" onclick="setFundPreset('+sliderMax+')">'+usd(sliderMax)+'</button>'+
 '<button type="button" id="fpUnk" class="warnBtn" onclick="toggleFundUnknown()">Unknown</button>'+
 '</div></div>'+
 '<div class="fundResult"><div class="fundHead"><span class="over">'+esc(target.id)+' · '+esc(target.from)+' → '+esc(target.to)+' ('+usd(maxBal)+')</span><span class="metaLine" style="margin:0" id="fundScopeNote"></span></div>'+
 '<div class="fundRangeText" id="fundRange">—</div>'+
 '<div class="attrBar" id="attrBar" role="img" aria-label="Possible funding range"></div>'+
 '<div class="attrLegend"><div class="row" style="gap:14px"><span class="attrKey"><i class="attrSwatch sw-must"></i>From '+esc(seed.id)+'</span><span class="attrKey"><i class="attrSwatch sw-maybe"></i>Could be either</span><span class="attrKey"><i class="attrSwatch sw-not"></i>Earlier funds</span></div><span class="statusLabel" id="fundVerdict"></span></div></div>'+
 '</div></section>'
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
  rangeEl.textContent='Withheld — balance missing'
  rangeEl.className='fundRangeText is-unknown'
  bar.innerHTML='<div class="attrSeg attrUnknown">Request opening balance statement for '+esc(target.from)+'</div>'
  bar.setAttribute('aria-label','Attribution withheld due to missing opening balance')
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
 noteEl.textContent=fundState.scope==='trail'?'Other accounts at pre-trail min':'Includes earlier ledger credits'
 if(res.status!=='ok'){
  rangeEl.textContent='Unknown'
  rangeEl.className='fundRangeText is-unknown'
  bar.innerHTML='<div class="attrSeg attrUnknown">'+esc(res.reason)+'</div>'
  verdictEl.className='statusLabel is-mid'
  verdictEl.innerHTML='<i class="statusDot" aria-hidden="true"></i>Solver halted · verify records'
  return
 }
 const mustPct=Math.max(0,Math.min(100,(res.min/total)*100))
 const maybePct=Math.max(0,Math.min(100-mustPct,((res.max-res.min)/total)*100))
 const notPct=Math.max(0,100-mustPct-maybePct)
 const exact=res.min===res.max
 rangeEl.textContent=exact?usd(res.min)+' from '+seed.id:usd(res.min)+' – '+usd(res.max)+' possible'
 rangeEl.className='fundRangeText'+(exact&&res.min>0?' is-exact':'')
 bar.innerHTML='<div class="attrSeg attrMust" style="width:'+mustPct.toFixed(2)+'%">'+(mustPct>=20?usd(res.min):'')+'</div><div class="attrSeg attrMaybe" style="width:'+maybePct.toFixed(2)+'%">'+(maybePct>=24?'± '+usd(res.max-res.min):'')+'</div><div class="attrSeg attrNot" style="width:'+notPct.toFixed(2)+'%"></div>'
 bar.setAttribute('aria-label',rangeEl.textContent+' out of '+usd(total))
 if(exact&&res.min>0){
  verdictEl.className='statusLabel is-low'
  verdictEl.innerHTML='<i class="statusDot" aria-hidden="true"></i>Exact match (no-overdraft rule)'
 }else if(res.min===0){
  verdictEl.className='statusLabel is-mid'
  verdictEl.innerHTML='<i class="statusDot" aria-hidden="true"></i>Could be 100% earlier funds'
 }else{
  verdictEl.className='statusLabel is-mid'
  verdictEl.innerHTML='<i class="statusDot" aria-hidden="true"></i>Partial range · confirm statement'
 }
}
function onFundSlide(v){fundState.unknown=false;fundState.bal=v;updateFundExplorer()}
function setFundPreset(v){fundState.unknown=false;fundState.bal=v;updateFundExplorer()}
function toggleFundUnknown(){fundState.unknown=!fundState.unknown;updateFundExplorer()}
function setFundScope(s){fundState.scope=s;go('Funding')}
function funding(){
 current=trail(cur)
 return title('Source of funds · '+cur.id,'Evidence gate for attribution — never guesses when balances are missing.',btn('Open case',"go('Case')"))+
 flowStrip(2)+
 hopStrip(current)+
 explorerMarkup()+
 '<section class="panel pad gap"><div class="between"><div><h2>Challenge the evidence</h2><small>'+reasonShort(cur)+'</small></div>'+btn('How much could be the same money?','checkFunds()','primary')+'</div><details class="compactSummary"><summary>Full summary & limits</summary><p>'+story(cur)+'</p></details><div class="scroll gap">'+ledger(current)+'</div></section>'
}
function dataPage(){if(db.custom)return title('Imported ledger','Synthetic records only',btn('Download CSV','csv()'))+stats([['Accounts',all.length,'Active import'],['Transfers',E.length,'INR'],['Processing',db.elapsed+' ms','Ingestion through scoring'],['Window',db.window+' min','Fan threshold '+db.fan]])+'<div class="pipeStrip"><div class="pipeNode"><b>1. CSV Ledger</b><small>Minutes '+E[0][3]+'–'+E.at(-1)[3]+'</small></div><div class="pipeNode"><b>2. Validate</b><small>Positive INR · unique IDs</small></div><div class="pipeNode"><b>3. Graph Search</b><small>≤6 hops · 160 ext/start</small></div><div class="pipeNode"><b>4. Score & Review</b><small>Separate label evaluation</small></div></div>';return title('Data workspace','Synthetic records only')+stats([['Benchmark accounts',metrics.accounts,'Synthetic generator'],['Benchmark transfers',num(metrics.total),'60 days · seed '+metrics.seed],['Active ledger',num(E.length),db.custom?'Imported data':'Held-out transfers'],['Account graph',num(all.length),'Scored accounts']])+'<div class="pipeStrip"><div class="pipeNode"><b>1. CSV Ledger</b><small>Sender, payee, INR, minute</small></div><div class="pipeNode"><b>2. Validate</b><small>DuckDB checks & totals</small></div><div class="pipeNode"><b>3. Network Graph</b><small>Louvain · ≤6 hops</small></div><div class="pipeNode"><b>4. Score & Queue</b><small>Human reviews every alert</small></div></div><div class="grid half gap"><section class="panel pad"><h2>Actions</h2><div class="row gap">'+btn('Open queue →',"go('Queue')",'primary')+btn('Export active CSV',"csv()")+'</div><small style="margin-top:10px">'+(webMode?'Use Import ledger in the top bar to load a synthetic CSV.':'This offline preview holds the scored snapshot.')+'</small></section><section class="panel pad">'+speedPanel()+'<details class="compactSummary"><summary>Scope and limitations</summary><p>Uses account behaviour, Louvain groups, and one-hop exposure. Search is bounded to 6 hops. Live scoring accepts up to 60,000 transfers. Scores prioritize review and never prove wrongdoing.</p></details></section></div>'}
function csv(){download('ledger.csv','source,target,amount,minute,device,beneficiary\n'+E.map(e=>e.join(',')).join('\n'),'text/csv')}
let views={Data:dataPage,Queue:queue,Cases:cases,Case:caseview,Funding:funding,...(db.custom?{}:{Controls:controls}),...(db.change?{Changes:comparison}:{}),Validation:db.custom?validateUpload:metricsPage}
function go(p){
 clearInterval(timer);timer=null;page=p
 $('source').textContent=db.custom?'Imported · synthetic':'Synthetic  /  local'
 const navKeys=Object.keys(views).filter(k=>k!=='Case')
 const primaryOrder=['Queue','Cases','Funding','Controls','Changes'].filter(k=>navKeys.includes(k))
 const supportOrder=['Data','Validation'].filter(k=>navKeys.includes(k))
 const renderTab=k=>{const active=k===(p==='Case'?'Cases':p);return '<button class="'+(active?'on':'')+'" '+(active?'aria-current="page"':'')+' onclick="go(\''+k+'\')">'+(({Funding:'Source of funds',Controls:'Legitimate lookalikes'})[k]||k)+'</button>'}
 $('nav').innerHTML=primaryOrder.map(renderTab).join('')+(supportOrder.length?'<span class="navSep" aria-hidden="true"></span>':'')+supportOrder.map(renderTab).join('')
 $('main').innerHTML=(db.truncated?'<p class=notice>Search limit reached. Some paths may be missing.</p>':'')+(db.change?'<div class="notice">What-if scenario · '+db.change.tx+' excluded · Use Restore original to undo</div>':'')+views[p]()+'<footer><span><strong>Tracewise</strong> · Review support only. Verify source records before escalation.</span><span>Export notes before changing datasets.</span></footer>'
 if(p=='Validation')db.custom?scoreLabels():evaluateCut();if(p=='Queue')refreshRows();if(p=='Case')paint();if(p=='Funding')updateFundExplorer();runMotion();window.scrollTo({top:0,behavior:'instant'})
}
const reducedMotion=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
function animateListRows(){
 if(reducedMotion())return
 document.querySelectorAll('#rows tbody tr[data-id]').forEach((row,i)=>{
  if(i>=8)return
  row.style.setProperty('--i',String(i))
  row.classList.add('tw-row')
 })
}
function runMotion(){
 if(reducedMotion())return
 const first=document.querySelector('#main > .between, #main > .stats')
 if(first){first.classList.remove('tw-enter');void first.offsetWidth;first.classList.add('tw-enter')}
 document.querySelectorAll('#main .stats .big').forEach(el=>{
  const raw=el.textContent.trim(),m=raw.match(/^([₹]?)([\d,]+(?:\.\d+)?)(%| ms)?$/)
  if(!m)return
  const [,pre,numStr,suf='']=m,target=parseFloat(numStr.replaceAll(',',''))
  if(!Number.isFinite(target)||target===0)return
  const dec=(numStr.split('.')[1]||'').length,dur=360,t0=performance.now()
  const tick=now=>{
   const k=Math.min(1,(now-t0)/dur),e=1-Math.pow(1-k,3),val=target*e
   el.textContent=pre+val.toLocaleString('en-IN',{minimumFractionDigits:dec,maximumFractionDigits:dec})+suf
   if(k<1)requestAnimationFrame(tick);else el.textContent=raw
  }
  requestAnimationFrame(tick)
 })
}
document.addEventListener('pointermove',e=>{
 if(reducedMotion()||!window.matchMedia?.('(pointer: fine)').matches)return
 const card=e.target.closest('.patterns button, .spotlight')
 if(card){
  const r=card.getBoundingClientRect()
  card.style.setProperty('--mx',(e.clientX-r.left)+'px')
  card.style.setProperty('--my',(e.clientY-r.top)+'px')
 }
 const mag=e.target.closest('button.primary')
 if(mag&&!mag.disabled){
  const r=mag.getBoundingClientRect()
  const dx=Math.max(-2,Math.min(2,((e.clientX-(r.left+r.width/2))/(r.width/2))*2))
  const dy=Math.max(-2,Math.min(2,((e.clientY-(r.top+r.height/2))/(r.height/2))*2))
  mag.style.transform='translate('+dx.toFixed(1)+'px,'+dy.toFixed(1)+'px)'
 }
})
document.addEventListener('pointerout',e=>{
 const mag=e.target.closest('button.primary')
 if(mag&&!mag.contains(e.relatedTarget))mag.style.transform=''
})
function tour(i){
 let stages=[['Data','Start with the synthetic ledger.'],['Queue','Review ranked accounts.'],['Case','Trace the return payment.','A2333'],['Case','Check device and beneficiary overlap.','A2333','Links'],['Case','Inspect cross-community links.','A2333','Community'],['Case','Follow the split and merge.','A2342'],['Funding','Check the selected case against actual ledger entries.'],['Controls','Inspect legitimate lookalikes.'],['Validation','Compare errors on unseen accounts.']]
 idx=i;if(!stages[i]){$('coach').innerHTML='';return}
 let [p,d,a,m]=stages[i];if(a){cur=A[a];mode=m||'Trail'}
 $('coach').innerHTML='<div class=between><b>'+(i+1)+' / 9 · '+d+'</b><div class=row>'+btn('Exit','tour(-1)')+btn(i==8?'Finish':'Next →','tour('+(i+1)+')')+'</div></div>';go(p)
}
document.addEventListener('click',e=>{let n=e.target.closest('[data-id]');if(n)inspect(n.dataset.id)})
document.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.dataset?.id){e.preventDefault();inspect(e.target.dataset.id)}})
mount()
if(db.custom)$('guide').remove()
go(db.change?'Changes':'Queue')




