import random
import pandas as pd


def generate(seed=27, n=2000, count=40000, ring_ids=None):
    """Generate synthetic INR transfers with balanced devices/amounts and active-window placement."""
    r = random.Random(seed)
    rows = []
    truth = []
    all_devices = {}
    for period, (start, end) in enumerate([(0, 24), (24, 42), (42, 60)]):
        ids = [f'A{j + 1000}' for j in range(n * period // 3, n * (period + 1) // 3)]
        devices = {a: 'D' + a[1:] for a in ids}
        groups = {a: ('ordinary', 'peer') for a in ids}

        # Occasional legitimate household device pairs among ordinary accounts (~10%)
        for idx in range(520, min(len(ids) - 1, 580), 2):
            devices[ids[idx + 1]] = devices[ids[idx]]

        def add(a, b, v, t, ben=None):
            rows.append([a, b, round(v, 2), t, ben or 'B' + b[1:]])

        t0 = start * 1440
        t_hi = (end - 1) * 1440
        # Background includes ~6% legitimate larger transfers so peak amount alone is not a shortcut.
        for _ in range(count // 3 - 340):
            a, b = r.sample(ids, 2)
            if r.random() < 0.06:
                amt = r.randrange(8000, 36000)
            else:
                amt = r.choice([r.randrange(100, 3000), r.randrange(40, 650), r.randrange(50, 1400)])
            add(a, b, amt, r.randrange(t0, t_hi))

        # 15 planted groups (g=0..14) + 10 benign lookalikes (g=15..24), all inside the active window.
        for g in range(25):
            q = ids[g * 8:g * 8 + 8]
            kind = ['ring', 'split', 'merge', 'rapid', 'chain'][g % 5]
            t = r.randrange(t0 + 1440, t_hi - 180)
            v = 10000 if g == 0 else r.randrange(9000, 32000)
            planted = g < 15
            if planted:
                flows = [
                    [(0, 1, 1.0), (1, 2, 0.98), (2, 3, 0.96), (3, 0, 0.92)],
                    [(0, 1, 1.0), (1, 2, 0.38), (1, 3, 0.32), (1, 4, 0.28), (2, 5, 0.37), (3, 5, 0.31), (4, 5, 0.27)],
                    [(2, 1, 0.30), (3, 1, 0.30), (4, 1, 0.40), (1, 5, 0.97)],
                    [(0, 1, 1.0), (1, 2, 0.96)],
                    [(0, 1, 1.0), (1, 2, 0.97), (2, 3, 0.95), (3, 4, 0.93), (4, 5, 0.91)],
                ][g % 5]
                step_gap = 2 if g == 0 else r.choice([0, 1, 2, 3, 4])
            else:
                # Benign lookalikes: similar high amounts & entities, but slower intervals and non-matching onward ratios.
                flows = [
                    [(0, 1, 1.0), (1, 2, 0.55), (2, 3, 0.48), (3, 0, 0.35)],
                    [(0, 1, 1.0), (1, 2, 0.32), (1, 3, 0.25), (1, 4, 0.19), (2, 5, 0.18), (3, 5, 0.14), (4, 5, 0.12)],
                    [(2, 1, 0.28), (3, 1, 0.22), (4, 1, 0.34), (1, 5, 0.42)],
                    [(0, 1, 1.0), (1, 2, 0.46)],
                    [(0, 1, 1.0), (1, 2, 0.62), (2, 3, 0.40), (3, 4, 0.35), (4, 5, 0.28)],
                ][g % 5]
                step_gap = r.randrange(18, 42)

            if planted and ring_ids is not None:
                for u, vv, _ in flows:
                    ring_ids[q[u]] = f'{period}-{g}'
                    ring_ids[q[vv]] = f'{period}-{g}'

            # Balanced device sharing: 8/15 planted (even g) vs 5/10 lookalikes (even g) -> cannot shortcut on device alone.
            share_dev = (g % 2 == 0)
            share_ben = (g % 3 == 0) if planted else (g % 2 == 1)
            for j, (a, b, f) in enumerate(flows):
                extra = 2 if (g == 0 and j == 3) else 0
                add(q[a], q[b], v * f, t + step_gap * j + extra)
                for z in (a, b):
                    groups[q[z]] = (kind if planted else 'lookalike', 'member' if planted else 'peer')
                    if share_dev:
                        devices[q[z]] = 'D' + q[0][1:]
            if share_ben:
                for j in (1, 2, 3):
                    add(q[j], ids[500 + g], 75, t - 30 + j, 'B' + ids[500 + g][1:])

        # Four realistic benign control archetypes (A2573..A2576 in held-out test period).
        for i, kind in enumerate(['merchant', 'payroll', 'landlord', 'family']):
            a = ids[240 + i]
            groups[a] = (kind, 'control')
            for j in range(32):
                b = ids[300 + j]
                t = t0 + 1440 * 3 + 10 * j
                if i == 0:
                    add(b, a, 950 + j, t)
                elif i == 1:
                    add(a, b, 18000 + j * 31, t0 + 5 * 1440 + j)
                elif i == 2:
                    for day in (1, 9, 16):
                        add(ids[300 + j % 5], a, 8000, t0 + day * 1440 + j)
                elif i == 3:
                    devices[ids[350 + j % 4]] = devices[a]
                    add(a, ids[350 + j % 4], 150 + j, t)

        all_devices.update(devices)
        for a in ids:
            truth.append([a, *groups[a], int(groups[a][1] == 'member')])

    df = pd.DataFrame(rows, columns='source target amount minute beneficiary'.split()).sort_values('minute', kind='stable')
    df['device'] = df.source.map(all_devices)
    return df, pd.DataFrame(truth, columns='account scenario role label'.split())
