# Investigation contract
The Streamlit host sends one immutable JSON snapshot into the viewer. These are logical routes for integration, not published HTTP endpoints. No server-side case storage.

- /summary → events in chronological order [source,target,INR,elapsedMinute,device,beneficiary], matching tx IDs, accounts, communities and cutoff (0–100).
- /alerts → accounts keyed by string ID, with score, alert, tags, ids, path, role, feature values and SHAP contributions.
- /cases/{id} → selected account and review evidence. /trail → ordered event indices, focus event and FIFO residuals. /network → selected transfer edges plus typed associations.
- /cases/{id}/decision → in-session disposition and note. /export → JSON with evidence and selected transfer IDs, GraphML for visible graph.
- /metrics → frozen holdout and separately matched upload labels. Missing labels never imply class zero. No scoring call receives account labels.

Amounts use integer paise for FIFO. At equal elapsed minutes the stable input order breaks ties. All results describe a synthetic snapshot at the end of the loaded period.
