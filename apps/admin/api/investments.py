"""Investments: what each of the two directors put into each car, and what each has made.

Each car has one split: the first director's share of everything on that car, the second director
has the rest. A car lists what was paid out for it (buy price and every linked expense, VAT
included), the VAT the business gets back on its VAT return for those costs, the sale price and
the VAT due on the sale. Profit always comes from core.car_overview, so it matches the Stock Book.

Business expenses are the expenses in the books that aren't linked to a car. Each one is split
between the directors as they choose; its cost after any VAT reclaimed comes off each director's
total by their share.

A car or expense with no split saved yet counts as 50/50 and is flagged as not split.
Admins only: these routes sit outside the users' allow-lists, so users are refused (users.decide).
"""
from __future__ import annotations

import functools
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from zoneinfo import ZoneInfo

from fastapi import Depends, HTTPException

import core

LONDON = ZoneInfo("Europe/London")
DEFAULT_SHARE = Decimal("0.5")
ZERO = Decimal("0")

SCHEMA = """
CREATE TABLE IF NOT EXISTS investment_splits (
    car_id INTEGER PRIMARY KEY REFERENCES cars(id) ON DELETE CASCADE,
    share_a TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS investment_expense_splits (
    txn_id INTEGER PRIMARY KEY REFERENCES transactions(id) ON DELETE CASCADE,
    share_a TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS investment_directors (
    slot INTEGER PRIMARY KEY CHECK (slot IN (0, 1)),
    name TEXT NOT NULL
);
"""


def ensure(conn) -> None:
    """Create the investment tables if they are missing. Existing tables are never changed."""
    conn.executescript(SCHEMA)


class Missing(Exception):
    """Something the request names isn't there (answered with 404)."""


def _stamp() -> str:
    return datetime.now(LONDON).replace(tzinfo=None).isoformat(timespec="seconds")


def _today() -> date:
    return datetime.now(LONDON).date()


def _fmt(v) -> str | None:
    return None if v is None else str(core.pence(Decimal(str(v))))


def _share(v) -> Decimal:
    """The first director's share, 0 to 1, kept to four places (60% is 0.6000)."""
    if isinstance(v, bool) or v is None or (isinstance(v, str) and not v.strip()):
        raise ValueError("Give the split as a share from 0 to 1.")
    try:
        d = Decimal(str(v).strip())
    except InvalidOperation:
        raise ValueError("Give the split as a share from 0 to 1.") from None
    if not d.is_finite() or d < 0 or d > 1:
        raise ValueError("The split should be between 0 and 1.")
    return d.quantize(Decimal("0.0001"))


def _save_share(conn, table: str, key: str, id_: int, share: Decimal) -> None:
    """table and key are fixed names from this module, never request text."""
    conn.execute(f"DELETE FROM {table} WHERE {key} = ?", (id_,))
    conn.execute(f"INSERT INTO {table} ({key}, share_a, updated_at) VALUES (?, ?, ?)", (id_, str(share), _stamp()))


# ---------------------------------------------------------------- directors

def _nice(name: str) -> str:
    """Companies House lists 'SURNAME, Firstname Middle'; show 'Firstname Surname'."""
    if "," in name:
        last, first = name.split(",", 1)
        first = first.strip().split(" ")[0] if first.strip() else ""
        return f"{first} {last.strip().title()}".strip()
    return name.strip()


def directors(conn) -> list[str]:
    saved = {r["slot"]: r["name"] for r in conn.execute("SELECT slot, name FROM investment_directors")}
    biz = core.get_business(conn) or {}
    listed = [_nice(n) for n in (biz.get("directors") or "").splitlines() if n.strip()]
    return [saved.get(i) or (listed[i] if i < len(listed) else f"Director {i + 1}") for i in (0, 1)]


def set_directors(conn, data: dict) -> list[str]:
    names = data.get("names")
    if not isinstance(names, list) or len(names) != 2:
        raise ValueError("Give both directors' names.")
    clean = [core.text(n)[:60] for n in names]
    if not all(clean):
        raise ValueError("Both names are needed.")
    for slot, name in enumerate(clean):
        conn.execute("DELETE FROM investment_directors WHERE slot = ?", (slot,))
        conn.execute("INSERT INTO investment_directors (slot, name) VALUES (?, ?)", (slot, name))
    return clean


# ---------------------------------------------------------------- cars

def _lines(c: dict) -> list[dict]:
    """What was paid out for the car, VAT included, with the VAT the business gets back on each.
    Paid less VAT back is the car's cost in core.car_overview (bought_for + costs_net)."""
    out = []
    if c["purchase_price"] is not None:
        vat = (c["purchase_vat"] or ZERO) if c["scheme"] == core.STANDARD else ZERO
        out.append({"label": "Buy price", "note": c.get("seller_name") or "", "paid": c["purchase_price"], "vat": vat})
    if c.get("buyer_fee"):
        out.append({"label": "Buyer's fee", "note": "", "paid": c["buyer_fee"], "vat": c.get("buyer_fee_vat") or ZERO})
    if c.get("assured_charge"):
        out.append({"label": "Assured charge", "note": "", "paid": c["assured_charge"],
                    "vat": c.get("assured_charge_vat") or ZERO})
    for x in c["costs"]:
        out.append({"label": x["description"] or x["category"], "note": core.iso(x["date"]) or "",
                    "paid": x["gross"], "vat": x["vat"]})
    return out


def car_rows(conn, cars: list[dict] | None = None) -> list[dict]:
    cars = cars if cars is not None else core.car_overview(conn, _today())
    splits = {r["car_id"]: Decimal(r["share_a"]) for r in conn.execute("SELECT car_id, share_a FROM investment_splits")}
    out = []
    for c in cars:
        lines = _lines(c)
        paid = sum((x["paid"] for x in lines), ZERO)
        vat_back = sum((x["vat"] for x in lines), ZERO)
        sold = c["sale_date"] is not None and c["profit"] is not None
        out.append({
            "car_id": c["id"], "reg": c["reg"] or "", "make_model": c["make_model"] or "",
            "purchase_date": core.iso(c["purchase_date"]), "sale_date": core.iso(c["sale_date"]), "sold": sold,
            "share_a": str(splits.get(c["id"], DEFAULT_SHARE)), "split_set": c["id"] in splits,
            "lines": [{**x, "paid": _fmt(x["paid"]), "vat": _fmt(x["vat"])} for x in lines],
            "paid": _fmt(paid), "vat_back": _fmt(vat_back), "cost": _fmt(paid - vat_back),
            "takings": _fmt(c["takings"]) if sold else None,
            "vat_due": _fmt(c["vat_due"]) if sold else None,
            "profit": _fmt(c["profit"]) if sold else None,
            "complete": c["purchase_price"] is not None,
        })
    return out


def set_split(conn, car_id: int, data: dict) -> dict:
    share = _share(data.get("share_a"))
    if not conn.execute("SELECT 1 FROM cars WHERE id = ?", (car_id,)).fetchone():
        raise Missing("That car isn't there any more.")
    _save_share(conn, "investment_splits", "car_id", car_id, share)
    return {"car_id": car_id, "share_a": str(share)}


# ---------------------------------------------------------------- business expenses

def expense_rows(conn, period: core.Period | None = None) -> list[dict]:
    """Expenses in the books not linked to a car (newest first), optionally only one period's."""
    sql = "SELECT id, date, description, amount, category, vat FROM transactions WHERE car_id IS NULL AND category IN (?, ?)"
    params: list = [core.EXPENSE_VAT, core.EXPENSE_NO_VAT]
    if period:
        sql += " AND date BETWEEN ? AND ?"
        params += [period.start.isoformat(), period.end.isoformat()]
    splits = {r["txn_id"]: Decimal(r["share_a"]) for r in conn.execute("SELECT txn_id, share_a FROM investment_expense_splits")}
    reg = core.vat_reg_date(conn)
    out = []
    for r in conn.execute(sql + " ORDER BY date DESC, id DESC", tuple(params)):
        day = core.to_date(r["date"])
        paid = -core.dec(r["amount"])
        vat = core.dec(r["vat"]) if r["category"] == core.EXPENSE_VAT and core.vat_counts(reg, day) else ZERO
        out.append({"id": r["id"], "date": core.iso(day), "description": r["description"] or "",
                    "paid": _fmt(paid), "vat_back": _fmt(vat), "cost": _fmt(paid - vat),
                    "share_a": str(splits.get(r["id"], DEFAULT_SHARE)), "split_set": r["id"] in splits})
    return out


def set_expense_split(conn, txn_id: int, data: dict) -> dict:
    share = _share(data.get("share_a"))
    row = conn.execute("SELECT car_id, category FROM transactions WHERE id = ?", (txn_id,)).fetchone()
    if not row:
        raise Missing("That expense isn't there any more.")
    if row["car_id"] is not None or row["category"] not in core.EXPENSE_CATEGORIES:
        raise ValueError("That isn't a business expense. Costs linked to a car follow the car's split.")
    _save_share(conn, "investment_expense_splits", "txn_id", txn_id, share)
    return {"id": txn_id, "share_a": str(share)}


# ---------------------------------------------------------------- totals

def totals(cars: list[dict], expenses: list[dict]) -> list[dict]:
    """Per director: still in unsold cars (what was paid out), back from sold cars (cost plus
    profit), profit, their share of business expenses, and made = profit less that share."""
    t = [{"in_cars": ZERO, "back": ZERO, "profit": ZERO, "expenses": ZERO, "cars": 0} for _ in (0, 1)]
    for c in cars:
        a = Decimal(c["share_a"])
        for d, share in ((0, a), (1, 1 - a)):
            if not share:
                continue
            t[d]["cars"] += 1
            if c["profit"] is None:
                t[d]["in_cars"] += Decimal(c["paid"]) * share
            else:
                t[d]["back"] += (Decimal(c["cost"]) + Decimal(c["profit"])) * share
                t[d]["profit"] += Decimal(c["profit"]) * share
    for x in expenses:
        a, cost = Decimal(x["share_a"]), Decimal(x["cost"])
        t[0]["expenses"] += cost * a
        t[1]["expenses"] += cost * (1 - a)
    return [{**{k: _fmt(v) for k, v in d.items() if k != "cars"}, "cars": d["cars"],
             "made": _fmt(d["profit"] - d["expenses"])} for d in t]


def overview(conn, period: core.Period | None = None) -> dict:
    cars = car_rows(conn)
    all_exp = expense_rows(conn)
    shown = expense_rows(conn, period) if period else all_exp
    return {
        "directors": directors(conn), "cars": cars, "totals": totals(cars, all_exp),
        "expenses": shown, "all_expenses": all_exp, "period": period.label if period else "All time",
        "not_split": {"cars": sum(1 for c in cars if not c["split_set"]),
                      "expenses": sum(1 for x in all_exp if not x["split_set"])},
    }


def summary(conn) -> dict:
    """The few figures the Dealer home shows."""
    cars = car_rows(conn)
    all_exp = expense_rows(conn)
    return {"directors": directors(conn), "totals": totals(cars, all_exp),
            "not_split": sum(1 for c in cars if not c["split_set"]) + sum(1 for x in all_exp if not x["split_set"])}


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


def register(app, db, period_of=None) -> None:
    """Add the /api/investments routes. Call before the front-end catch-all route.
    `period_of(conn, p)` reads the period picker (server.create_app's `period`)."""

    @app.get("/api/investments")
    def get_investments(p: str = "", conn=Depends(db)):
        return overview(conn, period_of(conn, p) if (p and period_of) else None)

    @app.get("/api/investments/summary")
    def get_investments_summary(conn=Depends(db)):
        return summary(conn)

    @app.put("/api/investments/cars/{car_id}")
    @_checked
    def put_split(car_id: int, body: dict, conn=Depends(db)):
        with conn:
            return set_split(conn, car_id, body)

    @app.put("/api/investments/expenses/{txn_id}")
    @_checked
    def put_expense_split(txn_id: int, body: dict, conn=Depends(db)):
        with conn:
            return set_expense_split(conn, txn_id, body)

    @app.put("/api/investments/directors")
    @_checked
    def put_directors(body: dict, conn=Depends(db)):
        with conn:
            return {"directors": set_directors(conn, body)}
