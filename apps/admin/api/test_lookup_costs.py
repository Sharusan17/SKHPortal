"""Paid lookups are kept and used again: through restarts, double clicks and different screens. No paid calls
are made. Run from apps/admin/api with: python -m pytest test_lookup_costs.py -q"""
import io
import json
import sqlite3
import threading
import time
import zipfile
from datetime import datetime

import psycopg
import pytest

import core
import lookup_store
import lookups as lk
import users
import vdg_samples as sample
from test_car_photos import conn  # noqa: F401 (a fixture)
from test_site_info import CAR, both, db, env, needs_db  # noqa: F401 (fixtures)
from test_vehicle_data import changed, vdg  # noqa: F401 (a fixture)

REG = {"reg": "AB12CDE"}


@pytest.fixture
def fresh(both):  # noqa: F811
    """Both businesses with no cars or lookups: the tests share a database."""
    with psycopg.connect(both[3], autocommit=True) as c:
        for schema in ("admin", "ace_admin"):
            for table in ("lookup_saved", "lookup_costs", "cars"):
                c.execute(f"DELETE FROM {schema}.{table}")
    return both


def costs(c):
    return c.get("/admin/api/lookup-costs").json()


@needs_db
def test_a_restart_does_not_pay_again(fresh, vdg):  # noqa: F811
    _, skh, _, _ = fresh
    for path in ("vehicle-history", "vehicle-spec", "vehicle-tyres"):
        assert skh.get(f"/admin/api/{path}", params=REG).status_code == 200
        lk._vdg_cache.clear()  # what a restart does
        r = skh.get(f"/admin/api/{path}", params=REG)
        assert r.status_code == 200 and r.json()["billing"]["cached"], r.text
    assert vdg.packages == ["VDICheck", "SpecAndOptionsDetails", "TyreDetails"]


@needs_db
def test_nothing_on_record_is_remembered_too(fresh, vdg):  # noqa: F811
    _, skh, _, _ = fresh
    vdg.replies["SpecAndOptionsDetails"] = sample.error(2)
    for _ in range(2):
        assert "nothing for" in skh.get("/admin/api/vehicle-spec", params=REG).json()["detail"]
        lk._vdg_cache.clear()
    assert len(vdg.seen) == 1


@needs_db
def test_each_business_has_its_own_record(fresh, vdg):  # noqa: F811
    _, skh, ace, _ = fresh
    assert ace.get("/admin/api/vehicle-everything", params={**REG, "mileage": "42000"}).status_code == 200
    a = costs(ace)
    assert a["cost"] == pytest.approx(0.61) and (a["paid"], a["reused"], a["unpriced"]) == (4, 0, 0)
    assert {r["who"] for r in a["latest"]} != {""} and {r["term"] for r in a["latest"]} == {"AB12CDE"}
    assert costs(skh)["latest"] == []
    ace.get("/admin/api/vehicle-spec", params=REG)
    assert (costs(ace)["cost"], costs(ace)["reused"]) == (pytest.approx(0.61), 1)
    assert ace.get("/admin/api/lookup-costs", params={"month": "2020-01"}).json()["paid"] == 0
    assert ace.get("/admin/api/lookup-costs", params={"month": "x"}).status_code == 400


def test_only_an_admin_sees_the_costs():
    assert users.decide({"role": "user"}, "GET", "/api/lookup-costs", {})[0] == "deny"


@needs_db
def test_saving_a_new_car_never_pays(fresh, vdg):  # noqa: F811
    _, skh, _, _ = fresh
    skh.get("/admin/api/vehicle-everything", params={**REG, "parts": "details"})
    assert vdg.packages == ["VehicleDetails", "MotHistoryDetails"]
    car = skh.post("/admin/api/cars", json=CAR).json()["id"]
    lk._vdg_cache.clear()
    r = skh.post(f"/admin/api/cars/{car}/check?only=saved")
    assert r.status_code == 200 and len(vdg.seen) == 2, r.text
    saved = next(c for c in skh.get("/admin/api/cars").json() if c["id"] == car)
    assert saved["mot_expiry"] == "2027-02-27"
    assert costs(skh)["reused"] == 0  # our own saving isn't somebody asking twice

    other = skh.post("/admin/api/cars", json={**CAR, "reg": "ZZ19 ZZZ"}).json()["id"]
    r = skh.post(f"/admin/api/cars/{other}/check?only=saved")
    assert r.status_code == 400 and "Nothing is saved" in r.json()["detail"] and len(vdg.seen) == 2


@needs_db
def test_check_again_buys_only_the_mot_and_keeps_the_details(fresh, vdg):  # noqa: F811
    _, skh, _, _ = fresh
    car = skh.post("/admin/api/cars", json=CAR).json()["id"]
    skh.put(f"/admin/api/cars/{car}/vehicle-details", json={"gearbox": "Automatic"})
    r = skh.post(f"/admin/api/cars/{car}/check?only=mot")
    assert r.status_code == 200 and vdg.packages == ["MotHistoryDetails"], r.text
    saved = next(c for c in skh.get("/admin/api/stock").json() if c["id"] == car)
    assert saved["mot_expiry"] == "2027-02-27" and saved["vehicle_details"] == {"gearbox": "Automatic"}
    assert r.json()["result"]["details"] == {}  # so the page never offers to save over the full details
    for reg, known in (("ab12cde", True), ("AB12 CDF", False)):  # another reg means the whole check again
        assert skh.patch(f"/admin/api/cars/{car}", json={"reg": reg}).status_code == 200
        saved = next(c for c in skh.get("/admin/api/stock").json() if c["id"] == car)
        assert bool(saved["checked_at"]) is known and saved["vehicle_details"] == {"gearbox": "Automatic"}
    vdg.replies["MotHistoryDetails"] = {**sample.MOT_REPLY, "ResponseInformation": {"StatusCode": 21}}
    lk._vdg_cache.clear()
    r = lk.vdg_mot_check("AB12CDE")
    assert r["plate_retained"] and r["mileage_history"] == [] and r["mot_expiry"] is None


# ---------------------------------------------------------------- what is kept

def on(monkeypatch, day):
    monkeypatch.setattr(lookup_store, "now", lambda: datetime.fromisoformat(f"{day}T09:00:00+00:00"))
    lk._vdg_cache.clear()


MILES = {**REG, "mileage": "42000"}


@needs_db
def test_kept_for_good_without_ids_and_in_the_backup(conn, vdg, monkeypatch):  # noqa: F811
    conn.execute("CREATE TABLE lookup_day (key TEXT PRIMARY KEY, day TEXT NOT NULL, reply TEXT NOT NULL)")
    old = json.dumps({"results": sample.VALUATION["Results"], "retained": False, "warning": ""})
    conn.execute("INSERT INTO lookup_day VALUES (?, ?, ?)", ("valuation|ValuationDetails|OLD1|Mileage=42000", "2026-01-01", old))
    for _ in range(2):  # what was kept for the day moves over, once
        store = lookup_store.Store(conn)
    assert [r["miles"] for r in store.find("valuation", "OLD1")] == [42000]
    on(monkeypatch, "2026-01-01")
    with lookup_store.asking(store, "Mo"):
        first = lk.vdg_vehicle_check("AB12CDE")
        assert first["looked_up_on"] is None
    kept = " ".join(r["reply"] for r in conn.execute("SELECT reply FROM lookup_saved").fetchall())
    assert "A3 SPORTBACK" in kept and "SECRETVIN" not in kept and "SECRETENGINE" not in kept and "45678" not in kept
    data = zipfile.ZipFile(io.BytesIO(core.backup_zip(conn))).read("vat.db")
    copy = sqlite3.connect(":memory:")
    copy.deserialize(data)
    assert copy.execute("SELECT COUNT(*) FROM lookup_saved").fetchone()[0] == 3

    on(monkeypatch, "2028-01-01")  # two years on, the car's details still cost nothing
    with lookup_store.asking(lookup_store.Store(conn), "Mo"):
        r = lk.vdg_vehicle_check("AB12CDE")
    assert len(vdg.seen) == 2 and r["billing"]["cached"] and r["looked_up_on"] == r["billing"]["saved_on"] == "2026-01-01"


@needs_db
def test_a_value_lasts_30_days_and_never_renews_by_itself(fresh, vdg, monkeypatch):  # noqa: F811
    _, skh, ace, _ = fresh
    car = skh.post("/admin/api/cars", json=CAR).json()["id"]
    on(monkeypatch, "2026-03-01")
    path = "/admin/api/vehicle-valuation"
    assert skh.get(path, params={**MILES, "saved": True}).json() is None and not vdg.seen  # looking never pays
    skh.get(path, params=MILES)
    on(monkeypatch, "2026-03-31")  # 30 days: still good, and for about the same mileage
    assert skh.get(path, params={**REG, "mileage": "43,000"}).json()["billing"]["saved_on"] == "2026-03-01"
    assert skh.get("/admin/api/vehicle-saved", params=MILES).json()["valuation"] == {"pence": 0, "saved_on": "2026-03-01"}
    value = lambda: [r for r in skh.get("/admin/api/reminders").json() if r["kind"] == "value"]  # noqa: E731
    assert len(vdg.seen) == 1 and value() == []

    on(monkeypatch, "2026-04-01")  # 31 days: flagged, but shown and not paid for until asked
    assert [r["text"] for r in value()] == ["AB12 CDE: value is 31 days old"]
    v = skh.get(path, params={**MILES, "saved": True}).json()
    assert v["old"] and not v["far"] and v["values"] and len(vdg.seen) == 1
    assert skh.get("/admin/api/vehicle-saved", params=MILES).json()["valuation"]["pence"] == 20
    vdg.replies["ValuationDetails"] = changed(sample.VALUATION, "ValuationDetails", "ValuationFigures", "DealerForecourt", value=15000)
    assert not skh.get(path, params=MILES).json()["billing"]["cached"] and len(vdg.seen) == 2
    v = skh.get(path, params={**MILES, "saved": True}).json()
    assert v["values"][0]["value"] == 15000 and v["before"]["values"]["DealerForecourt"] == 16250 and not v["old"]
    assert value() == [] and car

    # a different mileage is another value, and says so; ACE has none of it
    assert skh.get(path, params={**REG, "mileage": "60000", "saved": True}).json()["far"]
    skh.get(path, params={**REG, "mileage": "60000"})
    assert len(vdg.seen) == 3 and ace.get(path, params={**MILES, "saved": True}).json() is None


@needs_db
def test_a_value_at_another_mileage_never_hides_the_cars_own(fresh, vdg, monkeypatch):  # noqa: F811
    _, skh, _, _ = fresh
    skh.post("/admin/api/cars", json={**CAR, "mileage": "42,000"})
    path = "/admin/api/vehicle-valuation"
    for day, miles in (("2026-03-01", "42000"), ("2026-03-20", "60000")):
        on(monkeypatch, day)
        assert skh.get(path, params={**REG, "mileage": miles}).status_code == 200
    v = skh.get(path, params={**MILES, "saved": True}).json()
    assert (v["mileage"], v["far"], v["old"]) == (42000, False, False)
    on(monkeypatch, "2026-04-05")
    assert [r["text"] for r in skh.get("/admin/api/reminders").json() if r["kind"] == "value"] == ["AB12 CDE: value is 35 days old"]
    skh.get(path, params=MILES)
    v = skh.get(path, params={**MILES, "saved": True}).json()
    assert v["saved_on"] == "2026-04-05" and v["before"]["mileage"] == 42000 and len(vdg.seen) == 3


@needs_db
def test_a_saved_value_is_free_before_a_mileage_is_typed(fresh, vdg):  # noqa: F811
    _, skh, _, _ = fresh
    parts = lambda **q: skh.get("/admin/api/vehicle-saved", params={**REG, **q}).json()  # noqa: E731
    assert parts()["valuation"]["pence"] == 20 and parts()["mot_miles"] is None  # nothing saved, no MOT mileage
    r = skh.get("/admin/api/vehicle-everything", params={**REG, "parts": "details,valuation"}).json()
    paid = len(vdg.seen)
    assert r["valued_at_mot"] and parts()["mot_miles"] == r["last_mot_miles"]
    assert parts()["valuation"]["pence"] == 0 and parts()["details"]["pence"] == 0 and parts()["spec"]["pence"] == 20
    assert parts(mileage="90000")["valuation"]["pence"] == 20  # another mileage is another value
    again = skh.get("/admin/api/vehicle-everything", params={**REG, "parts": "details,valuation"}).json()
    assert again["billing"]["cached"] and len(vdg.seen) == paid


@needs_db
def test_an_update_pays_once_a_day(fresh, vdg, monkeypatch):  # noqa: F811
    _, skh, _, _ = fresh
    on(monkeypatch, "2026-03-01")
    for path in ("vehicle-history", "vehicle-spec", "vehicle-valuation"):
        skh.get(f"/admin/api/{path}", params=MILES)
    on(monkeypatch, "2026-03-05")
    for path in ("vehicle-history", "vehicle-spec", "vehicle-valuation"):
        for _ in range(2):
            assert skh.get(f"/admin/api/{path}", params={**MILES, "again": True}).status_code == 200
    assert len(vdg.seen) == 6
    on(monkeypatch, "2027-03-05")  # a year on the history check still shows, with its date, for free
    r = skh.get("/admin/api/vehicle-history", params={**REG, "saved": True}).json()
    assert r["billing"]["saved_on"] == "2026-03-05" and r["parts"]["finance"]["state"] == "clear"
    b = skh.get("/admin/api/buying-check", params={**MILES, "saved": True}).json()
    assert b["check"]["make"] and b["valuation"]["values"] and len(vdg.seen) == 6
    assert skh.get("/admin/api/buying-check", params={"reg": "ZZ19ZZZ", "mileage": "1", "saved": True}).json() is None


@needs_db
def test_nothing_on_record_is_asked_again_after_30_days(fresh, vdg, monkeypatch):  # noqa: F811
    _, skh, _, _ = fresh
    vdg.replies["SpecAndOptionsDetails"] = sample.error(2)
    for day, paid in (("2026-03-01", 1), ("2026-03-31", 1), ("2026-04-01", 2)):
        on(monkeypatch, day)
        assert skh.get("/admin/api/vehicle-spec", params=REG).status_code == 400 and len(vdg.seen) == paid


@needs_db
def test_a_value_the_website_paid_for_is_used(fresh, vdg):  # noqa: F811
    _, skh, _, url = fresh
    body = json.dumps({"results": sample.VALUATION["Results"], "retained": False, "doubt": True})  # as savedLookups.ts saves it
    with psycopg.connect(url, autocommit=True) as c:
        c.execute("INSERT INTO admin.lookup_saved (at, kind, term, miles, reply) VALUES (%s, 'valuation', 'AB12CDE', 42500, %s)",
                  (lookup_store.today() + "T10:00:00", body))
    r = skh.get("/admin/api/vehicle-valuation", params=MILES).json()
    assert r["values"] and r["warning"] == lk.DATA_WARNING and not vdg.seen


def test_a_broken_database_never_loses_a_paid_answer(vdg):  # noqa: F811
    class Broken:
        def clone(self):
            raise RuntimeError("down")

        def execute(self, *a):
            return self

    with lookup_store.asking(lookup_store.Store(Broken()), "Mo"):
        assert lk.vdg_spec("AB12CDE")["standard"]


# ---------------------------------------------------------------- fewer calls

def test_two_clicks_at_once_pay_once(vdg, monkeypatch):  # noqa: F811
    quick = lk.requests.get

    def slow(*a, **k):
        time.sleep(0.2)
        return quick(*a, **k)
    monkeypatch.setattr(lk.requests, "get", slow)
    got = []
    ts = [threading.Thread(target=lambda: got.append(lk.vdg_history("AB12CDE"))) for _ in range(3)]
    [t.start() for t in ts]
    [t.join() for t in ts]
    assert len(got) == 3 and len(vdg.seen) == 1


def test_the_history_check_covers_the_details_and_mot(vdg):  # noqa: F811
    lk.vdg_history("AB12CDE")
    r = lk.vehicle_lookup("AB12CDE")
    assert r["parts"]["details"] == r["parts"]["mot"] == "ok" and r["details"]["gearbox"] and r["billing"]["cached"]
    assert lk.vdg_mot_check("AB12CDE")["mot_expiry"] and vdg.packages == ["VDICheck"]


def test_only_the_parts_asked_for(vdg):  # noqa: F811
    r = lk.everything("AB12CDE", "", ["spec"])
    assert vdg.packages == ["SpecAndOptionsDetails"] and r["spec"] and r["parts"]["details"] == "not_checked" and r["details"] == {}
    with pytest.raises(lk.LookupFailed, match="mileage"):
        lk.everything("AB12CDE", "", ["valuation"])
    r = lk.everything("AB12CDE", "42000", ["valuation"])
    assert r["valuation"]["values"] and r["billing"]["cost"] == pytest.approx(0.2)
    with pytest.raises(lk.LookupFailed, match="Pick"):
        lk.everything("AB12CDE", "", ["nonsense"])
    assert vdg.packages == ["SpecAndOptionsDetails", "ValuationDetails"]


def test_a_name_costs_as_little_as_possible(vdg):  # noqa: F811
    assert lk.vehicle_name("AB12CDE")["make_model"] == "Audi A3" and vdg.packages == ["MotHistoryDetails"]
    lk._vdg_cache.clear()
    vdg.replies["MotHistoryDetails"] = sample.error(2)
    assert "Audi" in lk.vehicle_name("AB12CDE")["make_model"]
    assert vdg.packages[1:] == ["MotHistoryDetails", "VehicleDetails"]
