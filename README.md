# Tracewise

**[Open the live dashboard](https://tracewise-desk.vercel.app/) · [Run locally](#run-locally) · [Benchmark results](#how-well-does-it-work)**

INCURSION 2027 · FZ-2 MuleTrace India · [Round 2 source code](https://github.com/Meet-Ramjiyani-10/tracewise-live/tree/feat/merged-v2) · [Investigation walkthrough](#try-your-first-investigation)

*An investigation desk for potential money-mule networks and layered payments.*

**Tracewise helps fraud analysts follow money across accounts and decide which payment patterns deserve a closer look.** It connects transfers into a timeline, shows why an account was flagged and lets an analyst test whether the finding still holds when the evidence changes.

A **money mule** is someone whose account is used to move illicit funds, sometimes without their knowledge. In **layering**, money passes through several accounts or splits into branches that later converge. An analyst needs to see those relationships and consider ordinary explanations such as refunds, payroll and shared household devices.

Imagine an account sends ₹100. Two minutes later, ₹94 comes back through two other accounts. You can see the loop in the ledger. But how much of that ₹94 came from the original ₹100? If the last sender already had enough money, the answer could be zero.

Tracewise separates three questions. **What happened?** Follow the payments. **Why did the model flag it?** Inspect the signals. **What can we conclude?** Change an assumption and see what still holds.

[Inspect the eight-payment sample ledger](challenge.csv)

> **Research prototype for synthetic INR data only.** Never upload real bank records or personal information. A score prioritises human review. It cannot establish intent, identify a confirmed mule or trigger an account freeze.

![Tracewise showing four linked payments on the A2333 Money Trail, with transaction gaps and evidence for review](docs/investigation.png)

*The bundled A2333 case on this branch. A ₹10,000 transfer is followed by a ₹9,200 return eight minutes later. The arrows show payments, not proof that the same funds travelled the entire route.*

## Try your first investigation

The [live dashboard](https://tracewise-desk.vercel.app/) opens directly in the review queue. No account or upload is required. Use the bundled synthetic ledger for the following walkthrough before switching datasets.

| Step | What to open | What to verify |
|---|---|---|
| 1. Inspect an alert | Search **A2333** and open **Money Trail** | Replay the four payments. ₹9,200 returns in eight minutes. Inspect the reasons for review and possible innocent explanations. |
| 2. Follow a split | Open **A2342** in the network view | Follow three outgoing branches to **A2346**. Check the timestamps and amounts against the transfers. |
| 3. Check a legitimate account | Open **Legitimate lookalikes → A2574** | This synthetic payroll account scores 4.38, below the 35.03 cutoff, despite paying multiple recipients. |
| 4. Check the detector | Review the [held-out results](eval/metrics.json) | On seed 41, 59 of 85 alerts were correct (69.4% precision). The model found 59 of 72 planted positives (81.9% recall) and flagged 26 of 595 legitimate accounts (4.4% false-alert rate). |

The team generated this dataset with [generate.py](generate.py). These figures describe one synthetic test period. See [the benchmark comparison](#how-well-does-it-work) for variation across runs and transfer to another dataset.

### Try a smaller ledger

Select **Try a case** to load eight payments across seven accounts. Open account **001** and follow the first three rows of [challenge.csv](challenge.csv).

| Minute | Transfer | Amount | What changed |
|---|---|---:|---|
| 1 | 001 → 02 | ₹100 | The starting payment leaves 001. |
| 2 | 02 → 03 | ₹95 | 02 sends an amount equal to 95% of the previous credit. |
| 3 | 03 → 001 | ₹94 | A payment returns to the starting account. |

1. **Replay the trail.** In **Money Trail**, follow the arrows and timestamps. Switch to the network view to see the loop. Compare it with account **04**, which sends ₹60 and ₹40 through different accounts that both pay **07**.
2. **Test the alert.** In **Evidence lab**, omit payment **T2**, the ₹94 return. Compare the loop length and score with the original. You have changed the evidence for one experiment. The original ledger stays intact.
3. **Test the funding assumption.** On the original case, open **Source of funds**. Start with **Unknown**. Then set the extra funds at account **03** to ₹0 and finally ₹94. In the trail-only scenario, the minimum contribution from the original payment falls from ₹94 to ₹0. Other accounts start at the minimum needed to cover recorded debits. The full-ledger option also considers other activity.
4. **Check against known labels.** Select **Evaluate labels** and supply [practice-labels.csv](practice-labels.csv). The labels are used for evaluation only. Export any notes before choosing **Restore sample**.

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

## Run locally

Use **Python 3.13**. The repository includes trained models and a sample casebook. You can explore them without training a model, configuring a database or obtaining an API key. The hosted build uses application revision [6ddf863](https://github.com/Meet-Ramjiyani-10/tracewise-live/commit/6ddf863) from `feat/merged-v2`. Vercel serves the dashboard, Hugging Face Spaces runs the FastAPI backend and Neon PostgreSQL stores case revisions. The first API request after inactivity may take longer. Saved cases are scoped to the current browser workspace.

~~~powershell
git clone --branch feat/merged-v2 https://github.com/Meet-Ramjiyani-10/tracewise-live.git
cd tracewise-live
python -m venv .venv
.venv\Scripts\python -m pip install -r requirements.txt
.venv\Scripts\python -m uvicorn server:app --reload
~~~

On macOS or Linux, after cloning and entering the project directory, run

~~~sh
python3.13 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python -m uvicorn server:app --reload
~~~

Open [the local desk](http://127.0.0.1:8000/) or [check server health](http://127.0.0.1:8000/api/health). A response with `dbConfigured: false` is expected without PostgreSQL.

Check [the sample summary](http://127.0.0.1:8000/api/summary) to confirm the bundled dataset loaded. Open [the API explorer](http://127.0.0.1:8000/docs) to inspect request formats. If port 8000 is occupied, append `--port 8012` and open the same paths on port 8012. Stop the server with **Ctrl+C**.

- **Full desk** runs through FastAPI. Use it for live CSV analysis and the Evidence Lab.
- **Offline viewer** is generated by `python build.py`. Open `Tracewise.html` to inspect the bundled sample without the upload or evidence APIs.
- **Persistent records** require a dedicated PostgreSQL connection in `DATABASE_URL`. Keep secrets outside the repository. See [deployment notes](docs/deployment.md) for hosting, storage and server limits.

The server processes uploaded rows. Use synthetic data even for a temporary test. Saved case history is scoped to a browser workspace key. Clearing site storage can remove access. Reviewer aliases are self-reported, so the history is not an authenticated compliance log.

## Import a synthetic ledger

Choose **Import ledger** and map distinct CSV columns. Each row is one transfer. Keep IDs as text to preserve leading zeros. The importer accepts up to **8 MB and 60,000 rows**. Processing time also depends on how densely the accounts are connected.

| Field | Meaning | Example |
|---|---|---|
| source | Sending account, called sender in the practice file | 001 |
| target | Receiving account | 02 |
| amount | Positive INR amount with at most two decimal places | 100.00 |
| minute | Non-negative whole minutes from a shared starting point | 1 |
| device | Sender's synthetic device identifier | D |
| beneficiary | Payee identifier | B |
| tx | Optional unique payment identifier | T0 |

Example input copied from the first three payments in the practice file

~~~csv
sender,target,amount,minute,device,beneficiary,tx
001,02,100,1,D,B,T0
02,03,95,2,D,C,T1
03,001,94,3,D,A,T2
~~~

Use 1–32 letters, digits, underscores or hyphens for identifiers. Preserve distinct transfers between the same accounts. Same-minute events use input order as a tie-breaker, which cannot establish their true order.

Keep ground truth in a separate CSV with **account,label** columns. Use **1** for planted risk and **0** for a legitimate account. For another example, pair [stress.csv](stress.csv) with [stress-labels.csv](stress-labels.csv). The stored benchmark below describes the bundled experiment, not a new upload.

## How detection works

```mermaid
flowchart LR
    A[Synthetic ledger] --> B[FastAPI and pandas validation]
    B --> C[NetworkX graph and timed paths]
    C --> D[XGBoost account scoring]
    D --> E[Investigation queue]
    E --> F[Trail replay and funding analysis]
    F --> G[Analyst decision and export]
    G --> H[(Optional PostgreSQL)]
    D --> I[Evaluation]
    J[Separate account labels] --> I
```

The default path search explores up to six hops and uses a 45-minute window. A bounded search can miss longer or densely connected paths. The graph combines repeated transfers for community analysis and keeps individual timestamps for tracing.

1. **Build the graph.** Accounts are nodes and payments are directed edges with amounts and times. NetworkX and Louvain identify groups of closely connected accounts. Device and beneficiary links provide additional context.
2. **Find patterns.** Time-ordered searches look for loops, rapid onward movement, splits and merges. The pipeline measures how much money passes through, how long it stays and what nearby accounts are doing.
3. **Score accounts.** XGBoost combines account behaviour with graph features. A separate model excludes device features. The 0–100 score ranks review priority and is not a calibrated probability of wrongdoing.
4. **Explain and challenge.** TreeSHAP shows which features raised or lowered a score in log odds. These contributions are associations. Inspect the transactions and rerun the case before deciding what records to request.

## How well does it work?

**Optional model experiment** · The live dashboard uses the release model. After setup, run `python score_flow.py challenge.csv comparison.csv` to compare it with the experimental classifier on the same payments. See [results and reproduction steps](MODEL-RESULTS.md).

Across ten synthetic runs, adding graph and device information raised average recall from **49.3% to 69.7%**. It also raised the false-alert rate from **0.8% to 1.8%**. Analysts would catch more planted cases and review more legitimate accounts. Performance dropped sharply on a separate simulator.

**Precision** measures how many alerts match planted positives. **Recall** measures how many planted positives were found. **False-alert rate** measures the share of legitimate accounts flagged. F1 balances precision and recall. PR-AUC summarises the precision–recall curve across thresholds.

### Ten synthetic runs

The [multi-seed benchmark](eval/multiseed.json) reports mean ± standard deviation. Training uses days 1–24, validation days 25–42 and testing days 43–60. The splits keep planted rings separate. Each learned model uses its own validation F1 cutoff.

| Model | Precision | Recall | False-alert rate | F1 | PR-AUC |
|---|---:|---:|---:|---:|---:|
| Behaviour (7 features) | 88.8% ± 9.4% | 49.3% ± 4.0% | 0.8% ± 0.8% | 63.1% ± 3.5% | 0.615 ± 0.035 |
| Graph + behaviour (no device, 17 features) | 86.4% ± 10.9% | 66.7% ± 7.1% | 1.5% ± 1.4% | 74.5% ± 3.7% | 0.818 ± 0.032 |
| Graph + behaviour (with device, 19 features) | 84.7% ± 11.5% | 69.7% ± 8.1% | 1.8% ± 1.6% | 75.5% ± 4.2% | 0.822 ± 0.031 |

### Comparing detectors on the bundled sample

The dashboard opens on **seed 41**, one repeatable run with 667 held-out accounts and 72 planted positives. Its numbers differ from the ten-run averages above. TP and FP count correct and incorrect alerts. FN and TN count missed positives and correctly unflagged accounts. Rule cutoffs are points. Learned cutoffs use the 0–100 scale.

| Detector | Cutoff | Precision | Recall | False-alert rate | F1 | PR-AUC | TP | FP | FN | TN |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Rules | 2.0 | 60.0% | 45.8% | 3.7% | 52.0% | 0.526 | 33 | 22 | 39 | 573 |
| Rules + graph | 2.0 | 64.3% | 62.5% | 4.2% | 63.4% | 0.707 | 45 | 25 | 27 | 570 |
| Behaviour | 89.47 | 87.5% | 48.6% | 0.8% | 62.5% | 0.564 | 35 | 5 | 37 | 590 |
| Graph + behaviour (no device) | 36.94 | 70.9% | 77.8% | 3.9% | 74.2% | 0.783 | 56 | 23 | 16 | 572 |
| Graph + behaviour (with device) | 35.03 | 69.4% | 81.9% | 4.4% | 75.2% | 0.788 | 59 | 26 | 13 | 569 |

On the [seed 41 holdout](eval/metrics.json), the full model flagged 85 accounts. Of those, 59 were planted positives and 26 were legitimate. It missed 13 planted positives. The four legitimate examples above are regression checks. Payroll and family examples informed development, so they cannot serve as independent validation.

### Where it struggles

- **Slower movement.** In the [stress tests](eval/stress.json), the full model found 117 of 117 planted positives in the mixed-activity scenario but only 36 of 117 with 16–28 minutes between hops. Rapid-transfer features use a ten-minute window.
- **Different data.** The [IBM HI-Small daily check](eval/ibm_daily.json) scanned 5,078,345 synthetic rows and evaluated 169,763 eligible INR transfers across 11,557 senders. The model found **1 of 140 proxy-positive senders** and flagged 34 others incorrectly. The sender labels and simulator differ from training. This result does not support real-world deployment.
- **Scale.** Recorded runs took 1.44 seconds for the roughly 40,000-transfer synthetic pipeline and 15.69 seconds for the IBM daily check. These are individual timings. The [separate DuckDB graph benchmark](docs/deployment.md) excludes detection, scoring and display.

## For contributors

The [synthetic generator](generate.py) creates ordinary activity, injected groups and legitimate lookalikes. [Stress scenarios](eval/stress.py) vary transfer speed and device sharing. [IBM HI-Small](https://www.kaggle.com/datasets/ealtman2019/ibm-transactions-for-anti-money-laundering-aml) is an external synthetic benchmark. Its raw records are not bundled. None of these datasets represents real Indian UPI activity.

| Area | Start here |
|---|---|
| Server and imports | [server.py](server.py), [adapter.py](adapter.py), [investigation.py](investigation.py) |
| Training and detection | [generate.py](generate.py), [pipeline.py](pipeline.py), [signals.py](signals.py) |
| Interface and graph | [build.py](build.py), [ui.html](ui.html), [desk.js](desk.js), [network.js](network.js), [lab.js](lab.js) |
| Funding and records | [fifo.js](fifo.js), [ledger.js](ledger.js), [records.py](records.py), [report.py](report.py) |

Activate the virtual environment and install Node.js for the JavaScript checks. Run the tests from the repository root.

~~~sh
python -m pytest -q
node test-ledger.js
node test-fifo.js
~~~

To regenerate the synthetic experiment, back up the current models, sample data and evaluation files first. The following commands overwrite generated artifacts. The external IBM dataset is separate.

~~~sh
python pipeline.py
python eval/run.py
python eval/stress.py
python eval/multiseed.py
python build.py
~~~
