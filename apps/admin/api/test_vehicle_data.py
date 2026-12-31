"""Vehicle Data Global lookups against replies in the shape of their API docs. No paid calls are made."""
import copy
import json
from datetime import date

import pytest

import core
import listings
import lookups as lk
import users
import vdg_samples as sample
import vehicle_facts as facts

DAY = date(2026, 6, 1)


class Resp:
    def __init__(self, body, status=200):
        self.body, self.status_code = body, status

    def json(self):
        if self.body is None:
            raise ValueError("not json")
        return self.body


class Vdg:
    """A stand-in server: one reply per package, and code 8 for any package it doesn't know."""

    def __init__(self):
        self.seen, self.replies, self.status = [], dict(sample.PACKAGES), {}

    def __call__(self, url, timeout=None, params=None, headers=None):
        self.seen.append(params)
        name = params["PackageName"]
        return Resp(self.replies.get(name, sample.error(8, "UnknownPackage")), self.status.get(name, 200))

    @property
    def packages(self):
        return [p["PackageName"] for p in self.seen]


@pytest.fixture
def vdg(monkeypatch):
    lk._vdg_cache.clear()
    monkeypatch.setenv("VDG_API_KEY", "test-key")
    for k in ("DVLA_API_KEY", "VDG_LOW_BALANCE", "VDG_MOT_PACKAGE", "VDG_CHECK_PACKAGE"):
        monkeypatch.delenv(k, raising=False)
    server = Vdg()
    monkeypatch.setattr(lk.requests, "get", server)
    monkeypatch.setattr(lk.requests, "post", lambda *a, **k: pytest.fail("DVLA must not be called"))
    return server


def changed(body, *path, value):
    out = copy.deepcopy(body)
    at = out["Results"]
    for k in path[:-1]:
        at = at[k]
    at[path[-1]] = value
    return out


def test_off_until_key_set(monkeypatch):
    monkeypatch.delenv("VDG_API_KEY", raising=False)
    assert not lk.vdg_available()
    with pytest.raises(lk.LookupFailed, match="VDG_API_KEY"):
        lk.vdg_spec("AB12 CDE")


# ---------------------------------------------------------------- equipment and value

def test_spec_suggests_features(vdg):
    r = lk.vdg_spec("ab12 cde")
    assert vdg.seen[0]["Vrm"] == "AB12CDE" and vdg.packages == ["SpecAndOptionsDetails"]
    assert (r["make"], r["model"], r["year"]) == ("Audi", "A4 Avant", 2021)
    assert [f["key"] for f in r["standard"]] == ["carplay", "android_auto", "dab", "alloys"]
    # "Option" and "Optional" both mean optional; what's inside a pack counts too
    assert {f["key"] for f in r["optional"]} == {"heated_seats", "panoramic_roof", "sunroof", "rear_camera"}
    assert r["equipment_count"] == 7 and r["billing"]["cost"] == 0.2


def test_sound_brand_and_wheel_size():
    std = lambda *names: [{"Name": n, "Fitment": "Standard"} for n in names]  # noqa: E731
    assert lk._sound_and_wheels(std("Harman/Kardon surround sound", '19" M double-spoke alloy wheels')) == {"audio": "Harman Kardon", "wheels": 19}
    assert lk._sound_and_wheels(std("18in alloy wheels", "Alloy wheels 19in", "Bose audio", "Burmester sound")) == {"audio": "", "wheels": None}
    assert lk._sound_and_wheels([{"Name": "Bose, 20-inch alloys", "Fitment": "Option"}]) == {"audio": "", "wheels": None}
    assert lk._sound_and_wheels(std("12.3 inch display", "Metallic paint")) == {"audio": "", "wheels": None}


def test_new_features_are_matched():
    want = {"Seat memory": "memory_seats", "Front sports seats": "sports_seats", "Heated windscreen": "heated_screen",
            "Ambient interior lighting": "ambient_lights", "Gearshift paddles": "paddle_shift", "DAB radio": "dab",
            "M Sport exhaust system": "sports_exhaust"}
    for name, key in want.items():
        assert key in {f["key"] for f in lk._match_features([{"Name": name, "Fitment": "Standard"}])}, name


def test_same_day_repeat_is_free(vdg):
    lk.vdg_spec("AB12CDE")
    again = lk.vdg_spec("AB12 CDE")
    assert len(vdg.seen) == 1 and again["billing"]["cached"] is True


def test_valuation(vdg):
    r = lk.vdg_valuation("AB12CDE", "42,000")
    assert vdg.seen[0]["Mileage"] == 42000 and vdg.packages == ["ValuationDetails"]
    assert r["values"][0] == {"key": "DealerForecourt", "label": "Dealer forecourt (retail)", "value": 16250}
    lk.vdg_valuation("AB12CDE", 50000)  # a different mileage is a different (paid) lookup
    assert len(vdg.seen) == 2


def test_bad_input_is_never_sent(vdg):
    for bad in ("", "ABC", "12345", "TOOLONGREG1"):
        for lookup in (lk.vdg_spec, lk.vdg_vehicle_check, lk.vdg_history):
            with pytest.raises(lk.LookupFailed):
                lookup(bad)
    with pytest.raises(lk.LookupFailed, match="mileage"):
        lk.vdg_valuation("AB12CDE", "")
    assert vdg.seen == []


# ---------------------------------------------------------------- errors and cost

@pytest.mark.parametrize("code, words", [(3, "Top up"), (6, "trial key"), (7, "VDG_API_KEY"), (8, "VehicleDetails"),
                                         (13, "AB12CDE"), (17, "few minutes"), (18, "VehicleDetails"), (23, "active")])
@pytest.mark.parametrize("status", [200, 401, 429, 500])
def test_each_error_code_says_what_to_do(vdg, code, words, status):
    vdg.replies["VehicleDetails"] = sample.error(code)
    vdg.status["VehicleDetails"] = status
    with pytest.raises(lk.LookupFailed, match=words):
        lk.vehicle_lookup("AB12CDE")


def test_failure_can_be_tried_again_but_no_record_is_remembered(vdg):
    vdg.replies["VehicleDetails"] = sample.error(17)
    with pytest.raises(lk.LookupFailed):
        lk.vehicle_lookup("AB12CDE")
    vdg.replies["VehicleDetails"] = sample.CHECK
    assert lk.vehicle_lookup("AB12CDE")["make_model"] == "Audi A3 Sportback"
    vdg.replies["VehicleDetails"] = sample.error(2)
    vdg.seen.clear()
    for _ in range(2):
        with pytest.raises(lk.NoRecord):
            lk.vehicle_lookup("ZZ99ZZZ")
    assert len(vdg.seen) == 1


def test_not_json_and_plain_http_errors(vdg):
    vdg.replies["VehicleDetails"], vdg.status["VehicleDetails"] = None, 401
    with pytest.raises(lk.LookupFailed, match="VDG_API_KEY"):
        lk.vehicle_lookup("AB12CDE")
    vdg.status["VehicleDetails"] = 200
    with pytest.raises(lk.LookupFailed, match="sent nothing"):
        lk.vehicle_lookup("AB12CDE")


def test_cost_adds_up_and_low_balance_warns(vdg, monkeypatch):
    bill = lk.vehicle_lookup("AB12CDE")["billing"]
    assert bill == {"cached": False, "cost": 0.21, "balance": 42.44, "low": False}
    lk._vdg_cache.clear()
    monkeypatch.setenv("VDG_LOW_BALANCE", "50")
    assert lk.vehicle_lookup("AB12CDE")["billing"]["low"] is True
    part_refund = sample.reply({}, cost=0.2, RefundAmount=0.05)
    assert lk._billing(part_refund)["cost"] == 0.15
    assert lk._billing(sample.reply({}, cost=0.2, BillingResult=4))["cost"] == 0
    assert lk._billing(sample.reply({}, AccountType=2))["balance"] is None


# ---------------------------------------------------------------- the reg check

def test_check_uses_both_packages(vdg):
    r = lk.vehicle_lookup("ab12 cde")
    assert vdg.packages == ["VehicleDetails", "MotHistoryDetails"]
    assert (r["make_model"], r["colour"], r["fuel"], r["engine_cc"]) == ("Audi A3 Sportback", "Grey", "Petrol", 1498)
    assert (r["first_reg"], r["mot_expiry"], r["tax_status"]) == ("2020-03-01", "2027-02-27", "")
    assert [t["miles"] for t in r["mileage_history"]] == [18641, 43000, 41000]  # km converted, oldest first
    assert [t["result"] for t in r["mileage_history"]] == ["PASSED", "FAILED", "PASSED"]
    assert r["last_mot_miles"] == 41000 and "43,000" in r["mileage_warnings"][0]
    assert r["advisories"] == ["Nearside front tyre worn close to legal limit"]
    assert r["parts"] == {"details": "ok", "mot": "ok", "tax": "not_checked"} and r["errors"] == []
    assert "SECRET" not in json.dumps(r)  # VIN and engine number never leave the server
    lk.vehicle_lookup("AB12CDE")
    assert len(vdg.seen) == 2


def test_details(vdg):
    d = lk.vehicle_lookup("AB12CDE")["details"]
    assert (d["gearbox"], d["gears"], d["body"], d["doors"], d["seats"]) == ("Automatic", 7, "Hatchback", 5, 5)
    assert (d["power_bhp"], d["mpg"], d["co2"], d["road_tax"]) == (148, 52.3, 0, 195)  # a real 0 is kept
    assert (d["warranty_until"], d["ulez"], d["ncap"]) == ("2023-03-01", "yes", 5)
    assert "ev_range" not in d and set(d) <= set(facts.DETAIL_KEYS)


@pytest.mark.parametrize("fuel, euro, want", [
    ("PETROL", "4", "yes"), ("PETROL", "Euro 3", "no"), ("DIESEL", "5b", "no"), ("HEAVY OIL DIESEL", "EU6", "yes"),
    ("ELECTRICITY", None, "yes"), ("HYBRID ELECTRIC", "5", "unknown"), ("ELECTRIC DIESEL", "5", "no"),
    ("PETROL", None, "unknown"), ("", "", "unknown")])
def test_ulez(fuel, euro, want):
    assert facts.ulez(fuel, euro) == want


def test_tax_status_comes_from_the_dvla_when_its_key_is_set(vdg, monkeypatch):
    monkeypatch.setenv("DVLA_API_KEY", "k")
    monkeypatch.setattr(lk.requests, "post", lambda *a, **k: Resp(
        {"registrationNumber": "AB12CDE", "taxStatus": "Taxed", "taxDueDate": "2027-03-01", "motStatus": "Valid"}))
    r = lk.vehicle_lookup("AB12CDE")
    assert (r["tax_status"], r["tax_due"], r["parts"]["tax"]) == ("Taxed", "2027-03-01", "ok")
    monkeypatch.setattr(lk.requests, "post", lambda *a, **k: Resp({}, 500))
    r = lk.vehicle_lookup("AB12CDE")
    assert r["parts"]["tax"] == "not_checked" and "Road tax" in r["errors"][0]


def test_mot_failure_is_not_the_same_as_no_mot(vdg):
    vdg.replies["MotHistoryDetails"] = sample.error(10)
    r = lk.vehicle_lookup("AB12CDE")
    assert r["parts"]["mot"] == "not_checked" and "wasn't checked" in r["errors"][0]
    vdg.replies["MotHistoryDetails"] = sample.error(2)
    r = lk.vehicle_lookup("AB12CDE")
    assert r["parts"]["mot"] == "none" and "under 3 years" in r["errors"][0]


def test_package_that_includes_mot_needs_no_second_lookup(vdg):
    vdg.replies["VehicleDetails"] = changed(sample.CHECK, "MotHistoryDetails", value=sample.MOT)
    assert lk.vehicle_lookup("AB12CDE")["parts"]["mot"] == "ok"
    assert vdg.packages == ["VehicleDetails"]


def test_plate_on_retention_warns_and_saves_nothing(vdg):
    vdg.replies["VehicleDetails"] = {**sample.CHECK, "ResponseInformation": {"StatusCode": 21}}
    r = lk.vehicle_lookup("AB12CDE")
    assert r["plate_retained"] and "retention" in r["warning"] and vdg.packages == ["VehicleDetails"]
    with pytest.raises(ValueError, match="nothing was saved"):
        Books().save(r)


@pytest.mark.parametrize("doc_code, retained", [(21, True), (24, False)])
def test_warning_on_one_document_counts(vdg, doc_code, retained):
    body = changed(sample.CHECK, "VehicleDetails", "StatusCode", value=doc_code)
    vdg.replies["VehicleDetails"] = {**body, "ResponseInformation": {"StatusCode": 1}}
    r = lk.vehicle_lookup("AB12CDE")
    assert r["plate_retained"] is retained and r["warning"]
    body = changed(sample.HISTORY, "VehicleDetails", "StatusCode", value=doc_code)
    vdg.replies["VDICheck"] = {**body, "ResponseInformation": {"StatusCode": 1}}
    r = lk.vdg_history("AB12CDE")
    assert r["plate_retained"] is retained and r["warning"]


def test_free_lookups_still_used_without_vdg(monkeypatch):
    for k in ("VDG_API_KEY", "DVLA_API_KEY", "MOT_CLIENT_ID", "MOT_CLIENT_SECRET", "MOT_API_KEY", "MOT_TOKEN_URL"):
        monkeypatch.delenv(k, raising=False)
    with pytest.raises(lk.LookupFailed, match="isn't set up"):
        lk.vehicle_lookup("AB12CDE")


# ---------------------------------------------------------------- saving on the car

class Books:
    """Just enough of a database connection to see what a check saves."""

    def __init__(self):
        self.saved = {}

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def execute(self, sql, params=()):
        if sql.startswith("UPDATE"):
            cols = [c.split("=")[0].strip() for c in sql.split("SET")[1].split("WHERE")[0].split(",")]
            self.saved = dict(zip(cols, params))
        return self

    def save(self, result):
        real, core._car = core._car, lambda conn, i: {"id": 1, "reg": "AB12CDE", "make_model": "Audi", "colour": "Red",
                                                      "first_reg": "2020-01-01", "mileage": "5"}
        try:
            core.apply_vehicle_check(self, 1, result)
        finally:
            core._car = real
        return self.saved


def test_a_part_that_failed_never_wipes_saved_data(vdg):
    vdg.replies["MotHistoryDetails"] = sample.error(10)
    saved = Books().save(lk.vehicle_lookup("AB12CDE"))
    assert set(saved) == {"checked_at", "fuel_type"}
    vdg.replies["MotHistoryDetails"] = sample.MOT_REPLY
    saved = Books().save(lk.vehicle_lookup("AB12CDE"))
    assert set(saved) == {"checked_at", "fuel_type", "mot_expiry", "mileage_history"}
    # the free DVLA lookup lists no failed parts here, and its engine size may still go on the car
    saved = Books().save({"tax_due": "2027-01-01", "mileage_history": [], "engine_cc": 1498})
    assert {"tax_due", "mileage_history", "engine_cc"} <= set(saved)


@pytest.mark.parametrize("fuel, gearbox, body, want", [
    ("Petrol", "Manual", "5 DOOR HATCHBACK", ("Petrol", "Manual", "Hatchback")),
    ("HEAVY OIL", "Semi-Automatic", "Estate", ("Diesel", "Automatic", "Estate")),
    ("Hybrid Electric", "CVT", "SUV Coupe", ("Hybrid", "Automatic", "SUV")),
    ("Electric Diesel", "Automated Manual", "Cabriolet", ("Hybrid", "Automatic", "Convertible")),
    ("Electricity", "Automatic", "4 Door Saloon", ("Electric", "Automatic", "Saloon")),
    ("Gas", "", "Panel Van", (None, None, None))])
def test_advert_suggestions_use_our_choices(fuel, gearbox, body, want):
    r = listings.suggestions({"gearbox": gearbox, "body": body}, fuel)
    assert (r.get("fuel"), r.get("gearbox"), r.get("body")) == want
    assert (want[0] or "Petrol") in listings.FUELS and (want[2] or "SUV") in listings.BODY_TYPES


def test_advert_suggestions_from_a_reg_check(vdg):
    r = lk.vehicle_lookup("AB12CDE")
    assert listings.suggestions(r["details"], r["fuel"]) == {
        "fuel": "Petrol", "gearbox": "Automatic", "body": "Hatchback", "engine_cc": 1498, "mpg": 52.3, "seats": 5, "trim": "S line"}
    assert listings.suggestions({"engine_cc": 1, "mpg": 4000, "seats": 5}, "Electric") == {"fuel": "Electric", "seats": 5}
    assert listings.suggestions(None) == {} and listings.suggestions({"seats": "lots"}) == {}


def test_everything_from_one_reg(vdg):
    r = lk.everything("ab12 cde", "42,000")
    assert sorted(vdg.packages) == ["MotHistoryDetails", "SpecAndOptionsDetails", "ValuationDetails", "VehicleDetails"]
    assert r["make_model"] and r["spec"]["standard"] and r["valuation"]["values"] and r["errors"] == []
    assert r["billing"]["cost"] == pytest.approx(0.61) and not r["valued_at_mot"]
    paid = len(vdg.seen)
    assert lk.everything("AB12CDE", "42000")["billing"]["cached"] and len(vdg.seen) == paid


def test_everything_uses_the_mot_mileage_when_none_is_typed(vdg):
    r = lk.everything("AB12CDE")
    assert r["valued_at_mot"] and [p["Mileage"] for p in vdg.seen if "Mileage" in p] == [41000]
    vdg.replies["MotHistoryDetails"] = sample.error(2)
    lk._vdg_cache.clear()
    r = lk.everything("AB12CDE")
    assert r["valuation"] is None and any("type the mileage" in e for e in r["errors"])


def test_everything_stops_at_a_plate_on_retention(vdg):
    vdg.replies["VehicleDetails"] = {**sample.CHECK, "ResponseInformation": {"StatusCode": 21}}
    r = lk.everything("AB12CDE", 42000)
    assert r["plate_retained"] and vdg.packages == ["VehicleDetails"]


def test_everything_keeps_what_worked(vdg):
    vdg.replies["ValuationDetails"] = sample.error(3)
    r = lk.everything("AB12CDE", 42000)
    assert r["spec"] and r["details"] and r["valuation"] is None
    assert any(e.startswith("Value: ") and "Top up" in e for e in r["errors"])


def test_everything_is_for_users_too():
    assert users.decide({"role": "user"}, "GET", "/api/vehicle-everything", {}) == ("allow", "")
    assert users.decide({"role": "user"}, "GET", "/api/dealer/service-invoices/car", {})[0] == "allow"


def test_the_extra_details(vdg):
    body = changed(sample.CHECK, "ModelDetails", "Dimensions", value={"LengthMm": 4343, "WidthMm": 1816, "HeightMm": 1425})
    model = body["Results"]["ModelDetails"]
    model["Weights"] = {"KerbWeightKg": 1395}
    model["Performance"].update({"Torque": {"Nm": 250}, "Statistics": {"ZeroToSixtyMph": 8.2, "MaxSpeedMph": 139}})
    model["Powertrain"]["EvDetails"] = {"TechnicalDetails": {"ChargePortDetailsList": [
        {"MaxChargePowerKw": 11, "ChargeTimes": {"AverageChargeTimes10To80Percent": [{"TimeInMinutes": 409}]}},
        {"MaxChargePowerKw": 250, "ChargeTimes": {"AverageChargeTimes10To80Percent": [
            {"TimeInMinutes": 140}, {"TimeInMinutes": 28}]}}]}}
    body["Results"]["VehicleDetails"]["DvlaTechnicalDetails"]["MaxPermissibleBrakedTrailerMassKg"] = 1500
    d = facts.details(body["Results"])
    assert {k: d[k] for k in ("keepers", "zero_sixty", "top_speed", "torque_nm", "length_mm", "weight_kg", "tow_kg",
                              "charge_kw", "charge_minutes")} == {
        "keepers": 1, "zero_sixty": 8.2, "top_speed": 139, "torque_nm": 250, "length_mm": 4343, "weight_kg": 1395,
        "tow_kg": 1500, "charge_kw": 250, "charge_minutes": 28}
    assert set(d) <= set(facts.DETAIL_KEYS) and facts.clean_details(d) == d


def test_only_known_details_are_saved():
    assert facts.clean_details({"gearbox": " Manual ", "co2": 0, "vin": "X", "mpg": None, "body": ["x"]}) == \
        {"gearbox": "Manual", "co2": 0}
    with pytest.raises(ValueError):
        facts.clean_details({"vin": "X"})


# ---------------------------------------------------------------- full history check

def states(r):
    return {k: v["state"] for k, v in r["parts"].items()}


def test_history_all_clear(vdg):
    r = lk.vdg_history("AB12CDE")
    assert vdg.packages == ["VDICheck"]
    assert states(r) == {"finance": "clear", "writeoff": "clear", "stolen": "clear", "mileage": "clear"}
    assert "SECRET" not in json.dumps(r)


def test_history_found_and_failed_parts(vdg):
    vdg.replies["VDICheck"] = sample.BAD_HISTORY
    r = lk.vdg_history("AB12CDE")
    # stolen says IsStolen false but its own status failed, so it can't be called clear
    assert states(r) == {"finance": "found", "writeoff": "found", "stolen": "not_checked", "mileage": "none"}
    assert r["parts"]["writeoff"]["records"][0]["title"] == "Category S"
    assert any("Removed from the register" in x for x in r["parts"]["writeoff"]["records"][0]["lines"])
    assert r["billing"]["low"] is True


@pytest.mark.parametrize("name, part", [("FinanceDetails", "finance"), ("MiaftrDetails", "writeoff"),
                                        ("PncDetails", "stolen"), ("MileageCheckDetails", "mileage")])
@pytest.mark.parametrize("answer", [None, {}, {"StatusCode": 0}, {"StatusCode": 17}, {"StatusCode": 2}])
def test_history_never_says_clear_without_an_answer(vdg, name, part, answer):
    vdg.replies["VDICheck"] = changed(sample.HISTORY, name, value=answer)
    r = lk.vdg_history("AB12CDE")
    assert states(r)[part] == ("none" if answer == {"StatusCode": 2} else "not_checked")
    assert list(states(r).values()).count("clear") == 3


@pytest.mark.parametrize("name", ["FinanceDetails", "MiaftrDetails", "PncDetails", "MileageCheckDetails"])
@pytest.mark.parametrize("code", [None, 1, 21, 24, 25, 10])
def test_clear_needs_plain_success(vdg, name, code):
    vdg.replies["VDICheck"] = changed(sample.HISTORY, name, "StatusCode", value=code)
    part = {"FinanceDetails": "finance", "MiaftrDetails": "writeoff", "PncDetails": "stolen"}.get(name, "mileage")
    assert states(lk.vdg_history("AB12CDE"))[part] == "not_checked"


def test_bad_news_shows_whatever_the_status(vdg):
    body = changed(sample.BAD_HISTORY, "PncDetails", "IsStolen", value=True)
    for name in ("FinanceDetails", "MiaftrDetails"):
        body = changed(body, name, "StatusCode", value=10)
    vdg.replies["VDICheck"] = body
    r = states(lk.vdg_history("AB12CDE"))
    assert (r["finance"], r["writeoff"], r["stolen"]) == ("found",) * 3


def test_history_mileage_agrees_with_the_mot_history(vdg):
    vdg.replies["VDICheck"] = changed(sample.HISTORY, "MotHistoryDetails", value=sample.MOT)
    r = lk.vdg_history("AB12CDE")["parts"]["mileage"]
    assert r["state"] == "found" and "43,000" in r["records"][0]["title"]
    vdg.replies["VDICheck"] = changed(sample.HISTORY, "MileageCheckDetails", "MileageResultList", value=[])
    lk._vdg_cache.clear()
    assert states(lk.vdg_history("AB12CDE"))["mileage"] == "none"


def test_history_for_a_retained_plate_clears_nothing(vdg):
    vdg.replies["VDICheck"] = {**sample.HISTORY, "ResponseInformation": {"StatusCode": 21}}
    assert set(states(lk.vdg_history("AB12CDE")).values()) == {"not_checked"}


# ---------------------------------------------------------------- buying check

def test_buying_check(vdg):
    r = lk.buying_check("AB12CDE", 40000)
    assert vdg.packages == ["VehicleDetails", "MotHistoryDetails", "ValuationDetails"]
    assert r["check"]["make_model"] == "Audi A3 Sportback" and r["valuation"]["values"][0]["value"] == 16250
    text = " ".join(f["text"] for f in r["flags"])
    assert "went down" in text and "40,000" in text and "41,000" in text
    assert r["billing"]["cost"] == 0.41 and any("Finance" in x for x in r["not_checked"])


def test_buying_check_keeps_what_worked(vdg):
    vdg.replies["ValuationDetails"] = sample.error(10)
    r = lk.buying_check("AB12CDE", 45000)
    assert r["valuation"] is None and r["check"] and any(x.startswith("Value:") for x in r["not_checked"])
    vdg.replies["VehicleDetails"], vdg.replies["ValuationDetails"] = sample.error(10), sample.VALUATION
    lk._vdg_cache.clear()
    r = lk.buying_check("AB12CDE", 45000)
    assert r["check"] is None and r["valuation"]
    assert r["flags"] == [] and any(x.startswith("Car details:") for x in r["not_checked"])
    vdg.replies["ValuationDetails"] = sample.error(10)
    lk._vdg_cache.clear()
    with pytest.raises(lk.LookupFailed):
        lk.buying_check("AB12CDE", 45000)


def test_buying_check_stops_at_a_retained_plate(vdg):
    vdg.replies["VehicleDetails"] = {**sample.CHECK, "ResponseInformation": {"StatusCode": 21}}
    r = lk.buying_check("AB12CDE", 45000)
    assert r["valuation"] is None and r["flags"] == [] and vdg.packages == ["VehicleDetails"]


def test_record_flags():
    assert facts.record_flags(sample.CHECK["Results"], DAY) == []
    v = copy.deepcopy(sample.VEHICLE)
    v["VehicleStatus"].update({"IsScrapped": True, "IsImported": True, "IsExported": True,
                               "CertificateOfDestructionIssued": True, "DateScrapped": "2024-01-02T00:00:00"})
    v["VehicleHistory"] = {
        "ColourDetails": {"NumberOfColourChanges": 2, "OriginalColour": "RED"},
        "PlateChangeList": [{"PreviousVrm": "OLD1", "CurrentVrm": "AB12CDE"}],
        "KeeperChangeList": [{"NumberOfPreviousKeepers": 6, "KeeperStartDate": "2026-05-01T00:00:00"},
                             {"NumberOfPreviousKeepers": 5, "KeeperStartDate": "2026-01-01T00:00:00"}]}
    flags = facts.record_flags({"VehicleDetails": v}, DAY)
    assert [f["level"] for f in flags].count("red") == 3
    text = " ".join(f["text"] for f in flags)
    for words in ("scrapped 02/01/2024", "destruction", "exported", "Imported", "Colour changed 2 times, first red",
                  "was OLD1", "6 previous keepers", "2 times in the last year"):
        assert words in text


def test_mot_flags():
    ok = {"mileage_history": [{"date": "2026-01-01", "result": "PASSED", "miles": 100}], "mot_expiry": "2027-01-01"}
    assert facts.mot_flags(ok, 150, DAY) == []
    assert facts.mot_flags(ok, "90", DAY)[0]["level"] == "red"
    assert "ran out" in facts.mot_flags({**ok, "mot_expiry": "2026-05-01"}, 150, DAY)[0]["text"]
    failed = {"mileage_history": [{"date": "2026-01-01", "result": "FAILED", "miles": 100}]}
    assert "no pass since" in facts.mot_flags(failed, None, DAY)[0]["text"]


def test_same_day_retest_counts_as_the_latest():
    tests = [{"TestDate": "2026-02-28T00:00:00", "TestPassed": ok, "OdometerReading": "100", "OdometerUnit": "mi",
              "AnnotationList": [{"Type": "Advisory", "Text": text}]} for ok, text in ((True, "new"), (False, "old"))]
    m = facts.mot_facts({"MotTestDetailsList": tests})
    assert m["tests"][-1]["result"] == "PASSED" and m["advisories"] == ["new"]


# ---------------------------------------------------------------- workshop and addresses

def test_tyres(vdg):
    r = lk.vdg_tyres("AB12CDE")
    first = r["fits"][0]
    assert vdg.packages == ["TyreDetails"] and first["standard"] and len(r["fits"]) == 2
    assert (first["front"]["size"], first["front"]["rating"], first["torque_nm"]) == ("225/45 R17", "91W", 120)
    assert first["rear"]["pressure"]["psi"] == 33 and first["front"]["laden"] == {"psi": 42, "bar": 2.9}


def test_battery(vdg):
    r = lk.vdg_battery("AB12CDE")
    assert [(b["code"], b["start_stop"]) for b in r["batteries"]] == [("027 AGM", True), ("096", False)]
    vdg.replies["BatteryDetails"] = sample.reply({"BatteryDetails": {**sample.OK, "StarterBatteryList": []}})
    with pytest.raises(lk.LookupFailed, match="no battery"):
        lk.vdg_battery("AB12CDF")


def test_addresses(vdg):
    r = lk.vdg_addresses("zz11zz")
    assert vdg.seen[0]["Postcode"] == "ZZ1 1ZZ" and "Vrm" not in vdg.seen[0]
    assert r["addresses"][0]["lines"] == ["1 Sample Street", "SAMPLETOWN", "ZZ1 1ZZ"]
    assert r["addresses"][1]["lines"][0] == "Sample Garage Ltd"
    for bad in ("", "ZZ1", "HELLO", "12345"):
        with pytest.raises(lk.LookupFailed, match="full UK postcode"):
            lk.vdg_addresses(bad)
    assert len(vdg.seen) == 1


def test_paid_checks_are_for_users_too_until_the_dealer_areas_are_off():
    for path in ("/api/vehicle-tyres", "/api/vehicle-battery", "/api/address-lookup", "/api/vehicle-history", "/api/buying-check", "/api/vehicle-valuation", "/api/vehicle-spec"):
        assert users.decide({"role": "user"}, "GET", path, {}) == ("allow", "")
        assert users.decide({"role": "user"}, "GET", path, {"dealer": False, "stock": False, "invoices": False})[0] == "deny"
        assert users.decide({"role": "admin"}, "GET", path, {})[0] == "allow"
    assert users.decide({"role": "user"}, "PUT", "/api/cars/1/vehicle-details", {}) == ("allow", "")
