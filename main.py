import streamlit as st
import pandas as pd
from build import render, P
from adapter import FIELDS, run
from investigation import read_csv, suggest, validate, labels_for, challenge

st.set_page_config(page_title="Tracewise | Investigations", layout="wide", initial_sidebar_state="expanded")
st.markdown("""<style>
.block-container{padding:3.85rem 0 0;max-width:none}
[data-testid="stSidebar"]{background:#f4f8fa;border-right:1px solid #d7e1e6}
[data-testid="stSidebar"] h1{font-size:1.4rem;color:#10354a}
[data-testid="stSidebar"] .stButton button[kind=primary]{background:#006c64;border-color:#006c64}
</style>""", unsafe_allow_html=True)
s = st.session_state
s.setdefault("epoch", 0)


def activate(d, window, fan, title):
    with st.spinner("Building graph and scoring accounts"):
        result = run(d, window, fan)
    s.original, s.ledger, s.active, s.title = result, d, result, title
    s.pop("truth", None)
    s.epoch += 1
    st.rerun()


def import_ledger():
    st.download_button("Sample CSV", (P/"samples/transfers.csv").read_bytes(), "transfers.csv", on_click="ignore")
    f = st.file_uploader("Upload synthetic CSV", type="csv", max_upload_size=8, key=f"ledger-{s.epoch}")
    if not f:
        return
    raw = read_csv(f.getvalue())
    st.dataframe(raw.head(5))
    mapping = {}
    for field, guess in suggest(raw.columns).items():
        opts = [None, *raw.columns]
        selected = st.selectbox(field if field != "tx" else "Transaction ID (optional)",
            opts, index=opts.index(guess), format_func=lambda x: x or "Select column", key=f"{f.file_id}-{field}")
        if selected:
            mapping[field] = selected
    w = st.slider("Window (min)", 10, 90, 45)
    k = st.slider("Fan threshold", 3, 10, 3)
    if not set(FIELDS) <= mapping.keys():
        st.warning("Map all six required fields.")
        return
    d, errors = validate(raw, mapping)
    if errors:
        st.error(f"{len(errors)} input errors")
        st.dataframe(pd.DataFrame(errors[:100],columns=["Row","Column","Issue"]))
    elif st.button("Run investigation", type="primary"):
        activate(d, w, k, "Active import")


def scenario(data):
    if "change" in data:
        st.warning("What-if scenario • excluded " + data["change"]["tx"])
        if st.button("Restore original"):
            s.active = s.original
            st.rerun()
    elif len(data["events"]) > 1:
        ids = data["tx"]
        tx = st.selectbox("Transfer to exclude", ids, index=ids.index("T2") if "T2" in ids else 0)
        a,b,v,t,*_ = data["events"][ids.index(tx)]
        st.caption(f"{a} → {b} • ₹{v:,.2f} • minute {t}")
        if st.button("Exclude and rescore"):
            with st.spinner("Recomputing the full graph"):
                s.active = challenge(s.ledger, s.original, tx)
            st.rerun()
    else:
        st.caption("Keep at least one transfer in the graph.")


with st.sidebar:
    st.title("Investigation desk")
    st.caption("Synthetic INR only • Export notes before changing the ledger or scenario.")
    if st.button("Try the 8-transfer case", type="primary", use_container_width=True):
        raw = read_csv((P / "samples/challenge.csv").read_bytes())
        d, errors = validate(raw, suggest(raw.columns))
        if errors:
            st.error("Invalid built-in case")
        else:
            activate(d, 45, 3, "Practice case")
    if st.button("Restore sample", use_container_width=True):
        s.clear()
        st.rerun()
    data = s.get("active")
    if data:
        st.info(f"{s.title} • {len(data['events'])} transfers • {len(data['accounts'])} accounts • {data['elapsed']} ms")
        st.caption(f"Window {data['window']} min • Fan threshold {data['fan']} • Model cutoff {data['threshold']:.2f}")
        with st.expander("Challenge evidence", expanded=True):
            scenario(data)
        with st.expander("Evaluate account labels"):
            st.caption("Separate CSV with account,label. Use 1 for planted risk and 0 for legitimate.")
            if s.title == "Practice case":
                st.download_button("Practice labels", (P/"samples/practice-labels.csv").read_bytes(),"practice-labels.csv", on_click="ignore")
                st.caption("Illustrative labels for testing the workflow only.")
            truth = st.file_uploader("Account labels", type="csv", key=f"truth-{s.epoch}", max_upload_size=8)
            s.pop("truth", None)
            if truth:
                try:
                    s.truth = labels_for(read_csv(truth.getvalue()), s.original["accounts"])
                    st.success("Open Validation to inspect matched accounts.")
                except ValueError as exc:
                    st.error(str(exc))
    else:
        st.caption("Active sample • Synthetic holdout • Days 43–60")
    with st.expander("Import ledger", expanded=not data):
        try:
            import_ledger()
        except ValueError as exc:
            st.error(str(exc))
    st.caption("Search limits • 6 hops and 160 extensions per starting transfer.")
st.iframe(render(dict(data, truth=s.get("truth")) if data else None), height=980)
