# Tracewise

**[Open the investigation desk](https://tracewise-desk.vercel.app/) · [Follow a case](docs/round2.md) · [Run locally](#run-locally) · [Check the results](docs/validation.md)**

INCURSION 2027 · FZ-2 MuleTrace India

₹10,000 leaves an account. Eight minutes later, ₹9,200 comes back through three other accounts. **How much of it could be the same money?**

Tracewise helps investigators answer that question. It ranks accounts for review, reconstructs payment paths and shows how the assessment changes when an analyst removes a transfer or revises an opening balance.

> Use synthetic data only. An alert asks for human review. It cannot establish criminal intent or prove who owns the funds.

![A2333 investigation showing the four payments, time gaps and supporting evidence](docs/investigation.png)

## Try your first investigation

The [dashboard](https://tracewise-desk.vercel.app/) opens with 13,325 synthetic transfers across 667 accounts. No login or upload is required.

| Account | What to try | What to check |
| --- | --- | --- |
| **A2333** | Open **Money Trail**, then **Evidence lab → Rebuild timeline**. | Follow the return payment and find when the score crossed 35.03. Test what changes without the final transfer. |
| **A2342** | Follow the three outgoing branches to **A2346**. | Compare the ₹27,782 credit with the ₹26,392.90 that converges downstream. |
| **A2574** | Open **Legitimate lookalikes** and select payroll. | Its score of 4.38 stays below the cutoff even though it pays 32 recipients. |

For a smaller test, import the [eight-payment CSV](samples/challenge.csv). Open **001**, remove **T2** in the Evidence Lab and inspect the result. Use the [separate labels](samples/practice-labels.csv) only for evaluation.

## How it works

```mermaid
flowchart LR
    A[Synthetic CSV] --> B[Validate transfers]
    B --> C[Build timed graph]
    C --> D[Score accounts]
    D --> E[Review evidence]
    E --> F[Export case]
    D --> G[Evaluate]
    H[Held-out labels] --> G
```

FastAPI validates the ledger. NetworkX finds communities and the path search follows time-ordered payments. XGBoost ranks accounts and TreeSHAP explains score contributions. The browser replays transfers and calculates feasible funding ranges under stated assumptions. Optional PostgreSQL storage supports case history and PDF reports.

## How well does it work?

On the [seed 41 test period](eval/metrics.json), 59 of 85 alerts matched planted positives. The detector missed 13 of 72 positives and flagged 26 of 595 legitimate accounts.

| Precision | Recall | False-positive rate | F1 |
| ---: | ---: | ---: | ---: |
| 69.4% | 81.9% | 4.4% | 75.2% |

**Where it struggles.** Slower transfers are harder to detect. On [IBM HI-Small](eval/ibm_daily.json), a different synthetic simulator with sender-level proxy labels, the model detected only 1 of 140 proxy positives. The bundled results cannot establish performance on real banking data.

[Ten-run comparison and limitations](docs/validation.md) · [Experimental model, evaluated separately](MODEL-RESULTS.md)

## Run locally

Use Python 3.13. Trained models and sample ledgers are included. No database or API key is needed to investigate the sample.

```sh
git clone https://github.com/Meet-Ramjiyani-10/tracewise-live.git
cd tracewise-live
python -m venv .venv
```

Activate with `.venv\Scripts\Activate.ps1` in PowerShell or `source .venv/bin/activate` on macOS and Linux. Then run

```sh
python -m pip install -r requirements.txt
python -m uvicorn server:app --reload
```

Open [the dashboard](http://127.0.0.1:8000/) or [interactive API documentation](http://127.0.0.1:8000/docs). Without PostgreSQL, session notes and JSON exports remain available. The hosted demo uses Vercel, Hugging Face Spaces and Neon. Saved cases belong to the browser workspace.

## Verify the build

Run these commands from the repository root with the virtual environment active and Node.js installed. The JavaScript checks use built-in Node modules.

```sh
python -m pytest -q
npm test
python build.py
```

The last command generates an offline viewer in `Tracewise.html`. Live uploads and rescoring require the server.

## Repository guide

| Area | Start here |
| --- | --- |
| Investigation API | [Server](server.py) · [CSV validation](investigation.py) · [API contract](docs/contract.md) |
| Detection | [Training pipeline](pipeline.py) · [Signals](signals.py) · [Saved models and casebook](models/) |
| Synthetic data | [Generator](generate.py) · [Samples](samples/) · [CSV schema](docs/data.md) |
| Dashboard | [Interface](frontend/) · [Network](frontend/network.js) · [Funding solver](frontend/ledger.js) |
| Case management | [History](records.py) · [PDF reports](report.py) |
| Reproduction | [Tests](tests/) · [Evaluation](eval/) · [Developer guide](docs/development.md) · [Deployment](docs/deployment.md) |
