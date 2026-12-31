# Tracewise | FZ-2 investigator workspace

Use synthetic INR data only. Alerts prioritise review and do not establish wrongdoing.

[Open the live investigation desk](https://meetppatel-tracewise-investigator.hf.space/desk)

## Run the investigation desk with Python 3.13

From this directory on Windows:

    python -m venv .venv
    .venv\Scripts\python -m pip install -r requirements.txt
    .venv\Scripts\python -m uvicorn server:app --reload

On Linux or macOS use .venv/bin/python instead. Open http://127.0.0.1:8000/ and search for A2333. For a small upload, select Try a case, then Evaluate labels and use practice-labels.csv. The desk runs without API keys. For persistent cases, audit history and PDF reports, set DATABASE_URL to your own dedicated PostgreSQL connection in your shell before startup. Never commit secrets. See [deployment](docs/deployment.md).

The alternative Streamlit interface uses python -m streamlit run main.py and offers the sidebar workflow below. The hosted desk uses FastAPI through the Gradio Space entry point. Run python -m pytest -q, node test-ledger.js and node test-fifo.js to check the core logic.

## Investigate

- Queue starts on the held-out synthetic sample. Select a pattern to include all accounts with that signal, then open a row to replay, inspect links, examine model contributions or download JSON and GraphML. Export notes before changing data or scenario. Browser notes are transient.
- Try the 8-transfer case. Inspect 001, then exclude T2 and rescore. The loop disappears and rapid movement remains. Compare scores in Changes, then Restore original. The comparison shows a bounded original trail excerpt. Scores use all remaining transfers. Removing evidence tests sensitivity, not causation.
- Under Evaluate account labels upload practice-labels.csv for this case. These illustrative labels mark the three loop participants and test error reporting. At the saved cutoff the model misses all three. They are not a performance benchmark. The sidebar accepts a separate account,label CSV with unique string IDs and binary labels. Validation joins after inference, shows unmatched counts, a confusion matrix, errors, a threshold slider and a JSON metrics export. The slider does not change the operational queue. Top-k is limited to 50 matched accounts. Unmatched accounts are excluded. Labels stay fixed in what-if mode.
- Import ledger accepts up to 8 MB and 60,000 rows. Map source,target,amount,minute,device,beneficiary and optional unique tx. Use elapsed whole minutes, positive INR with up to two decimals and short alphanumeric identifiers with hyphens or underscores. Keep leading zeros. Device should represent the sender. The sample download covers all periods, unlike the frozen holdout.
- Incursion clarified that no organizer graph will be supplied. Use our labelled synthetic graph. Keep evaluation labels separate from scoring inputs.

## Results and limitations

The corrected device feature uses each accountâ€™s own pass-through ratio. The former implementation reused the last accountâ€™s ratio. Retraining changes the synthetic holdout from 41 false alerts and 5 misses to 30 false alerts and 8 misses. Do not mix old demo metrics with this release.

Seed 41, days 1â€“24 training, 25â€“42 validation and 43â€“60 holdout. Each model selects its validation F1 threshold. On 667 synthetic accounts (72 positive), the behaviour model has TP 70, FP 57, FN 2 and TN 538. Graph plus behaviour has TP 64, FP 30, FN 8 and TN 565. Precision 68.09%, recall 88.89%, F1 77.11%, false-positive rate 5.04% (FP divided by all labelled negatives). No inference about real financial loss prevention follows.

Search is time-ordered and bounded to six hops and 160 extensions per start. Dense graphs can be expensive. The row cap is not a throughput guarantee. Funding estimates require complete records, known balances, one currency and no overdrafts.

## Reproduce and verify

Run in an activated environment. Regeneration replaces generated synthetic files and model snapshots. Keep a copy before retraining.

    python pipeline.py
    python build.py
    python -m pytest -q
    node test-ledger.js

The generated Tracewise.html is an offline sample viewer only. For an optional end-to-end browser test install playwright in the environment and Microsoft Edge, then run python check_browser.py with local port 8763 free. This checks sample, challenge, restoration, label metrics and case export. Screenshots are local only.

## Investigator desk

For a walkthrough search A2333 in Queue and open Money Trail. Replay shows the selected path in chronological order. Equal horizontal spacing indicates sequence, not duration. Each lane is an account. Click a recipient to inspect its case. Network switches the selected trail to a node diagram. Use Links and Community for context. Open Legitimate lookalikes for the four legitimate fixtures. Closing or escalating a case requires a reason.

Queue FIFO left totals the unspent portions of observed credits to that account. In a case, choose a starting transfer to see its unforwarded amount and final locations across all subsequent ledger events. Inferred debits consume observed credits oldest first, using stable file order for ties. Unobserved funds cover shortfalls. No opening funds are assumed available ahead of observed credits. Returned money can reappear as a new lot. Allocations for different starting transfers may overlap and must not be summed. This is a heuristic, not proof of recoverability. Source of funds provides a separate constrained estimate when ledger completeness and opening balances are supplied.

Run node test-fifo.js and python eval/run.py. The latter regenerates eval/metrics.json and checks both learned models against the frozen metrics. Run it after any pipeline regeneration and before python build.py. Rules count fast pass-through, short dwell, burst volume and size deviation. Graph rules add cycle, chain and neighbour signals. The same disjoint synthetic time cohorts are used for each test. See docs/data.md and docs/contract.md. No verified external dataset or public HTTP API is bundled.

## Standalone website (recommended)

After installing requirements in Python 3.13, run:

    python -m uvicorn server:app --host 127.0.0.1 --port 8788

Open http://127.0.0.1:8788/. Select Dark or Light in the header. The theme preference and browser workspace key persist locally. The website uses FastAPI to parse and score uploads, with validated synthetic ledger data in memory. PostgreSQL storage is optional. No account authentication. This is a local demo only. Use synthetic inputs and export decisions before switching cases or refreshing. The offline HTML file supports viewing the sample only.

Try a case loads challenge.csv. Use Challenge evidence to exclude T2, restore the original, and use Evaluate labels with practice-labels.csv. These illustrative labels are separate from the frozen benchmark. For the larger benchmark, import holdout.csv from the synthetic test kit, then evaluate holdout-labels.csv. Never include label columns in feature mappings.

The standalone site exposes POST /api/inspect and /api/investigate. FastAPI docs are at /docs. Other views operate on the returned snapshot in the browser. Run python check_site.py with Playwright and Edge installed to test the website.
# Current website
See [case storage and IBM test details](docs/deployment.md). The standalone app now supports PostgreSQL-backed synthetic case snapshots, history and PDF exports. Use Review & export, add an alias and save. Open Saved cases for previously filed work.


## Review and validation

Open Cases to inspect gross activity by network. Each transfer counts once, including successive hops of the same value. Open an account, inspect Why flagged and What could explain it, then select Escalate, Need information or Dismiss. Review the decision before saving. The latter two map to the existing Request records and Close audit states.

Source of funds uses actual ledger rows. For each selected strictly ordered path, the solver bounds the contribution of its first payment to its last over feasible routes. Missing balances stay unknown. The displayed minimum is the maximum cumulative debit shortfall through the target under no overdrafts. It is a scenario constraint, never a known balance. Simultaneous postings, unsupported paths or inconsistent balances can prevent attribution. See [external diagnostics and speed](docs/deployment.md).




commands to start 
-git clone -b codex/investigator-upgrade https://github.com/Meet-Ramjiyani-10/tracewise-live.git
-cd tracewise-live
-pip install -r requirements.txt
-python -m uvicorn server:app --reload

## Evidence Lab

[Round 2 walkthrough, data generation and limitations](docs/round2.md). Start the FastAPI desk for retrospective rescoring. Open A2333 and choose Evidence lab. Validation compares analyst coverage and two XGBoost models. Use Load stress test for a fresh synthetic import with separate evaluation labels.
