# Detection and evaluation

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

**Optional model experiment** · The live dashboard uses the release model. After setup, run `python score_flow.py samples/challenge.csv comparison.csv` to compare it with the experimental classifier on the same payments. See [results and reproduction steps](../MODEL-RESULTS.md).

Across ten synthetic runs, adding graph and device information raised average recall from **49.3% to 69.7%**. It also raised the false-alert rate from **0.8% to 1.8%**. Analysts would catch more planted cases and review more legitimate accounts. Performance dropped sharply on a separate simulator.

**Precision** measures how many alerts match planted positives. **Recall** measures how many planted positives were found. **False-alert rate** measures the share of legitimate accounts flagged. F1 balances precision and recall. PR-AUC summarises the precision–recall curve across thresholds.

### Ten synthetic runs

The [multi-seed benchmark](../eval/multiseed.json) reports mean ± standard deviation. Training uses days 1–24, validation days 25–42 and testing days 43–60. The splits keep planted rings separate. Each learned model uses its own validation F1 cutoff.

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

On the [seed 41 holdout](../eval/metrics.json), the full model flagged 85 accounts. Of those, 59 were planted positives and 26 were legitimate. It missed 13 planted positives. The four legitimate examples above are regression checks. Payroll and family examples informed development, so they cannot serve as independent validation.

### Fixed review budget

If an analyst opens exactly 50 accounts, how often does a planted account appear? Sort all 667 held-out accounts by descending score for each model. Take the first 50 even when the threshold would suggest a different queue size. Join the synthetic labels only after ranking. No scores tie across the 50th position.

| Model | Planted positives | Legitimate accounts | Precision at 50 | Recall at 50 |
| --- | ---: | ---: | ---: | ---: |
| Behaviour | 35 | 15 | 70% | 48.6% |
| Graph and behaviour without device features | 38 | 12 | 76% | 52.8% |
| Graph and behaviour with device features | 41 | 9 | 82% | 56.9% |

The full model reaches six more planted accounts at this budget. The advantage depends on the budget. At ten reviews both behaviour alone and the full model find ten positives. At their own validation cutoffs the full model flags 26 legitimate accounts versus five for behaviour alone. Extra recall therefore comes with additional review work when using those cutoffs.

[Saved scores](../models/metrics.json) · [Independent label file](../samples/Tracewise-Demo-Labels.csv) · [Verification code](../tests/test_release.py)

Run `python -m pytest -q tests/test_release.py` from the repository root. The test scores the uploaded ledger before opening the label file. It also checks the fixed-budget results against the saved ranking for each model. These are retrospective synthetic measurements. No analyst time savings or fraud losses prevented were measured.

**[45 vs 90 minutes and PaySim](experiments.md)**

The wider window caught more delayed synthetic activity but added 38 false alerts on the demo with no extra detections. The default stays at 45 minutes. Both models missed all 271 proxy-positive senders in the first-day PaySim subset.

### Where it struggles

- **Slower movement.** In the [stress tests](../eval/stress.json), the full model found 117 of 117 planted positives in the mixed-activity scenario but only 36 of 117 with 16–28 minutes between hops. Rapid-transfer features use a ten-minute window.
- **Different data.** The [IBM HI-Small daily check](../eval/ibm_daily.json) scanned 5,078,345 synthetic rows and evaluated 169,763 eligible INR transfers across 11,557 senders. The model found **1 of 140 proxy-positive senders** and flagged 34 others incorrectly. The sender labels and simulator differ from training. This result does not support real-world deployment.
- **Scale.** Recorded runs took 1.44 seconds for the roughly 40,000-transfer synthetic pipeline and 15.69 seconds for the IBM daily check. These are individual timings. The [separate DuckDB graph benchmark](../docs/deployment.md) excludes detection, scoring and display.
