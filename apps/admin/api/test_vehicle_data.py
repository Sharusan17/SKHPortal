"""Vehicle Data Global lookups, with their published sample responses. No paid calls are made."""
import pytest

import lookups as lk

SPEC = {"ResponseInformation": {"StatusCode": 0, "StatusMessage": "Success"},
        "Results": {
            "VehicleDetails": {"VehicleIdentification": {"Vrm": "AB12CDE", "DvlaMake": "AUDI"}},
            "ModelDetails": {"ModelIdentification": {"Make": "Audi", "Range": "A4", "Model": "A4 Avant",
                                                     "ModelVariant": "40 TFSI S Line"},
                             "BodyDetails": {"BodyStyle": "Estate"},
                             "Powertrain": {"FuelType": "Petrol", "Transmission": {"TransmissionType": "Automatic"}},
                             "ModelClassification": {"YearOfManufacture": 2021}},
            "SpecAndOptionsDetails": {
                "Make": "AUDI", "Model": "A4 AVANT", "YearOfManufacture": 2021,
                "FactoryEquipmentList": [
                    {"Type": "Item", "Fitment": "Standard", "Category": "Audio and Communications",
                     "Name": "DAB Radio - Digital Audio Broadcasting", "Description": "DAB Radio", "Price": None},
                    {"Type": "Item", "Fitment": "Standard", "Category": "Audio and Communications",
                     "Name": "Apple CarPlay and Android Auto", "Description": "", "Price": None},
                    {"Type": "Item", "Fitment": "Optional", "Category": "Seats",
                     "Name": "Heated front seats", "Description": "", "Price": 375},
                    {"Type": "Item", "Fitment": "Standard", "Category": "Wheels",
                     "Name": "18in alloy wheels", "Description": "", "Price": None},
                    {"Type": "Item", "Fitment": "Optional", "Category": "Exterior",
                     "Name": "Panoramic glass sunroof", "Description": "", "Price": 1250},
                    {"Type": "Item", "Fitment": "Standard", "Category": "Exterior",
                     "Name": "Alloy wheels 19in", "Description": "", "Price": None},
                ]}}}

VALUATION = {"Results": {"ValuationDetails": {
    "ValuationTime": "2025-05-06T10:00:00", "ValuationMileage": 42000, "ValuationBook": "Direct",
    "VehicleDescription": "Audi A4 Avant 40 TFSI S Line", "DateOfFirstRegistration": "2021-03-01",
    "ValuationFigures": {"OnTheRoad": 46335, "DealerForecourt": 2712, "TradeRetail": 2423, "PrivateClean": 1676,
                         "PrivateAverage": 1817, "PartExchange": 1852, "Auction": 1475, "TradeAverage": 1193,
                         "TradePoor": 1017},
    "StatusCode": 0, "StatusMessage": "Success"}}}


class Resp:
    def __init__(self, body, status=200):
        self.body, self.status_code = body, status

    def json(self):
        return self.body


@pytest.fixture
def calls(monkeypatch):
    seen = []
    lk._vdg_cache.clear()
    monkeypatch.setenv("VDG_API_KEY", "test-key")

    def fake_get(url, timeout=None, params=None, headers=None):
        seen.append(params)
        return Resp(VALUATION if params["PackageName"] == "ValuationDetails" else SPEC)
    monkeypatch.setattr(lk.requests, "get", fake_get)
    return seen


def test_off_until_key_set(monkeypatch):
    monkeypatch.delenv("VDG_API_KEY", raising=False)
    assert not lk.vdg_available()
    with pytest.raises(lk.LookupFailed, match="VDG_API_KEY"):
        lk.vdg_spec("AB12 CDE")


def test_spec_suggests_features_and_details(calls):
    r = lk.vdg_spec("ab12 cde")
    assert calls[0]["Vrm"] == "AB12CDE" and calls[0]["PackageName"] == "SpecAndOptionsDetails"
    assert (r["make"], r["model"], r["variant"], r["year"]) == ("Audi", "A4 Avant", "40 TFSI S Line", 2021)
    assert (r["fuel"], r["gearbox"], r["body"]) == ("Petrol", "Automatic", "Estate")
    assert [f["key"] for f in r["standard"]] == ["carplay", "android_auto", "alloys"]
    assert {f["key"] for f in r["optional"]} == {"heated_seats", "panoramic_roof", "sunroof"}
    assert r["equipment_count"] == 6


def test_same_day_cache_means_one_paid_call(calls):
    lk.vdg_spec("AB12CDE")
    lk.vdg_spec("AB12 CDE")
    assert len(calls) == 1


def test_valuation(calls):
    r = lk.vdg_valuation("AB12CDE", "42,000")
    assert calls[0]["Mileage"] == 42000 and calls[0]["PackageName"] == "ValuationDetails"
    assert r["values"][0] == {"key": "DealerForecourt", "label": "Dealer forecourt (retail)", "value": 2712}
    assert {v["key"] for v in r["values"]} >= {"TradeRetail", "PartExchange", "PrivateClean", "Auction"}
    # a different mileage is a different (paid) lookup
    lk.vdg_valuation("AB12CDE", 50000)
    assert len(calls) == 2


def test_bad_input_is_never_sent(calls):
    for bad in ("", "ABC", "12345", "TOOLONGREG1"):
        with pytest.raises(lk.LookupFailed):
            lk.vdg_spec(bad)
    with pytest.raises(lk.LookupFailed, match="mileage"):
        lk.vdg_valuation("AB12CDE", "")
    assert calls == []


def test_no_data_and_bad_key(monkeypatch):
    monkeypatch.setenv("VDG_API_KEY", "k")
    lk._vdg_cache.clear()
    monkeypatch.setattr(lk.requests, "get", lambda *a, **k: Resp({"ResponseInformation": {"StatusMessage": "No data"}}))
    with pytest.raises(lk.LookupFailed, match="No data"):
        lk.vdg_valuation("AB12CDE", 1000)
    lk._vdg_cache.clear()
    monkeypatch.setattr(lk.requests, "get", lambda *a, **k: Resp({}, 401))
    with pytest.raises(lk.LookupFailed, match="VDG_API_KEY"):
        lk.vdg_spec("AB12CDE")


# The vehicle check package: DVLA details, road tax and MOT history (field names from their samples).
CHECK = {"Results": {
    "VehicleDetails": {
        "VehicleIdentification": {"Vrm": "AB12CDE", "DvlaMake": "AUDI", "DvlaModel": "A3 SPORTBACK",
                                  "DvlaFuelType": "PETROL", "YearOfManufacture": 2020,
                                  "DateFirstRegistered": "2020-03-01T00:00:00",
                                  "DateFirstRegisteredInUk": "2020-03-01T00:00:00", "Vin": "LICENSE_RESTRICTED"},
        "VehicleHistory": {"ColourDetails": {"CurrentColour": "GREY", "OriginalColour": "GREY"}},
        "DvlaTechnicalDetails": {"EngineCapacityCc": 1498},
        "StatusCode": 0, "StatusMessage": "Success"},
    "VehicleTaxDetails": {"Make": "AUDI", "TaxStatus": "Taxed", "TaxDueDate": "2027-03-01T00:00:00",
                          "MotStatus": "Valid"},
    "MotHistoryDetails": {
        "Vrm": "AB12CDE", "MotDueDate": "2027-02-27T00:00:00", "Make": "AUDI", "Model": "A3",
        "FuelType": "Petrol", "Colour": "Grey", "FirstUsedDate": "2020-03-01T00:00:00",
        "MotTestDetailsList": [
            {"TestDate": "2026-02-28T10:00:00", "TestPassed": True, "ExpiryDate": "2027-02-27T00:00:00",
             "OdometerReading": "41000", "OdometerUnit": "mi",
             "AnnotationList": [{"Type": "ADVISORY", "Text": "Nearside front tyre worn close to legal limit",
                                 "IsDangerous": False}]},
            {"TestDate": "2025-02-27T10:00:00", "TestPassed": False, "ExpiryDate": None,
             "OdometerReading": "43000", "OdometerUnit": "mi",
             "AnnotationList": [{"Type": "FAIL", "Text": "Headlamp aim too high", "IsDangerous": False}]},
            {"TestDate": "2024-02-27T10:00:00", "TestPassed": True, "ExpiryDate": "2025-02-26T00:00:00",
             "OdometerReading": "30000", "OdometerUnit": "km", "AnnotationList": []},
        ]}}}


def test_vehicle_check_uses_vdg_when_its_key_is_set(monkeypatch):
    seen = []
    lk._vdg_cache.clear()
    monkeypatch.setenv("VDG_API_KEY", "k")
    monkeypatch.setenv("DVLA_API_KEY", "would-be-free")

    def fake_get(url, timeout=None, params=None, headers=None):
        seen.append(params)
        return Resp(CHECK)
    monkeypatch.setattr(lk.requests, "get", fake_get)
    monkeypatch.setattr(lk.requests, "post", lambda *a, **k: pytest.fail("DVLA must not be called"))
    r = lk.vehicle_lookup("ab12 cde")
    assert seen[0]["PackageName"] == "VehicleDetails" and seen[0]["Vrm"] == "AB12CDE"
    assert (r["make_model"], r["colour"], r["fuel"], r["engine_cc"]) == ("Audi A3", "Grey", "Petrol", 1498)
    assert (r["first_reg"], r["tax_status"], r["tax_due"]) == ("2020-03-01", "Taxed", "2027-03-01")
    assert (r["mot_status"], r["mot_expiry"]) == ("Valid", "2027-02-27")
    assert [t["miles"] for t in r["mileage_history"]] == [18641, 43000, 41000]  # km converted, oldest first
    assert [t["result"] for t in r["mileage_history"]] == ["PASSED", "FAILED", "PASSED"]
    assert r["last_mot_miles"] == 41000
    assert r["mileage_warnings"] and "43,000" in r["mileage_warnings"][0]
    assert r["advisories"] == ["Nearside front tyre worn close to legal limit"]
    assert r["errors"] == [] and r["source"] == "vdg"
    lk.vehicle_lookup("AB12CDE")
    assert len(seen) == 1  # same day, same reg: free from the cache


def test_vehicle_check_partial_and_empty(monkeypatch):
    monkeypatch.setenv("VDG_API_KEY", "k")
    lk._vdg_cache.clear()
    only_dvla = {"Results": {"VehicleDetails": CHECK["Results"]["VehicleDetails"]}}
    monkeypatch.setattr(lk.requests, "get", lambda *a, **k: Resp(only_dvla))
    r = lk.vehicle_lookup("AB12CDE")
    assert r["make_model"] == "Audi A3 Sportback" and r["mileage_history"] == [] and r["errors"]
    lk._vdg_cache.clear()
    monkeypatch.setattr(lk.requests, "get", lambda *a, **k: Resp({"ResponseInformation": {"StatusMessage": "Not found"}}))
    with pytest.raises(lk.LookupFailed, match="Not found"):
        lk.vehicle_lookup("AB12CDE")


def test_free_lookups_still_used_without_vdg(monkeypatch):
    monkeypatch.delenv("VDG_API_KEY", raising=False)
    monkeypatch.delenv("DVLA_API_KEY", raising=False)
    for k in ("MOT_CLIENT_ID", "MOT_CLIENT_SECRET", "MOT_API_KEY", "MOT_TOKEN_URL"):
        monkeypatch.delenv(k, raising=False)
    with pytest.raises(lk.LookupFailed, match="isn't set up"):
        lk.vehicle_lookup("AB12CDE")
