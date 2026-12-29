async function requestCase(path='',body){
 const key=localStorage.getItem('tw-case-key')||crypto.randomUUID()
 localStorage.setItem('tw-case-key',key)
 const response=await fetch('/api/cases'+path,{method:body?'POST':'GET',cache:'no-store',
  headers:{'X-Workspace':key,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined})
 if(!response.ok){
  const data=await response.json()
  throw Error(typeof data.detail==='string'?data.detail:'Check reviewer alias, note and case details.')
 }
 return path.endsWith('/report')?response.blob():response.json()
}
function saveButton(){
 return webMode?'<label>Reviewer alias <input maxlength=45 id=analyst placeholder="Use a team alias"></label><p>'+btn('Save case & history','recordCase(this)','primary')+'</p><small>Only synthetic evidence and notes. Saved records are scoped to this browser. Clearing site storage removes access.</small><p id=saveMessage role=status></p>':''
}
async function recordCase(button){
 const msg=$('saveMessage')
 button.disabled=true
 try{
  const status=$('decision').value,note=$('remarks').value,analyst=$('analyst').value.trim()
  if(!analyst)throw Error('Add a reviewer alias.')
  const evidence=explainSides(cur)
  const trail=current.slice(0,30).map(i=>db.tx[i]+'  /  '+fmt(E[i][3])+'  /  '+E[i][0]+' → '+E[i][1]+'  /  '+usd(E[i][2]))
  let item=await requestCase('',{account:cur.id,summary:summary(),context:(db.custom?'Synthetic import':'Synthetic benchmark')+(db.change?' / excluded '+db.change.tx:'')+' / '+E.length+' transfers / showing '+trail.length+' of '+current.length+' selected',
    threshold:db.threshold,score:cur.score,status,note,analyst,trail,checks:[...evidence.support,...evidence.against,'FIFO unforwarded from '+db.tx[focusTx]+': '+usd(unspent[focusTx])]})
  notes[cur.id]={status,note}
  $('modal').close()
  await savedDetail(item.id)
 }catch(e){msg.textContent=e.message}finally{button.disabled=false}
}
async function savedList(){
 popup('Saved cases','<p>Latest 100 synthetic cases saved with this browser key. Reloading keeps them. Clearing site storage loses the key.</p><div id="savedList"></div>')
 try{
  const entries=await requestCase()
  $('savedList').innerHTML=entries.length?entries.map(({id,rev,at,record:r})=>'<button class="wide kv gap" onclick="savedDetail(\''+id+'\')"><b>'+esc(r.account)+' · '+esc(r.status)+'</b><span>'+esc(r.analyst)+' · v'+rev+' · '+new Date(at).toLocaleDateString()+'</span></button>').join(''):'No saved cases yet. Open a review and choose Save case & history.'
 }catch(e){$('feedback').textContent=e.message}
}
async function savedDetail(id){
 popup('Case history',btn('All saved cases','savedList()')+'<section id=archive></section>')
 try{
  const entries=await requestCase('/'+id),latest=entries[0],r=latest.record
  $('archive').innerHTML='<div class="between gap"><h2>'+esc(r.account)+' · '+esc(r.status)+'</h2>'+btn('Download PDF','casePdf(\''+id+'\')','primary')+'</div><small>'+esc(r.context)+'</small><p>'+esc(r.summary)+'</p><details><summary>Saved evidence</summary>'+[...r.checks,...r.trail].map(t=>'<p>'+esc(t)+'</p>').join('')+'</details><section class="panel pad gap"><div class=row><select id=revisionState>'+states(r.status)+'</select><input id=reviewer maxlength=45 placeholder="Reviewer alias"></div><textarea class=gap rows=3 id=revisionNote placeholder="Reason for this decision" maxlength=1200></textarea>'+btn('Add revision','reviseCase(\''+id+'\','+latest.rev+')','primary')+'</section><h3 class=gap>Audit history · reviewer aliases are self-reported</h3>'+entries.map(e=>'<div class="line gap"><b>v'+e.rev+' · '+esc(e.record.status)+' · '+esc(e.record.analyst)+'</b><small>'+new Date(e.at).toLocaleString()+'</small><p>'+esc(e.record.note||'No note')+'</p></div>').join('')
 }catch(e){$('feedback').textContent=e.message}
}
async function reviseCase(id,revision){
 try{
  const note=$('revisionNote').value.trim(),analyst=$('reviewer').value.trim()
  if(!note||!analyst)throw Error('Enter both an alias and a reason.')
  await requestCase('/'+id,{revision,status:$('revisionState').value,analyst,note})
  await savedDetail(id)
 }catch(e){$('feedback').textContent=e.message}
}
async function casePdf(id){
 try{const file=await requestCase('/'+id+'/report');download('Tracewise-'+id.slice(0,8)+'.pdf',file,'application/pdf')}
 catch(e){$('feedback').textContent=e.message}
}
function ibmPanel(){
 const m=externalTest
 return '<details open class="panel pad gap"><summary><b>External check · IBM HI-Small</b> — '+m.tp+' of '+(m.tp+m.fn)+' proxy-positive senders detected</summary><p>DuckDB scanned '+num(m.full_rows)+' records. We evaluated '+num(m.eligible)+' same-currency rupee transfers between distinct accounts, split by day. Any flagged sending day counts as a review. An account sending a labelled payment is only a proxy for risk.</p>'+table(['Senders','TP','FP','FN','TN','Recall','Precision','False-alert rate'],[tr([num(m.senders),m.tp,m.fp,m.fn,m.tn,pct(m.recall),pct(m.precision),pct(m.false_positive_rate)])])+''+diagnosisPanel()+'<p>Device sharing unavailable. Daily partitions break cross-day trails. Search bounds reached on '+m.daily.filter(d=>d.truncated).length+' days. These results show poor transfer to this dataset. Do not rely on the model to clear accounts.</p></details>'
}
