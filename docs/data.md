# Synthetic data and CSV format

The team generated the [full ledger](../samples/transfers.csv) with [generate.py](../generate.py) using seed 41. The 39,984 payments span 2,000 synthetic accounts. The dashboard opens on the held-out period only. Training, threshold selection and testing use separate account groups. Planted patterns include circular payments, rapid forwarding, splits and merges. The simulator does not represent actual UPI records.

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

Keep ground truth in a separate CSV with **account,label** columns. Use **1** for planted risk and **0** for a legitimate account. For another example, pair [stress.csv](../samples/stress.csv) with [stress-labels.csv](../samples/stress-labels.csv). The stored benchmark below describes the bundled experiment, not a new upload.
