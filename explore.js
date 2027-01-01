let trialCut = null
function validateUpload(){
 const top=title('Account validation','Active ledger only · Labels are matched after scoring')
 if(!db.truth)return top+'<section class="panel pad gap"><h2>Bring your own evaluation labels</h2><p>Choose Evaluate labels in the workspace. Upload one row per account with columns <b>account,label</b>. Use 1 for a planted positive and 0 for a legitimate account.</p><p>No benchmark scores are substituted for missing labels.</p></section>'
 return top+'<section class="panel pad gap"><div class=between><h2>Explore the review threshold</h2>'+btn('Reset cutoff',"trialCut=null;go('Validation')")+'</div><label class="flex gap">Score <input aria-label="Evaluation cutoff" class=range type=range min=0 max=100 step=.01 value="'+(trialCut??db.threshold)+'" oninput="trialCut=+this.value;scoreLabels()"><strong id=cut></strong></label><small>Exploratory only. Queue decisions stay at the saved model cutoff.</small></section><div id=lab></div>'
}
function scoreLabels(){
 if(!db.truth)return
 const y=db.truth.values,matched=all.filter(a=>Object.hasOwn(y,a.id)).sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id))
 const groups={TP:[],FP:[],FN:[],TN:[]}
 for(const a of matched){
  const positive=trialCut===null?a.alert:a.score>=trialCut
  groups[positive?(y[a.id]?'TP':'FP'):(y[a.id]?'FN':'TN')].push(a)
 }
 const [tp,fp,fn,tn]=Object.values(groups).map(g=>g.length)
 const ratio=(a,b)=>b?(100*a/b).toFixed(2)+'%':'N/A'
 const n=Math.min(50,matched.length),hits=matched.slice(0,n).reduce((s,a)=>s+y[a.id],0)
 const report={cutoff:trialCut??db.threshold,excluded:db.change?.tx??null,matched:matched.length,
  unlabelled:all.length-matched.length,unmatchedLabels:db.truth.unmatched+Object.keys(y).length-matched.length,
  tp,fp,fn,tn,precision:ratio(tp,tp+fp),recall:ratio(tp,tp+fn),FPR:ratio(fp,fp+tn),F1:ratio(2*tp,2*tp+fp+fn),
  budget:n,precisionAtBudget:ratio(hits,n),recallAtBudget:ratio(hits,tp+fn)}
 $('cut').textContent=report.cutoff.toFixed(2)
 window.lastReport=report
 $('lab').innerHTML=metricStory(tp,fp,fn)+stats([['Precision',report.precision,tp+' true alerts'],['Recall',report.recall,fn+' missed'],['False-positive rate',report.FPR,fp+' false alerts'],['F1',report.F1,matched.length+' matched']])+
 '<div class="panel pad gap"><div class=between><h2>Confusion matrix</h2>'+btn('Export metrics',"download('evaluation.json',JSON.stringify(window.lastReport,null,2),'application/json')")+'</div>'+
 table(['Decision','Label 1','Label 0'],[tr(['Review',tp,fp]),tr(['Below cutoff',fn,tn])])+
 '<p>'+report.unlabelled+' unlabelled accounts · '+report.unmatchedLabels+' unmatched labels · Top '+n+' labelled accounts: precision '+report.precisionAtBudget+', recall '+report.recallAtBudget+'</p><small>N/A means an empty denominator. Select an account below to inspect the model evidence.</small></div>'+
 Object.entries(groups).map(([k,list])=>'<details class="panel pad gap" '+(k.startsWith('F')?'open':'')+'><summary>'+({TP:'True alerts',FP:'False alerts',TN:'Correctly unflagged',FN:'Misses'})[k]+' · '+list.length+'</summary>'+list.slice(0,20).map(a=>btn(esc(a.id)+' · '+a.score.toFixed(2),"inspect('"+esc(a.id)+"')")).join(' ')+(list.length>20?' First 20 shown':'')+'</details>').join('')
}
function comparison(){
 const {event:[a,b,v,t],tx,rows,alerts:before}=db.change
 return title('Evidence challenge','Excluded '+esc(tx)+' · '+esc(a)+' → '+esc(b)+' · '+esc(usd(v))+' · '+esc(fmt(t)),btn('Explore revised queue',"go('Queue')",'primary'))+
 stats([['Transfers',E.length+1+' → '+E.length,'One excluded'],['Review queue',before+' → '+alerts.length,'Same cutoff'],['Affected accounts',rows.length,'Signal, score or presence'],['Recalculation',db.elapsed+' ms','Full graph pipeline']])+
 '<div class="trailPair gap">'+[false,true].map(revised=>{
    const edges=db.change.trail.filter(e=>!revised||e[0]!==tx)
    return '<section><h3>'+(revised?'After exclusion':'Original evidence')+'</h3>'+
    (edges.map(([id,x,y,value,time])=>'<div class="transfer '+(id===tx?'removed':'')+'"><span>'+esc(id)+' · '+time+'m</span><b>'+esc(x)+' → '+esc(y)+'</b><strong>'+esc(usd(value))+'</strong></div>').join('')||'No remaining payments in this excerpt')+'</section>'
 }).join('')+'</div><small>Original trail excerpt · up to 12 transfers · elapsed minutes. Scores below use the entire revised graph.</small>'+
 '<section class="panel gap pad"><h2>What changed?</h2><p>Open any remaining account to inspect the revised trail. Select Restore original to undo this test.</p><div class=scroll>'+
 table(['Account','Original signals','Revised signals','Score / 100','Review'],rows.map(r=>{
  const next=A[r.id],st=x=>x?'Review':'Below'
  return tr([esc(r.id),esc(r.signals.map(s=>s==='Rapid'?'Rapid trail':s).join(' · ')||'None'),next?badges(next):'Absent',r.before.toFixed(2)+' → '+(next?next.score.toFixed(2):'—'),st(r.alert)+' → '+(next?st(next.alert):'—')],next?.id)
 }))+'</div></section>'
}
function focusStrip(){
 const patterns=[['Circular flow','Circular flow'],['Split and merge','Split and merge'],['Rapid','Rapid trail'],['Fan-in','Fan-in'],['Fan-out','Fan-out']]
 return '<div class="patterns gap">'+patterns.map(([raw,lbl],i)=>{
  const count=all.filter(a=>a.tags.includes(raw)).length
  const path=['M6 15A10 10 0 1 1 13 25L6 20M6 26V20H12','M2 15L15 4 28 15 15 26Z','M4 8L12 15 4 22M15 8L23 15 15 22','M3 4L18 15 3 26M3 15H28','M27 4L12 15 27 26M2 15H27'][i]
  return '<button class="'+(filter[2]===raw?'picked':'')+'" onclick="pickPattern('+i+')"><svg width="20" height="20" viewBox="0 0 30 30" aria-hidden="true"><path d="'+path+'" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'+lbl+' <b>'+count+'</b></button>'
 }).join('')+'</div><small>Pattern counts include all accounts (trail-level participation). Select a pattern to filter the queue.</small>'
}
function pickPattern(i){
 const p=['Circular flow','Split and merge','Rapid','Fan-in','Fan-out'][i]
 filter=['','All accounts',filter[2]===p?'':p,'',0];show=40;go('Queue')
}
