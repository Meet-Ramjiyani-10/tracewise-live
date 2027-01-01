function useTheme(dark){
 document.documentElement.dataset.theme=dark?'dark':'light'
 try{localStorage.setItem('tracewise-mode',dark?'dark':'light')}catch{}
 const button=$('theme')
 button.setAttribute('aria-pressed',String(dark))
 button.title=dark?'Switch to light mode':'Switch to dark mode'
 button.innerHTML='<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round">'+(dark?'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4L19 5"/>':'<path d="M20.5 14A9 9 0 0 1 10 3.5a9 9 0 1 0 10.5 10.5Z"/>')+'</svg>'+(dark?'Light':'Dark')
}
function mount(){
 document.querySelector('header').insertAdjacentHTML('beforeend','<button id="theme" aria-label="Toggle dark mode" onclick="useTheme(this.getAttribute(&quot;aria-pressed&quot;)!==&quot;true&quot;)"></button>')
 let dark=false
 try{dark=localStorage.getItem('tracewise-mode')==='dark'}catch{}
 useTheme(dark)
 if(!webMode)return
 document.body.classList.add('website')
 document.querySelector('header').insertAdjacentHTML('afterend','<div class="workspace"><div class="row"><i class="dot" aria-hidden="true"></i><b id="dataset">Synthetic benchmark</b><span id="datasetInfo"></span></div><div class="row" id="tools"></div></div><dialog id="importBox" aria-labelledby="importTitle"></dialog>')
 const tools=$('tools')
 document.querySelector('header').append(tools)
 $('main').before(document.querySelector('.workspace'))
 updateTools()
 checkHealth()
}
let activeImport=null
function updateTools(){
 $('dataset').textContent=activeImport?.name||'Synthetic benchmark'
 $('datasetInfo').textContent=num(E.length)+' transfers  /  '+num(all.length)+' accounts'+(db.stats?' / '+num(db.stats.devices)+' devices':'')+(db.custom?'  /  '+db.elapsed+' ms':'')+(db.device_mode==='no_device'?' / no-device mode':'')
 $('tools').innerHTML=btn('Saved cases','savedList()')+(db.custom?btn('Restore sample','location.reload()')+btn('Evaluate labels','evaluateFile()')+(db.change?btn('Restore original','loadDesk(activeImport,null)'):E.length>1?btn('Challenge evidence','excludeFile()'):''):btn('Try a case','practice()'))+btn('Import ledger','openImport()','primary')
}
function popup(titleText,body){
 const box=$('importBox')
 box.innerHTML='<div class=between><h2 id="importTitle">'+esc(titleText)+'</h2>'+btn('Close',"$('importBox').close()")+'</div>'+body+'<p role=status id=feedback></p>'
 if(!box.open)box.showModal()
}
async function post(path,data){
 const res=await fetch('/api/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)})
 const result=await safeJson(res)
 if(!res.ok)throw Error(typeof result.detail==='string'?result.detail:'Check file size, column mapping and settings.')
 return result
}
function openImport(){
 popup('Import a synthetic ledger','<p>CSV · Up to 8 MB and 60,000 transfers. Elapsed whole minutes, positive INR amounts. Export current notes before switching. <b>No login required.</b></p><input class=wide type=file accept=".csv" onchange="previewLedger(this.files[0])"><p><a href="/sample/challenge.csv">Download example CSV</a> · <a href="/sample/stress.csv">Download stress test CSV</a></p><div id="preview"></div>')
}
async function readText(file){
 if(!file||file.size>8388608)throw Error('Select a CSV up to 8 MB.')
 return await file.text()
}
async function previewLedger(file){
 const preview=$('preview'),feedback=$('feedback')
 preview.innerHTML='';feedback.textContent='Checking file…'
 try{
  const csv=await readText(file),r=await post('inspect',{csv})
  const select=(key,val)=>'<label>'+esc(key)+(key==='tx'?' (optional)':'')+'<select data-col="'+esc(key)+'"><option value="">Choose column</option>'+r.columns.map((c,i)=>'<option value="'+i+'" '+(c===val?'selected':'')+'>'+esc(c)+'</option>').join('')+'</select></label>'
  preview.innerHTML='<h3>'+num(r.rows)+' transfers · preview</h3><div class=scroll>'+table(r.columns.map(esc),r.sample.map(row=>tr(row.map(esc))))+'</div><section class=mapping>'+Object.entries(r.mapping).map(([k,v])=>select(k,v)).join('')+'<label>Window (min)<input id=win type=number min=10 max=90 value=45></label><label>Fan threshold<input id=fan type=number min=3 max=10 value=3></label><label><input id=useDev type=checkbox checked> Use device signals</label></section><button id=submitFile class=primary>Run investigation</button>'
  feedback.textContent=''
  $('submitFile').onclick=()=>{
   const mapping={}
   for(const el of preview.querySelectorAll('select'))if(el.value!=='')mapping[el.dataset.col]=r.columns[+el.value]
   if(Object.keys(mapping).length<6){feedback.textContent='Map all required columns.';return}
   loadDesk({name:file.name,csv,mapping,window:+$('win').value,fan:+$('fan').value,use_device:$('useDev').checked})
  }
 }catch(e){feedback.textContent=e.message}
}
async function practice(){
 popup('Practice case','<p>Loading synthetic transfers…</p>')
 try{
  const res=await fetch('/sample/challenge.csv')
  if(!res.ok)throw Error('Example unavailable.')
  await loadDesk({name:'Practice ledger',csv:await res.text()})
 }catch(e){$('feedback').textContent=e.message}
}
function excludeFile(){
 const choices=db.tx.map((id,i)=>'<option '+(id==='T2'?'selected':'')+' value="'+esc(id)+'">'+esc(id)+' · '+esc(E[i][0])+' → '+esc(E[i][1])+' · '+esc(usd(E[i][2]))+'</option>').join('')
 popup('Challenge evidence','<p>Temporarily omit one payment and rescore the entire ledger. Export notes first.</p><select class=wide id=omit>'+choices+'</select><p>'+btn('Exclude and rescore',"loadDesk(activeImport,$('omit').value)",'primary')+'</p>')
}
function evaluateFile(){
 popup('Evaluate account labels','<p>Separate CSV with account and label columns. Use 1 for planted risk and 0 for legitimate. Export notes before reloading.</p>'+(activeImport.name==='Practice ledger'?'<p><a href="/sample/practice-labels.csv">Download practice labels</a></p>':'')+'<input type=file id=truth accept=".csv"><p><button id=measure class=primary>Evaluate labels</button></p>')
 $('measure').onclick=async()=>{
  try{await loadDesk({...activeImport,labels:await readText($('truth').files[0])},db.change?.tx,'Validation')}
  catch(e){$('feedback').textContent=e.message}
 }
}
async function loadDesk(input,exclude=null,target=null){
 const dialog=$('importBox')
 if(!dialog.open)popup('Investigation','')
 const feedback=$('feedback')
 feedback.textContent='Scoring accounts and tracing payments…'
 const submit=dialog.querySelector('button.primary')
 if(submit)submit.disabled=true
 try{
  const {name,...payload}=input
  const result=await post('investigate',{...payload,exclude})
  if(!dialog.open||!feedback.isConnected)return
  activeImport=input
  db=result;A=db.accounts;E=db.events;all=Object.values(A).sort((a,b)=>b.score-a.score);alerts=all.filter(a=>a.alert)
  fifoCache.clear();unspent=residuals(E).remaining
  cur=all[0];mode='Trail';laneMode=true;step=0;idx=-1;notes={};show=40;current=[];linkset=[]
  cutoff=null;trialCut=null;sortDesk='risk';filter=['','All accounts','','',0]
  views={Data:dataPage,Queue:queue,Cases:cases,Case:caseview,Funding:funding,...(db.change?{Changes:comparison}:{}),Validation:validateUpload}
  const g=$('guide');if(g)g.hidden=true;$('coach').innerHTML=''
  updateTools();dialog.close();go(target||(exclude?'Changes':'Queue'))
 }catch(e){feedback.textContent=e.message}
 finally{if(submit)submit.disabled=false}
}
