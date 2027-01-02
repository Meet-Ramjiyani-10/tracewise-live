# Investigator walkthrough

[Live dashboard](https://tracewise-desk.vercel.app/) · [Project overview](../README.md)

## Reproduce the video

1. Download [Tracewise-Demo-Ledger.csv](../samples/Tracewise-Demo-Ledger.csv) and [Tracewise-Demo-Labels.csv](../samples/Tracewise-Demo-Labels.csv) using GitHub’s **Download raw file** button. The ledger reconstructs the recorded seed 41 test period from the saved casebook, preserving transfer IDs and row order. The labels come separately from the synthetic generator.
2. Open **Import ledger**, choose the ledger, keep the 45-minute window, fan threshold of 3 and device signals enabled, then run the investigation. Expect 13,325 transfers, 667 accounts and 85 alerts. Search for A2333 and check its 86.04 score.
3. Choose **Evaluate labels** and select the labels file. Expect 59 correct alerts, 26 false alerts, 13 missed positives and 569 correctly unflagged accounts. The false-positive rate is 26 out of 595 legitimate accounts. The fraction of alerts that were incorrect is 26 out of 85.
4. Use **Restore sample** for the named legitimate controls and built-in model comparisons. The full training and evaluation ledger in `transfers.csv` covers a longer period and will produce different results.

| Video position | Evidence to check |
| --- | --- |
| 0:14 | Import the held-out synthetic transfers. Labels stay out of scoring. |
| 0:33 | Follow A2333 → A2334 → A2335 → A2336 → A2333. The observed payments are ₹10,000, ₹9,800, ₹9,600 and ₹9,200. |
| 0:50 | Unknown opening balances limit what can be attributed to the original transfer. |
| 1:07 | Replay the evidence and remove the final return. Check which other signals still justify review. |
| 1:42 | A2342 receives ₹27,782 on T13074. It forwards ₹27,226.36 across T13075–T13077, or 98% of the credit. ₹26,392.90 converges at A2346. |
| 2:06 | Payroll account A2574 pays 32 recipients and remains below the review cutoff. |
| 2:22 | Compare the synthetic metrics with the [fixed-budget analysis](validation.md#fixed-review-budget). |
| 2:38 | The analyst requests records and explains which evidence is missing. |
| 2:54 | Inspect the exported case JSON and GraphML network. |

## Try your first investigation

The [live dashboard](https://tracewise-desk.vercel.app/) opens directly in the review queue. No account or upload is required. Use the bundled synthetic ledger for the following walkthrough before switching datasets.

| Step | What to open | What to verify |
|---|---|---|
| 1. Inspect an alert | Search **A2333** and open **Money Trail** | Replay the four payments. ₹9,200 returns in eight minutes. Inspect the reasons for review and possible innocent explanations. |
| 2. Follow a split | Open **A2342** in the network view | Follow three outgoing branches to **A2346**. Check the timestamps and amounts against the transfers. |
| 3. Check a legitimate account | Open **Legitimate lookalikes → A2574** | This synthetic payroll account scores 4.38, below the 35.03 cutoff, despite paying multiple recipients. |
| 4. Check the detector | Review the [held-out results](../eval/metrics.json) | On seed 41, 59 of 85 alerts were correct (69.4% precision). The model found 59 of 72 planted positives (81.9% recall) and flagged 26 of 595 legitimate accounts (4.4% false-alert rate). |

The team generated this dataset with [generate.py](../generate.py). These figures describe one synthetic test period. See [the benchmark comparison](validation.md) for variation across runs and transfer to another dataset.

### Try a smaller ledger

Select **Try a case** to load eight payments across seven accounts. Open account **001** and follow the first three rows of [challenge.csv](../samples/challenge.csv).

| Minute | Transfer | Amount | What changed |
|---|---|---:|---|
| 1 | 001 → 02 | ₹100 | The starting payment leaves 001. |
| 2 | 02 → 03 | ₹95 | 02 sends an amount equal to 95% of the previous credit. |
| 3 | 03 → 001 | ₹94 | A payment returns to the starting account. |

1. **Replay the trail.** In **Money Trail**, follow the arrows and timestamps. Switch to the network view to see the loop. Compare it with account **04**, which sends ₹60 and ₹40 through different accounts that both pay **07**.
2. **Test the alert.** In **Evidence lab**, omit payment **T2**, the ₹94 return. Compare the loop length and score with the original. You have changed the evidence for one experiment. The original ledger stays intact.
3. **Test the funding assumption.** On the original case, open **Source of funds**. Start with **Unknown**. Then set the extra funds at account **03** to ₹0 and finally ₹94. In the trail-only scenario, the minimum contribution from the original payment falls from ₹94 to ₹0. Other accounts start at the minimum needed to cover recorded debits. The full-ledger option also considers other activity.
4. **Check against known labels.** Select **Evaluate labels** and supply [practice-labels.csv](../samples/practice-labels.csv). The labels are used for evaluation only. Export any notes before choosing **Restore sample**.

### Explore the larger sample

Return to **Queue** with **Restore sample**. The bundled test period contains **13,325 transfers, 667 accounts and 85 alerts**. If an account is missing from the queue, change the status filter to **All accounts** or open **Legitimate lookalikes** for the controls.

| Search in Queue | What to look for |
|---|---|
| **A2333** | Open **Money Trail → Replay**. Compare the score of **86.04** with the **35.03** review cutoff. Use **Evidence lab → Rebuild timeline** to see when the score first crossed it. |
| **A2342** | Follow the ₹27,782 credit. Three outgoing payments total ₹27,226.36. The branches converge at **A2346**, which receives ₹26,392.90. |
| **A2573** and **A2574** | Compare merchant collections and payroll distribution with suspicious fan-in and fan-out patterns. |
| **A2575** and **A2576** | Examine recurring rent payments and shared household access. These illustrate why repeated contacts and shared devices need context. |

Use **/** to search, **J** and **K** to move through the queue, **Enter** to open a case and **Esc** to go back.

## What the investigation desk shows

| Tool | How to use it |
|---|---|
| **Queue and Case** | Filter ranked accounts by pattern. Read the automatic summary, compare reasons for review with legitimate explanations and inspect the underlying transfers. |
| **Network, Linked entities and Community** | Separate money moving between accounts from shared devices and beneficiaries. Explore groups of frequently connected accounts and inspect neighbour influence. |
| **Evidence lab** | Reconstruct scores using only events available at each step. Omit a transfer, vary the search window from 10 to 90 minutes, hide device links or compare the separately trained no-device and challenger models. This is retrospective replay. |
| **Attribution explorer** | Compare a first-in, first-out allocation with minimum and maximum feasible contributions from a selected payment. |
| **Review and export** | Record a decision and supporting reason. Export case data as JSON, the current graph as GraphML or tabular data as CSV. Optional PostgreSQL storage enables saved history and PDF reports. |

### From alert to decision

1. **Check the observation.** On A2333, the gaps are 2, 2 and 4 minutes. The displayed 98%, 98% and 96% compare each payment with the preceding one. They describe the trail. They do not mean A2333 itself forwarded each payment.
2. **Challenge the explanation.** Compare **Hide device links**, which changes the input relationships, with **No-device model**, which uses a separately trained classifier. Neither experiment changes the underlying case.
3. **Record the next step.** For an unexplained return, use **Need information** and request opening balances and refund references. Use **Escalate** for further investigation or **Dismiss** with a reason. Save or export the notes before switching datasets.

### What “not yet moved” means

The first-in, first-out (FIFO) estimate assigns outgoing payments to the oldest observed incoming amounts first. It uses file order for ties and allows unobserved funds to cover shortfalls. The amount left is an estimate under that convention. It does not tell you the actual account balance or how much money can be recovered. Traces starting from different payments can overlap, so avoid adding them together.

The funding solver asks a different question. Given complete records, known opening balances, one currency and no overdrafts, what is the smallest and largest contribution consistent with the ledger? It uses flow constraints in integer paise. If balances are unknown, request those records before drawing a conclusion.
