function badges(a){return a.tags.map(t=>tag(t,'info')).join(' ')||tag('Behaviour','info')}
function story(a){
 const p=trail(a),s=a.split,span=E[p.at(-1)][3]-E[p[0]][3]
 let line=s&&!a.f.cycle?s.origin+(s.credit?' received '+usd(s.credit)+' and':'')+' sent '+usd(s.sent)+' along '+s.n+' branches. '+usd(s.merged)+' reached '+s.dest+(s.credit?' ('+pct(s.merged/s.credit)+' of the incoming payment)':'')+'.':a.f.cycle?usd(E[p[0]][2])+' left '+E[p[0]][0]+' and '+usd(E[p.at(-1)][2])+' returned.':reason(a)+'.'
 return line+' Trail '+db.tx[p[0]]+' to '+db.tx[p.at(-1)]+' spans '+span+' min. Gross amounts do not prove attribution. Check settlement or refund records. Account totals cover the full window.'
}
function cases(){return title('Network cases','Trails sharing transfer IDs form a case. Device links alone do not combine cases.')+db.cases.map(c=>'<details class="panel pad gap"><summary><b>Case '+c.key+'</b>　'+c.members.length+' accounts　'+c.ids.length+' transfers　'+tag('Peak '+A[c.members[0]].score.toFixed(1),'info')+'</summary><p>'+c.ids.map(i=>db.tx[i]).join(', ')+'</p>'+table(['Account','Role','Signals','Score'],c.members.map(x=>tr([x,A[x].role,badges(A[x]),A[x].score.toFixed(2)],x)))+'</details>').join('')}
function influence(a){
 let d=new Map
 for(let i of a.ids){let [x,y]=E[i],b=x===a.id?y:x;if(!d.has(b))d.set(b,[]);d.get(b).push(i)}
 let rows=[...d].map(([b,ids])=>{let f=A[b].f,seed=f.cycle>=3||f.hops>=3&&f.passThrough>=.9,w=ids.length/a.ids.length;return [b,ids,w,seed?12*w:0]}).sort((x,y)=>y[3]-x[3])
 return '<div class=pad><h2>Feature sensitivity · one hop</h2><p>Score '+a.score.toFixed(2)+' → '+a.without.toFixed(2)+' with propagation set to zero. '+((a.without>=db.threshold)!=a.alert?'Crosses':'Does not cross')+' cutoff '+db.threshold.toFixed(2)+'. Other features stay fixed.</p><p>Raw feature '+a.f.propagation+' / 12. Cycle or active chain neighbours contribute 12 × their transfer share. TreeSHAP effects are separate log odds.</p><div class=scroll>'+table(['Neighbour','Transfer IDs','Weight','Units'],rows.map(([b,ids,w,u])=>tr([b,ids.map(i=>db.tx[i]).join(', '),pct(w),u.toFixed(3)+' <progress max="12" value="'+u+'"></progress>'],b)))+'</div></div>'
}
let cutoff=null
function evaluation(){
 return '<section class="panel pad gap"><div class=between><h2>Explore the synthetic holdout</h2>'+btn('Reset thresholds','cutoff=null;go(\'Validation\')')+'</div><label class=flex>Graph cutoff <input class=range type=range min=0 max=100 step=.01 value="'+(cutoff??metrics.models['Graph + behaviour'].threshold*100)+'" oninput="cutoff=+this.value;evaluateCut()"><b id=cut></b></label><div id=result></div></section><h2 class=gap>Frozen benchmark · original thresholds</h2>'
}
function evaluateCut(){
 let buttons=''
 $('cut').textContent=cutoff===null?'Validation default':cutoff.toFixed(2)+' · exploratory'
 let rows=Object.entries(metrics.models).map(([name,m],i)=>{
 let r=m.predictions,limit=i&&cutoff!==null?cutoff/100:m.threshold
 let tp=r.filter(x=>x[2]&&x[1]>=limit),fp=r.filter(x=>!x[2]&&x[1]>=limit),fn=r.filter(x=>x[2]&&x[1]<limit),tn=r.length-tp.length-fp.length-fn.length
 let hits=r.slice(0,50).filter(x=>x[2]).length,total=tp.length+fn.length
 if(i&&!db.custom)for(let [t,id] of [['False alert',fp[0]?.[0]],['Miss',fn[0]?.[0]],['Merchant control',db.controls.merchant],['Planted',tp[0]?.[0]]])if(id)buttons+=btn(t+' · '+id,"inspect('"+id+"')")
 let div=(n,d)=>d?pct(n/d):'—'
 return tr([name,(limit*100).toFixed(2),tp.length,fp.length,fn.length,tn,div(tp.length,tp.length+fp.length),div(tp.length,total),div(2*tp.length,2*tp.length+fp.length+fn.length),div(fp.length,fp.length+tn),div(hits,50),div(hits,total)])
 })
 $('result').innerHTML='<div class=scroll>'+table(['Model','Cut','TP','FP','FN','TN','Precision','Recall','F1','FPR','P@50','R@50'],rows)+'</div><small>Same 50 reviews per model. Ties use ascending account ID. Slider changes only the graph row. Case decisions use the original cutoff.</small><div class="row gap">'+buttons+'</div>'
}
function checkFunds(){
 const path=cur.path,rows=E.map(([from,to,amount,time],i)=>({id:db.tx[i],from,to,amount,time})),edges=path.map(i=>rows[i])
 if(!cur.f.cycle||!path.length||edges[0].from!==edges.at(-1).to){modal('<p>No supported closed payment trail. Open a cycle or try the separate Funding exercise.</p>');return}
 const missing=trace(rows,edges,{})
 modal('<p>'+edges[0].id+' → '+edges.at(-1).id+' · '+rows.length+' active rows. Include all activity up to the return. Supply opening INR balances before the first ledger entry.</p><label><input id=complete type=checkbox> I assume complete coverage and no overdrafts</label><div class=scroll>'+missing.missing.map((x,i)=>'<label class=kv>'+x+'<input type=number min=0 step=.01 id=b'+i+' placeholder="Unknown"></label>').join('')+'</div>'+btn('Calculate bounds','calculate()','primary')+'<p id=answer>Unknown balances prevent attribution. The Funding tab is a separate exercise.</p>')
 window.calculate=()=>{
 const balances=Object.fromEntries(missing.missing.map((x,i)=>[x,$('b'+i).value===''?null:+$('b'+i).value]))
 let z=trace(rows,edges,balances)
 $('answer').textContent=!$('complete').checked?'Confirm ledger assumptions first.':z.status==='ok'?usd(z.min)+' – '+usd(z.max)+' possible. '+z.reason:z.reason
 }
}
