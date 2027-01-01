function residuals(events, seed=-1){
 const queues=new Map(), remaining=[], reached=new Map()
 const get=id=>{
  if(!queues.has(id))queues.set(id,{lots:[],head:0})
  return queues.get(id)
 }
 for(let i=0;i<events.length;i++){
  const [a,b,value]=events[i]
  if(!Number.isFinite(value)||value<=0)throw new Error('FIFO requires finite positive amounts.')
  const debit=get(a),credit=get(b)
  let due=Math.round(value*100)
  remaining.push(due)
  function push(size,tracked){
   const last=credit.lots.at(-1)
   if(last&&last.id===i&&last.tracked===tracked)last.size+=size
   else credit.lots.push({id:i,size,tracked})
  }
  while(due&&debit.head<debit.lots.length){
   const lot=debit.lots[debit.head],part=Math.min(due,lot.size)
   due-=part;lot.size-=part;remaining[lot.id]-=part
   push(part,lot.tracked||i===seed)
   if(!lot.size)debit.head++
  }
  if(due)push(due,i===seed)
 }
 if(seed>=0)for(const [id,q] of queues){
  const total=q.lots.slice(q.head).reduce((s,x)=>s+(x.tracked?x.size:0),0)
  if(total)reached.set(id,total/100)
 }
 return {remaining:remaining.map(n=>n/100),positions:[...reached]}
}
if(typeof module!=='undefined')module.exports=residuals
