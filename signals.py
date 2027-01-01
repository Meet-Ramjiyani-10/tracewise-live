from bisect import bisect_left, bisect_right
from collections import defaultdict
import networkx as nx

MAX_BRANCH_CHECKS = 400


def enrich(data):
    """Attach split-merge trails, roles, structured evidence/counter-evidence, and trail cases.

    Idempotent: re-running enrich(data) will not duplicate tags.
    Bounded: avoids O(deg^3) blowups on high-degree hubs and checks amount consistency.
    """
    E = data['events']
    A = data['accounts']
    window = data.get('window', 45)
    fan = data.get('fan', 3)
    data.setdefault('tx', [f'T{i + 1}' for i in range(len(E))])

    # Pre-index outgoing edges and times once per account.
    outs_by = {}
    out_times_by = {}
    for a, v in A.items():
        oo = [i for i in v['ids'] if E[i][0] == a]
        outs_by[a] = oo
        out_times_by[a] = [E[i][3] for i in oo]

    splits = {}
    for a, v in A.items():
        if v['f']['fanOut'] < 2:
            continue
        outs = outs_by[a]
        # Skip extreme broadcast hubs (e.g., massive payroll blasts) to avoid stalling.
        if len(outs) > 120:
            continue
        ids = v['ids']
        v['cross'] = [i for i in ids if A[E[i][0]]['group'] != A[E[i][1]]['group']]
        budget = MAX_BRANCH_CHECKS
        t_list = out_times_by[a]
        for idx_i, i in enumerate(outs):
            if budget <= 0:
                break
            t = E[i][3]
            hi = bisect_right(t_list, t + window)
            routes = defaultdict(dict)
            for j in outs[idx_i:hi]:
                if budget <= 0:
                    break
                b = E[j][1]
                t_j = E[j][3]
                b_outs = outs_by.get(b)
                if not b_outs or len(b_outs) > 120:
                    continue
                b_times = out_times_by[b]
                k_lo = bisect_left(b_times, t_j)
                k_hi = bisect_right(b_times, t + window)
                for k in b_outs[k_lo:k_hi]:
                    if k <= j:
                        continue
                    budget -= 1
                    y = E[k][1]
                    if y != a:
                        routes[y].setdefault(b, (j, k))
                    if budget <= 0:
                        break
            for dest, branches in routes.items():
                if len(branches) < 2:
                    continue
                pairs = list(branches.values())
                sent = round(sum(E[j][2] for j, _ in pairs), 2)
                merged = round(sum(E[k][2] for _, k in pairs), 2)
                # Amount-consistency gate: prevents unrelated small/large payments being mislabelled as split-and-merge.
                if sent <= 0 or not (0.5 <= merged / sent <= 1.25):
                    continue
                start = min(E[j][3] for j, _ in pairs)
                end = max(E[k][3] for _, k in pairs)
                prior = [z for z in ids if E[z][1] == a and end - window <= E[z][3] <= start and z < min(j for j, _ in pairs)]
                seed = prior[-1:]
                route = sorted(seed + [z for pair in pairs for z in pair])
                obj = dict(
                    ids=route, origin=a, dest=dest, n=len(pairs),
                    credit=E[seed[0]][2] if seed else None,
                    sent=sent, merged=merged,
                )
                for x in {z for idx in route for z in E[idx][:2]}:
                    if x not in splits or splits[x]['n'] < obj['n']:
                        splits[x] = obj

    graph = nx.Graph()
    tx_names = data['tx']
    for a, v in A.items():
        ids = v['ids']
        if 'cross' not in v:
            v['cross'] = [i for i in ids if A[E[i][0]]['group'] != A[E[i][1]]['group']]
        f = v['f']
        tags = v['tags']
        if 'Cycle' in tags:
            tags[tags.index('Cycle')] = 'Circular flow'
        if a in splits:
            v['split'] = splits[a]
            if 'Split and merge' not in tags:
                tags.insert(0, 'Split and merge')
            if not f['cycle']:
                v['path'] = splits[a]['ids']

        v['role'] = (
            'Distributor' if a in splits and splits[a]['origin'] == a
            else 'Collector' if a in splits and splits[a]['dest'] == a
            else 'Loop participant' if f['cycle']
            else 'Relay candidate' if f['hops'] and f['passThrough'] >= 0.85
            else 'Fan-out source' if f['fanOut'] >= fan
            else 'Receiving hub' if f['fanIn'] >= fan
            else 'Counterparty'
        )

        # Structured, verifiable reasons (with tx IDs) and counter-evidence (SKILL.md #6).
        reasons = []
        counter = []
        path_tx = [tx_names[i] for i in v['path'][:12]]
        if a in splits:
            sp = splits[a]
            reasons.append(dict(
                code='SPLIT_MERGE',
                tx_ids=[tx_names[i] for i in sp['ids'][:12]],
                text=f"{sp['n']} routes converge at {sp['dest']} ({sp['sent']:,.2f} sent, {sp['merged']:,.2f} converged).",
            ))
        if f['cycle']:
            span = E[v['path'][-1]][3] - E[v['path'][0]][3] if v['path'] else 0
            reasons.append(dict(
                code='CYCLE',
                tx_ids=path_tx,
                text=f"{int(f['cycle'])} transfers form a closed loop in {span} min.",
            ))
        if f['passThrough'] >= 0.8:
            reasons.append(dict(
                code='PASS_THROUGH',
                tx_ids=[tx_names[i] for i in ids[-8:]],
                text=f"Matched outgoing amount reached {f['passThrough']*100:.0f}% of a preceding credit within 10 min.",
            ))
        elif 'Rapid' in tags:
            reasons.append(dict(
                code='RAPID_TRAIL',
                tx_ids=path_tx,
                text='Linked to a trail with rapid forwarding; this account itself had lower direct pass-through.',
            ))
        if f['fanOut'] >= fan:
            reasons.append(dict(code='FAN_OUT', tx_ids=[tx_names[i] for i in outs_by[a][:8]], text=f"Paid {int(f['fanOut'])} distinct recipients inside the {window}-min window."))
        if f['fanIn'] >= fan:
            inc_ids = [i for i in ids if E[i][1] == a]
            reasons.append(dict(code='FAN_IN', tx_ids=[tx_names[i] for i in inc_ids[:8]], text=f"Received from {int(f['fanIn'])} distinct senders inside the {window}-min window."))
        if v['peers']:
            reasons.append(dict(code='SHARED_DEVICE', tx_ids=[], text=f"{len(v['peers'])} other sender(s) share a recorded device ID. Ownership unverified."))

        outs = outs_by[a]
        repeat_out = len(outs) - len({E[i][1] for i in outs})
        ins = [i for i in ids if E[i][1] == a]
        repeat_in = len(ins) - len({E[i][0] for i in ins})
        if repeat_out >= 2:
            counter.append(dict(code='REPEAT_PAYEES', text=f"{repeat_out} of {len(outs)} outgoing transfers revisit prior recipients (possible recurring business or family)."))
        if repeat_in >= 2:
            counter.append(dict(code='REPEAT_SENDERS', text=f"{repeat_in} of {len(ins)} incoming transfers come from repeat senders (possible regular customers, tenants, or payroll)."))
        if f['age'] >= 1440 * 7:
            counter.append(dict(code='LONG_SPAN', text=f"Observed over {f['age']//1440:.0f} days ({len(ids)} transfers), not a single-day burst account."))
        if not f['cycle']:
            counter.append(dict(code='NO_CYCLE', text='No 3-to-6 transfer closed loop found within the search window.'))
        if f['passThrough'] < 0.5:
            counter.append(dict(code='LOW_PASS_THROUGH', text=f"Account-level matched pass-through stayed at {f['passThrough']*100:.0f}% within 10 min."))
        if v['peers']:
            counter.append(dict(code='SHARED_ACCESS_BENIGN', text='Shared device access can reflect a household, shop counter, or workplace.'))
        if len(ins) >= 15 and f['passThrough'] < 0.5:
            counter.append(dict(code='MERCHANT_LIKE', text='High count of incoming payments with low immediate forwarding resembles merchant collections.'))
        if len(outs) >= 15 and f['dwell'] > 10:
            counter.append(dict(code='PAYROLL_LIKE', text='High count of outgoing payments without rapid matched inflow resembles batch disbursements or payroll.'))
        if not counter:
            counter.append(dict(code='CHECK_CONTEXT', text='Check settlement references, invoices, or refund records before escalating.'))

        v['reasons'] = reasons
        v['counter_evidence'] = counter

        if v['path']:
            graph.add_edges_from((a, i) for i in v['path'])
            if a in splits:
                graph.add_edges_from((a, i) for i in splits[a]['ids'])

    data['cases'] = []
    for g in nx.connected_components(graph):
        ids = sorted(i for i in g if isinstance(i, int))
        members = sorted({x for i in ids for x in E[i][:2]}, key=lambda x: (-A[x].get('score', 0), x))
        data['cases'].append(dict(key=tx_names[ids[0]], ids=ids, members=members))
    data['cases'].sort(key=lambda c: -A[c['members'][0]].get('score', 0))
