"""Investments: what each director put into each car, and what each has made.

There can be any number of directors. Each car and each business expense has a split: every
director's share, from 0 to 1, adding up to 1. A car lists what was paid out for it (buy price
and every linked expense, VAT included), the VAT the business gets back on its VAT return for
those costs, the sale price and the VAT due on the sale. Profit always comes from
core.car_overview, so it matches the Stock Book.

Business expenses are the expenses in the books that aren't linked to a car. Each one is split
between the directors as they choose; its cost after any VAT reclaimed comes off each director's
total by their share.

A car or expense with no split saved yet counts as 50/50 between the original two directors (ids 0
and 1; if one has been removed, the first two in the list), so anyone added later starts at 0%.
It is flagged as not split.

A car can also have fixed amounts: a director who put in, say, £4,762.05 towards the car has that
much of everything paid on it, and the rest is split by the saved shares between the others. A
cost added to the car later goes to the others. Their share of the car (and so of its profit) is
the fixed amount over everything paid.

Capital is what each director has put into the business: an amount typed in (money that didn't go
through the bank) plus bank transactions tagged as theirs (money in adds, money out takes back).
Left over to give = capital + made so far - still in unsold cars; all of them added up is what
should be in the bank. Settle up compares each director's split of everything paid out with their
capital, and says who pays whom.

Directors are kept here with a fixed id each, so renaming or reordering never moves a split.
The first time this runs it starts from the two directors the old two-person version used (and
any further names on the Business page), and carries over every saved split, capital amount and
bank tag.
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
ZERO = Decimal("0")
ONE = Decimal("1")
PLACES = Decimal("0.0001")
FINE = Decimal("0.00000001")
MAX_DIRECTORS = 12

# The old two-person tables are kept (never dropped) and only read once, to carry their data over.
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
CREATE TABLE IF NOT EXISTS investment_capital (
    slot INTEGER PRIMARY KEY CHECK (slot IN (0, 1)),
    amount TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS investment_capital_txns (
    txn_id INTEGER PRIMARY KEY REFERENCES transactions(id) ON DELETE CASCADE,
    slot INTEGER NOT NULL CHECK (slot IN (0, 1)),
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS investment_people (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    position INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS investment_shares (
    kind TEXT NOT NULL CHECK (kind IN ('car', 'expense')),
    item_id INTEGER NOT NULL,
    person INTEGER NOT NULL,
    share TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (kind, item_id, person)
);
CREATE TABLE IF NOT EXISTS investment_capital_typed (
    person INTEGER PRIMARY KEY,
    amount TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS investment_capital_tags (
    txn_id INTEGER PRIMARY KEY REFERENCES transactions(id) ON DELETE CASCADE,
    person INTEGER NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS investment_fixed (
    car_id INTEGER NOT NULL,
    person INTEGER NOT NULL,
    amount TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (car_id, person)
);
CREATE TABLE IF NOT EXISTS investment_meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
);
"""


def ensure(conn) -> None:
    """Create the investment tables if they are missing, then carry the two-person data over once.
    Existing tables are never changed."""
    conn.executescript(SCHEMA)
    _migrate(conn)


class Missing(Exception):
    """Something the request names isn't there (answered with 404)."""


def _stamp() -> str:
    return datetime.now(LONDON).replace(tzinfo=None).isoformat(timespec="seconds")


def _today() -> date:
    return datetime.now(LONDON).date()


def _fmt(v) -> str | None:
    return None if v is None else str(core.pence(Decimal(str(v))))


def _share(v) -> Decimal:
    """One director's share, 0 to 1, kept to four places (60% is 0.6000)."""
    if isinstance(v, bool) or v is None or (isinstance(v, str) and not v.strip()):
        raise ValueError("Give each share from 0 to 1.")
    try:
        d = Decimal(str(v).strip())
    except InvalidOperation:
        raise ValueError("Give each share from 0 to 1.") from None
    if not d.is_finite() or d < 0 or d > 1:
        raise ValueError("Each share should be between 0 and 1.")
    return d.quantize(PLACES)


def _fit(shares: dict[int, Decimal]) -> dict[int, Decimal]:
    """Make four-place shares add up to exactly 1: the biggest takes the last 0.0001 or so."""
    gap = ONE - sum(shares.values(), ZERO)
    if gap and shares:
        top = max(shares, key=lambda k: (shares[k], -k))
        shares[top] += gap
    return shares


def equal(ids: list[int]) -> dict[int, Decimal]:
    """An equal split between these directors (thirds are 0.3334, 0.3333, 0.3333)."""
    if not ids:
        return {}
    each = (ONE / len(ids)).quantize(PLACES, rounding="ROUND_DOWN")
    out = {i: each for i in ids}
    out[ids[0]] += ONE - each * len(ids)
    return out


def default_ids(ids: list[int]) -> list[int]:
    """Who shares an item with no split saved: the original two directors, else the first two."""
    return [i for i in ids if i in (0, 1)] if all(i in ids for i in (0, 1)) else ids[:2]


def parse_shares(raw, ids: list[int]) -> dict[int, Decimal]:
    """{director id: share} from a request; every id must be a director, and they must add up to
    100%. Zero shares are dropped."""
    if not isinstance(raw, dict) or not raw:
        raise ValueError("Give each investor's share.")
    out: dict[int, Decimal] = {}
    for k, v in raw.items():
        try:
            pid = int(k)
        except (TypeError, ValueError):
            raise ValueError("That isn't one of the investors.") from None
        if pid not in ids:
            raise ValueError("That isn't one of the investors.")
        out[pid] = out.get(pid, ZERO) + _share(v)
    out = {k: v for k, v in out.items() if v}
    if abs(sum(out.values(), ZERO) - ONE) > Decimal("0.0005"):
        raise ValueError("The shares need to add up to 100%.")
    return _fit(out)


def _shares_text(shares: dict[int, Decimal]) -> dict[str, str]:
    return {str(k): str(v) for k, v in shares.items()}


# ---------------------------------------------------------------- directors

def _nice(name: str) -> str:
    """Companies House lists 'SURNAME, Firstname Middle'; show 'Firstname Surname'."""
    if "," in name:
        last, first = name.split(",", 1)
        first = first.strip().split(" ")[0] if first.strip() else ""
        return f"{first} {last.strip().title()}".strip()
    return name.strip()


def _listed(conn) -> list[str]:
    """The names on the Business page's Active directors, one per line."""
    biz = core.get_business(conn) or {}
    return [_nice(n) for n in (biz.get("directors") or "").splitlines() if n.strip()]


def people(conn) -> list[dict]:
    """The directors in order, as [{id, name}]. The first call starts the list: the two names the
    old version showed (saved, else from the Business page), then any further Business names."""
    rows = conn.execute("SELECT id, name FROM investment_people ORDER BY position, id").fetchall()
    if rows:
        return [{"id": r["id"], "name": r["name"]} for r in rows]
    saved = {r["slot"]: r["name"] for r in conn.execute("SELECT slot, name FROM investment_directors")}
    listed = _listed(conn)
    names = [saved.get(i) or (listed[i] if i < len(listed) else f"Investor {i + 1}") for i in (0, 1)]
    names += [n for n in listed[2:MAX_DIRECTORS] if n not in names]
    for i, n in enumerate(names):
        conn.execute("INSERT INTO investment_people (id, name, position) VALUES (?, ?, ?) ON CONFLICT (id) DO NOTHING",
                     (i, n[:60], i))
    return [{"id": r["id"], "name": r["name"]}
            for r in conn.execute("SELECT id, name FROM investment_people ORDER BY position, id")]


def directors(conn) -> list[str]:
    """Just the names, in order."""
    return [p["name"] for p in people(conn)]


def suggestions(conn, ppl: list[dict] | None = None) -> list[str]:
    """Business page directors not in the list yet, to add with one click."""
    have = {p["name"].strip().lower() for p in (ppl if ppl is not None else people(conn))}
    return [n for n in _listed(conn) if n.strip().lower() not in have]


def _in_use(conn, pid: int) -> bool:
    return bool(
        conn.execute("SELECT 1 FROM investment_shares WHERE person = ? LIMIT 1", (pid,)).fetchone()
        or conn.execute("SELECT 1 FROM investment_fixed WHERE person = ? LIMIT 1", (pid,)).fetchone()
        or conn.execute("SELECT 1 FROM investment_capital_tags WHERE person = ? LIMIT 1", (pid,)).fetchone()
        or any(Decimal(r["amount"]) for r in conn.execute(
            "SELECT amount FROM investment_capital_typed WHERE person = ?", (pid,))))


def set_people(conn, data: dict) -> list[dict]:
    """Save the whole list: [{id, name}] in order. An entry without an id is a new director; one
    left out is removed, which only works while nothing is split to them or tagged as theirs."""
    rows = data.get("directors")
    if not isinstance(rows, list) or not rows:
        raise ValueError("Keep at least one investor.")
    if len(rows) > MAX_DIRECTORS:
        raise ValueError(f"Up to {MAX_DIRECTORS} investors.")
    current = {p["id"]: p for p in people(conn)}
    seen, clean = set(), []
    for r in rows:
        if not isinstance(r, dict):
            raise ValueError("Give each investor a name.")
        name = core.text(r.get("name"))[:60]
        if not name:
            raise ValueError("Every investor needs a name.")
        pid = r.get("id")
        if pid is not None:
            if isinstance(pid, bool) or not isinstance(pid, int) or pid not in current or pid in seen:
                raise ValueError("That investor isn't in the list any more. Reload and try again.")
            seen.add(pid)
        clean.append((pid, name))
    for pid, p in current.items():
        if pid not in seen and _in_use(conn, pid):
            raise ValueError(f"{p['name']} still has a split or capital. Move those to someone else first.")
    next_id = max(current, default=-1) + 1
    conn.execute("DELETE FROM investment_people")
    out = []
    for pos, (pid, name) in enumerate(clean):
        if pid is None:
            pid, next_id = next_id, next_id + 1
        conn.execute("INSERT INTO investment_people (id, name, position) VALUES (?, ?, ?)", (pid, name, pos))
        out.append({"id": pid, "name": name})
    return out


# ---------------------------------------------------------------- carrying the old data over

def _migrate(conn) -> None:
    """Once: the two-person splits (share_a for the first, the rest for the second), capital and
    bank tags become rows for directors 0 and 1."""
    if conn.execute("SELECT 1 FROM investment_meta WHERE key = 'many_directors'").fetchone():
        return
    with conn:
        people(conn)
        stamp = _stamp()
        for table, kind, key in (("investment_splits", "car", "car_id"), ("investment_expense_splits", "expense", "txn_id")):
            for r in conn.execute(f"SELECT {key} AS item, share_a FROM {table}").fetchall():
                a = Decimal(r["share_a"])
                for pid, sh in ((0, a), (1, ONE - a)):
                    if sh:
                        conn.execute("INSERT INTO investment_shares (kind, item_id, person, share, updated_at) "
                                     "VALUES (?, ?, ?, ?, ?) ON CONFLICT (kind, item_id, person) DO NOTHING",
                                     (kind, r["item"], pid, str(sh), stamp))
        for r in conn.execute("SELECT slot, amount FROM investment_capital").fetchall():
            conn.execute("INSERT INTO investment_capital_typed (person, amount, updated_at) VALUES (?, ?, ?) "
                         "ON CONFLICT (person) DO NOTHING", (r["slot"], r["amount"], stamp))
        for r in conn.execute("SELECT txn_id, slot FROM investment_capital_txns").fetchall():
            conn.execute("INSERT INTO investment_capital_tags (txn_id, person, updated_at) VALUES (?, ?, ?) "
                         "ON CONFLICT (txn_id) DO NOTHING", (r["txn_id"], r["slot"], stamp))
        conn.execute("INSERT INTO investment_meta (key, value) VALUES ('many_directors', ?)", (stamp,))


# ---------------------------------------------------------------- splits

def _saved_shares(conn, kind: str) -> dict[int, dict[int, Decimal]]:
    out: dict[int, dict[int, Decimal]] = {}
    for r in conn.execute("SELECT item_id, person, share FROM investment_shares WHERE kind = ?", (kind,)):
        out.setdefault(r["item_id"], {})[r["person"]] = Decimal(r["share"])
    return out


def _split_of(saved: dict[int, dict[int, Decimal]], item_id: int, ids: list[int]) -> tuple[dict[str, str], bool]:
    """The item's shares for the current directors, and whether a split was saved. Shares of a
    director no longer listed can't happen (removal is refused while they have one)."""
    s = saved.get(item_id)
    if s:
        return _shares_text({k: v for k, v in s.items() if k in ids}), True
    return _shares_text(equal(default_ids(ids))), False


def _save_split(conn, kind: str, item_id: int, shares: dict[int, Decimal]) -> None:
    conn.execute("DELETE FROM investment_shares WHERE kind = ? AND item_id = ?", (kind, item_id))
    stamp = _stamp()
    for pid, sh in shares.items():
        conn.execute("INSERT INTO investment_shares (kind, item_id, person, share, updated_at) VALUES (?, ?, ?, ?, ?)",
                     (kind, item_id, pid, str(sh), stamp))


def _ids(conn) -> list[int]:
    return [p["id"] for p in people(conn)]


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


def effective(paid: Decimal, fixed: dict[int, Decimal], rest: dict[int, Decimal]) -> dict[int, Decimal]:
    """Each director's share of a car with fixed amounts: fixed / paid, plus their saved share of
    what's left after the fixed amounts. Fixed amounts above what was paid are scaled down to it;
    with nobody sharing the rest, it goes to the fixed directors in proportion."""
    if not fixed:
        return rest
    total_fixed = sum(fixed.values(), ZERO)
    if paid <= 0 or total_fixed >= paid or not rest:
        return _fit({k: (v / total_fixed).quantize(PLACES) for k, v in fixed.items()}) if total_fixed else rest
    left = (paid - total_fixed) / paid
    out = {k: v / paid for k, v in fixed.items()}
    for k, v in rest.items():
        out[k] = out.get(k, ZERO) + v * left
    # Eight places, so a fixed £ amount comes back to the penny on any price.
    return _fit({k: v.quantize(FINE) for k, v in out.items() if v})


def car_rows(conn, cars: list[dict] | None = None, ids: list[int] | None = None) -> list[dict]:
    cars = cars if cars is not None else core.car_overview(conn, _today())
    ids = ids if ids is not None else _ids(conn)
    saved = _saved_shares(conn, "car")
    fixed_all: dict[int, dict[int, Decimal]] = {}
    for r in conn.execute("SELECT car_id, person, amount FROM investment_fixed"):
        if r["person"] in ids:
            fixed_all.setdefault(r["car_id"], {})[r["person"]] = Decimal(r["amount"])
    out = []
    for c in cars:
        lines = _lines(c)
        paid = sum((x["paid"] for x in lines), ZERO)
        vat_back = sum((x["vat"] for x in lines), ZERO)
        sold = c["sale_date"] is not None and c["profit"] is not None
        rest, split_set = _split_of(saved, c["id"], ids)
        fixed = fixed_all.get(c["id"], {})
        shares = _shares_text(effective(paid, fixed, {int(k): Decimal(v) for k, v in rest.items()})) if fixed else rest
        out.append({
            "car_id": c["id"], "reg": c["reg"] or "", "make_model": c["make_model"] or "",
            "purchase_date": core.iso(c["purchase_date"]), "sale_date": core.iso(c["sale_date"]), "sold": sold,
            "shares": shares, "split_set": split_set or bool(fixed),
            "rest": rest if (split_set or not fixed) else {}, "fixed": {str(k): _fmt(v) for k, v in fixed.items()},
            "lines": [{**x, "paid": _fmt(x["paid"]), "vat": _fmt(x["vat"])} for x in lines],
            "paid": _fmt(paid), "vat_back": _fmt(vat_back), "cost": _fmt(paid - vat_back),
            "takings": _fmt(c["takings"]) if sold else None,
            "vat_due": _fmt(c["vat_due"]) if sold else None,
            "profit": _fmt(c["profit"]) if sold else None,
            "complete": c["purchase_price"] is not None,
        })
    return out


def parse_fixed(raw, ids: list[int]) -> dict[int, Decimal]:
    """{director id: amount} put in towards a car; blank or zero amounts are dropped."""
    if raw in (None, {}):
        return {}
    if not isinstance(raw, dict):
        raise ValueError("Give each fixed amount against an investor.")
    out = {}
    for k, v in raw.items():
        try:
            pid = int(k)
        except (TypeError, ValueError):
            raise ValueError("That isn't one of the investors.") from None
        if pid not in ids:
            raise ValueError("That isn't one of the investors.")
        amt = _amount(v)
        if amt:
            out[pid] = amt
    return out


def set_split(conn, car_id: int, data: dict) -> dict:
    """{"shares": {id: share}, "fixed": {id: amount}}. Shares split what's left after the fixed
    amounts and add up to 100%; with fixed amounts they may be left out. A director can't have
    both. Saving without fixed amounts clears any there were."""
    ids = _ids(conn)
    fixed = parse_fixed(data.get("fixed"), ids)
    raw = data.get("shares")
    shares = parse_shares(raw, ids) if (raw or not fixed) else {}
    if set(fixed) & set(shares):
        raise ValueError("An investor with a fixed amount doesn't also take a share of the rest.")
    if not conn.execute("SELECT 1 FROM cars WHERE id = ?", (car_id,)).fetchone():
        raise Missing("That car isn't there any more.")
    _save_split(conn, "car", car_id, shares)
    conn.execute("DELETE FROM investment_fixed WHERE car_id = ?", (car_id,))
    for pid, amt in fixed.items():
        conn.execute("INSERT INTO investment_fixed (car_id, person, amount, updated_at) VALUES (?, ?, ?, ?)",
                     (car_id, pid, str(amt), _stamp()))
    out = {"car_id": car_id, "shares": _shares_text(shares)}
    if fixed:
        out["fixed"] = {str(k): _fmt(v) for k, v in fixed.items()}
    return out


# ---------------------------------------------------------------- business expenses

def expense_rows(conn, period: core.Period | None = None, ids: list[int] | None = None) -> list[dict]:
    """Expenses in the books not linked to a car (newest first), optionally only one period's."""
    ids = ids if ids is not None else _ids(conn)
    sql = "SELECT id, date, description, amount, category, vat FROM transactions WHERE car_id IS NULL AND category IN (?, ?)"
    params: list = [core.EXPENSE_VAT, core.EXPENSE_NO_VAT]
    if period:
        sql += " AND date BETWEEN ? AND ?"
        params += [period.start.isoformat(), period.end.isoformat()]
    saved = _saved_shares(conn, "expense")
    reg = core.vat_reg_date(conn)
    out = []
    for r in conn.execute(sql + " ORDER BY date DESC, id DESC", tuple(params)):
        day = core.to_date(r["date"])
        paid = -core.dec(r["amount"])
        vat = core.dec(r["vat"]) if r["category"] == core.EXPENSE_VAT and core.vat_counts(reg, day) else ZERO
        shares, split_set = _split_of(saved, r["id"], ids)
        out.append({"id": r["id"], "date": core.iso(day), "description": r["description"] or "",
                    "paid": _fmt(paid), "vat_back": _fmt(vat), "cost": _fmt(paid - vat),
                    "shares": shares, "split_set": split_set})
    return out


def set_expense_split(conn, txn_id: int, data: dict) -> dict:
    shares = parse_shares(data.get("shares"), _ids(conn))
    row = conn.execute("SELECT car_id, category FROM transactions WHERE id = ?", (txn_id,)).fetchone()
    if not row:
        raise Missing("That expense isn't there any more.")
    if row["car_id"] is not None or row["category"] not in core.EXPENSE_CATEGORIES:
        raise ValueError("That isn't a business expense. Costs linked to a car follow the car's split.")
    _save_split(conn, "expense", txn_id, shares)
    return {"id": txn_id, "shares": _shares_text(shares)}


# ---------------------------------------------------------------- capital

def _amount(raw) -> Decimal:
    try:
        v = Decimal(str(raw if raw not in (None, "") else "0").replace(",", "").replace("£", "").strip())
    except InvalidOperation:
        raise ValueError("Type the capital as an amount, like 25000.") from None
    if not v.is_finite() or v < 0:
        raise ValueError("Capital can't be below zero.")
    if v > Decimal("100000000"):
        raise ValueError("That capital is too big.")
    return core.pence(v)


def capital(conn, ids: list[int] | None = None) -> list[dict]:
    """Per director (in order): the typed amount, each tagged bank payment (oldest first), and the
    total. A tagged line only counts while it's still Exclude."""
    ids = ids if ids is not None else _ids(conn)
    typed = {r["person"]: Decimal(r["amount"]) for r in conn.execute("SELECT person, amount FROM investment_capital_typed")}
    out = {i: {"typed": typed.get(i, ZERO), "bank": ZERO, "payments": []} for i in ids}
    for r in conn.execute("SELECT t.id, t.date, t.description, t.amount, c.person FROM investment_capital_tags c "
                          "JOIN transactions t ON t.id = c.txn_id WHERE t.category = ? ORDER BY t.date, t.id",
                          (core.EXCLUDE,)):
        d = out.get(r["person"])
        if d is None:
            continue
        amt = core.dec(r["amount"]) or ZERO
        d["bank"] += amt
        d["payments"].append({"id": r["id"], "date": core.iso(core.to_date(r["date"])),
                              "description": r["description"] or "", "amount": _fmt(amt)})
    return [{"id": i, "typed": _fmt(out[i]["typed"]), "bank": _fmt(out[i]["bank"]),
             "total": _fmt(out[i]["typed"] + out[i]["bank"]), "payments": out[i]["payments"]} for i in ids]


def set_capital(conn, data: dict) -> list[dict]:
    """{"amounts": {director id: amount}}: the typed capital. Directors left out keep theirs."""
    amounts = data.get("amounts")
    ids = _ids(conn)
    if not isinstance(amounts, dict) or not amounts:
        raise ValueError("Give each investor's capital.")
    vals = {}
    for k, v in amounts.items():
        try:
            pid = int(k)
        except (TypeError, ValueError):
            raise ValueError("That isn't one of the investors.") from None
        if pid not in ids:
            raise ValueError("That isn't one of the investors.")
        vals[pid] = _amount(v)
    for pid, v in vals.items():
        conn.execute("DELETE FROM investment_capital_typed WHERE person = ?", (pid,))
        conn.execute("INSERT INTO investment_capital_typed (person, amount, updated_at) VALUES (?, ?, ?)",
                     (pid, str(v), _stamp()))
    return capital(conn, ids)


def capital_tags(conn) -> dict[int, int]:
    return {r["txn_id"]: r["person"] for r in conn.execute("SELECT txn_id, person FROM investment_capital_tags")}


def set_capital_txn(conn, txn_id: int, data: dict) -> dict:
    """Tag a bank transaction as one director's capital ({"person": id}), or untag it (null).
    Only Exclude transactions can be capital, so the VAT return and reports never count it."""
    pid = data.get("person")
    row = conn.execute("SELECT category FROM transactions WHERE id = ?", (txn_id,)).fetchone()
    if not row:
        raise Missing("That transaction isn't there any more.")
    if pid is not None and (isinstance(pid, bool) or not isinstance(pid, int) or pid not in _ids(conn)):
        raise ValueError("Pick one of the investors.")
    if pid is not None and row["category"] != core.EXCLUDE:
        raise ValueError("Set the category to Exclude first. Capital isn't counted on the VAT return.")
    conn.execute("DELETE FROM investment_capital_tags WHERE txn_id = ?", (txn_id,))
    if pid is None:
        return {"id": txn_id, "person": None}
    conn.execute("INSERT INTO investment_capital_tags (txn_id, person, updated_at) VALUES (?, ?, ?)", (txn_id, pid, _stamp()))
    return {"id": txn_id, "person": pid}


# ---------------------------------------------------------------- totals

def _sh(row: dict, pid: int) -> Decimal:
    return Decimal(row["shares"].get(str(pid), "0"))


def totals(ids: list[int], cars: list[dict], expenses: list[dict]) -> list[dict]:
    """Per director (in order): still in unsold cars (what was paid out), back from sold cars
    (cost plus profit), profit, their share of business expenses, and made = profit less that."""
    t = {i: {"in_cars": ZERO, "back": ZERO, "profit": ZERO, "expenses": ZERO, "cars": 0} for i in ids}
    for c in cars:
        for i in ids:
            share = _sh(c, i)
            if not share:
                continue
            t[i]["cars"] += 1
            if c["profit"] is None:
                t[i]["in_cars"] += Decimal(c["paid"]) * share
            else:
                t[i]["back"] += (Decimal(c["cost"]) + Decimal(c["profit"])) * share
                t[i]["profit"] += Decimal(c["profit"]) * share
    for x in expenses:
        cost = Decimal(x["cost"])
        for i in ids:
            t[i]["expenses"] += cost * _sh(x, i)
    return [{**{k: _fmt(v) for k, v in t[i].items() if k != "cars"}, "cars": t[i]["cars"],
             "made": _fmt(t[i]["profit"] - t[i]["expenses"])} for i in ids]


def left_over(totals_: list[dict], cap: list[dict]) -> dict:
    """Left over to give each director, and all of them together (what should be in the bank)."""
    left = [Decimal(c["total"]) + Decimal(t["made"]) - Decimal(t["in_cars"]) for t, c in zip(totals_, cap)]
    return {"left": [_fmt(v) for v in left], "in_bank": _fmt(sum(left, ZERO))}


def settle(ids: list[int], cars: list[dict], expenses: list[dict], cap: list[dict]) -> dict:
    """Who owes whom so each director has put in exactly their split.

    needed = their split of everything paid out: every car's price paid (sold or not, fees and
    costs included, VAT included) plus every business expense. Profit and loss play no part.
    The director furthest short pays the one with the most extra first, and so on; whatever is
    still short after everyone's extra is used up goes into the business. `from` and `to` are
    places in the directors list (to is None for the business)."""
    need = {i: ZERO for i in ids}
    for x in [*cars, *expenses]:
        paid = Decimal(x["paid"])
        for i in ids:
            need[i] += paid * _sh(x, i)
    over = [core.pence(Decimal(c["total"]) - need[i]) for i, c in zip(ids, cap)]
    extra = {k: v for k, v in enumerate(over) if v > 0}
    pays = []
    for k in sorted((k for k, v in enumerate(over) if v < 0), key=lambda k: (over[k], k)):
        short = -over[k]
        for j in sorted(extra, key=lambda j: (-extra[j], j)):
            if short <= 0:
                break
            amt = min(short, extra[j])
            if amt > 0:
                pays.append({"from": k, "to": j, "amount": _fmt(amt)})
                extra[j] -= amt
                short -= amt
        if short > 0:
            pays.append({"from": k, "to": None, "amount": _fmt(short)})
    return {"needed": [_fmt(need[i]) for i in ids], "short": [_fmt(max(-v, ZERO)) for v in over],
            "extra": [_fmt(max(v, ZERO)) for v in over], "payments": pays}


def overview(conn, period: core.Period | None = None) -> dict:
    ppl = people(conn)
    ids = [p["id"] for p in ppl]
    cars = car_rows(conn, ids=ids)
    all_exp = expense_rows(conn, ids=ids)
    shown = expense_rows(conn, period, ids=ids) if period else all_exp
    tot, cap = totals(ids, cars, all_exp), capital(conn, ids)
    return {
        "people": ppl, "directors": [p["name"] for p in ppl], "suggestions": suggestions(conn, ppl),
        "default_split": default_ids(ids),
        "cars": cars, "totals": tot, "capital": cap, **left_over(tot, cap),
        "settle": settle(ids, cars, all_exp, cap),
        "expenses": shown, "all_expenses": all_exp, "period": period.label if period else "All time",
        "not_split": {"cars": sum(1 for c in cars if not c["split_set"]),
                      "expenses": sum(1 for x in all_exp if not x["split_set"])},
    }


def summary(conn) -> dict:
    """The few figures the Dealer home shows."""
    ppl = people(conn)
    ids = [p["id"] for p in ppl]
    cars = car_rows(conn, ids=ids)
    all_exp = expense_rows(conn, ids=ids)
    return {"directors": [p["name"] for p in ppl], "totals": totals(ids, cars, all_exp),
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

    @app.put("/api/investments/capital")
    @_checked
    def put_capital(body: dict, conn=Depends(db)):
        with conn:
            return {"capital": set_capital(conn, body)}

    @app.get("/api/investments/capital-txns")
    def get_capital_txns(conn=Depends(db)):
        return {"people": people(conn), "tags": {str(k): v for k, v in capital_tags(conn).items()}}

    @app.put("/api/investments/capital-txns/{txn_id}")
    @_checked
    def put_capital_txn(txn_id: int, body: dict, conn=Depends(db)):
        with conn:
            return set_capital_txn(conn, txn_id, body)

    @app.put("/api/investments/directors")
    @_checked
    def put_directors(body: dict, conn=Depends(db)):
        with conn:
            ppl = set_people(conn, body)
            return {"people": ppl, "suggestions": suggestions(conn, ppl)}
