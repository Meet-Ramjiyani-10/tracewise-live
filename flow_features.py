"""Window-close features. No labels, device identifiers or fixed currency amounts."""
from collections import defaultdict
import pandas as pd

WINDOWS = (10, 90)
EXTRA = [f"flowMatch{w}" for w in WINDOWS]


def flow_features(events, index):
    """Best balanced one-to-many or many-to-one flow involving each participant.

    Try contiguous bundles of up to five payments around a relay. A match
    describes gross amounts, never ownership of funds. Exclude direct refunds.
    The cap bounds work even for a busy hub. Input is in stable event order.
    """
    activity = defaultdict(list)
    scores = {a: [0.0] * len(WINDOWS) for a in index}
    for src, dst, amount, minute, *_ in events:
        activity[src].append((minute, -amount, dst))
        activity[dst].append((minute, amount, src))
    for relay, rows in activity.items():
        for i in range(1, len(rows)):
            if rows[i-1][1] <= 0 or rows[i][1] >= 0:
                continue
            incoming = 0
            senders = set()
            for j in range(i-1, max(-1, i-6), -1):
                start, credit, sender = rows[j]
                if credit <= 0 or rows[i][0] - start > WINDOWS[-1]:
                    break
                incoming += credit
                senders.add(sender)
                outgoing = 0
                recipients = set()
                # One input with multiple outputs, or multiple inputs with one output.
                limit = i + (5 if j == i-1 else 1)
                for end, debit, recipient in rows[i:limit]:
                    if debit >= 0 or end - start > WINDOWS[-1] or recipient in senders:
                        break
                    outgoing -= debit
                    recipients.add(recipient)
                    similarity = min(incoming, outgoing) / max(incoming, outgoing)
                    for k, w in enumerate(WINDOWS):
                        if end - start <= w:
                            for a in senders | recipients | {relay}:
                                scores[a][k] = max(scores[a][k], similarity)
                    if outgoing >= incoming:
                        break
    return pd.DataFrame.from_dict(scores, orient="index", columns=EXTRA).reindex(index)
