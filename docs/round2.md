# Tracewise | Round 2 demonstration and evidence

Use only synthetic data. The organizers clarified that no common graph will be supplied. FZ-2 needs the analyst workflow, correct negative example and measured errors. FT-04 additionally asks for community detection, circular paths, multi-hop tracing and risk propagation. All are represented in this build.

## Four-minute recording

- 0:00–0:30 Open Data and the held-out synthetic queue. Show the date range and account count. Mention that labels are separate from scoring. Use Try a case to load the eight-transfer synthetic CSV, inspect its loop and restore sample. The tiny example is a missed alert, not a successful prediction.
- 0:30–1:20 Open A2333. Replay, show Linked entities and Community. Four transfers in eight minutes with a shared device justify review. The rapid trail describes the network. A2333 itself did not immediately forward a credit.
- 1:20–2:05 Evidence lab → Rebuild timeline. The first large transfer crosses the cutoff before the return. Remove the closing payment and check whether the score still warrants review. Use Source of funds to show why missing balances prevent attribution. Show the automated summary and GraphML export.
- 2:05–2:40 Open A2342. A credit of ₹21,675 precedes three branches totalling ₹21,241.50. ₹20,591.25 converges at A2346. These are gross movements, not verified proceeds. Open Influence for the one-hop sensitivity test.
- 2:40–3:05 Legitimate lookalikes → merchant A2573. Show the known synthetic negative and its low score. One example does not measure all false alerts.
- 3:05–4:00 Validation. Explain precision, recall, false alerts, the two rankings, failed IBM transfer and stress-test results. A human decides. Demonstrate the stress import last as it replaces unsaved session notes.

## Reproduction and limits

Run python eval/stress.py to recreate the challenger, summary and mixed seed 723 CSV pair. This retrains a separate ten-feature XGBoost model with no absolute amount inputs on the original training cohort. F1 selects its own cutoff on the original validation cohort. Neither classifier trains on the stress scenarios. The challenger still uses amount ratios and amount-derived signals. This multi-feature comparison cannot isolate a single causal driver.

The separate stress generator creates 500 accounts per seed (723, 881, 997), random background payments, legitimate large purchases, shared devices, payroll and refunds, six four-account loops and three five-account split/merge groups. Labels include all 39 planted participants. The paired slow version changes both timing and shared ring devices. Metrics pool predictions across seeds. These artificial patterns cannot establish performance at a bank. The frozen IBM sender proxy failed, and the challenger has not been validated against IBM. Neither score establishes intent.

Queue diversification scans in descending score order, postponing trails overlapping already selected accounts. The same alerts stay available. The first ten reviews measure distinct injected groups by the selected account, using labels only after ranking. This single-cohort experiment does not establish time saved. The review threshold remains unchanged. The timeline rebuilds available minute prefixes, so simultaneous transactions are treated as a batch. Long trails show up to eight timestamps. The reference data are batch synthetic records, not a live historical decision log. Device removal isolates every transfer globally. Omission and window changes recompute all network features. No counterfactual mutates the saved record.

Run python -m pytest -q, node test-fifo.js and node test-ledger.js. For a browser check install Playwright and Edge, then run python check_site.py. Use the FastAPI version for interactive evidence tests. For a flattened Gradio Space copy eval/stress.json to eval_stress.json along with the other evaluation summaries and include lab.js, challenger.json and the two stress CSV files.
