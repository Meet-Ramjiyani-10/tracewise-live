"""Stateless localhost API for the standalone Tracewise website."""
from fastapi import FastAPI, HTTPException
from fastapi.responses import HTMLResponse, FileResponse
from pydantic import BaseModel, Field
from build import P, render
from investigation import suggest, read_csv, validate, labels_for, challenge
from adapter import FIELDS, run
import duckdb
from records import router

app = FastAPI(title="Tracewise", version="3")
app.include_router(router)


class Import(BaseModel):
    csv: str = Field(min_length=1,max_length=8388608)
    mapping: dict[str,str] | None = None
    window: int = Field(45, ge=10, le=90)
    fan: int = Field(3,ge=3,le=10)
    exclude: str | None = None
    labels: str | None = Field(None,max_length=8388608)


@app.get("/",response_class=HTMLResponse)
def desk():
    return render(website=True)


@app.get("/sample/{name}")
def sample(name:str):
    if name not in ("challenge.csv","transfers.csv","practice-labels.csv","stress.csv","stress-labels.csv"):
        raise HTTPException(404)
    return FileResponse(P/name,media_type="text/csv",filename=name)


@app.post("/api/inspect")
def inspect(payload:Import):
    try:
        raw=read_csv(payload.csv.encode())
        if not 1<=len(raw)<=60000 or len(raw.columns)>100:
            raise ValueError("Use 1–60,000 records and at most 100 columns.")
        return dict(columns=list(raw.columns),mapping=suggest(raw.columns),rows=len(raw),sample=raw.head(3).values.tolist())
    except ValueError as e:
        raise HTTPException(422,str(e)) from e


@app.post("/api/investigate")
def investigate(payload:Import):
    try:
        raw=read_csv(payload.csv.encode())
        mapping=payload.mapping or {k:v for k,v in suggest(raw.columns).items() if v}
        if not set(FIELDS)<=mapping.keys()<=set(FIELDS+["tx"]) or not set(mapping.values())<=set(raw.columns):
            raise ValueError("Map all six fields to available columns.")
        if any(v.strip().lower() in ("label","is_mule","is_fraud","ground_truth","is_laundering") for v in mapping.values()):
            raise ValueError("Do not map labels to scoring inputs.")
        d,errors=validate(raw,mapping)
        if errors:
            raise ValueError(" · ".join(f"Row {n} / {field}: {issue}" for n,field,issue in errors[:4]))
        original=run(d,payload.window,payload.fan)
        result=challenge(d,original,payload.exclude) if payload.exclude else original
        if payload.labels:
            result["truth"]=labels_for(read_csv(payload.labels.encode()),original["accounts"])
        ledger=d[d.tx!=payload.exclude] if payload.exclude else d
        with duckdb.connect(config={"threads":2}) as sql:
            sql.register("ledger",ledger)
            devices,payees,volume=sql.execute("SELECT count(distinct device),count(distinct beneficiary),sum(amount::decimal(20,2)) FROM ledger").fetchone()
        result["stats"]=dict(devices=devices,beneficiaries=payees,volume=str(volume))
        return result
    except ValueError as e:
        raise HTTPException(422,str(e)) from e

# Retrospective evidence tests. Never mutate the operational ledger or accept labels.
from typing import Literal
from threading import BoundedSemaphore
import json
import pandas as pd
from pipeline import analyse
import xgboost as xgb

class EvidenceQuery(BaseModel):
    account: str = Field(pattern=r'^[A-Za-z0-9_-]{1,32}$')
    action: Literal['compare','before','through','omit','devices','window']
    tx: str | None = Field(None,max_length=32)
    ledger: Import | None = None
    minutes: int = Field(90,ge=10,le=90)

_slots=BoundedSemaphore(2)

def evidence_frame(inp):
    if inp is None:
        book=json.loads((P/'casebook.json').read_text())
        d=pd.DataFrame(book['events'],columns=FIELDS)
        d['tx']=book['tx']
        return d,45,3
    raw=read_csv(inp.csv.encode())
    if len(raw.columns)>100 or inp.labels is not None:
        raise ValueError('Supply only ledger columns.')
    mapping=inp.mapping or {k:v for k,v in suggest(raw.columns).items() if v}
    if not set(FIELDS)<=mapping.keys()<=set(FIELDS+['tx']) or not set(mapping.values())<=set(raw.columns):
        raise ValueError('Invalid mapping.')
    if any(k.strip().lower() in ('label','is_mule','is_fraud','ground_truth','is_laundering') for k in mapping.values()):
        raise ValueError('Labels cannot enter scoring.')
    d,errors=validate(raw,mapping)
    if errors:raise ValueError('Invalid ledger.')
    return d[d.tx!=inp.exclude].sort_values('minute',kind='stable'),inp.window,inp.fan

@app.post('/api/evidence')
def evidence(q:EvidenceQuery):
    if not _slots.acquire(blocking=False):
        raise HTTPException(429,'Two investigations are running. Please retry.')
    try:
        d,w,k=evidence_frame(q.ledger)
        if q.action in ('omit','before','through'):
            selected=d.loc[d.tx==q.tx]
            if len(selected)!=1:raise ValueError('Select an active transfer.')
            minute=selected.iloc[0]['minute']
            if q.action=='omit':d=d[d.tx!=q.tx]
            elif q.action=='before':d=d[d.minute<minute]
            else:d=d[d.minute<=minute]
        elif q.action=='devices':
            d=d.assign(device=['isolated_'+str(i) for i in range(len(d))])
        elif q.action=='window':w=q.minutes
        if not ((d.source==q.account)|(d.target==q.account)).any():
            return dict(score=None,rows=len(d))
        x,graph=analyse(d[FIELDS],w,k)
        model=xgb.XGBClassifier()
        if q.action=='compare':
            model.load_model(P/'challenger.json')
            x=x[model.get_booster().feature_names]
        else:
            model.load_model(P/'graph.json')
        score=float(model.predict_proba(x.loc[[q.account]])[0,1])*100
        return dict(score=score,rows=len(d),truncated=graph['truncated'],features=graph['accounts'][q.account]['f'])
    except ValueError as e:
        raise HTTPException(422,str(e)) from e
    finally:
        _slots.release()
