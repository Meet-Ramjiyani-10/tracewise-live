/* Closed, single-currency ledger. Balances are INR immediately before the
 * first row. Callers must pass the FULL ledger, not the filtered case view.
 * A missing row that never appears in the input cannot be inferred here.
 * This traces seed value in one selected payment across ALL feasible routes,
 * not the exact route taken, the identity of funds, or criminal intent. */
function trace(rows, edges, balances, openPath=false) {
  const stop = (status, reason, missing = []) =>
    ({status, reason, missing, min: null, max: null});
  const invalid = why => stop('invalid', why);
  const limit = () => stop('limit', 'This case exceeds the local solver limit. Review the complete ledger offline.');
  const cents = n => {
    const value = Math.round(n * 100);
    return Number.isFinite(n) && n >= 0 && Number.isSafeInteger(value) &&
      Math.abs(n * 100 - value) < 1e-6 ? value : NaN;
  };
  const name = v => typeof v === 'string' && v.trim().length > 0;
  if (!Array.isArray(rows) || !Array.isArray(edges) || edges.length < 2)
    return invalid('Select an initial payment and a subsequent payment.');
  const byId = new Map();
  for (const r of rows) {
    if (!r || !name(r.id) || !name(r.from) || !name(r.to) ||
        !Number.isSafeInteger(r.time) || !(cents(r.amount) > 0))
      return invalid('Check ledger identifiers, timestamps and positive INR amounts in whole paise.');
    if (byId.has(r.id)) return invalid('Duplicate transfer ID: ' + r.id);
    byId.set(r.id, r);
  }
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i], original = byId.get(e?.id);
    if (!original || ['time','from','to','amount'].some(k => original[k] !== e[k]))
      return invalid('The case does not match this ledger. Refresh the selected transfers.');
    if (i && (edges[i-1].to !== e.from || edges[i-1].time >= e.time))
      return invalid('A payment path needs connected transfers in strictly increasing time order.');
  }
  const seed = edges[0], target = edges[edges.length-1];
  if (!openPath && seed.from !== target.to) return invalid('The last payment must return to the seed sender.');
  const history = rows.filter(r => r.time <= target.time).sort((a,b) => a.time-b.time);
  // A payment to an unrelated account can absorb seed funds without its
  // recipient balance being known. Only model accounts reachable from the
  // seed that can pay into the return, plus the selected payment endpoints.
  const relevant = new Set(edges.flatMap(e => [e.from,e.to]));
  const reach = new Set([seed.to]), routes = [];
  // Within one timestamp, explore every possible ordering before checking
  // ties. Otherwise CSV row order could conceal a simultaneous detour.
  for (let i=0; i<history.length;) {
    const time = history[i].time;
    let end=i+1;
    while (end<history.length && history[end].time===time) end++;
    if (time > seed.time && time < target.time) {
      if (end===i+1) {
        const r=history[i];
        if (reach.has(r.from)) { reach.add(r.to); routes.push(r); }
      } else {
        const bySender = new Map(), queue=[];
        for (let k=i;k<end;k++) {
          const r=history[k];
          if (!bySender.has(r.from)) {
            bySender.set(r.from,[]);
            if (reach.has(r.from)) queue.push(r.from);
          }
          bySender.get(r.from).push(r);
        }
        for (let j=0;j<queue.length;j++) {
          for (const r of bySender.get(queue[j]) || []) {
            if (!reach.has(r.to)) { reach.add(r.to); queue.push(r.to); }
            routes.push(r);
          }
        }
      }
    }
    i=end;
  }
  const back = new Set([target.from]);
  for (let i = routes.length-1; i >= 0; i--) {
    const r = routes[i];
    if (back.has(r.to)) {
      back.add(r.from);
      relevant.add(r.from);
      relevant.add(r.to);
    }
  }
  const cash = new Map(), missing = [];
  for (const a of relevant) {
    if (balances == null || !Object.prototype.hasOwnProperty.call(balances,a) ||
        balances[a] == null || balances[a] === '') { missing.push(a); continue; }
    const n = cents(balances[a]);
    if (!Number.isFinite(n)) return invalid('Invalid opening balance for ' + a);
    cash.set(a,n);
  }
  if (missing.length) return stop('missing','Request opening balances for ' + missing.join(', ') + '.',missing);
  const lastTime = new Map();
  for (const r of history) {
    for (const a of [r.from,r.to]) {
      if (!relevant.has(a)) continue;
      if (r.from === r.to) return invalid('Resolve self-transfers before tracing this account.');
      if (lastTime.get(a) === r.time)
        return stop('ambiguous','Request posting order for simultaneous entries at ' + a + '.');
      lastTime.set(a,r.time);
    }
  }
  // Time-expanded flow network in integer paise. Carry edges have the actual
  // remaining account balance as capacity. Merges share this capacity.
  const source = 0, returned = 1, other = 2, pos = new Map(), arcs = [];
  let count = 3;
  const arc = (a,b,n) => { if (a !== undefined && n > 0) arcs.push([a,b,n]); };
  for (const r of history) {
    const {from:u,to:v} = r, n = cents(r.amount);
    const sender = pos.get(u);
    if (cash.has(u)) {
      if (cash.get(u) < n)
        return invalid('Insufficient recorded funds at ' + u + ' for ' + r.id + '. Check missing entries or credit.');
      cash.set(u,cash.get(u)-n);
      if (sender !== undefined) {
        pos.set(u,count++);
        arc(sender,pos.get(u),cash.get(u));
      }
    }
    if (r === target) { arc(sender,returned,n); break; }
    if (cash.has(v)) {
      const prior = cash.get(v);
      if (!Number.isSafeInteger(prior+n)) return invalid('Balance exceeds safe paise precision.');
      cash.set(v,prior+n);
      if (r === seed || sender !== undefined) {
        const dest = count++;
        arc(pos.get(v),dest,prior);
        arc(r === seed ? source : sender,dest,n);
        pos.set(v,dest);
      }
    } else arc(sender,other,n);
    if (count > 25000) return limit();
  }
  for (const [a,id] of pos) arc(id,other,cash.get(a));
  // Maximize delivered seed, then maximize seed retained or spent elsewhere.
  // Either partial flow can be completed: at each event total outgoing
  // capacity equals available cash, including any untagged opening funds.
  const total = cents(seed.amount);
  let budget = 8000000;
  function maxFlow(sink) {
    const graph = Array.from({length:count},()=>[]);
    for (const [a,b,n] of arcs) {
      const f = {to:b,left:n}, rev = {to:a,left:0,rev:f};
      f.rev = rev;
      graph[a].push(f); graph[b].push(rev);
    }
    let sent = 0;
    while (sent < total) {
      const prev = new Array(count), q = [source];
      prev[source] = true;
      for (let i = 0; i < q.length && !prev[sink]; i++) {
        for (const e of graph[q[i]]) {
          if (--budget < 0) return NaN;
          if (e.left && !prev[e.to]) {prev[e.to]=e; q.push(e.to);}
        }
      }
      if (!prev[sink]) break;
      let delta = total-sent;
      for (let a=sink; a!==source; a=prev[a].rev.to) delta=Math.min(delta,prev[a].left);
      for (let a=sink; a!==source; a=prev[a].rev.to) {
        prev[a].left-=delta;
        prev[a].rev.left+=delta;
      }
      sent+=delta;
    }
    return sent;
  }
  const high = maxFlow(returned), low = total-maxFlow(other);
  if (!Number.isFinite(low+high)) return limit();
  if (low>high) return invalid('No consistent funding allocation.');
  return {status:'ok', min:low/100, max:high/100, missing:[],
    reason:'Possible contribution from ' + seed.id + ' to ' + target.id +
    ' across all routes, assuming complete records, one currency and no overdrafts.'};
}
if (typeof module !== 'undefined' && module.exports) {
  module.exports = trace;
  module.exports.trace = trace;
}
