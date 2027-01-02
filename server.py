"""Tracewise FastAPI backend — hardened security, concurrency, health check, and batched evidence API."""
import hashlib
import json
import re
import time
from collections import OrderedDict, defaultdict, deque
from decimal import Decimal
from threading import BoundedSemaphore, Lock
from typing import Literal

import pandas as pd
import xgboost as xgb
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse
from pydantic import BaseModel, Field

from adapter import FIELDS, load_model, load_threshold, run
from build import P, render
from investigation import challenge, labels_for, read_csv, suggest, validate
from pipeline import NODEV_COLS, analyse, cols
from records import db_configured, router

app = FastAPI(title="Tracewise", version="4")
app.include_router(router)

MAX_BODY_BYTES = 10 * 1024 * 1024  # 10 MB hard HTTP body limit
LABEL_TOKEN_RE = re.compile(r"(?:^|_)(?:label|labels|is_mule|is_fraud|ground_truth|is_laundering|fraud|mule|truth|target_label|y)(?:$|_)", re.I)

# Lightweight per-IP sliding-window rate limiter (generous for demo use, blocks floods).
_rate_lock = Lock()
_rate_buckets: dict[str, deque[float]] = defaultdict(deque)
RATE_LIMITS = {
    "/api/investigate": (30, 60.0),
    "/api/inspect": (45, 60.0),
    "/api/evidence": (90, 60.0),
    "/api/cases": (30, 60.0),
}

# Bounded compute slots shared across heavy scoring endpoints.
_slots = BoundedSemaphore(2)

# Small LRU cache of validated DataFrames keyed by CSV hash + mapping + exclude.
_df_lock = Lock()
_df_cache: OrderedDict[str, tuple[pd.DataFrame, int, int]] = OrderedDict()
_DF_CACHE_MAX = 4


def _check_rate(ip: str, path: str) -> None:
    prefix = next((p for p in RATE_LIMITS if path.startswith(p)), None)
    if not prefix:
        return
    limit, window = RATE_LIMITS[prefix]
    now = time.monotonic()
    key = f"{ip}:{prefix}"
    with _rate_lock:
        q = _rate_buckets[key]
        while q and now - q[0] > window:
            q.popleft()
        if len(q) >= limit:
            raise HTTPException(429, "Too many requests. Please wait a moment and retry.")
        q.append(now)


@app.middleware("http")
async def security_and_limits(request: Request, call_next):
    # Enforce Content-Length ceiling before buffering large JSON payloads.
    cl = request.headers.get("content-length")
    if cl is not None:
        try:
            if int(cl) > MAX_BODY_BYTES:
                return JSONResponse({"detail": "Request body exceeds 10 MB limit."}, status_code=413)
        except ValueError:
            return JSONResponse({"detail": "Invalid Content-Length header."}, status_code=400)
    # Also guard chunked bodies without Content-Length on write endpoints.
    if request.method in ("POST", "PUT", "PATCH"):
        body = await request.body()
        if len(body) > MAX_BODY_BYTES:
            return JSONResponse({"detail": "Request body exceeds 10 MB limit."}, status_code=413)
    ip = request.client.host if request.client else "unknown"
    try:
        _check_rate(ip, request.url.path)
    except HTTPException as exc:
        return JSONResponse({"detail": exc.detail}, status_code=exc.status_code)

    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "no-referrer")
    response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


class Import(BaseModel):
    csv: str = Field(min_length=1, max_length=8388608)
    mapping: dict[str, str] | None = None
    window: int = Field(45, ge=10, le=90)
    fan: int = Field(3, ge=3, le=10)
    exclude: str | None = None
    labels: str | None = Field(None, max_length=8388608)
    use_device: bool = True


def _is_label_col(name: str) -> bool:
    return bool(LABEL_TOKEN_RE.search(name.strip()))


@app.get("/api/health")
def health():
    return dict(ok=True, dbConfigured=db_configured(), maxBytes=MAX_BODY_BYTES, maxRows=60000)


@app.get("/api/summary")
def api_summary():
    met = json.loads((P / "models/metrics.json").read_text(encoding="utf-8"))
    book = json.loads((P / "models/casebook.json").read_text(encoding="utf-8"))
    return dict(
        source="synthetic",
        accounts=len(book["accounts"]),
        transfers=len(book["events"]),
        alerts=sum(1 for a in book["accounts"].values() if a["alert"]),
        threshold=book["threshold"],
        seed=met["seed"],
    )


@app.get("/api/metrics")
def api_metrics():
    return json.loads((P / "eval/metrics.json").read_text(encoding="utf-8"))


@app.get("/", response_class=HTMLResponse)
def desk():
    return render(website=True)


@app.get("/sample/{name}")
def sample(name: str):
    if name not in ("Tracewise-Demo-Ledger.csv", "Tracewise-Demo-Labels.csv",
                    "challenge.csv", "transfers.csv", "practice-labels.csv", "stress.csv", "stress-labels.csv"):
        raise HTTPException(404)
    path = P / "samples" / name
    if not path.is_file():
        raise HTTPException(404, "Sample file is not bundled in this deployment.")
    return FileResponse(path, media_type="text/csv", filename=name)


@app.post("/api/inspect")
def inspect(payload: Import):
    try:
        raw = read_csv(payload.csv.encode("utf-8"))
        if not 1 <= len(raw) <= 60000 or len(raw.columns) > 100:
            raise ValueError("Use 1–60,000 records and at most 100 columns.")
        return dict(
            columns=list(raw.columns),
            mapping=suggest(raw.columns),
            rows=len(raw),
            sample=raw.head(3).values.tolist(),
        )
    except ValueError as e:
        raise HTTPException(422, str(e)) from e


@app.post("/api/investigate")
def investigate(payload: Import):
    if not _slots.acquire(blocking=False):
        raise HTTPException(429, "Two investigations are running. Please retry shortly.")
    try:
        raw = read_csv(payload.csv.encode("utf-8"))
        mapping = payload.mapping or {k: v for k, v in suggest(raw.columns).items() if v}
        if not set(FIELDS) <= mapping.keys() <= set(FIELDS + ["tx"]) or not set(mapping.values()) <= set(raw.columns):
            raise ValueError("Map all six fields to available columns.")
        if any(_is_label_col(v) for v in mapping.values()):
            raise ValueError("Do not map label columns to scoring inputs.")
        d, errors = validate(raw, mapping)
        if errors:
            raise ValueError(" · ".join(f"Row {n} / {field}: {issue}" for n, field, issue in errors[:4]))
        original = run(d, payload.window, payload.fan, use_device=payload.use_device)
        result = challenge(d, original, payload.exclude) if payload.exclude else original
        if payload.labels:
            result["truth"] = labels_for(read_csv(payload.labels.encode("utf-8")), original["accounts"])
        ledger = d[d.tx != payload.exclude] if payload.exclude else d
        vol = sum((Decimal(str(v)) for v in ledger["amount"]), Decimal("0.00"))
        result["stats"] = dict(
            devices=int(ledger["device"].nunique()),
            beneficiaries=int(ledger["beneficiary"].nunique()),
            volume=f"{vol:.2f}",
        )
        return result
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    finally:
        _slots.release()


class EvidenceQuery(BaseModel):
    account: str = Field(pattern=r"^[A-Za-z0-9_-]{1,32}$")
    action: Literal["compare", "nodev", "before", "through", "omit", "devices", "window", "timeline"]
    tx: str | None = Field(None, max_length=32)
    tx_ids: list[str] | None = Field(None, max_length=10)
    ledger: Import | None = None
    minutes: int = Field(90, ge=10, le=90)


def _cached_default_ledger() -> tuple[pd.DataFrame, int, int]:
    key = "default_casebook"
    with _df_lock:
        if key in _df_cache:
            _df_cache.move_to_end(key)
            return _df_cache[key]
    book = json.loads((P / "models/casebook.json").read_text(encoding="utf-8"))
    d = pd.DataFrame(book["events"], columns=FIELDS)
    d["tx"] = book["tx"]
    d = d.reset_index(drop=True)
    val = (d, 45, 3)
    with _df_lock:
        _df_cache[key] = val
        while len(_df_cache) > _DF_CACHE_MAX:
            _df_cache.popitem(last=False)
    return val


def evidence_frame(inp: Import | None) -> tuple[pd.DataFrame, int, int]:
    if inp is None:
        return _cached_default_ledger()
    if inp.labels is not None:
        raise ValueError("Supply only ledger columns.")
    cache_key = hashlib.sha256(
        json.dumps([inp.csv, inp.mapping, inp.exclude, inp.window, inp.fan], sort_keys=True).encode("utf-8")
    ).hexdigest()
    with _df_lock:
        if cache_key in _df_cache:
            _df_cache.move_to_end(cache_key)
            return _df_cache[cache_key]
    raw = read_csv(inp.csv.encode("utf-8"))
    if len(raw.columns) > 100:
        raise ValueError("Supply only ledger columns.")
    mapping = inp.mapping or {k: v for k, v in suggest(raw.columns).items() if v}
    if not set(FIELDS) <= mapping.keys() <= set(FIELDS + ["tx"]) or not set(mapping.values()) <= set(raw.columns):
        raise ValueError("Invalid mapping.")
    if any(_is_label_col(v) for v in mapping.values()):
        raise ValueError("Labels cannot enter scoring.")
    d, errors = validate(raw, mapping)
    if errors:
        raise ValueError("Invalid ledger.")
    out = d[d.tx != inp.exclude].sort_values("minute", kind="stable").reset_index(drop=True)
    val = (out, inp.window, inp.fan)
    with _df_lock:
        _df_cache[cache_key] = val
        while len(_df_cache) > _DF_CACHE_MAX:
            _df_cache.popitem(last=False)
    return val


def _score_subset(sub: pd.DataFrame, account: str, w: int, k: int, mode: str = "full"):
    if len(sub) == 0 or not ((sub.source == account) | (sub.target == account)).any():
        return dict(score=None, rows=len(sub), truncated=False, features=None)
    x, graph = analyse(sub[FIELDS], w, k)
    if mode == "compare":
        model = load_model(P / "models/challenger.json")
        fnames = model.get_booster().feature_names
        score = float(model.predict_proba(x.loc[[account], fnames])[0, 1]) * 100
    elif mode == "nodev":
        model = load_model(P / "models/nodev.json")
        score = float(model.predict_proba(x.loc[[account], NODEV_COLS])[0, 1]) * 100
    else:
        model = load_model(P / "models/graph.json")
        score = float(model.predict_proba(x.loc[[account], cols])[0, 1]) * 100
    return dict(score=score, rows=len(sub), truncated=graph["truncated"], features=graph["accounts"][account]["f"])


@app.post("/api/evidence")
def evidence(q: EvidenceQuery):
    if not _slots.acquire(blocking=False):
        raise HTTPException(429, "Two investigations are running. Please retry.")
    try:
        d, w, k = evidence_frame(q.ledger)
        mode = "nodev" if q.ledger is not None and not q.ledger.use_device else "full"
        if q.action == "timeline":
            tx_ids = q.tx_ids or []
            if not tx_ids:
                raise ValueError("Provide at least one transfer ID for timeline replay.")
            # Strictly past-only prefix scoring: row index defines causal order including same-minute transfers.
            tx_pos = {t: idx for idx, t in enumerate(d["tx"])}
            for tid in tx_ids:
                if tid not in tx_pos:
                    raise ValueError(f"Unknown transfer {tid}.")
            snapshots = []
            first_idx = tx_pos[tx_ids[0]]
            before_sub = d.iloc[:first_idx]
            before_res = _score_subset(before_sub, q.account, w, k, mode=mode)
            snapshots.append(dict(label="Before trail", tx=tx_ids[0], minute=int(d.iloc[first_idx]["minute"]), **before_res))
            seen_pos = set()
            for tid in tx_ids:
                pos = tx_pos[tid]
                if pos in seen_pos:
                    continue
                seen_pos.add(pos)
                sub = d.iloc[: pos + 1]
                res = _score_subset(sub, q.account, w, k, mode=mode)
                snapshots.append(dict(label=tid, tx=tid, minute=int(d.iloc[pos]["minute"]), **res))
            return dict(snapshots=snapshots, rows=len(d))

        if q.action in ("omit", "before", "through"):
            selected = d.index[d.tx == q.tx]
            if len(selected) != 1:
                raise ValueError("Select an active transfer.")
            pos = int(selected[0])
            if q.action == "omit":
                d = d.drop(index=pos)
            elif q.action == "before":
                d = d.iloc[:pos]
            else:
                d = d.iloc[: pos + 1]
        elif q.action == "devices":
            d = d.assign(device=[f"isolated_{i}" for i in range(len(d))])
        elif q.action == "window":
            w = q.minutes

        if q.action in ("compare", "nodev"):
            mode = q.action
        return _score_subset(d, q.account, w, k, mode=mode)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    finally:
        _slots.release()
