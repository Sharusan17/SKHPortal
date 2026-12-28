"""Paid lookups are paid for once a day: through restarts, double clicks and different screens. No paid calls
are made. Run from apps/admin/api with: python -m pytest test_lookup_costs.py -q"""
import threading
import time

import psycopg
import pytest

import core
import lookup_store
import lookups as lk
import users
import vdg_samples as sample
from test_car_photos import conn  # noqa: F401 (a fixture)
from test_site_info import CAR, both, db, env, needs_db  # noqa: F401 (fixtures)
from test_vehicle_data import vdg  # noqa: F401 (a fixture)

REG = {"reg": "AB12CDE"}


@pytest.fixture
def fresh(both):  # noqa: F811
    """Both businesses with no cars or lookups: the tests share a database."""
    with psycopg.connect(both[3], autocommit=True) as c:
        for schema in ("admin", "ace_admin"):
            for table in ("lookup_day", "lookup_costs", "cars"):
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
    r = skh.post(f"/admin/api/cars/{car}/check?only=today")
    assert r.status_code == 200 and len(vdg.seen) == 2, r.text
    saved = next(c for c in skh.get("/admin/api/cars").json() if c["id"] == car)
    assert saved["mot_expiry"] == "2027-02-27"
    assert costs(skh)["reused"] == 0  # our own saving isn't somebody asking twice

    other = skh.post("/admin/api/cars", json={**CAR, "reg": "ZZ19 ZZZ"}).json()["id"]
    r = skh.post(f"/admin/api/cars/{other}/check?only=today")
    assert r.status_code == 400 and "looked up today" in r.json()["detail"] and len(vdg.seen) == 2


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

@needs_db
def test_kept_for_the_day_without_ids_and_not_in_the_backup(conn, vdg, monkeypatch):  # noqa: F811
    store = lookup_store.Store(conn)
    with lookup_store.asking(store, "Mo"):
        lk.vdg_vehicle_check("AB12CDE")
    kept = " ".join(r["reply"] for r in conn.execute("SELECT reply FROM lookup_day").fetchall())
    assert "A3 SPORTBACK" in kept and "SECRETVIN" not in kept and "SECRETENGINE" not in kept and "45678" not in kept
    import io
    import sqlite3
    import zipfile
    data = zipfile.ZipFile(io.BytesIO(core.backup_zip(conn))).read("vat.db")
    old = sqlite3.connect(":memory:")
    old.deserialize(data)
    names = {r[0] for r in old.execute("SELECT name FROM sqlite_master")}
    assert "lookup_costs" in names and "lookup_day" not in names

    paid = len(vdg.seen)
    monkeypatch.setattr(lookup_store, "today", lambda: "2099-01-02")
    with lookup_store.asking(store, "Mo"):
        lk.vdg_vehicle_check("AB12CDE")
    assert len(vdg.seen) == paid * 2
    assert {r["day"] for r in conn.execute("SELECT day FROM lookup_day").fetchall()} == {"2099-01-02"}
    monkeypatch.setattr(lookup_store, "today", lambda: "2099-01-03")
    lookup_store.Store(conn)  # starting up clears yesterday's
    assert conn.execute("SELECT COUNT(*) AS n FROM lookup_day").fetchone()["n"] == 0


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
