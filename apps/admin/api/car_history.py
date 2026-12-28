"""A car's MOTs, services and road tax: what should be there for its age, what is, and what's missing.

  car_documents.year      the year an MOT certificate or service record is for (kinds in core.HISTORY_KINDS)
  car_history_marks       a year someone marked "no record", and "not taxed" (kind tax, year 0)
  service_invoices.car_id the stock car a service or MOT invoice was made for

An MOT is first due three years after a car is registered and a service after one, then one a year. An
MOT year is dealt with by a certificate, or by a pass in the MOT history saved from a check. An invoice
made here counts as a service in the year it was made, whatever date is typed on it, and never as an MOT
pass: only the certificate or the MOT history shows that. Nothing here reaches the books, or pays for a
lookup.
"""
from __future__ import annotations

import functools
import json
from datetime import date
from pathlib import Path

from fastapi import Depends, File, HTTPException, UploadFile

import core
from dealer import Missing, _today

DOC_KIND = dict(zip(("mot", "service"), core.HISTORY_KINDS))
FIRST_DUE = {"mot": 3, "service": 1}  # years after it was first registered

SCHEMA = """
CREATE TABLE IF NOT EXISTS car_history_marks (
    car_id INTEGER NOT NULL REFERENCES cars(id) ON DELETE CASCADE,
    kind TEXT NOT NULL, year INTEGER NOT NULL,
    PRIMARY KEY (car_id, kind, year)
);
"""


def ensure(conn) -> None:
    """After service_invoices.ensure, whose table says which invoices are for a car."""
    conn.executescript(SCHEMA)
    conn.execute("ALTER TABLE car_documents ADD COLUMN IF NOT EXISTS year INTEGER")


# ---------------------------------------------------------------- working it out

def _uk(d: date) -> str:
    return f"{d.day} {d:%b %Y}"


def _birthday(first: date, year: int) -> date:
    try:
        return first.replace(year=year)
    except ValueError:  # registered on 29 February
        return date(year, 3, 1)


def _passes(car: dict) -> list[tuple[date, date | None]]:
    out = []
    for t in json.loads(car.get("mileage_history") or "[]"):
        if "pass" in str(t.get("result") or "").lower() and (d := core.to_date(t.get("date"))):
            out.append((d, core.to_date(t.get("expiry"))))
    return out


def _year(kind: str, year: int, car: dict, first: date | None, has: dict, today: date) -> dict:
    """One line: state is ok, none (no record), later (not due yet) or missing."""
    docs, invoices = has["docs"].get((kind, year), []), has["invoices"].get((kind, year), [])
    row = {"year": year, "documents": docs, "invoices": invoices}

    def says(state, text):
        return {**row, "state": state, "text": text}

    expiry = core.to_date(car.get("mot_expiry")) if kind == "mot" else None
    if docs:
        return says("ok", "Certificate added" if kind == "mot" else "Record added")
    if kind == "mot":
        passes = _passes(car)
        if mine := [d for d, _ in passes if d.year == year]:
            return says("ok", f"Passed {_uk(max(mine))}, from the MOT history")
        if any(d.year < year and until and until >= date(year, 12, 31) for d, until in passes):
            return says("ok", "Covered by the MOT before")
        if year == today.year and expiry and expiry >= today:
            return says("ok", f"MOT runs until {_uk(expiry)}")
    elif invoices:
        return says("ok", "Serviced here")
    if (kind, year) in has["marks"]:
        return says("none", "No record")
    if year == today.year and first and _birthday(first, year) > today and not (
            expiry and expiry < today and year > first.year + FIRST_DUE[kind]):
        return says("later", f"Due by {_uk(_birthday(first, year))}")
    return says("missing", "Certificate missing" if kind == "mot" else "Record missing")


def work_out(car: dict, has: dict, today: date) -> dict:
    first = core.to_date(car.get("first_reg"))
    out = {"car_id": car["id"], "first_reg": first.isoformat() if first else None}
    for kind, after in FIRST_DUE.items():
        years = {y for k, y in (*has["docs"], *has["invoices"]) if k == kind}
        if first:
            years |= set(range(first.year + after, today.year + 1))
        out[kind] = [_year(kind, y, car, first, has, today) for y in sorted(years, reverse=True)]
    due = core.to_date(car.get("tax_due"))
    out["tax"] = {"due": due.isoformat() if due else None,
                  "state": ("expired" if due < today else "ok") if due else "none" if ("tax", 0) in has["marks"] else "missing"}
    out["missing"] = sum(r["state"] == "missing" for k in FIRST_DUE for r in out[k]) + (out["tax"]["state"] in ("missing", "expired"))
    return out


def _records(conn, car_id: int | None = None) -> dict:
    """What each car has: its documents, invoices and marks, each by (kind, year)."""
    out: dict[int, dict] = {}
    one, args = (" AND car_id = ?", (car_id,)) if car_id else ("", ())

    def of(i):
        return out.setdefault(i, {"docs": {}, "invoices": {}, "marks": set()})

    kinds = {v: k for k, v in DOC_KIND.items()}
    for r in conn.execute("SELECT id, car_id, kind, year, filename FROM car_documents WHERE year IS NOT NULL "
                          f"AND kind IN (?, ?){one} ORDER BY id", (*kinds, *args)):
        of(r["car_id"])["docs"].setdefault((kinds[r["kind"]], r["year"]), []).append({"id": r["id"], "filename": r["filename"]})
    for r in conn.execute("SELECT id, car_id, kind, invoice_no, created_at FROM service_invoices WHERE void = 0 "
                          f"AND car_id IS NOT NULL{one} ORDER BY id", args):
        of(r["car_id"])["invoices"].setdefault((r["kind"], int(r["created_at"][:4])), []).append(
            {"id": r["id"], "invoice_no": r["invoice_no"]})
    for r in conn.execute(f"SELECT car_id, kind, year FROM car_history_marks WHERE 1 = 1{one}", args):
        of(r["car_id"])["marks"].add((r["kind"], r["year"]))
    return out


NOTHING = {"docs": {}, "invoices": {}, "marks": set()}
_CAR = "SELECT id, reg, first_reg, mileage_history, mot_expiry, tax_due FROM cars"


def _car(conn, car_id: int) -> dict:
    r = conn.execute(f"{_CAR} WHERE id = ?", (car_id,)).fetchone()
    if r is None:
        raise Missing("Car not found.")
    return dict(r)


def get(conn, car_id: int, today: date | None = None) -> dict:
    car = _car(conn, car_id)
    return work_out(car, _records(conn, car_id).get(car_id, NOTHING), today or _today())


def missing_cars(conn, today: date | None = None) -> list[dict]:
    """Unsold cars with something still to add, for the Jobs page."""
    has, today = _records(conn), today or _today()
    return [{"id": c["id"], "reg": c["reg"] or "No reg"}
            for c in map(dict, conn.execute(f"{_CAR} WHERE COALESCE(sale_date, '') = '' ORDER BY id"))
            if not c["first_reg"] or work_out(c, has.get(c["id"], NOTHING), today)["missing"]]


# ---------------------------------------------------------------- changing it

def _check(conn, car_id: int, kind: str, year: int, today: date) -> None:
    first = core.to_date(_car(conn, car_id)["first_reg"])
    if kind not in DOC_KIND:
        raise ValueError("Pick MOT or service.")
    if not (first.year if first else 1950) <= year <= today.year:
        raise ValueError(f"Pick a year from {first.year if first else 1950} to {today.year}.")


def add_files(conn, car_id: int, kind: str, year: int, files: list[tuple[str, bytes]], today: date | None = None) -> dict:
    _check(conn, car_id, kind, year, today or _today())
    for name, _ in files:
        if Path(name or "").suffix.lower().lstrip(".") not in core.RECEIPT_TYPES:
            raise ValueError(f"{name}: files must be {', '.join(core.RECEIPT_TYPES)}.")
    for name, data in files:
        doc_id = core.add_car_document(conn, car_id, DOC_KIND[kind], name, data)
        conn.execute("UPDATE car_documents SET year = ? WHERE id = ?", (year, doc_id))
    return get(conn, car_id, today)


def mark(conn, car_id: int, kind: str, years: list, none: bool, today: date | None = None) -> dict:
    """Say there's no record for these years, or take that back."""
    if not isinstance(years, list) or not years or not all(type(y) is int for y in years):
        raise ValueError("Pick a year.")
    for y in years:
        _check(conn, car_id, kind, y, today or _today())
    with conn:
        for y in years:
            _set_mark(conn, car_id, kind, y, none)
    return get(conn, car_id, today)


def _set_mark(conn, car_id: int, kind: str, year: int, on: bool) -> None:
    if on:
        conn.execute("INSERT INTO car_history_marks (car_id, kind, year) VALUES (?, ?, ?) ON CONFLICT DO NOTHING RETURNING car_id",
                     (car_id, kind, year))
    else:
        conn.execute("DELETE FROM car_history_marks WHERE car_id = ? AND kind = ? AND year = ?", (car_id, kind, year))


def set_tax(conn, car_id: int, data: dict, today: date | None = None) -> dict:
    _car(conn, car_id)
    none = data.get("none") is True
    try:
        due = core.to_date(data.get("due"))
    except ValueError:
        raise ValueError("Enter the date the road tax runs out.") from None
    if not none and not due and data.get("none") is not False:
        raise ValueError("Enter the date the road tax runs out.")
    with conn:
        _set_mark(conn, car_id, "tax", 0, none)
        if none or due:  # no date while it isn't taxed, so a date found later counts again
            conn.execute("UPDATE cars SET tax_due = ? WHERE id = ?", (None if none else due.isoformat(), car_id))
    return get(conn, car_id, today)


# ---------------------------------------------------------------- routes

def _checked(fn):
    @functools.wraps(fn)
    def run(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except Missing as e:
            raise HTTPException(404, str(e)) from None
        except ValueError as e:
            raise HTTPException(400, str(e)) from None
    return run


def register(app, db) -> None:
    """Under /api/dealer, so users may add these without approval."""

    @app.get("/api/dealer/history/{car_id}")
    @_checked
    def get_history(car_id: int, conn=Depends(db)):
        return get(conn, car_id)

    @app.post("/api/dealer/history/{car_id}/tax")
    @_checked
    def post_tax(car_id: int, body: dict, conn=Depends(db)):
        return set_tax(conn, car_id, body)

    @app.post("/api/dealer/history/{car_id}/{kind}/none")
    @_checked
    def post_none(car_id: int, kind: str, body: dict, conn=Depends(db)):
        return mark(conn, car_id, kind, body.get("years"), body.get("none") is not False)

    @app.post("/api/dealer/history/{car_id}/{kind}/{year}")
    @_checked
    def post_files(car_id: int, kind: str, year: int, files: list[UploadFile] = File(...), conn=Depends(db)):
        return add_files(conn, car_id, kind, year, [(f.filename, f.file.read()) for f in files])
