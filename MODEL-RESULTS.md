# Tracewise model experiment

The frozen challenger improves screening on the team simulator. Keep the existing demo model in place. The challenger still misses many slow transfers and almost all IBM proxy positives. No deployment or UI changes are included.

## Paired evaluation

[Results by seed](experiment/paced_paired.json) compare the same fixed release model and fixed candidate on ten new simulated ledgers (seeds 801–810, days 43–60). Each has 667 accounts and 72 positives. These are new draws of the same scenario templates, not independent real-world validation. The older README benchmark retrained models for each seed. Do not compare those averages directly.

| Mean across ten ledgers | Release | Candidate |
|---|---:|---:|
| Precision | 72.24% | 86.75% |
| Recall | 77.92% | 96.25% |
| F1 | 74.77% | 91.15% |
| False-positive rate | 3.76% | 1.82% |
| PR area | 0.820 | 0.959 |
| True positives among first 50 reviews | 44.8 | 48.3 |

F1 improved on all ten ledgers. The familiar seed 41 casebook is a regression check only. Its 667 release scores were reproduced within numerical tolerance. At their respective validation cutoffs, the release found 59 of 72 positives with 26 false alerts and the candidate found 72 with 20 false alerts. All four named legitimate controls stayed below the new threshold.

## What changed

The existing account features are supplemented by 10- and 90-minute flow matches. At a relay, compare incoming and outgoing totals for contiguous one-to-many or many-to-one groups of up to five payments per side. Assign participants the strongest smaller-total / larger-total ratio in each window. Exclude direct refunds. Same-minute ordering follows input order. This measures gross similarity at window close, not attribution or real-time detection.

The first validation winner failed the slow stress test (0/117). We rejected it. The second experiment trained on five synthetic training cohorts with all elapsed times scaled by 1, 1, 4, 8 and 12. Four separate validation ledgers selected the feature set and F1 cutoff. See [configuration](experiment/paced.json). Scaling also changes background density. Improvements cannot be attributed to the new features alone. The frozen candidate uses 21 features and an uncalibrated cutoff of 18.13/100. Never apply the old cutoff to it.

## Limits and release decision

- On fresh mixed stress seeds 1101–1103 both found 117/117. False alerts rose from 7 to 9.
- With 16–28 minute delays both found 41/117. False alerts rose from 5 to 9. Slow-flow ranking improved but detection at the frozen cutoff did not.
- [IBM daily check](experiment/paced_external.json) used 169,763 eligible INR transfers from a different simulator. Both found 1/140 proxy-positive senders. False alerts rose from 34 to 35. Device IDs were unavailable and replaced by distinct placeholders to reproduce the original protocol. Sender labels are proxies derived from transaction labels.
- Keep this model experimental. Before promotion, evaluate independent scenario families, tune using a separate slow-flow validation cohort, test the no-device path and update all app explanations and benchmarks together.

## Run from this directory

Use the project Python environment. To score a synthetic CSV without changing the application, choose a new output filename.

~~~sh
python score_flow.py samples/challenge.csv comparison.csv
python -m pytest -q test_flow.py
~~~

To regenerate experiment artifacts, run the following in order. The last command requires the separate IBM file. The original exploratory experiment can also be evaluated by omitting --paced.

~~~sh
python develop_flow.py
python train_paced.py
python evaluate_flow.py --paced
python evaluate_flow.py --paced ../IBM-HI-Small_Trans.csv
~~~
