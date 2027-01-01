# Tracewise | Round 2 demonstration, benchmarks and limits

Use only synthetic data. Incursion clarified that no organizer common graph will be supplied. Evaluation labels stay strictly separate from scoring inputs.

## Four-minute demo script

1. **0:00–0:25 — Problem & Data:** Open `Data` and `Queue`. Mention synthetic INR cohorts, ring-disjoint splits, no login required, and that alerts prioritise review rather than prove wrongdoing.
2. **0:25–0:50 — Try a case:** Click **Try a case** (`challenge.csv`) to prove live upload scoring flags the 3-account loop (`001`, `02`, `03`), then **Challenge evidence** → exclude `T2` to watch the loop vanish. Click **Restore sample**.
3. **0:50–1:30 — `A2333` circular flow:** Open `A2333` from `Queue` (note breadcrumb `Queue / A2333`). Show plain-language **Automatic case summary**, **Money Trail** (`Time scale` toggle + **Replay**), **Why flagged** next to **What could explain it**, **Linked entities**, **Community**, **Influence** (0/667 non-monotonic!), and active-view **GraphML** export.
4. **1:30–2:10 — Evidence lab (batched past-only replay):** Click **Evidence lab** → **Rebuild timeline**. Highlight that `A2333` stays at **0.58** after the first ₹10,000 transfer, climbs to **20.70** at hop 2, and jumps to **88.24** at hop 3 — **zero single-transfer peak shortcut**. Click **No-device model** (**80.48**, still flagged without device links).
5. **2:10–2:40 — Funding uncertainty & `A2342`:** Open **How much could be the same money?** (show refusal to guess missing opening balances + requested next records), then inspect `A2342` split-and-merge (3 branches converging at `A2346`, `passThrough = 0.98`).
6. **2:40–3:05 — Legitimate lookalikes:** Open **Legitimate lookalikes** (`2×2` grid). All four controls (`merchant`, `payroll`, `landlord`, `family`) stay below cutoff with negative SHAP drivers shown directly on each card.
7. **3:05–4:00 — Validation:** Show **10-seed benchmark (mean ± std)**, **seed 41 ablation** (Rules → Rules+graph → Behaviour → No-device → Full), **5 vs 8 of 15** distinct networks in 10 reviews (+60% coverage, 2 extra false alerts), decoupled **Stress tests** (`0/300` large buyers flagged), honest **IBM HI-Small** check (`1/140`, `15.69 s` end-to-end), and full-pipeline timings.

## Honest limitations

- **Slow transfers:** 16–28 min hops exceed the 10-min rapid window (`36/117` recall on stress tests).
- **Merge feeders:** Only consolidation hubs exhibit cumulative-inflow pass-through (`4/15` merge participants alerted on seed 41); feeder senders appear in the same network trail case.
- **External generalization:** IBM HI-Small yielded `1/140` proxy-positive detections (`34` FP, `15.69 s`). Real-bank transfer is unproven.
- **Interactive scale:** Full pipeline runs in `1.44 s` on 40k synthetic rows and `15.69 s` on 169k daily-split IBM rows. Interactive upload is capped at 8 MB / 60,000 rows (`413` above 10 MB HTTP body).
