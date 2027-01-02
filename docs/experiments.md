# Window sensitivity and external validation

**Release decision.** Keep the 45-minute default and the existing XGBoost model. A 90-minute window finds more delayed patterns in the synthetic stress test, but increases false alerts on the recorded casebook without finding an additional positive. The external PaySim check found zero proxy-positive senders. These results limit the use of Tracewise to an investigative prototype on synthetic data.

## What changes at 90 minutes?

Each row compares the same accounts, transfer order, model weights, score cutoff (35.03/100, rounded) and fan threshold (3). Only the analysis window changes. It affects path searches and fan counts. Rapid pass-through and velocity features still use ten minutes. TP counts correctly flagged planted accounts and FP counts legitimate accounts flagged.

| Synthetic scenario | Planted accounts | 45 min TP | 45 min FP | 90 min TP | 90 min FP |
| --- | ---: | ---: | ---: | ---: | ---: |
| Recorded demo, seed 41 | 72 | 59 | 26 | 59 | 64 |
| Original three seeds, fast | 117 | 117 | 1 | 117 | 4 |
| Original three seeds, delayed | 117 | 36 | 0 | 117 | 3 |
| Ten additional seeds, fast | 390 | 390 | 11 | 390 | 30 |
| Ten additional seeds, delayed | 390 | 116 | 9 | 390 | 30 |

The recorded demo has 595 legitimate accounts. A wider window increases the false-positive rate from 4.4% to 10.8% and lowers precision from 69.4% to 48.0%. In the ten additional delayed simulations, recall rises from 29.7% to 100% with 21 additional false alerts across 4,610 legitimate accounts.

The [generator](../eval/stress.py) places four payments in a delayed loop 16–28 minutes apart, spanning 48–84 minutes. The delayed split-and-merge sequence spans 64 minutes. These templates fit inside 90 minutes by design. The additional seeds change the draws but reuse the templates. They cannot establish detection of multi-hour laundering or performance on unfamiliar networks. Treat a larger window as an analyst sensitivity check.

Reproduce from the repository root after [setup](../README.md#run-locally) with `python eval/window_comparison.py`. The [script](../eval/window_comparison.py) uses seeds 723, 881 and 997, then 9201–9210. [Per-seed counts and path truncation flags](../eval/window_comparison.json) include both windows. No run hit the path cap.

## PaySim transfer check

**Both frozen classifiers raised zero alerts.** On the first 24 simulated hours of [PaySim](https://www.kaggle.com/datasets/ealaxi/paysim1), both missed all 271 senders associated with a fraud-labelled transaction in the selected data. Recall was 0%, the false-positive rate was 0% and precision was undefined because neither classifier flagged an account. Zero false alerts here reflect complete failure to detect positives.

| Model | Highest sender score / 100 | Cutoff / 100 | TP | FP | FN | TN |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Release | 1.21 | 35.03 | 0 | 0 | 271 | 250,799 |
| Without device features | 1.55 | 36.94 | 0 | 0 | 271 | 250,799 |

### Protocol

- Scanned 6,362,620 rows. Selected all 251,083 valid TRANSFER and CASH_OUT rows in steps 1–24, covering 251,070 distinct senders. Other transaction types and later steps are outside the test.
- Used sender and recipient IDs, the original numeric amounts without currency conversion, recipient as beneficiary and unique placeholders for unavailable devices. Each hourly step maps to 60 minutes. Within an hour the file order breaks ties. No invented minute-level timing was added.
- Built 12 independent two-hour graphs to stay within the row cap. Resetting history at block boundaries may lose paths. Each sender counts once, flagged if any block containing its outgoing activity exceeded or met the frozen cutoff. The model received no labels, fraud flags or balance fields.
- After scoring, a sender was proxy-positive if any selected outgoing payment had isFraud equal to 1. This measures transfer to a different label definition. A fraud-labelled transaction does not identify a confirmed mule.

### Why the network signal was weak

Only 13 senders appeared as senders more than once. Just one sender also appeared as a recipient anywhere in the selected slice, and none of the 271 proxy positives did. That leaves no observed receive-and-forward sequence for any proxy-positive sender. Hourly timestamps also cannot resolve ten-minute forwarding. These observations help explain the mismatch but do not isolate a single cause. This experiment is neither an evaluation of all PaySim records nor evidence about Indian UPI data.

Download the original single-CSV ZIP from Kaggle outside the repository. Run `python eval/paysim.py /path/to/paysim1.zip` from the repository root. The [script](../eval/paysim.py) records the input SHA-256, block sizes, scores and error counts in [the result file](../eval/paysim.json). The raw dataset is excluded. No model was trained or tuned on PaySim.

For context, see the [IBM HI-Small result and synthetic validation](validation.md). The benchmarks use different units and should be reported separately.
