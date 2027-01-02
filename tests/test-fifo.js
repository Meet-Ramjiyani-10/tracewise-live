const assert=require('node:assert/strict')
const fifo=require('../frontend/fifo')
const edges=[['A','B',100],['B','C',95],['C','A',94],['A','B',100]]
assert.deepEqual(fifo(edges,0).remaining,[5,1,0,100])
assert.deepEqual(Object.fromEntries(fifo(edges,0).positions),{B:99,C:1})
const split=[['S','P',7.25],['P','X',3],['P','Y',2],['Y','Z',1.2],['X','Z',2.13]]
assert.deepEqual(Object.fromEntries(fifo(split,0).positions),{P:2.25,X:.87,Y:.8,Z:3.33})
const prior=[['A','B',100],['D','B',50],['B','C',120]]
assert.deepEqual(Object.fromEntries(fifo(prior,1).positions),{B:30,C:20})
const rows=require('../models/casebook.json').events
for (const i of [0,100,1000,13317]){
 const r=fifo(rows,i)
 assert.equal(r.positions.reduce((n,p)=>n+Math.round(100*p[1]),0),Math.round(100*rows[i][2]))
}
console.log('FIFO passed: prior credit, split, merge, return, conservation')
