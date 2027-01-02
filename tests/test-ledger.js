'use strict';
const assert = require('node:assert/strict');
const trace = require('../frontend/ledger.js');
const make = pairs => pairs.map(([from,to,amount],i) =>
  ({id:'t'+i,from,to,amount,time:60000*(i+1)}));
const loop=make([['A','B',10000],['B','C',9800],['C','D',9600],['D','A',9200]]);
const balances = {A:10000,B:0,C:0,D:0};
function check(rows,edges,cash,min,max){
  const result = trace(rows,edges,cash);
  assert.equal(result.status,'ok',result.reason);
  assert.deepEqual([result.min,result.max],[min,max]);
}
for (const D of [0,1.01,4000,9200,10000])
  check(loop,loop,{...balances,D},Math.max(0,9200-D),9200);
check([...loop].reverse(),loop,{...balances,B:1000,C:1000,D:1000},6200,9200);
const mixed = make([['A','B',10000],['B','C',6000],['B','D',3900],
  ['C','E',5950],['D','E',3850],['E','A',9700]]);
const path=[mixed[0],mixed[1],mixed[3],mixed[5]];
check(mixed,path,{...balances,E:0},9700,9700);
check(mixed,path,{...balances,E:4000},5700,9700);
assert.deepEqual(trace(mixed,path,{...balances,D:undefined,E:0}).missing,['D']);
const paid = make([['A','B',100],['B','X',65],['Y','B',75],['B','A',94]]);
check(paid,[paid[0],paid[3]],{A:100,B:0},19,35);
const unrelated={from:'Z',to:'Q',amount:1000,time:60000,id:'u'};
check([...loop,unrelated],loop,balances,9200,9200);
check([...loop,{...unrelated,to:'D',time:1000}],loop,balances,8200,9200);
assert.equal(trace([...loop,{...unrelated,to:'B'}],loop,balances).status,'ambiguous');
assert.equal(trace(loop,loop,{...balances,A:200}).status,'invalid');
assert.equal(trace(loop.slice(1),loop,balances).status,'invalid');
assert.equal(trace(loop,[...loop].reverse(),balances).status,'invalid');
assert.equal(trace([...loop,loop[0]],loop,balances).status,'invalid');
assert.equal(trace(loop,[{...loop[0],amount:999},...loop.slice(1)],balances).status,'invalid');
assert.equal(trace(loop,loop,{...balances,D:null}).status,'missing');
assert.equal(trace(loop,loop,{...balances,D:-1}).status,'invalid');
const detour=[{from:'X',to:'D',amount:25,time:150000,id:'x1'},
  {from:'C',to:'X',amount:25,time:150000,id:'x2'}];
assert.equal(trace([...loop,...detour],loop,{...balances,X:25}).status,'ambiguous');

// Enumerate every possible integer allocation independently of max-flow on
// tiny mixed-balance, branching ledgers with an additional incoming payment.
let seed=2027;
const random=n=>((seed=Math.imul(seed,1664525)+1013904223>>>0)%n);
for (let i=0;i<200;i++) {
  const start={A:6,B:random(4),C:random(4),D:random(4),E:random(4),F:4};
  const funds={...start};
  const rows=make(['AB','BC','BD','FC','CE','DE','EA'].map((pair,j)=>{
    const [u,v]=pair;
    const amount=j===0?6:1+random(funds[u]-(j===1?1:0));
    funds[u]-=amount; funds[v]+=amount;
    return [u,v,amount];
  }));
  const outcomes=[];
  function visit(j,cash,tag) {
    if (j===rows.length) {outcomes.push(tag.A);return;}
    const {from:u,to:v,amount:x}=rows[j];
    const next={...cash,[u]:cash[u]-x,[v]:cash[v]+x};
    for (let n=Math.max(0,tag[u]-next[u]);n<=Math.min(x,tag[u]);n++)
      visit(j+1,next,{...tag,[u]:tag[u]-n,[v]:tag[v]+n});
  }
  visit(0,start,{A:6,B:0,C:0,D:0,E:0,F:0});
  check(rows,[rows[0],rows[1],rows[4],rows[6]],start,Math.min(...outcomes),Math.max(...outcomes));
}
console.log('200/200 branching ledgers match exhaustive integer allocations.');
console.log('Ledger checks passed: cycle, branches, competing transfers, missing and invalid data.');
const chain=make([['A','B',100],['B','C',95],['C','D',94]])
const result=trace(chain,chain,{A:100,B:0,C:0,D:0},true)
assert.deepEqual([result.min,result.max],[94,94])
assert.equal(trace(chain,chain,{},true).status,'missing')
assert.equal(trace(chain,chain,{A:100,B:100,C:0,D:0},true).min,0)
