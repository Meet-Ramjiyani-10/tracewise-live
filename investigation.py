import io
import pandas as pd
from adapter import FIELDS, prepare, run

ALIASES = {
    "source": ("sender", "from_account", "sender_id"),
    "target": ("receiver", "to_account", "receiver_id"),
    "minute": ("minutes", "elapsed_minutes"),
    "amount": ("amount_inr", "value"),
    "device": ("device_id",),
    "beneficiary": ("beneficiary_id", "payee"),
    "tx": ("transaction_id", "txid"),
}


def read_csv(content):
    return pd.read_csv(io.BytesIO(content), dtype=str, keep_default_na=False, nrows=60001)


def suggest(columns):
    lookup = {x.strip().lower(): x for x in columns}
    return {k: next((lookup[n] for n in (k, *aliases) if n in lookup), None)
            for k, aliases in ALIASES.items()}


def validate(raw, mapping):
    d, errors = prepare(raw, mapping)
    if "tx" not in d:
        d["tx"] = ["R" + str(i + 2) for i in d.index]
    return d, errors


def labels_for(raw, accounts):
    if not {"account", "label"} <= set(raw) or not 1 <= len(raw) <= 60000:
        raise ValueError("Use 1–60,000 rows with account and label columns.")
    if raw.account.duplicated().any() or raw.account.str.strip().eq("").any():
        raise ValueError("Each label needs one unique, nonblank account ID.")
    if not raw.label.isin(["0", "1"]).all():
        raise ValueError("Labels must be 0 or 1.")
    labels = {a: int(v) for a, v in zip(raw.account, raw.label) if a in accounts}
    if not labels:
        raise ValueError("No account IDs matched. Check leading zeros.")
    return dict(values=labels, unmatched=len(raw)-len(labels))


def challenge(d, baseline, tx):
    if tx not in baseline["tx"] or len(d) < 2:
        raise ValueError("Choose one existing transfer and leave at least one other transfer.")
    after = run(d[d.tx != tx], baseline["window"], baseline["fan"],
                use_device=baseline.get("device_mode") != "no_device")
    old = baseline["accounts"]
    new = after["accounts"]
    rows = []
    for key in sorted(old):
        a, b = old[key], new.get(key)
        if not b or (a["tags"], a["score"], a["alert"]) != (b["tags"], b["score"], b["alert"]):
            rows.append(dict(id=key, before=a["score"], signals=a["tags"], alert=a["alert"]))
    i = baseline["tx"].index(tx)
    # Keep the original local trail visible even when the closing edge vanishes.
    endpoints = baseline["events"][i][:2]
    paths = [old[x]["path"] for x in endpoints if i in old[x]["path"]]
    path = min(paths, key=len) if paths else [i]
    trail = [[baseline["tx"][j], *baseline["events"][j][:4]] for j in path[:12]]
    after["change"] = dict(tx=tx, trail=trail, event=baseline["events"][i], rows=rows,
                           alerts=sum(a["alert"] for a in old.values()))
    return after
