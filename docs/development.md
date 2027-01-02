# Developer guide

[Local setup](../README.md#run-locally) · [API contract](contract.md) · [Deployment](deployment.md)

## For contributors

The [synthetic generator](../generate.py) creates ordinary activity, injected groups and legitimate lookalikes. [Stress scenarios](../eval/stress.py) vary transfer speed and device sharing. [IBM HI-Small](https://www.kaggle.com/datasets/ealtman2019/ibm-transactions-for-anti-money-laundering-aml) is an external synthetic benchmark. Its raw records are not bundled. None of these datasets represents real Indian UPI activity.

| Area | Start here |
|---|---|
| Server and imports | [server.py](../server.py), [adapter.py](../adapter.py), [investigation.py](../investigation.py) |
| Training and detection | [generate.py](../generate.py), [pipeline.py](../pipeline.py), [signals.py](../signals.py) |
| Interface and graph | [build.py](../build.py), [ui.html](../frontend/ui.html), [desk.js](../frontend/desk.js), [network.js](../frontend/network.js), [lab.js](../frontend/lab.js) |
| Funding and records | [fifo.js](../frontend/fifo.js), [ledger.js](../frontend/ledger.js), [records.py](../records.py), [report.py](../report.py) |

Activate the virtual environment and install Node.js for the JavaScript checks. Run the tests from the repository root.

~~~sh
python -m pytest -q
npm test
~~~

To regenerate the synthetic experiment, back up the current models, sample data and evaluation files first. The following commands overwrite generated artifacts. The external IBM dataset is separate.

~~~sh
python pipeline.py
python eval/run.py
python eval/stress.py
python eval/multiseed.py
python build.py
~~~


## Additional checks

Run `python -m tests.case_check` only with a dedicated test PostgreSQL database configured in `DATABASE_URL`. This writes a synthetic case and checks workspace isolation, revision conflicts and PDF generation. The scripts in `tests/legacy/` target previous interfaces and thresholds. They are kept for historical reference and excluded from the current test suite.
