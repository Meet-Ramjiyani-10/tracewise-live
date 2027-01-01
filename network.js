/* Interactive SVG graph engine for Tracewise (ported from Nirbhay's network.js, harmonized to Navy/Teal/White tokens)
 * - Task-specific layouts (LTR layered flow, ordered cycle, 3-tier bipartite links, separated community hulls)
 * - Parallel & bidirectional curved Bezier edge bundling with standalone chevron arrowheads
 * - Focus-plus-context hover dimming, pan/zoom, draggable nodes, click inspector (node & edge), GraphML linkset sync
 * - O(n) event-index tracking (no E.indexOf inside loops), High cutoff aligned to 75, full esc() hygiene
 */
(function () {
  const state = {
    key: "",
    pos: Object.create(null),
    pan: { x: 0, y: 0 },
    zoom: 1,
    drag: null,
    selected: null,
    commFilter: "all",
    hulls: [],
    nodes: [],
    edges: [],
    adj: Object.create(null),
  };

  const W = 960, H = 420;
  const HIGH_CUT = 75;

  function makeEdgeKey(a, b, kind) {
    return kind + "|" + a + "->" + b;
  }

  function tierColor(a) {
    if (!a) return "#f0b84a";
    if (a.score >= HIGH_CUT) return "#ff9d8a";
    if (a.alert) return "#f0b84a";
    return "#4fd1c5";
  }

  function fmtShortInr(v) {
    if (v >= 100000) return "₹" + (v / 100000).toFixed(1) + "L";
    if (v >= 10000) return "₹" + (v / 1000).toFixed(1) + "k";
    return usd(v);
  }

  function bundleEdges(indexedEvents, extraLinks) {
    const map = new Map();
    for (const [ev, evIdx] of indexedEvents) {
      const [a, b, v, t] = ev;
      const k = makeEdgeKey(a, b, "pay");
      if (!map.has(k)) {
        map.set(k, {
          key: k, from: a, to: b, kind: "pay",
          total: 0, count: 0, minT: t, maxT: t, txs: [],
          cross: Boolean(A[a] && A[b] && A[a].group !== A[b].group),
        });
      }
      const g = map.get(k);
      g.total += v;
      g.count += 1;
      if (t < g.minT) g.minT = t;
      if (t > g.maxT) g.maxT = t;
      if (evIdx >= 0 && db.tx[evIdx]) g.txs.push(db.tx[evIdx]);
    }
    for (const [a, b] of extraLinks) {
      const k = makeEdgeKey(a, b, "assoc");
      if (!map.has(k)) {
        map.set(k, {
          key: k, from: a, to: b, kind: "assoc",
          total: 0, count: 1, minT: 0, maxT: 0, txs: [], cross: false,
        });
      }
    }
    const list = [...map.values()];
    const hasPair = new Set(list.filter(e => e.kind === "pay").map(e => e.from + "->" + e.to));
    for (const e of list) {
      e.bidi = e.kind === "pay" && hasPair.has(e.to + "->" + e.from);
    }
    return list;
  }

  function layoutTrail(nodes, edges, isCycle) {
    const pos = Object.create(null);
    const n = nodes.length;
    if (!n) return pos;
    if (isCycle && n >= 3 && n <= 10) {
      const rx = Math.min(340, 175 + n * 28);
      const ry = Math.min(144, 88 + n * 10);
      nodes.forEach((id, i) => {
        const ang = (i * 2 * Math.PI) / n - Math.PI * 0.75;
        pos[id] = [W / 2 + rx * Math.cos(ang), H / 2 + ry * Math.sin(ang)];
      });
      return pos;
    }
    const inDeg = Object.create(null);
    const out = Object.create(null);
    for (const id of nodes) { inDeg[id] = 0; out[id] = []; }
    for (const e of edges) {
      if (e.kind !== "pay" || e.from === e.to) continue;
      if (out[e.from] && inDeg[e.to] !== undefined) {
        out[e.from].push(e.to);
        inDeg[e.to] += 1;
      }
    }
    const rank = Object.create(null);
    const q = nodes.filter(id => inDeg[id] === 0);
    if (!q.length) q.push(nodes[0]);
    for (const id of q) rank[id] = 0;
    const seen = new Set(q);
    for (let i = 0; i < q.length; i++) {
      const u = q[i];
      for (const v of out[u]) {
        if (!seen.has(v)) {
          rank[v] = (rank[u] || 0) + 1;
          seen.add(v);
          q.push(v);
        }
      }
    }
    for (const id of nodes) if (rank[id] === undefined) rank[id] = 0;
    const layers = new Map();
    for (const id of nodes) {
      const r = rank[id];
      if (!layers.has(r)) layers.set(r, []);
      layers.get(r).push(id);
    }
    const keys = [...layers.keys()].sort((a, b) => a - b);
    const padX = 110, padY = 72;
    keys.forEach((r, ci) => {
      const col = layers.get(r);
      const x = keys.length === 1 ? W / 2 : padX + (ci * (W - padX * 2)) / (keys.length - 1);
      col.forEach((id, ri) => {
        const y = col.length === 1 ? H / 2 : padY + (ri * (H - padY * 2)) / (col.length - 1);
        pos[id] = [x, y];
      });
    });
    return pos;
  }

  function layoutLinks(nodes) {
    const pos = Object.create(null);
    const devices = nodes.filter(id => id.startsWith("Device "));
    const payees = nodes.filter(id => id.startsWith("Payee "));
    const accts = nodes.filter(id => !id.startsWith("Device ") && !id.startsWith("Payee "));
    const rowPlace = (arr, y, pad) => {
      const avail = W - pad * 2;
      const stepX = arr.length > 1 ? Math.min(145, avail / (arr.length - 1)) : 0;
      const span = stepX * Math.max(0, arr.length - 1);
      const x0 = W / 2 - span / 2;
      arr.forEach((id, i) => {
        pos[id] = [arr.length === 1 ? W / 2 : x0 + i * stepX, y];
      });
    };
    rowPlace(devices, 64, 120);
    rowPlace(accts, H / 2, 74);
    rowPlace(payees, H - 64, 120);
    return pos;
  }

  function layoutCommunity(nodes) {
    const pos = Object.create(null);
    const hulls = [];
    const own = nodes.filter(id => id !== cur.id && A[id]?.group === cur.group);
    const ext = nodes.filter(id => id !== cur.id && A[id]?.group !== cur.group);
    const hasExt = ext.length > 0;

    const ownX = hasExt ? 320 : W / 2;
    const ownW = hasExt ? 540 : 720;
    const ownH = H - 54;
    hulls.push({ label: `Group C${cur.group} · linked group`, x: ownX - ownW / 2, y: 27, w: ownW, h: ownH, external: false });

    pos[cur.id] = [ownX, H / 2 + 6];
    const rx = Math.min(hasExt ? 195 : 265, Math.max(120, own.length * 30));
    const ry = Math.min(130, Math.max(94, own.length * 15));
    own.forEach((id, i) => {
      const ang = (i * 2 * Math.PI) / Math.max(1, own.length) - Math.PI / 2;
      pos[id] = [ownX + rx * Math.cos(ang), H / 2 + 6 + ry * Math.sin(ang)];
    });

    if (hasExt) {
      const byGroup = new Map();
      for (const id of ext) {
        const g = A[id]?.group ?? "?";
        if (!byGroup.has(g)) byGroup.set(g, []);
        byGroup.get(g).push(id);
      }
      const groups = [...byGroup.entries()].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
      const extLeft = 656, extW = 266, availH = H - 54, gap = 14;
      let cursorY = 27;
      groups.forEach(([g, members]) => {
        const shareH = groups.length === 1
          ? availH
          : Math.max(94, ((availH - gap * (groups.length - 1)) * members.length) / Math.max(1, ext.length));
        hulls.push({ label: `Group C${g} · external`, x: extLeft, y: cursorY, w: extW, h: shareH, external: true });
        const cols = members.length <= 2 ? 1 : 2;
        const rows = Math.ceil(members.length / cols);
        members.forEach((id, mi) => {
          const col = mi % cols, row = Math.floor(mi / cols);
          const x = cols === 1 ? extLeft + extW / 2 : extLeft + 74 + col * 118;
          const topPad = 46;
          const innerH = Math.max(1, shareH - topPad - 24);
          const y = rows === 1 ? cursorY + topPad + innerH / 2 : cursorY + topPad + (row * innerH) / (rows - 1);
          pos[id] = [x, y];
        });
        cursorY += shareH + gap;
      });
    }
    state.hulls = hulls;
    return pos;
  }

  function curveFor(e, p1, p2) {
    const [x1, y1] = p1, [x2, y2] = p2;
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.hypot(dx, dy);
    if (len === 0) return null;
    const ux = dx / len, uy = dy / len;
    const r1 = A[e.from] ? (e.from === cur.id ? 33 : 27) : 24;
    const r2 = A[e.to] ? (e.to === cur.id ? 39 : 33) : 28;
    const sx = x1 + ux * r1, sy = y1 + uy * r1;
    const ex = x2 - ux * r2, ey = y2 - uy * r2;
    const ndx = ex - sx, ndy = ey - sy;
    const nlen = Math.hypot(ndx, ndy) || 1;
    const nx = -ndy / nlen, ny = ndx / nlen;
    const curve = e.bidi ? 30 : e.kind === "assoc" ? 0 : 10;
    const cx = (sx + ex) / 2 + nx * curve;
    const cy = (sy + ey) / 2 + ny * curve;
    const mx = 0.25 * sx + 0.5 * cx + 0.25 * ex;
    const my = 0.25 * sy + 0.5 * cy + 0.25 * ey;
    const tx = ex - cx, ty = ey - cy;
    const tlen = Math.hypot(tx, ty) || 1;
    const aux = tx / tlen, auy = ty / tlen;
    return { d: `M${sx.toFixed(1)} ${sy.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`, mx, my, ex, ey, aux, auy };
  }

  function arrowHead(ex, ey, aux, auy, color, size) {
    const px = -auy, py = aux;
    const bx = ex - aux * size, by = ey - auy * size;
    const lx = bx + px * (size * 0.55), ly = by + py * (size * 0.55);
    const rx = bx - px * (size * 0.55), ry = by - py * (size * 0.55);
    return `<polygon points="${ex.toFixed(1)},${ey.toFixed(1)} ${lx.toFixed(1)},${ly.toFixed(1)} ${rx.toFixed(1)},${ry.toFixed(1)}" fill="${color}"/>`;
  }

  function nodeRadius(id) {
    if (!A[id]) return 22;
    return id === cur.id ? 32 : 26;
  }

  function edgeMatchesFilter(e) {
    if (mode !== "Community" || state.commFilter === "all") return true;
    if (state.commFilter === "cross") return e.cross;
    if (state.commFilter === "high") return (A[e.from]?.score >= HIGH_CUT) || (A[e.to]?.score >= HIGH_CUT);
    return true;
  }

  function inspectorHtml() {
    if (!state.selected) return "";
    if (state.selected.type === "node") {
      const id = state.selected.key;
      const a = A[id];
      if (!a) {
        return `<div class="twInspector"><div class="twInsHead"><b>${esc(id)}</b><button type="button" class="twInsClose" aria-label="Close inspector" onclick="twGraphClearSel()">×</button></div><small>Shared association entity · not an account</small></div>`;
      }
      const cls = a.score >= HIGH_CUT ? "is-high" : a.alert ? "is-mid" : "is-low";
      const lbl = a.score >= HIGH_CUT ? "High" : a.alert ? "Moderate" : "Low";
      return `<div class="twInspector">
        <div class="twInsHead">
          <div><b class="mono">${esc(a.id)}</b> <span class="muted">· ${esc(a.role)}</span></div>
          <button type="button" class="twInsClose" aria-label="Close inspector" onclick="twGraphClearSel()">×</button>
        </div>
        <div class="twInsMeta"><span class="statusLabel ${cls}"><i class="statusDot"></i>${lbl} ${a.score.toFixed(2)}</span><span>·</span><span>Group C${a.group}</span></div>
        <p>${esc(reason(a))}</p>
        ${a.id !== cur.id ? `<button type="button" class="primary twInsBtn" onclick="inspect('${esc(a.id)}')">Open case →</button>` : `<small>Active case account</small>`}
      </div>`;
    }
    const e = state.edges.find(x => x.key === state.selected.key);
    if (!e) return "";
    const kindLabel = e.kind === "assoc" ? "Shared link (not a payment)" : e.cross ? "Cross-group transfer" : "Same-group transfer";
    return `<div class="twInspector">
      <div class="twInsHead">
        <b class="mono">${esc(e.from)} → ${esc(e.to)}</b>
        <button type="button" class="twInsClose" aria-label="Close inspector" onclick="twGraphClearSel()">×</button>
      </div>
      <div class="twInsKind">${esc(kindLabel)}${e.bidi ? " · bidirectional" : ""}</div>
      ${e.kind === "pay"
        ? `<div class="twInsMeta"><b class="sea">${esc(usd(e.total))}</b><span>·</span><span>${e.count} transfer${e.count > 1 ? "s" : ""}</span><span>·</span><span>${esc(e.minT === e.maxT ? fmt(e.minT) : fmt(e.minT) + " – " + fmt(e.maxT))}</span></div><div class="txChips" style="margin:6px 0 0">${e.txs.slice(0, 6).map(t => `<span class="txChip">${esc(t)}</span>`).join("")}${e.txs.length > 6 ? `<span class="txChip">+${e.txs.length - 6}</span>` : ""}</div>`
        : `<small>Entity link provides context only. Ownership is unverified.</small>`}
    </div>`;
  }

  function buildSvgContent() {
    const pos = state.pos;
    const showAllLabels = mode === "Trail" && state.nodes.length <= 8;
    const edgeLabels = [];
    const edgeParts = state.edges.map(e => {
      if (!edgeMatchesFilter(e) || !pos[e.from] || !pos[e.to] || e.from === e.to) return "";
      const c = curveFor(e, pos[e.from], pos[e.to]);
      if (!c) return "";
      const isPay = e.kind === "pay";
      const color = e.cross || !isPay ? "#f0b84a" : "#4fd1c5";
      const strokeW = isPay ? Math.min(4.8, 1.6 + Math.sqrt(e.total / 4500)) : 1.7;
      const sel = state.selected?.type === "edge" && state.selected.key === e.key;
      const dash = !isPay ? 'stroke-dasharray="4 4"' : e.cross ? 'stroke-dasharray="7 4"' : "";
      const labelTxt = isPay ? (e.count > 1 ? `${e.count} tx · ${fmtShortInr(e.total)}` : fmtShortInr(e.total)) : "";
      const showLabel = isPay && (showAllLabels || sel || e.count > 1 || (mode === "Community" && e.cross));
      if (showLabel) {
        edgeLabels.push(`<g class="twEdgeLabel" data-ekey="${esc(e.key)}" transform="translate(${c.mx.toFixed(1)} ${c.my.toFixed(1)})" style="pointer-events:none"><rect x="${-(labelTxt.length * 3.5 + 6).toFixed(1)}" y="-9.5" width="${(labelTxt.length * 7.0 + 12).toFixed(1)}" height="19" rx="4" fill="#0d182b" stroke="${color}" stroke-opacity="0.78" stroke-width="1"/><text text-anchor="middle" y="3.5" fill="#f0f4f9" font-size="10.5" font-family="ui-monospace,Consolas,monospace">${esc(labelTxt)}</text></g>`);
      }
      return `<g class="twEdge${sel ? " is-sel" : ""}" data-ekey="${esc(e.key)}" data-from="${esc(e.from)}" data-to="${esc(e.to)}">
        <path class="twHit" d="${c.d}" fill="none" stroke="transparent" stroke-width="14"/>
        <path class="twLine" d="${c.d}" fill="none" stroke="${color}" stroke-opacity="${sel ? 1 : mode === "Community" ? (e.cross ? 0.92 : 0.56) : 0.88}" stroke-width="${sel ? strokeW + 1.2 : strokeW}" ${dash}/>
        ${isPay ? arrowHead(c.ex, c.ey, c.aux, c.auy, color, sel ? 10 : 8.5) : ""}
      </g>`;
    }).join("");

    const nodeParts = state.nodes.map(id => {
      const p = pos[id];
      if (!p) return "";
      const a = A[id], isAcct = Boolean(a), isFocus = id === cur.id;
      const color = tierColor(a), r = nodeRadius(id);
      const sel = state.selected?.type === "node" && state.selected.key === id;
      const short = id.length > 14 ? id.slice(0, 12) + "…" : id;
      if (!isAcct) {
        const isDev = id.startsWith("Device ");
        const w = Math.max(122, short.length * 7.4 + 34);
        return `<g class="twNode${sel ? " is-sel" : ""}" data-nkey="${esc(id)}" transform="translate(${p[0].toFixed(1)} ${p[1].toFixed(1)})" tabindex="0" role="button" aria-label="${esc(id)}">
          <rect x="${(-w / 2).toFixed(1)}" y="-18" width="${w.toFixed(1)}" height="36" rx="7" fill="#1c2a42" stroke="#f0b84a" stroke-width="1.5"/>
          <g transform="translate(${(-w / 2 + 12).toFixed(1)} -6)" stroke="#f0b84a" stroke-width="1.6" fill="none">${isDev ? '<rect x="1" y="0" width="8" height="12" rx="1.5"/><line x1="4" y1="9.5" x2="6" y2="9.5"/>' : '<circle cx="6" cy="4" r="2.6"/><path d="M1.5 11.5c.8-2.5 8.2-2.5 9 0"/>'}</g>
          <text x="8" y="4" text-anchor="middle" fill="#f7dca1" font-size="11.5" font-weight="600" font-family="ui-monospace,Consolas,monospace">${esc(short)}</text>
        </g>`;
      }
      const badge = Math.round(a.score);
      return `<g class="twNode${isFocus ? " is-focus" : ""}${sel ? " is-sel" : ""}" data-nkey="${esc(id)}" transform="translate(${p[0].toFixed(1)} ${p[1].toFixed(1)})" tabindex="0" role="button" aria-label="${esc(id)} risk ${a.score.toFixed(2)}">
        ${isFocus ? `<circle r="${r + 7}" fill="none" stroke="#e6edf6" stroke-opacity="0.48" stroke-width="1.4" stroke-dasharray="3 3"/>` : ""}
        <circle r="${r}" fill="#172947" stroke="${color}" stroke-width="${isFocus ? 2.8 : 2.1}"/>
        <text text-anchor="middle" y="4" fill="#f0f4f9" font-size="${id.length > 7 ? 10.5 : 12}" font-weight="650" font-family="ui-monospace,Consolas,monospace">${esc(short)}</text>
        <g transform="translate(${(r * 0.72).toFixed(1)} ${(r * 0.65).toFixed(1)})">
          <rect x="-13" y="-8.5" width="26" height="17" rx="8.5" fill="${color}"/>
          <text text-anchor="middle" y="3.5" fill="#0c1729" font-size="9.5" font-weight="750" font-family="ui-monospace,Consolas,monospace">${badge}</text>
        </g>
      </g>`;
    }).join("");

    const hullParts = (state.hulls || []).map(h =>
      `<g class="twHull"><rect x="${h.x.toFixed(1)}" y="${h.y.toFixed(1)}" width="${h.w.toFixed(1)}" height="${h.h.toFixed(1)}" rx="10" fill="${h.external ? "rgba(240,184,74,0.045)" : "rgba(79,209,197,0.035)"}" stroke="${h.external ? "rgba(240,184,74,0.4)" : "#2f4972"}" stroke-width="1.2" stroke-dasharray="${h.external ? "5 4" : "none"}"/><text x="${(h.x + 14).toFixed(1)}" y="${(h.y + 20).toFixed(1)}" fill="${h.external ? "#f0b84a" : "#9fc0e0"}" font-size="11" font-weight="600" font-family="ui-monospace,Consolas,monospace">${esc(h.label)}</text></g>`
    ).join("");

    return `<g id="twViewport" transform="translate(${state.pan.x.toFixed(1)} ${state.pan.y.toFixed(1)}) scale(${state.zoom.toFixed(3)})">
      <g class="twHulls">${hullParts}</g>
      <g class="twEdges">${edgeParts}</g>
      <g class="twNodes">${nodeParts}</g>
      <g class="twEdgeLabels">${edgeLabels.join("")}</g>
    </g>`;
  }

  function refreshGraphDom() {
    const svg = document.getElementById("twSvg");
    if (svg) svg.innerHTML = buildSvgContent();
    const ins = document.getElementById("twInsSlot");
    if (ins) ins.innerHTML = inspectorHtml();
  }

  function applyHoverDim(nodeKey, edgeKey) {
    const svg = document.getElementById("twSvg");
    if (!svg) return;
    const nodes = svg.querySelectorAll(".twNode");
    const edges = svg.querySelectorAll(".twEdge");
    if (!nodeKey && !edgeKey) {
      nodes.forEach(n => n.classList.remove("is-dim", "is-lit"));
      edges.forEach(e => e.classList.remove("is-dim", "is-lit"));
      svg.querySelectorAll(".twEdgeLabel").forEach(l => l.classList.remove("is-dim"));
      return;
    }
    const litNodes = new Set();
    if (nodeKey) {
      litNodes.add(nodeKey);
      (state.adj[nodeKey] || []).forEach(x => litNodes.add(x));
    }
    const litEdges = new Set();
    edges.forEach(el => {
      const match = edgeKey ? el.dataset.ekey === edgeKey : (el.dataset.from === nodeKey || el.dataset.to === nodeKey);
      if (match) {
        litEdges.add(el.dataset.ekey);
        if (edgeKey) { litNodes.add(el.dataset.from); litNodes.add(el.dataset.to); }
      }
      el.classList.toggle("is-lit", match);
      el.classList.toggle("is-dim", !match);
    });
    svg.querySelectorAll(".twEdgeLabel").forEach(el => {
      el.classList.toggle("is-dim", !litEdges.has(el.dataset.ekey));
    });
    nodes.forEach(el => {
      const match = litNodes.has(el.dataset.nkey);
      el.classList.toggle("is-lit", match);
      el.classList.toggle("is-dim", !match);
    });
  }

  window.twGraphZoom = function (factor) {
    const next = Math.max(0.5, Math.min(2.6, state.zoom * factor));
    const cx = W / 2, cy = H / 2;
    state.pan.x = cx - ((cx - state.pan.x) / state.zoom) * next;
    state.pan.y = cy - ((cy - state.pan.y) / state.zoom) * next;
    state.zoom = next;
    const vp = document.getElementById("twViewport");
    if (vp) vp.setAttribute("transform", `translate(${state.pan.x.toFixed(1)} ${state.pan.y.toFixed(1)}) scale(${state.zoom.toFixed(3)})`);
  };

  window.twGraphReset = function () {
    state.pan = { x: 0, y: 0 };
    state.zoom = 1;
    state.key = "";
    state.selected = null;
    if (typeof paint === "function") paint();
  };

  window.twSetCommFilter = function (f) {
    state.commFilter = f;
    if (typeof paint === "function") paint();
  };

  window.twGraphClearSel = function () {
    state.selected = null;
    refreshGraphDom();
  };

  window.renderNetworkGraph = function () {
    const ids = current, shown = ids.slice(0, step);
    let nodes = [...new Set(ids.flatMap(i => E[i].slice(0, 2)))], extra = [];
    let indexedEvents = shown.map(i => [E[i], i]);

    if (mode === "Links") {
      const p = cur.devices[0];
      const friends = p ? all.filter(a => a.devices.includes(p)).map(a => a.id).slice(0, 7) : [];
      if (p) for (const a of friends) extra.push([a, "Device " + p]);
      const payees = new Set(cur.ids.filter(i => E[i][0] === cur.id).map(i => E[i][5]));
      const h = [...payees].map(x => [x, [...new Set(E.filter(e => e[5] === x).map(e => e[0]))]]).sort((a, b) => b[1].filter(x => friends.includes(x)).length - a[1].filter(x => friends.includes(x)).length)[0];
      if (h) for (const a of [cur.id, ...h[1].filter(x => x !== cur.id)].slice(0, 6)) extra.push([a, "Payee " + h[0]]);
      nodes = [...new Set([cur.id, ...extra.flat()])];
      indexedEvents = [];
    } else if (mode === "Community") {
      const group = all.filter(a => a.group === cur.group).sort((a, b) => Number(b.ids.some(i => E[i].slice(0, 2).includes(cur.id))) - Number(a.ids.some(i => E[i].slice(0, 2).includes(cur.id))));
      nodes = [...new Set([cur.id, ...cur.cross.slice(-3).flatMap(i => E[i].slice(0, 2)), ...group.map(a => a.id)])].slice(0, 14);
      const set = new Set(nodes);
      const matched = [];
      for (let i = 0; i < E.length; i++) {
        if (set.has(E[i][0]) && set.has(E[i][1])) matched.push([E[i], i]);
      }
      indexedEvents = matched.slice(-80);
    }

    // Keep global linkset synced so GraphML exports the exact active view.
    linkset = [...indexedEvents.map(([ev]) => ev), ...extra];

    const edges = bundleEdges(indexedEvents, extra);
    const adj = Object.create(null);
    for (const id of nodes) adj[id] = new Set();
    for (const e of edges) {
      if (adj[e.from]) adj[e.from].add(e.to);
      if (adj[e.to]) adj[e.to].add(e.from);
    }
    state.adj = adj;
    state.nodes = nodes;
    state.edges = edges;

    const layoutKey = `${cur.id}|${mode}|${nodes.join(",")}|${edges.length}`;
    if (state.key !== layoutKey) {
      state.key = layoutKey;
      state.pan = { x: 0, y: 0 };
      state.zoom = 1;
      state.selected = null;
      state.hulls = [];
      const isCycle = mode === "Trail" && Boolean(cur.f.cycle);
      state.pos = mode === "Links"
        ? layoutLinks(nodes)
        : mode === "Community"
          ? layoutCommunity(nodes)
          : layoutTrail(nodes, edges, isCycle);
    }

    const cut = Math.floor(db.threshold);
    const shownMembers = nodes.filter(x => A[x]?.group === cur.group).length;
    const totalMembers = db.communities[cur.group][0];
    const commFilters = mode === "Community"
      ? `<div class="twZoomCtrls" role="group" aria-label="Filter linked group edges">
          <button type="button" class="${state.commFilter === "all" ? "is-on" : ""}" onclick="twSetCommFilter('all')">All</button>
          <button type="button" class="${state.commFilter === "cross" ? "is-on" : ""}" onclick="twSetCommFilter('cross')">Cross-group</button>
          <button type="button" class="${state.commFilter === "high" ? "is-on" : ""}" onclick="twSetCommFilter('high')">High-risk</button>
        </div>`
      : "";

    return `<div class="graph twGraphWrap">
      <div class="twGraphBar">
        <div class="legend">
          <span title="Risk score ${HIGH_CUT} to 100"><i style="background:#ff9d8a"></i>High (${HIGH_CUT}–100)</span>
          <span title="Risk score ${cut} to ${HIGH_CUT - 1} (above cutoff)"><i style="background:#f0b84a"></i>Moderate (${cut}–${HIGH_CUT - 1})</span>
          <span title="Risk score below cutoff (${db.threshold.toFixed(1)})"><i style="background:#4fd1c5"></i>Low (&lt;${cut})</span>
          <span class="twSep" aria-hidden="true">|</span>
          ${mode === "Links"
            ? `<span class="twLineKey"><em class="kDash"></em>Shared link (not a payment)</span>`
            : `<span class="twLineKey"><em class="kSolid"></em>Same group</span><span class="twLineKey"><em class="kDash"></em>Cross-group</span>`}
          ${mode === "Community" ? `<span class="twLegendHint">${shownMembers} / ${totalMembers} in C${cur.group}</span>` : ""}
        </div>
        <div class="row" style="gap:6px">
          ${commFilters}
          <div class="twZoomCtrls" role="group" aria-label="Graph zoom controls">
            <button type="button" aria-label="Zoom out" onclick="twGraphZoom(0.82)">−</button>
            <button type="button" aria-label="Zoom in" onclick="twGraphZoom(1.22)">+</button>
            <button type="button" onclick="twGraphReset()">Fit</button>
          </div>
        </div>
      </div>
      <div class="twCanvasShell">
        <svg id="twSvg" viewBox="0 0 ${W} ${H}" role="group" aria-label="Interactive transaction network graph">${buildSvgContent()}</svg>
        <div id="twInsSlot">${inspectorHtml()}</div>
      </div>
    </div>`;
  };

  function svgPoint(svg, clientX, clientY) {
    const r = svg.getBoundingClientRect();
    return [((clientX - r.left) / r.width) * W, ((clientY - r.top) / r.height) * H];
  }

  document.addEventListener("pointerover", e => {
    if (!e.target.closest?.("#twSvg")) return;
    const node = e.target.closest(".twNode");
    const edge = e.target.closest(".twEdge");
    if (node) applyHoverDim(node.dataset.nkey, null);
    else if (edge) applyHoverDim(null, edge.dataset.ekey);
  });

  document.addEventListener("pointerout", e => {
    if (!e.target.closest?.("#twSvg") || state.drag) return;
    const next = e.relatedTarget?.closest?.(".twNode, .twEdge");
    if (!next) applyHoverDim(null, null);
  });

  document.addEventListener("pointerdown", e => {
    const svg = e.target.closest?.("#twSvg");
    if (!svg) return;
    const [sx, sy] = svgPoint(svg, e.clientX, e.clientY);
    const node = e.target.closest(".twNode");
    const edge = e.target.closest(".twEdge");
    if (node) {
      const id = node.dataset.nkey;
      state.drag = { type: "node", id, startX: sx, startY: sy, orig: [...state.pos[id]], moved: false };
      svg.setPointerCapture?.(e.pointerId);
    } else if (edge) {
      state.selected = { type: "edge", key: edge.dataset.ekey };
      refreshGraphDom();
    } else {
      state.drag = { type: "pan", startX: sx, startY: sy, orig: { ...state.pan }, moved: false };
      svg.setPointerCapture?.(e.pointerId);
    }
  });

  document.addEventListener("pointermove", e => {
    if (!state.drag) return;
    const svg = document.getElementById("twSvg");
    if (!svg) { state.drag = null; return; }
    const [sx, sy] = svgPoint(svg, e.clientX, e.clientY);
    const dx = sx - state.drag.startX, dy = sy - state.drag.startY;
    if (Math.hypot(dx, dy) > 3) state.drag.moved = true;
    if (state.drag.type === "node") {
      state.pos[state.drag.id] = [state.drag.orig[0] + dx / state.zoom, state.drag.orig[1] + dy / state.zoom];
      refreshGraphDom();
    } else {
      state.pan.x = state.drag.orig.x + dx;
      state.pan.y = state.drag.orig.y + dy;
      const vp = document.getElementById("twViewport");
      if (vp) vp.setAttribute("transform", `translate(${state.pan.x.toFixed(1)} ${state.pan.y.toFixed(1)}) scale(${state.zoom.toFixed(3)})`);
    }
  });

  document.addEventListener("pointerup", () => {
    if (!state.drag) return;
    const d = state.drag;
    state.drag = null;
    if (d.type === "node" && !d.moved) {
      state.selected = { type: "node", key: d.id };
      refreshGraphDom();
    } else if (d.type === "pan" && !d.moved && state.selected) {
      state.selected = null;
      refreshGraphDom();
    }
  });

  document.addEventListener("wheel", e => {
    const svg = e.target.closest?.("#twSvg");
    if (!svg) return;
    e.preventDefault();
    window.twGraphZoom(e.deltaY < 0 ? 1.12 : 0.89);
  }, { passive: false });

  document.addEventListener("keydown", e => {
    const node = e.target.closest?.(".twNode");
    if (!node) return;
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      state.selected = { type: "node", key: node.dataset.nkey };
      refreshGraphDom();
    }
  });
})();
