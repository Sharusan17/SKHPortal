"""Companies House and HMRC lookups. Keys come from the environment and are never logged."""
from __future__ import annotations

import os
import re
import time

import requests

CH_BASE = "https://api.company-information.service.gov.uk"
HMRC_LIVE = "https://api.service.hmrc.gov.uk"
HMRC_SANDBOX = "https://test-api.service.hmrc.gov.uk"
TIMEOUT = 15

_token_cache: dict[str, tuple[str, float]] = {}


class LookupFailed(Exception):
    """A lookup failed; the message is safe to show to the user."""


def companies_house_available() -> bool:
    return bool(os.environ.get("COMPANIES_HOUSE_API_KEY", "").strip())


def hmrc_available() -> bool:
    return bool(os.environ.get("HMRC_CLIENT_ID", "").strip()
                and os.environ.get("HMRC_CLIENT_SECRET", "").strip())


def hmrc_sandbox() -> bool:
    return os.environ.get("HMRC_USE_SANDBOX", "").strip().lower() == "true"


def hmrc_base() -> str:
    return HMRC_SANDBOX if hmrc_sandbox() else HMRC_LIVE


def normalise_company_number(raw: str) -> str:
    s = re.sub(r"\s", "", str(raw or "")).upper()
    return s.zfill(8) if s.isdigit() else s


def _get(url: str, service: str, **kwargs) -> requests.Response:
    try:
        return requests.get(url, timeout=TIMEOUT, **kwargs)
    except requests.RequestException:
        raise LookupFailed(f"Couldn't reach {service}. Check your internet connection.") from None


def _raise_for(resp: requests.Response, service: str, not_found: str, key_hint: str) -> None:
    if resp.status_code == 200:
        return
    if resp.status_code == 401:
        raise LookupFailed(f"{service} rejected the credentials (401). Check {key_hint} in .env.")
    if resp.status_code == 403:
        raise LookupFailed(f"{service} refused access (403). Check the application is subscribed "
                           "to this API.")
    if resp.status_code == 404:
        raise LookupFailed(not_found)
    if resp.status_code == 429:
        raise LookupFailed(f"{service} rate limit reached (429). Wait a few minutes and try again.")
    raise LookupFailed(f"{service} returned an error (HTTP {resp.status_code}).")


# ---------------------------------------------------------------- Companies House

def companies_house_lookup(company_number: str) -> dict:
    key = os.environ.get("COMPANIES_HOUSE_API_KEY", "").strip()
    if not key:
        raise LookupFailed("No Companies House API key set. Add COMPANIES_HOUSE_API_KEY to .env "
                           "or enter the details manually.")
    number = normalise_company_number(company_number)
    if not re.fullmatch(r"[A-Z0-9]{8}", number):
        raise LookupFailed("Company number should be 8 characters, e.g. 01234567 or SC123456.")
    hint = "COMPANIES_HOUSE_API_KEY"
    auth = (key, "")

    resp = _get(f"{CH_BASE}/company/{number}", "Companies House", auth=auth)
    _raise_for(resp, "Companies House", f"Company {number} not found at Companies House.", hint)
    profile = resp.json()

    resp = _get(f"{CH_BASE}/company/{number}/officers", "Companies House", auth=auth,
                params={"items_per_page": 100})
    _raise_for(resp, "Companies House", f"No officers found for company {number}.", hint)
    officers = resp.json().get("items", [])

    addr = profile.get("registered_office_address", {})
    address = ", ".join(addr[k] for k in ("premises", "address_line_1", "address_line_2", "locality",
                                           "region", "postal_code", "country") if addr.get(k))
    directors = [o["name"] for o in officers
                 if "director" in o.get("officer_role", "") and not o.get("resigned_on") and o.get("name")]
    ard = (profile.get("accounts") or {}).get("accounting_reference_date") or {}
    try:
        year_end = f"{int(ard['month']):02d}-{int(ard['day']):02d}"
    except (KeyError, TypeError, ValueError):
        year_end = ""
    return {
        "year_end": year_end,
        "company_number": number,
        "company_name": profile.get("company_name", ""),
        "company_status": profile.get("company_status", ""),
        "registered_office": address,
        "sic_codes": ", ".join(profile.get("sic_codes", [])),
        "incorporation_date": profile.get("date_of_creation", ""),
        "directors": "\n".join(directors),
    }


# ---------------------------------------------------------------- HMRC

def _hmrc_token() -> str:
    client_id = os.environ.get("HMRC_CLIENT_ID", "").strip()
    secret = os.environ.get("HMRC_CLIENT_SECRET", "").strip()
    if not (client_id and secret):
        raise LookupFailed("No HMRC credentials set. Add HMRC_CLIENT_ID and HMRC_CLIENT_SECRET to .env.")
    base = hmrc_base()
    cached = _token_cache.get(base)
    if cached and cached[1] > time.time() + 60:
        return cached[0]

    data = {"grant_type": "client_credentials", "client_id": client_id, "client_secret": secret,
            "scope": "read:vat"}
    try:
        resp = requests.post(f"{base}/oauth/token", data=data, timeout=TIMEOUT)
        if resp.status_code == 400 and "invalid_scope" in resp.text:
            # Check-a-VAT-number is application-restricted and may not grant read:vat.
            data.pop("scope")
            resp = requests.post(f"{base}/oauth/token", data=data, timeout=TIMEOUT)
    except requests.RequestException:
        raise LookupFailed("Couldn't reach HMRC. Check your internet connection.") from None
    if resp.status_code in (400, 401):
        raise LookupFailed("HMRC rejected the client ID or secret. Check HMRC_CLIENT_ID, "
                           "HMRC_CLIENT_SECRET and HMRC_USE_SANDBOX in .env.")
    _raise_for(resp, "HMRC", "HMRC token endpoint not found.", "HMRC_CLIENT_ID / HMRC_CLIENT_SECRET")
    body = resp.json()
    _token_cache[base] = (body["access_token"], time.time() + int(body.get("expires_in", 3600)))
    return body["access_token"]


def hmrc_check_vat_number(vrn: str) -> dict:
    vrn = re.sub(r"[\s\-]", "", str(vrn or "")).upper().removeprefix("GB")
    if not re.fullmatch(r"\d{9}|\d{12}", vrn):
        raise LookupFailed("VAT number should be 9 digits (or 12 with a branch code).")
    token = _hmrc_token()
    resp = _get(f"{hmrc_base()}/organisations/vat/check-vat-number/lookup/{vrn}", "HMRC",
                headers={"Accept": "application/vnd.hmrc.2.0+json", "Authorization": f"Bearer {token}"})
    if resp.status_code == 401:
        _token_cache.pop(hmrc_base(), None)
    not_found = f"VAT number {vrn} is not registered with HMRC."
    if hmrc_sandbox():
        # The sandbox only holds HMRC's made-up test numbers, so every real VRN is "not found".
        not_found = (f"HMRC's test service doesn't know {vrn}: it only holds test numbers such as "
                     "553557881. Real VAT numbers can be checked once production credentials are in "
                     ".env with HMRC_USE_SANDBOX=false. You can still save a number that passes the "
                     "check-digit test.")
    _raise_for(resp, "HMRC", not_found, "HMRC_CLIENT_ID / HMRC_CLIENT_SECRET")
    target = resp.json().get("target", {})
    addr = target.get("address", {})
    address = ", ".join(addr[k] for k in ("line1", "line2", "line3", "line4", "line5", "postcode")
                        if addr.get(k))
    return {"vrn": target.get("vatNumber", vrn), "name": target.get("name", ""), "address": address}


def names_match(a: str, b: str) -> bool:
    def norm(s: str) -> str:
        s = re.sub(r"[^A-Z0-9 ]", "", (s or "").upper())
        s = re.sub(r"\bLIMITED\b", "LTD", s)
        return re.sub(r"\s+", " ", s).strip()
    return norm(a) == norm(b)


# ---------------------------------------------------------------- DVLA and DVSA (vehicles)

DVLA_URL = "https://driver-vehicle-licensing.api.gov.uk/vehicle-enquiry/v1/vehicles"
MOT_BASE = "https://history.mot.api.gov.uk/v1/trade/vehicles/registration"
MOT_DEFAULT_SCOPE = "https://tapi.dvsa.gov.uk/.default"


def normalise_reg(raw: str) -> str:
    return re.sub(r"[^A-Z0-9]", "", str(raw or "").upper())


def dvla_available() -> bool:
    return bool(os.environ.get("DVLA_API_KEY", "").strip())


def mot_available() -> bool:
    return all(os.environ.get(k, "").strip() for k in ("MOT_CLIENT_ID", "MOT_CLIENT_SECRET", "MOT_API_KEY",
                                                      "MOT_TOKEN_URL"))


def dvla_lookup(reg: str) -> dict:
    """DVLA Vehicle Enquiry Service: make, colour, fuel, engine, tax and MOT status."""
    key = os.environ.get("DVLA_API_KEY", "").strip()
    if not key:
        raise LookupFailed("No DVLA key set. Add DVLA_API_KEY to .env.")
    vrm = normalise_reg(reg)
    if not 2 <= len(vrm) <= 8:
        raise LookupFailed("Enter a UK registration, e.g. KX19 ABC.")
    try:
        resp = requests.post(DVLA_URL, json={"registrationNumber": vrm}, timeout=TIMEOUT,
                             headers={"x-api-key": key, "Accept": "application/json"})
    except requests.RequestException:
        raise LookupFailed("Couldn't reach the DVLA. Check your internet connection.") from None
    if resp.status_code == 400:
        raise LookupFailed(f"The DVLA didn't accept {vrm} as a registration.")
    _raise_for(resp, "DVLA", f"The DVLA has no vehicle registered as {vrm}.", "DVLA_API_KEY")
    d = resp.json()
    month = d.get("monthOfFirstRegistration")  # "2019-09"
    return {"reg": d.get("registrationNumber", vrm), "make": d.get("make", ""), "colour": d.get("colour", ""),
            "fuel": d.get("fuelType", ""), "engine_cc": d.get("engineCapacity"),
            "year": d.get("yearOfManufacture"), "first_reg_month": month,
            "tax_status": d.get("taxStatus", ""), "tax_due": d.get("taxDueDate"),
            "mot_status": d.get("motStatus", ""), "mot_expiry": d.get("motExpiryDate")}


def _mot_token() -> str:
    url = os.environ["MOT_TOKEN_URL"].strip()
    cached = _token_cache.get(url)
    if cached and cached[1] > time.time() + 60:
        return cached[0]
    try:
        resp = requests.post(url, timeout=TIMEOUT, data={
            "grant_type": "client_credentials", "client_id": os.environ["MOT_CLIENT_ID"].strip(),
            "client_secret": os.environ["MOT_CLIENT_SECRET"].strip(),
            "scope": os.environ.get("MOT_SCOPE", "").strip() or MOT_DEFAULT_SCOPE})
    except requests.RequestException:
        raise LookupFailed("Couldn't reach the DVSA sign-in service. Check your internet connection.") from None
    if resp.status_code != 200:
        raise LookupFailed("DVSA rejected the MOT history credentials. Check MOT_CLIENT_ID, "
                           "MOT_CLIENT_SECRET and MOT_TOKEN_URL in .env.")
    body = resp.json()
    _token_cache[url] = (body["access_token"], time.time() + int(body.get("expires_in", 3600)))
    return body["access_token"]


def mot_history(reg: str) -> dict:
    """DVSA MOT history: model, first use, and the mileage recorded at every test."""
    if not mot_available():
        raise LookupFailed("MOT history isn't set up. Add the DVSA MOT_* keys to .env.")
    vrm = normalise_reg(reg)
    resp = _get(f"{MOT_BASE}/{vrm}", "DVSA", headers={
        "Authorization": f"Bearer {_mot_token()}", "X-API-Key": os.environ["MOT_API_KEY"].strip(),
        "Accept": "application/json"})
    if resp.status_code == 401:
        _token_cache.pop(os.environ["MOT_TOKEN_URL"].strip(), None)
    _raise_for(resp, "DVSA", f"No MOT history found for {vrm}.", "MOT_API_KEY")
    d = resp.json()
    tests = []
    for t in d.get("motTests") or []:
        miles = t.get("odometerValue")
        unit = (t.get("odometerUnit") or "MI").upper()
        try:
            miles = int(miles)
            if unit.startswith("K"):
                miles = round(miles * 0.621371)
        except (TypeError, ValueError):
            miles = None
        tests.append({"date": (t.get("completedDate") or "")[:10], "result": t.get("testResult", ""),
                      "miles": miles, "expiry": t.get("expiryDate")})
    tests.sort(key=lambda t: t["date"])
    return {"model": d.get("model", ""), "make": d.get("make", ""),
            "first_used": d.get("firstUsedDate") or d.get("registrationDate"),
            "colour": d.get("primaryColour", ""), "fuel": d.get("fuelType", ""), "tests": tests,
            "recall": d.get("hasOutstandingRecall")}


def mileage_warnings(tests: list[dict]) -> list[str]:
    """Readings that go backwards between MOTs: a sign the mileage may have been altered."""
    out, last = [], None
    for t in tests:
        if t.get("miles") is None:
            continue
        if last and t["miles"] < last["miles"]:
            out.append(f"Mileage went down from {last['miles']:,} ({last['date']}) to "
                       f"{t['miles']:,} ({t['date']}).")
        last = t
    return out


def vehicle_lookup(reg: str) -> dict:
    """Everything known about a reg: from Vehicle Data Global when its key is set (one paid lookup),
    otherwise from the free DVLA and DVSA services. Either may be partly missing; errors are listed."""
    if vdg_available():
        return vdg_vehicle_check(reg)
    vrm = normalise_reg(reg)
    if not (dvla_available() or mot_available()):
        raise LookupFailed("Vehicle lookup isn't set up. Add DVLA_API_KEY (and the DVSA MOT_* keys) to .env.")
    out = {"reg": vrm, "errors": []}
    if dvla_available():
        try:
            out["dvla"] = dvla_lookup(vrm)
        except LookupFailed as e:
            out["errors"].append(str(e))
    if mot_available():
        try:
            out["mot"] = mot_history(vrm)
        except LookupFailed as e:
            out["errors"].append(str(e))
    if "dvla" not in out and "mot" not in out:
        raise LookupFailed(" ".join(out["errors"]))
    dv, mo = out.get("dvla") or {}, out.get("mot") or {}
    first = mo.get("first_used") or (f"{dv['first_reg_month']}-01" if dv.get("first_reg_month") else None)
    make = (dv.get("make") or mo.get("make") or "").title()
    model = (mo.get("model") or "").title()
    tests = mo.get("tests") or []
    out.update({
        "make": make, "model": model, "make_model": " ".join(x for x in (make, model) if x),
        "colour": (dv.get("colour") or mo.get("colour") or "").title(), "fuel": (dv.get("fuel") or mo.get("fuel") or "").title(),
        "engine_cc": dv.get("engine_cc"), "first_reg": first,
        "tax_status": dv.get("tax_status"), "tax_due": dv.get("tax_due"),
        "mot_status": dv.get("mot_status"),
        "mot_expiry": dv.get("mot_expiry") or next((t["expiry"] for t in reversed(tests) if t.get("expiry")), None),
        "mileage_history": tests, "mileage_warnings": mileage_warnings(tests),
        "last_mot_miles": next((t["miles"] for t in reversed(tests) if t.get("miles") is not None), None),
    })
    return out


# ---------------------------------------------------------------- Vehicle Data Global (paid, pay as you go)
#
# Two paid lookups, each set up as a "package" in the Vehicle Data Global portal:
#   spec      (about 20p + VAT): the model's factory equipment (SpecAndOptionsDetails), plus model
#             details if the package includes them. It lists what the MODEL comes with or offers,
#             not what this exact car has, so the dealer kit only suggests feature ticks.
#   valuation (about 20p + VAT): trade, retail, part-ex and private values at a mileage.
# Their terms allow keeping lookup data only until midnight the same day (s.7.1), so results are
# cached in memory for the day and never written to the database; what the dealer accepts into a
# car or listing is the dealer's own record. The request format lives behind their login, so the
# URL, package names and mileage parameter can be changed from the environment.

VDG_DEFAULT_URL = "https://uk.api.vehicledataglobal.com/r2/lookup"
VDG_PRICES = {"spec": "about 20p + VAT", "valuation": "about 20p + VAT", "check": "about 21p + VAT"}

_vdg_cache: dict[tuple, tuple[str, dict]] = {}

# listings.FEATURES key -> words in Vehicle Data Global's equipment names that mean it.
FEATURE_MATCH = {
    "heated_seats": r"heated (front |rear )?seats?|seat heating",
    "ventilated_seats": r"ventilated|cooled seats?|climate seats?|seat ventilation",
    "heated_wheel": r"heated steering",
    "leather": r"leather|nappa",
    "electric_seats": r"(electric(ally)?|power) (adjust\w* )?(front |driver'?s? )?seats?|seat memory|memory seats?",
    "climate": r"climate control|climatronic|automatic air con",
    "keyless": r"keyless|comfort access|smart key|push.?button start",
    "cruise": r"cruise control",
    "adaptive_cruise": r"adaptive cruise|active cruise|distance control|distronic",
    "sat_nav": r"navigation|sat ?nav",
    "carplay": r"carplay",
    "android_auto": r"android auto",
    "bluetooth": r"bluetooth",
    "premium_audio": r"harman|bang ?(&|and) ?olufsen|\bb&o\b|bose|burmester|meridian|bowers|naim|premium (sound|audio)",
    "wireless_charging": r"wireless (phone |smartphone )?charg|inductive charg",
    "head_up": r"head.?up",
    "digital_dash": r"virtual cockpit|digital (instrument|dash|cockpit|driver display)|live cockpit",
    "rear_camera": r"(rear(.?view)?|reversing) camera",
    "camera_360": r"360|surround view|area view|top view camera|bird'?s.?eye",
    "parking_sensors": r"park(ing)? (distance control|sensors?|aid)|\bpdc\b",
    "park_assist": r"park(ing)? assist|self.?park|automatic parking",
    "lane_assist": r"lane (keep|assist|departure)",
    "blind_spot": r"blind.?spot|side assist",
    "isofix": r"isofix",
    "panoramic_roof": r"panoram",
    "sunroof": r"sunroof|sliding roof|moonroof",
    "led_lights": r"led (head|front )?light|matrix (led|beam)|laser light",
    "alloys": r"alloy",
    "power_tailgate": r"(electric|power(ed)?|automatic|hands.?free) (tailgate|boot)",
    "tow_bar": r"tow ?bar|tow hitch|towing (bracket|hitch)",
    "privacy_glass": r"privacy glass|tinted (rear )?(glass|windows)",
}
_FEATURE_RX = {k: re.compile(v, re.I) for k, v in FEATURE_MATCH.items()}


def vdg_available() -> bool:
    return bool(os.environ.get("VDG_API_KEY", "").strip())


def _vdg_reg(reg: str) -> str:
    """Check a reg looks real before paying for it: their failed lookups are charged past 20% a month."""
    vrm = normalise_reg(reg)
    if not (2 <= len(vrm) <= 8 and re.search(r"[A-Z]", vrm) and re.search(r"\d", vrm)):
        raise LookupFailed("Enter a UK registration, e.g. KX19 ABC.")
    return vrm


def _find(obj, key: str):
    """The first value stored under `key` (any letter case) anywhere in a JSON response."""
    want = key.lower()
    if isinstance(obj, dict):
        for k, v in obj.items():
            if k.lower() == want and v not in (None, "", [], {}):
                return v
        for v in obj.values():
            hit = _find(v, key)
            if hit is not None:
                return hit
    elif isinstance(obj, list):
        for v in obj:
            hit = _find(v, key)
            if hit is not None:
                return hit
    return None


def _first(obj, *keys):
    for k in keys:
        v = _find(obj, k)
        if v is not None and not isinstance(v, (dict, list)):
            return v
    return None


def _status_message(body: dict) -> str:
    msg = _first(body, "StatusMessage")
    return f" ({msg})" if msg else ""


def _vdg_call(kind: str, vrm: str, extra: dict | None = None) -> dict:
    key = os.environ.get("VDG_API_KEY", "").strip()
    if not key:
        raise LookupFailed("Vehicle Data Global isn't set up. Add VDG_API_KEY to the dealer kit's settings.")
    package = os.environ.get(f"VDG_{kind.upper()}_PACKAGE", "").strip() or \
        {"spec": "SpecAndOptionsDetails", "valuation": "ValuationDetails", "check": "VehicleDetails"}[kind]
    cache_key = (kind, package, vrm, tuple(sorted((extra or {}).items())))
    today = time.strftime("%Y-%m-%d")
    hit = _vdg_cache.get(cache_key)
    if hit and hit[0] == today:
        return hit[1]
    url = os.environ.get("VDG_API_URL", "").strip() or VDG_DEFAULT_URL
    resp = _get(url, "Vehicle Data Global", headers={"Accept": "application/json"},
                params={"ApiKey": key, "PackageName": package, "Vrm": vrm, **(extra or {})})
    _raise_for(resp, "Vehicle Data Global", f"Vehicle Data Global has nothing for {vrm}.", "VDG_API_KEY")
    try:
        body = resp.json()
    except ValueError:
        raise LookupFailed("Vehicle Data Global sent back something that isn't data. Try again later.") from None
    # drop anything from an earlier day, then keep this one until midnight
    for k in [k for k, (day, _) in _vdg_cache.items() if day != today]:
        _vdg_cache.pop(k, None)
    _vdg_cache[cache_key] = (today, body)
    return body


def _match_features(items: list[dict]) -> list[dict]:
    """Equipment names -> website feature keys. Standard beats optional when both mention one."""
    from listings import FEATURES  # listings imports core, which is heavier; only needed here
    found: dict[str, dict] = {}
    for it in items or []:
        if not isinstance(it, dict):
            continue
        text = " ".join(str(it.get(k) or "") for k in ("Name", "Description"))
        standard = str(it.get("Fitment") or "").lower().startswith("standard")
        for key, rx in _FEATURE_RX.items():
            if key in FEATURES and rx.search(text):
                cur = found.get(key)
                if not cur or (standard and not cur["standard"]):
                    found[key] = {"key": key, "label": FEATURES[key], "standard": standard,
                                  "source": (it.get("Name") or it.get("Description") or "").strip()}
    order = list(FEATURES)
    return sorted(found.values(), key=lambda f: order.index(f["key"]))


def _pick(value, options: list[str], rules: list[tuple[str, str]]) -> str:
    text = str(value or "").lower()
    for word, opt in rules:
        if word in text and opt in options:
            return opt
    return ""


def vdg_spec(reg: str) -> dict:
    """Model details and the website features this model has as standard or as an option."""
    from listings import BODY_TYPES, FUELS
    vrm = _vdg_reg(reg)
    body = _vdg_call("spec", vrm)
    items = _find(body, "FactoryEquipmentList")
    if not isinstance(items, list):
        raise LookupFailed(f"Vehicle Data Global has no equipment list for {vrm}{_status_message(body)}.")
    make = _first(body, "Make", "Manufacturer", "ManufacturerName")
    model = _first(body, "Model", "ModelName")
    variant = _first(body, "ModelVariant", "Derivative", "Variant", "Trim")
    year = _first(body, "YearOfManufacture", "ModelYear")
    fuel = _first(body, "FuelType", "Fuel")
    gearbox = _first(body, "TransmissionType", "Transmission", "Gearbox")
    body_style = _first(body, "BodyStyle", "BodyType", "BodyShape")
    features = _match_features(items)
    return {
        "reg": vrm,
        "make": str(make or "").title(), "model": str(model or ""), "variant": str(variant or ""),
        "year": int(year) if str(year or "").isdigit() else None,
        "fuel": _pick(fuel, FUELS, [("electric", "Electric"), ("hybrid", "Hybrid"), ("diesel", "Diesel"),
                                    ("petrol", "Petrol")]),
        "gearbox": _pick(gearbox, ["Manual", "Automatic"], [("manual", "Manual"), ("auto", "Automatic"),
                                                            ("dsg", "Automatic"), ("cvt", "Automatic")]),
        "body": _pick(body_style, BODY_TYPES, [("estate", "Estate"), ("tourer", "Estate"), ("avant", "Estate"),
                                               ("suv", "SUV"), ("4x4", "SUV"), ("crossover", "SUV"),
                                               ("hatch", "Hatchback"), ("saloon", "Saloon"), ("sedan", "Saloon"),
                                               ("coupe", "Coupe"), ("convertible", "Convertible"),
                                               ("cabriolet", "Convertible"), ("roadster", "Convertible"),
                                               ("mpv", "MPV")]),
        "standard": [f for f in features if f["standard"]],
        "optional": [f for f in features if not f["standard"]],
        "equipment_count": len(items),
    }


VALUATION_LABELS = [  # Vehicle Data Global's figure -> what the dealer kit calls it, most useful first
    ("DealerForecourt", "Dealer forecourt (retail)"), ("TradeRetail", "Trade retail"),
    ("PartExchange", "Part exchange"), ("TradeAverage", "Trade average"), ("TradePoor", "Trade poor"),
    ("Auction", "Auction"), ("PrivateClean", "Private sale, clean"), ("PrivateAverage", "Private sale, average"),
    ("OnTheRoad", "New price (on the road)"),
]


def vdg_valuation(reg: str, mileage) -> dict:
    """Today's values for a reg at a mileage. Shown in the dealer kit only, never on the website."""
    vrm = _vdg_reg(reg)
    try:
        miles = int(str(mileage).replace(",", "").strip())
    except (TypeError, ValueError):
        raise LookupFailed("Enter the car's mileage first: the valuation depends on it.") from None
    if not 0 <= miles <= 500_000:
        raise LookupFailed("That mileage doesn't look right.")
    param = os.environ.get("VDG_MILEAGE_PARAM", "").strip() or "Mileage"
    body = _vdg_call("valuation", vrm, {param: miles})
    figs = _find(body, "ValuationFigures")
    if not isinstance(figs, dict):
        raise LookupFailed(f"Vehicle Data Global has no valuation for {vrm}{_status_message(body)}.")
    values = []
    for k, label in VALUATION_LABELS:
        v = figs.get(k)
        if isinstance(v, (int, float)) and v > 0:
            values.append({"key": k, "label": label, "value": round(v)})
    if not values:
        raise LookupFailed(f"Vehicle Data Global has no valuation for {vrm}{_status_message(body)}.")
    return {"reg": vrm, "mileage": _first(body, "ValuationMileage") or miles,
            "description": _first(body, "VehicleDescription") or "",
            "valued_at": _first(body, "ValuationTime") or "", "values": values}


def _date(v) -> str | None:
    v = str(v or "")[:10]
    return v if re.fullmatch(r"\d{4}-\d{2}-\d{2}", v) else None


def vdg_vehicle_check(reg: str) -> dict:
    """The DVLA record, road tax and full MOT history from Vehicle Data Global, in one paid lookup
    (about 15p vehicle data + 6p MOT history). Same shape as the DVLA/DVSA lookup, so the rest of the
    dealer kit doesn't care which one ran. The package (VDG_CHECK_PACKAGE) should include the DVLA
    vehicle details, vehicle tax and MOT history data sources."""
    vrm = _vdg_reg(reg)
    body = _vdg_call("check", vrm)
    dv = _find(body, "VehicleDetails")
    dv = dv if isinstance(dv, dict) else {}
    tax = _find(body, "VehicleTaxDetails")
    tax = tax if isinstance(tax, dict) else {}
    mot = _find(body, "MotHistoryDetails")
    mot = mot if isinstance(mot, dict) else {}
    if not (dv or tax or mot):
        raise LookupFailed(f"Vehicle Data Global has no details for {vrm}{_status_message(body)}.")
    errors = []
    if not dv:
        errors.append("No DVLA details came back.")
    if not mot:
        errors.append("No MOT history came back (a car under 3 years old has none).")

    tests, advisories = [], []
    for t in mot.get("MotTestDetailsList") or []:
        if not isinstance(t, dict):
            continue
        try:
            miles = int(str(t.get("OdometerReading") or "").replace(",", ""))
            if str(t.get("OdometerUnit") or "mi").lower().startswith("k"):
                miles = round(miles * 0.621371)
        except ValueError:
            miles = None
        passed = t.get("TestPassed")
        tests.append({"date": _date(t.get("TestDate")) or "", "result": "PASSED" if passed else "FAILED",
                      "miles": miles, "expiry": _date(t.get("ExpiryDate"))})
    tests.sort(key=lambda t: t["date"])
    latest = max((t for t in mot.get("MotTestDetailsList") or [] if isinstance(t, dict)),
                 key=lambda t: str(t.get("TestDate") or ""), default=None)
    if latest:
        advisories = [a.get("Text", "") for a in latest.get("AnnotationList") or []
                      if isinstance(a, dict) and str(a.get("Type", "")).upper() in ("ADVISORY", "MINOR")]

    make = str(_first(dv, "DvlaMake") or mot.get("Make") or tax.get("Make") or "").title()
    model = str(mot.get("Model") or _first(dv, "DvlaModel") or "").title()
    colour = _first(dv, "CurrentColour") or mot.get("Colour") or ""
    fuel = _first(dv, "DvlaFuelType") or mot.get("FuelType") or ""
    engine = _first(dv, "EngineCapacityCc")
    first = _date(_first(dv, "DateFirstRegisteredInUk", "DateFirstRegistered")) or _date(mot.get("FirstUsedDate"))
    return {
        "reg": vrm, "source": "vdg", "errors": errors,
        "make": make, "model": model, "make_model": " ".join(x for x in (make, model) if x),
        "colour": str(colour).title(), "fuel": str(fuel).title(),
        "engine_cc": int(engine) if str(engine or "").isdigit() else None, "first_reg": first,
        "tax_status": tax.get("TaxStatus") or "", "tax_due": _date(tax.get("TaxDueDate")),
        "mot_status": tax.get("MotStatus") or "",
        "mot_expiry": _date(mot.get("MotDueDate")) or next((t["expiry"] for t in reversed(tests) if t["expiry"]), None),
        "mileage_history": tests, "mileage_warnings": mileage_warnings(tests),
        "last_mot_miles": next((t["miles"] for t in reversed(tests) if t.get("miles") is not None), None),
        "advisories": advisories,
    }
