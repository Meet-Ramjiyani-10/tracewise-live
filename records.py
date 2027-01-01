"""Versioned, workspace-scoped case snapshots with strict UUIDv4 keys, pooling, and rate/quota guards."""
import hashlib
import json
import os
import re
import subprocess
import threading
import uuid
from pathlib import Path
from typing import Literal
from urllib.parse import urlsplit

import httpx
import psycopg
from fastapi import APIRouter, Header, HTTPException, Response
from pydantic import BaseModel, Field

from report import make_report

router = APIRouter(prefix="/api/cases")
MAX_CASES_PER_WORKSPACE = 200

DDL = """CREATE TABLE IF NOT EXISTS tw_history (
 workspace text NOT NULL, id uuid NOT NULL, rev integer NOT NULL,
 created timestamptz DEFAULT clock_timestamp(), payload jsonb NOT NULL,
 PRIMARY KEY(workspace, id, rev))"""
DDL_IDX = """CREATE INDEX IF NOT EXISTS tw_history_ws_created ON tw_history (workspace, created DESC)"""

_init_lock = threading.Lock()
_initialized_url: str | None = None
_http_client = httpx.Client(timeout=25, follow_redirects=False)


def db_configured() -> bool:
    return bool(os.environ.get("DATABASE_URL"))


class Record(BaseModel):
    status: Literal["Investigate", "Request records", "Escalate", "Close"]
    note: str = Field(max_length=1200)
    analyst: str = Field(min_length=1, max_length=45)
    account: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,32}$")
    summary: str = Field(max_length=2500)
    context: str = Field(max_length=200)
    score: float = Field(ge=0, le=100)
    threshold: float = Field(ge=0, le=100)
    checks: list[str] = Field(max_length=12)
    trail: list[str] = Field(max_length=30)


def query(sql, *args):
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise HTTPException(503, "PostgreSQL is not configured. Local JSON export still works.")
    try:
        if os.environ.get("NEON_HTTP") == "python":
            host = urlsplit(url).hostname or ""
            if not re.fullmatch(r"[a-z0-9-]+(?:[.][a-z0-9-]+)+[.]neon[.]tech", host):
                raise ValueError("Neon URL required")
            endpoint = "https://api." + host.split(".", 1)[1] + "/sql"
            idx = iter(range(1, len(args) + 1))
            statement = re.sub("%s", lambda m: "$" + str(next(idx)), sql)
            reply = _http_client.post(
                endpoint,
                headers={
                    "Neon-Connection-String": url,
                    "Neon-Raw-Text-Output": "true",
                    "Neon-Array-Mode": "true",
                },
                json={"query": statement, "params": [a if isinstance(a, (int, float)) else str(a) for a in args]},
            )
            reply.raise_for_status()
            payload = reply.json()
            rows = payload.get("rows")
            if not isinstance(rows, list):
                raise ValueError("Unexpected Neon response")
            return [json.loads(row[0]) for row in rows]
        if os.environ.get("NEON_HTTP") == "1":
            idx = iter(range(1, len(args) + 1))
            sql = re.sub("%s", lambda m: "$" + str(next(idx)), sql)
            proc = subprocess.run(
                ["node", str(Path(__file__).with_name("neon.mjs"))],
                input=json.dumps(dict(sql=sql, args=args)),
                capture_output=True, text=True, encoding="utf8", timeout=25, check=True,
            )
            return json.loads(proc.stdout)
        with psycopg.connect(url, connect_timeout=5) as conn:
            cur = conn.execute(sql, args)
            return [r[0] for r in cur] if cur.description else []
    except (httpx.HTTPError, psycopg.Error, OSError, subprocess.SubprocessError, ValueError, KeyError, TypeError, IndexError):
        raise HTTPException(503, "Case storage unavailable. Retry or export a local copy.") from None


def initialize():
    global _initialized_url
    url = os.environ.get("DATABASE_URL")
    if not url:
        raise HTTPException(503, "PostgreSQL is not configured. Local JSON export still works.")
    if _initialized_url == url:
        return
    with _init_lock:
        if _initialized_url == url:
            return
        query(DDL)
        query(DDL_IDX)
        _initialized_url = url


def workspace(token: str) -> str:
    try:
        parsed = uuid.UUID(token)
        if parsed.version != 4 or str(parsed) != token.lower():
            raise ValueError("Invalid UUIDv4")
    except ValueError:
        raise HTTPException(403, "Valid UUIDv4 browser workspace key required.") from None
    initialize()
    return hashlib.sha256(str(parsed).encode("utf-8")).hexdigest()


fields = "jsonb_build_object('id',id,'rev',rev,'at',created,'record',payload) as result"


def history(w, key):
    events = query(f"SELECT {fields} FROM tw_history WHERE workspace=%s AND id=%s::uuid ORDER BY rev DESC", w, str(key))
    if not events:
        raise HTTPException(404, "Case unavailable in this workspace")
    return events


@router.get("")
def listing(x_workspace: str = Header()):
    return query(
        f"""SELECT {fields} FROM (SELECT DISTINCT ON (id) * FROM tw_history
            WHERE workspace=%s ORDER BY id, rev DESC) q ORDER BY created DESC LIMIT 100""",
        workspace(x_workspace),
    )


@router.get("/{key}")
def detail(key: uuid.UUID, x_workspace: str = Header()):
    return history(workspace(x_workspace), key)


def validate(record: Record):
    if not record.analyst.strip() or (record.status in ("Close", "Escalate") and not record.note.strip()):
        raise HTTPException(422, "Enter an analyst alias and a reason for closing or escalating.")
    if any(len(c) > 600 for c in record.checks) or any(len(t) > 300 for t in record.trail):
        raise HTTPException(422, "Evidence or trail entry is too long.")
    if len(record.model_dump_json()) > 18000:
        raise HTTPException(422, "Case too large. Shorten the notes or trail.")


@router.post("")
def create(record: Record, x_workspace: str = Header()):
    validate(record)
    w = workspace(x_workspace)
    existing = query("SELECT jsonb_build_object('n', count(distinct id)) FROM tw_history WHERE workspace=%s", w)
    if existing and existing[0].get("n", 0) >= MAX_CASES_PER_WORKSPACE:
        raise HTTPException(429, f"Workspace reached the {MAX_CASES_PER_WORKSPACE}-case demo limit.")
    return query(
        f"INSERT INTO tw_history(workspace,id,rev,payload) VALUES (%s,%s::uuid,1,%s::jsonb) RETURNING {fields}",
        w, str(uuid.uuid4()), record.model_dump_json(),
    )[0]


class Revision(BaseModel):
    revision: int = Field(ge=1)
    status: Literal["Investigate", "Request records", "Escalate", "Close"]
    note: str = Field(min_length=1, max_length=1200)
    analyst: str = Field(min_length=1, max_length=45)


@router.post("/{key}")
def revise(key: uuid.UUID, change: Revision, x_workspace: str = Header()):
    w = workspace(x_workspace)
    current = history(w, key)[0]
    if current["rev"] != change.revision:
        raise HTTPException(409, "Case has changed. Reopen the history before saving.")
    record = Record(**(current["record"] | change.model_dump(exclude={"revision"})))
    validate(record)
    rows = query(
        f"""INSERT INTO tw_history(workspace,id,rev,payload)
            VALUES (%s,%s::uuid,%s,%s::jsonb) ON CONFLICT DO NOTHING RETURNING {fields}""",
        w, str(key), change.revision + 1, record.model_dump_json(),
    )
    if not rows:
        raise HTTPException(409, "Revision conflict. Reload this case.")
    return rows[0]


@router.get("/{key}/report")
def report(key: uuid.UUID, x_workspace: str = Header()):
    events = history(workspace(x_workspace), key)
    return Response(
        make_report(events),
        media_type="application/pdf",
        headers={
            "Cache-Control": "no-store",
            "Content-Disposition": f'attachment; filename="Tracewise-{key}.pdf"',
        },
    )
