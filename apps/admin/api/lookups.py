"""Companies House and HMRC lookups. Keys come from the environment and are never logged."""
from __future__ import annotations

import contextvars
import os
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor

import requests

import lookup_store as store
import packs
import vehicle_facts as facts

CH_BASE = "https://api.company-information.service.gov.uk"
HMRC_LIVE = "https://api.service.hmrc.gov.uk"
HMRC_SANDBOX = "https://test-api.service.hmrc.gov.uk"
TIMEOUT = 15

_token_cache: dict[str, tuple[str, float]] = {}


class LookupFailed(Exception):
    """A lookup failed; the message is safe to show to the user."""


class NoRecord(LookupFailed):
    """The lookup worked, and there is nothing on record."""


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
            out.append(f"Mileage went down from {last['miles']:,} ({facts.uk(last['date'])}) to "
                       f"{t['miles']:,} ({facts.uk(t['date'])}).")
        last = t
    return out


def vehicle_lookup(reg: str) -> dict:
    """Everything known about a reg: from Vehicle Data Global when its key is set (paid), otherwise from
    the free DVLA and DVSA services. Any part may be missing: `parts` says which were really checked
    (ok, none or not_checked) so nothing saved earlier is wiped by a part that failed."""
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
        "parts": {"details": "ok", "tax": "ok" if dv else "not_checked", "mot": "ok" if mo else "not_checked"},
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
# Each lookup names a "package", and each package returns only its own documents (their API docs, 2026):
#   check     VehicleDetails: DVLA record and model details. No MOT history and no tax status.
#   mot       MotHistoryDetails: every MOT with its mileage.
#   spec      SpecAndOptionsDetails: the model's factory equipment only. It lists what the MODEL comes
#             with or offers, not what this exact car has, so the dealer kit only suggests feature ticks.
#   valuation ValuationDetails: trade, retail, part-ex and private values at a mileage.
#   history   VDICheck: finance, write-off, stolen and mileage check.
#   tyres     TyreDetails, battery BatteryDetails: for the workshop.
#   address   AddressDetails: searched by postcode, not reg.
# Every reply is kept in the database (lookup_store) and used again before paying: see _still_good for how
# long each lasts. The owner has checked that keeping them is allowed. VIN and engine numbers are never
# saved or passed on (terms s.7.3).
# The URL, package names and mileage parameter can be changed from the environment.

VDG_DEFAULT_URL = "https://uk.api.vehicledataglobal.com/r2/lookup"
VDG_PACKAGES = {"check": "VehicleDetails", "mot": "MotHistoryDetails", "spec": "SpecAndOptionsDetails",
                "valuation": "ValuationDetails", "history": "VDICheck", "tyres": "TyreDetails",
                "battery": "BatteryDetails", "address": "AddressDetails"}
# What each costs in pence before VAT, about, for the buttons. The bill says what was really charged.
VDG_PENCE = {"details": 15, "mot": 6, "check": 21, "spec": 20, "valuation": 20, "buying": 41, "history": 300,
             "tyres": 9, "battery": 8, "address": 5, "everything": 61}
VDG_PRICES = {k: f"about {f'£{p // 100}' if p >= 100 else f'{p}p'} + VAT" for k, p in VDG_PENCE.items()}

SAVED_DAYS = 30     # a value older than this is looked up again
MILES_NEAR = 1000   # a value is used again for a mileage this near to the one it was for

VDG_OK = (0, 1, 21, 24, 25)  # there may be data, perhaps with a warning
VDG_EMPTY = (2, 14, 26)      # looked, nothing on record
VDG_ERRORS = {
    3: "Vehicle Data Global couldn't take payment. Top up your account, then try again.",
    4: "Vehicle Data Global refused this server's address. Check the IP filter on your API key.",
    5: "Vehicle Data Global refused this lookup because of a filter on your API key.",
    6: "Your Vehicle Data Global key is a trial key: it only works for regs with an A in them.",
    7: "Vehicle Data Global doesn't know this API key. Check VDG_API_KEY.",
    8: "Vehicle Data Global doesn't know the {package} package. Check the name in your account.",
    9: "Vehicle Data Global didn't accept this kind of search.",
    10: "Vehicle Data Global's supplier isn't answering. Try again later.",
    11: "Vehicle Data Global can't run this lookup for {what}.",
    12: "Vehicle Data Global didn't understand the request.",
    13: "Vehicle Data Global didn't accept {what}. Check it's typed right.",
    15: "More than one vehicle matches {what}.",
    17: "That information isn't available right now. Try again in a few minutes.",
    18: "Your Vehicle Data Global key isn't allowed to use the {package} package. Add it in your account.",
    19: "Too many lookups at once. Try again in a moment.",
    20: "Today's lookup limit on your Vehicle Data Global key has been reached.",
    22: "Your Vehicle Data Global key isn't set up for the {package} package. Add it in your account.",
    23: "Your Vehicle Data Global account isn't active yet.",
    27: "Too many lookups at once. Try again in a moment.",
    28: "Today's limit for the {package} package has been reached.",
    29: "Vehicle Data Global doesn't know this version of the {package} package.",
}
PLATE_WARNING = ("This plate is on retention (not on a car). These details are for the last vehicle that wore it, "
                 "so they may not be this car.")
DATA_WARNING = "Vehicle Data Global says some of this data may not match up. Check it against the V5C."

_vdg_cache: dict[str, tuple[str, object]] = {}  # key -> (day, reply, or the words for nothing on record)
_vdg_locks = [threading.Lock() for _ in range(64)]  # one lookup of a kind for a car at a time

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
    "premium_audio": r"harman|bang ?(&|and) ?olufsen|\bb&o\b|bose|burmester|meridian|bowers|naim|\bjbl\b|mark levinson|premium (sound|audio)",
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
    "memory_seats": r"seat memory|memory (front |driver'?s? )?seats?|seats? .{0,30}\bmemory",
    "sports_seats": r"sports? (front |bucket )?seats?|bucket seats?|recaro",
    "heated_screen": r"heated (front )?(windscreen|windshield)|quickclear",
    "ambient_lights": r"ambient(e)? (interior )?light|mood light",
    "paddle_shift": r"paddle.?shift|(gear)?shift paddles?|steering wheel (mounted )?paddles?",
    "dab": r"\bdab\b|digital (audio )?radio",
    "sports_exhaust": r"(sports?|active|performance|valved) exhaust",
}
# The sound system's brand, as it's written on the website.
_AUDIO = [(re.compile(rx, re.I), name) for rx, name in [
    (r"harman.?kardon", "Harman Kardon"), (r"bang ?(&|and) ?olufsen|\bb&o\b", "Bang & Olufsen"), (r"\bbose\b", "Bose"),
    (r"burmester", "Burmester"), (r"meridian", "Meridian"), (r"bowers ?(&|and) ?wilkins", "Bowers & Wilkins"),
    (r"\bnaim\b", "Naim"), (r"\bjbl\b", "JBL"), (r"mark levinson", "Mark Levinson"), (r"\bbeats\b", "Beats")]]
_WHEEL_SIZE = re.compile(r"\b(1[4-9]|2[0-4])\s*(?:\"|”|''|-?\s*in(?:ch)?\b)", re.I)
_FEATURE_RX = {k: re.compile(v, re.I) for k, v in FEATURE_MATCH.items()}


def vdg_available() -> bool:
    return bool(os.environ.get("VDG_API_KEY", "").strip())


def _vdg_reg(reg: str) -> str:
    """Check a reg looks real before paying for it: their failed lookups are charged past 20% a month."""
    vrm = normalise_reg(reg)
    if not (2 <= len(vrm) <= 8 and re.search(r"[A-Z]", vrm) and re.search(r"\d", vrm)):
        raise LookupFailed("Enter a UK registration, e.g. KX19 ABC.")
    return vrm


def _low_balance() -> float:
    try:
        return float(os.environ.get("VDG_LOW_BALANCE", "").strip() or 5)
    except ValueError:
        return 5.0


def _billing(body: dict) -> dict:
    """What a lookup cost and what's left, in pounds. A refund for missing data comes off the cost."""
    b = facts.node(body, "BillingInformation") or {}
    cost, back = facts.number(b.get("TransactionCost")), facts.number(b.get("RefundAmount"))
    if b.get("BillingResult") not in (None, 0, 50):
        cost = 0 if cost is not None else None
    elif cost is not None and back:
        cost = max(0, round(cost - abs(back), 4))
    # only a pay as you go account has a balance to run out
    balance = facts.number(b.get("AccountBalance")) if b.get("AccountType") in (None, 1) else None
    return {"cost": cost, "balance": balance, "cached": False}


def _bill(*replies) -> dict:
    """One bill for the lookups behind a screen: total cost, latest balance, and whether it's running low."""
    paid = [r["billing"] for r in replies if r and not r["billing"]["cached"]]
    costs = [b["cost"] for b in paid]
    saved = [r["billing"]["saved_on"] for r in replies if r and r["billing"].get("saved_on")]  # when it was paid for
    balance = next((b["balance"] for b in reversed(paid) if b["balance"] is not None), None)
    return {"cached": not paid, "cost": round(sum(costs), 4) if costs and None not in costs else None,
            "balance": balance, "low": balance is not None and balance < _low_balance(),
            **({"saved_on": min(saved)} if saved else {})}


def _merge_bills(bills: list[dict]) -> dict:
    return _bill(*({"billing": b} for b in bills))


def _package(kind: str) -> str:
    return os.environ.get(f"VDG_{kind.upper()}_PACKAGE", "").strip() or VDG_PACKAGES[kind]


def _vdg_key(kind: str, term: str, extra: dict | None = None) -> str:
    return "|".join([kind, _package(kind), term, *(f"{k}={v}" for k, v in sorted((extra or {}).items()))])


def _whole(answer):
    """A saved answer with everything the rest needs: one the website saved has only the results."""
    if isinstance(answer, str) or "warning" in answer:
        return answer
    warning = PLATE_WARNING if answer.get("retained") else DATA_WARNING if answer.get("doubt") else ""
    return {**answer, "retained": bool(answer.get("retained")), "warning": warning}


def _still_good(kind: str, row: dict) -> bool:
    """Whether a saved answer can be used without paying again. A car's details, features and MOT history are
    kept until someone asks for an update; a value goes out of date, and nothing on record (or a plate that
    was on retention) is worth asking again after a while."""
    if store.mode() == "saved":
        return True
    age, answer = store.days_old(row["at"]), row["reply"]
    if store.mode() == "new":
        return age <= 0
    return age <= SAVED_DAYS if kind == "valuation" or isinstance(answer, str) or answer.get("retained") else True


def _newest(kind: str, term: str, extra: dict | None = None) -> dict | None:
    """The newest answer we have, from the database, or today's from memory if that has none."""
    miles = next(iter((extra or {}).values()), None)
    row = next(iter(store.find(kind, term, miles, 0 if store.mode() == "new" else MILES_NEAR)), None)
    if row:
        return {**row, "reply": _whole(row["reply"])}
    today = store.today()
    for k in [k for k, (d, _) in list(_vdg_cache.items()) if d != today]:
        _vdg_cache.pop(k, None)
    hit = _vdg_cache.get(_vdg_key(kind, term, extra))
    if not hit or store.mode() == "saved":
        return None
    store.remember(kind, term, miles, hit[1])
    return {"at": hit[0], "miles": miles, "reply": hit[1]}


def _have(kind: str, term: str, extra: dict | None = None) -> dict | None:
    """What can be used for this lookup without paying: {"at", "miles", "reply"}. The full history check
    already holds the car's details and MOT history, so whichever is newer is used."""
    rows = [r for r in [_newest(kind, term, extra)] if r and _still_good(kind, r)]
    wanted = {"check": ("VehicleDetails", "ModelDetails"), "mot": ("MotHistoryDetails",)}.get(kind)
    history = _newest("history", term) if wanted else None
    if history and _still_good(kind, history) and isinstance(history["reply"], dict) \
            and any(facts.doc(history["reply"]["results"], n) for n in wanted):
        rows.append(history)
    return max(rows, key=lambda r: r["at"][:10]) if rows else None


def _vdg_call(kind: str, term: str, extra: dict | None = None, by: str = "Vrm") -> dict:
    """One lookup, paid for only if there's no saved answer to use: {"results", "retained", "warning",
    "billing"}. Raises NoRecord when there is nothing on record, LookupFailed for anything else. Only real
    answers are saved; a failure can be tried again. In "saved" mode it never pays (lookup_store._asking)."""
    api_key = os.environ.get("VDG_API_KEY", "").strip()
    if not api_key:
        raise LookupFailed("Vehicle Data Global isn't set up. Add VDG_API_KEY to the dealer kit's settings.")
    key = _vdg_key(kind, term, extra)
    with _vdg_locks[hash(key) % len(_vdg_locks)]:  # a second click waits for the first, then shares its answer
        row = _have(kind, term, extra)
        if row:
            if store.mode() != "saved":
                store.record(kind, term, 0, reused=True)
            if isinstance(row["reply"], str):
                raise NoRecord(row["reply"])
            return {**row["reply"], "billing": {"cost": 0, "balance": None, "cached": True, "saved_on": row["at"][:10]}}
        if store.mode() == "saved":
            raise LookupFailed("It hasn't been looked up yet.")
        return _vdg_buy(kind, term, extra, by, api_key, key)


def _vdg_buy(kind: str, term: str, extra: dict | None, by: str, api_key: str, key: str) -> dict:
    package, today = _package(kind), store.today()

    def keep(answer):
        _vdg_cache[key] = (today, answer)
        store.remember(kind, term, next(iter((extra or {}).values()), None), answer)

    url = os.environ.get("VDG_API_URL", "").strip() or VDG_DEFAULT_URL
    resp = _get(url, "Vehicle Data Global", headers={"Accept": "application/json"},
                params={"ApiKey": api_key, "PackageName": package, by: term, **(extra or {})})
    try:
        body = resp.json()
    except ValueError:
        body = None
    info = facts.node(body, "ResponseInformation") or {}
    code = info.get("StatusCode")
    billing = _billing(body)
    if code in VDG_OK or billing["cost"]:  # a failed one can be charged too
        store.record(kind, term, billing["cost"])
    if code in VDG_ERRORS:  # their own code says more than the HTTP status, so it comes first
        raise LookupFailed(VDG_ERRORS[code].format(package=package, what=term))
    if code in VDG_EMPTY:
        msg = f"Vehicle Data Global has nothing for {term}."
        keep(msg)
        raise NoRecord(msg)
    _raise_for(resp, "Vehicle Data Global", f"Vehicle Data Global has nothing for {term}.", "VDG_API_KEY")
    results = facts.node(body, "Results")
    if code not in (None, *VDG_OK) or not isinstance(results, dict) or not results:
        why = info.get("StatusMessage")
        raise LookupFailed(f"Vehicle Data Global sent nothing for {term}" + (f" ({why})." if why else "."))
    # a warning may sit on the reply or only on one of its documents (then the reply itself says 1)
    codes = {code, *(d.get("StatusCode") for d in results.values() if isinstance(d, dict))}
    reply = {"results": results, "retained": 21 in codes, "billing": billing,
             "warning": PLATE_WARNING if 21 in codes else DATA_WARNING if 24 in codes else ""}
    keep(reply)
    return reply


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


def _sound_and_wheels(items: list[dict]) -> dict:
    """The sound system's brand and the wheel size the model has as standard. Blank when the list names
    more than one, as we can't tell which this car has."""
    brands, sizes = set(), set()
    for it in items or []:
        if not isinstance(it, dict) or not str(it.get("Fitment") or "").lower().startswith("standard"):
            continue
        text = " ".join(str(it.get(k) or "") for k in ("Name", "Description"))
        brands.update(name for rx, name in _AUDIO if rx.search(text))
        if re.search(r"alloy", text, re.I):
            sizes.update(int(n) for n in _WHEEL_SIZE.findall(text))
    return {"audio": brands.pop() if len(brands) == 1 else "", "wheels": sizes.pop() if len(sizes) == 1 else None}


def _sentence(reason) -> str:
    return f" ({reason})" if reason else ""


def vdg_spec(reg: str) -> dict:
    """The website features this model has as standard or as an option."""
    vrm = _vdg_reg(reg)
    reply = _vdg_call("spec", vrm)
    spec = facts.doc(reply["results"], "SpecAndOptionsDetails") or {}
    items = spec.get("FactoryEquipmentList")
    if not isinstance(items, list) or not items:
        why = facts.node(reply["results"], "SpecAndOptionsDetails", "StatusMessage") if not spec else ""
        raise LookupFailed(f"Vehicle Data Global has no equipment list for {vrm}{_sentence(why)}.")
    # a package's own items are what it adds, so "Winter Pack: heated seats" counts too
    flat = []
    for it in items:
        if isinstance(it, dict):
            inside = " ".join(str(c.get("Description") or "") for c in it.get("PackageContentList") or []
                              if isinstance(c, dict))
            flat.append({**it, "Description": f"{it.get('Description') or ''} {inside}".strip()})
    features = _match_features(flat)
    year = str(spec.get("YearOfManufacture") or "")
    return {
        "reg": vrm, "make": str(spec.get("Make") or "").title(), "model": str(spec.get("Model") or "").title(),
        "year": int(year) if year.isdigit() else None,
        "standard": [f for f in features if f["standard"]],
        "optional": [f for f in features if not f["standard"]],
        "packs": packs.from_equipment(items), **_sound_and_wheels(flat),
        "equipment_count": len(items), "plate_retained": reply["retained"], "warning": reply["warning"], "billing": _bill(reply),
    }


VALUATION_LABELS = [  # Vehicle Data Global's figure -> what the dealer kit calls it, most useful first
    ("DealerForecourt", "Dealer forecourt (retail)"), ("TradeRetail", "Trade retail"),
    ("PartExchange", "Part exchange"), ("TradeAverage", "Trade average"), ("TradePoor", "Trade poor"),
    ("Auction", "Auction"), ("PrivateClean", "Private sale, clean"), ("PrivateAverage", "Private sale, average"),
    ("OnTheRoad", "New price (on the road)"),
]


def _miles(mileage) -> int:
    try:
        miles = int(str(mileage).replace(",", "").strip())
    except (TypeError, ValueError):
        raise LookupFailed("Enter the car's mileage first: the valuation depends on it.") from None
    if not 0 <= miles <= 500_000:
        raise LookupFailed("That mileage doesn't look right.")
    return miles


def _miles_param(miles: int) -> dict:
    return {os.environ.get("VDG_MILEAGE_PARAM", "").strip() or "Mileage": miles}


def _values(reply: dict) -> tuple[dict, list[dict]]:
    val = facts.doc(reply["results"], "ValuationDetails") or {}
    figs = val.get("ValuationFigures")
    found = ((k, label, facts.number(facts.node(figs, k))) for k, label in VALUATION_LABELS)
    return val, [{"key": k, "label": label, "value": round(v)} for k, label, v in found if v and v > 0]


def vdg_valuation(reg: str, mileage) -> dict:
    """The values for a reg at a mileage. Shown in the dealer kit only, never on the website."""
    vrm, miles = _vdg_reg(reg), _miles(mileage)
    reply = _vdg_call("valuation", vrm, _miles_param(miles))
    val, values = _values(reply)
    if not values:
        why = facts.node(reply["results"], "ValuationDetails", "StatusMessage") if not val else ""
        raise LookupFailed(f"Vehicle Data Global has no valuation for {vrm}{_sentence(why)}.")
    return {"reg": vrm, "mileage": facts.number(val.get("ValuationMileage")) or miles,
            "description": val.get("VehicleDescription") or "", "valued_at": val.get("ValuationTime") or "",
            "values": values, "plate_retained": reply["retained"], "warning": reply["warning"], "billing": _bill(reply)}


def near_miles(a, b) -> bool:
    """Whether a value at one mileage will do for the other. Not knowing one of them is no reason to say no."""
    return a is None or b is None or abs(a - b) <= MILES_NEAR


def saved_valuation(reg: str, mileage="") -> dict | None:
    """The last value we have for a reg at about this mileage, however old, and the one before it. Free.
    `old` says it's out of date; `far` that there's only one for a different mileage."""
    vrm = _vdg_reg(reg)
    typed = str(mileage or "").replace(",", "").strip()
    typed = int(typed) if typed.isdigit() else None
    rows = []
    for row in store.find("valuation", vrm, limit=50):
        reply = _whole(row["reply"])
        if isinstance(reply, dict) and not reply["retained"]:
            val, values = _values(reply)
            if values:
                rows.append((row["at"][:10], row["miles"], val, values, reply))
    if not rows:
        return None
    pick = next((i for i, r in enumerate(rows) if near_miles(typed, r[1])), 0)
    day, miles, val, values, reply = rows[pick]
    before = next((r for r in rows[pick + 1:] if r[0] != day and near_miles(miles, r[1])), None)
    return {"reg": vrm, "mileage": miles, "description": val.get("VehicleDescription") or "", "values": values,
            "warning": reply["warning"], "plate_retained": False, "saved_on": day, "days": store.days_old(day),
            "old": store.days_old(day) > SAVED_DAYS,
            "far": not near_miles(typed, miles),
            "before": before and {"saved_on": before[0], "mileage": before[1],
                                  "values": {v["key"]: v["value"] for v in before[3]}}}


def _saved_mot_miles(check: dict | None, mot: dict | None) -> int | None:
    """The last MOT's mileage from what's saved, as everything() uses when no mileage is typed. None for a
    plate on retention: that car isn't valued."""
    if not mot or any(r and (isinstance(r["reply"], str) or r["reply"]["retained"]) for r in (check, mot)):
        return None
    tests = facts.mot_facts(facts.doc(mot["reply"]["results"], "MotHistoryDetails") or {})["tests"]
    return next((t["miles"] for t in reversed(tests) if t["miles"] is not None), None)


def saved_parts(reg: str, mileage="") -> dict:
    """What each lookup would cost for this reg now, in pence, given what's saved: 0 is free. Without a
    mileage, the value is at the last MOT's (`mot_miles`), if that's saved."""
    try:
        vrm = _vdg_reg(reg)
    except LookupFailed:
        return {}
    have = {k: _have(k, vrm) for k in ("check", "mot", "spec", "history")}
    at_mot = _saved_mot_miles(have["check"], have["mot"])
    try:
        have["valuation"] = _have("valuation", vrm, _miles_param(_miles(str(mileage or "").strip() or at_mot)))
    except LookupFailed:
        have["valuation"] = None

    def part(*needs):
        got = [have[k]["at"][:10] for k, _ in needs if have[k]]
        return {"pence": sum(VDG_PENCE[p] for k, p in needs if not have[k]),
                "saved_on": min(got) if len(got) == len(needs) else None}
    return {"details": part(("check", "details"), ("mot", "mot")), "spec": part(("spec", "spec")),
            "valuation": part(("valuation", "valuation")), "history": part(("history", "history")),
            "mot_miles": at_mot}


def _check_from(vrm: str, results: dict, mot_doc: dict | None, today=None) -> dict:
    """The DVLA record and MOT history in the shape the rest of the dealer kit already uses."""
    v = facts.doc(results, "VehicleDetails") or {}
    ident = v.get("VehicleIdentification") or {}
    model_id = facts.node(facts.doc(results, "ModelDetails"), "ModelIdentification") or {}
    mot = facts.mot_facts(mot_doc or {})
    make = str(ident.get("DvlaMake") or mot["make"] or model_id.get("Make") or "").title()
    model = str(ident.get("DvlaModel") or mot["model"] or model_id.get("Model") or "").title()
    colour = facts.node(v, "VehicleHistory", "ColourDetails", "CurrentColour") or mot["colour"]
    details = facts.details(results) if results else {}  # nothing looked up is nothing to save
    return {
        "reg": vrm, "source": "vdg", "make": make, "model": model,
        "make_model": " ".join(x for x in (make, model) if x), "colour": str(colour).title(),
        "fuel": str(ident.get("DvlaFuelType") or mot["fuel"]).title(), "engine_cc": details.get("engine_cc"),
        "first_reg": facts.day(ident.get("DateFirstRegisteredInUk")) or facts.day(ident.get("DateFirstRegistered"))
        or mot["first_used"],
        "tax_status": "", "tax_due": None, "mot_status": "", "mot_expiry": mot["expiry"],
        "mileage_history": mot["tests"], "mileage_warnings": mileage_warnings(mot["tests"]),
        "last_mot_miles": next((t["miles"] for t in reversed(mot["tests"]) if t["miles"] is not None), None),
        "advisories": mot["advisories"], "details": details, "keepers": facts.keepers_of(results),
        "record_flags": facts.record_flags(results, today),
    }


def _mot_part(vrm: str, parts: dict, errors: list, results: dict | None = None):
    """(MOT document or None, the reply that was paid for or None); says in parts and errors what happened."""
    reply = None
    try:
        if facts.node(results, "MotHistoryDetails", "StatusCode") in facts.DOC_EMPTY:
            raise NoRecord("")
        reply = _vdg_call("mot", vrm)
        mot = facts.doc(reply["results"], "MotHistoryDetails")
        if not mot and facts.node(reply["results"], "MotHistoryDetails", "StatusCode") in facts.DOC_EMPTY:
            raise NoRecord("")
        if not mot:
            errors.append("MOT history wasn't checked: no answer came back.")
        return mot, reply
    except NoRecord:
        parts["mot"] = "none"
        errors.append("No MOT history on record (normal for a car under 3 years old).")
    except LookupFailed as e:
        errors.append(f"MOT history wasn't checked: {e}")
    return None, reply


def vdg_mot_check(reg: str) -> dict:
    """Only the MOT history (about 6p): for a car whose details are already saved, as those don't change."""
    if not vdg_available():
        return vehicle_lookup(reg)
    vrm = _vdg_reg(reg)
    parts, errors = {"details": "not_checked", "mot": "not_checked", "tax": "not_checked"}, []
    mot, reply = _mot_part(vrm, parts, errors)
    if mot:
        parts["mot"] = "ok"
    elif parts["mot"] == "not_checked":
        raise LookupFailed(" ".join(errors))
    retained = bool(reply and reply["retained"])
    return {**_check_from(vrm, {}, None if retained else mot), "parts": parts, "plate_retained": retained,
            "warning": reply["warning"] if reply else "", "errors": errors, "billing": _bill(reply)}


def vehicle_name(reg: str) -> dict:
    """The make and model for as little as possible: the MOT history has them (about 6p). A car with no MOT
    yet needs its details (about 15p)."""
    if not vdg_available():
        return vehicle_lookup(reg)
    vrm = _vdg_reg(reg)
    bills = []
    have = _have("check", vrm)
    for kind in ("check",) if have and isinstance(have["reply"], dict) else ("mot", "check"):
        try:
            reply = _vdg_call(kind, vrm)
        except LookupFailed:
            if kind == "check":
                raise
            continue
        bills.append(reply["billing"])
        results = reply["results"]
        out = _check_from(vrm, results if kind == "check" else {}, facts.doc(results, "MotHistoryDetails"))
        if out["make_model"] or reply["retained"]:
            break
    return {"reg": vrm, "make_model": out["make_model"], "plate_retained": reply["retained"],
            "warning": reply["warning"], "billing": _merge_bills(bills)}


def vdg_vehicle_check(reg: str) -> dict:
    """The DVLA record and model details, then the MOT history (its own package, about 6p), then the tax
    status from the DVLA's free service if its key is set. A part that fails is listed, not guessed."""
    vrm = _vdg_reg(reg)
    reply = _vdg_call("check", vrm)
    results = reply["results"]
    if not (facts.doc(results, "VehicleDetails") or facts.doc(results, "ModelDetails")):
        raise LookupFailed(f"Vehicle Data Global has no details for {vrm}"
                           f"{_sentence(facts.node(results, 'VehicleDetails', 'StatusMessage'))}.")
    parts, errors, mot_reply = {"details": "ok", "mot": "not_checked", "tax": "not_checked"}, [], None
    if reply["retained"]:  # someone else's car: don't pay for its MOT history too
        out = _check_from(vrm, results, None)
        return {**out, "parts": parts, "plate_retained": True, "warning": reply["warning"], "errors": [],
                "billing": _bill(reply)}
    # the history check, or a custom package, may already include it
    mot = facts.doc(results, "MotHistoryDetails")
    if not mot:
        mot, mot_reply = _mot_part(vrm, parts, errors, results)
    if mot:
        parts["mot"] = "ok"
    out = _check_from(vrm, results, mot)
    if dvla_available():
        try:
            dv = dvla_lookup(vrm)
            parts["tax"] = "ok"
            out.update({"tax_status": dv["tax_status"], "tax_due": dv["tax_due"], "mot_status": dv["mot_status"],
                        "mot_expiry": out["mot_expiry"] or dv["mot_expiry"]})
        except LookupFailed as e:
            errors.append(f"Road tax wasn't checked: {e}")
    return {**out, "parts": parts, "plate_retained": False, "warning": reply["warning"], "errors": errors,
            "billing": _bill(reply, mot_reply), "looked_up_on": _bill(reply, mot_reply).get("saved_on")}


def vdg_history(reg: str) -> dict:
    """The full history check: finance, write-off, stolen, mileage."""
    vrm = _vdg_reg(reg)
    reply = _vdg_call("history", vrm)
    results = reply["results"]
    car = _check_from(vrm, results, facts.doc(results, "MotHistoryDetails"))
    retained = reply["retained"]
    parts = facts.history_parts(results, car["mileage_warnings"])
    if retained:  # answers about another car must not read as answers about this one
        parts = {k: {"state": "not_checked", "text": "Not checked: the answer was for another car.", "records": []}
                 for k in parts}
    return {"reg": vrm, "make_model": car["make_model"], "parts": parts, "plate_retained": retained,
            "flags": [] if retained else car["record_flags"], "warning": reply["warning"], "billing": _bill(reply)}


def buying_check(reg: str, mileage) -> dict:
    """Before buying: the car's details, today's value and anything to look into. One failing part doesn't
    lose the other; what wasn't checked is named."""
    vrm = _vdg_reg(reg)
    out = {"reg": vrm, "check": None, "valuation": None, "flags": [], "not_checked": []}
    bills, reasons = [], []
    try:
        check = vdg_vehicle_check(vrm)
        out["check"] = check
        bills.append(check["billing"])
        if not check["plate_retained"]:
            out["flags"] = check["record_flags"] + facts.mot_flags(check, mileage)
        out["not_checked"] += check["errors"]
    except LookupFailed as e:
        out["not_checked"].append(f"Car details: {e}")
        reasons.append(str(e))
    if out["check"] and out["check"]["plate_retained"]:
        out["not_checked"].append("Value: not looked up, as the plate isn't on this car.")
    else:
        try:
            out["valuation"] = vdg_valuation(vrm, mileage)
            bills.append(out["valuation"]["billing"])
        except LookupFailed as e:
            out["not_checked"].append(f"Value: {e}")
            reasons.append(str(e))
    if not bills:
        raise LookupFailed(" ".join(dict.fromkeys(reasons)))  # the same reason twice is said once
    out["not_checked"].append("Finance, write-off and stolen: run the full history check before you pay.")
    out["flags"].sort(key=lambda f: f["level"] != "red")
    out["billing"] = _merge_bills(bills)
    return out


PARTS = ("details", "spec", "valuation")


def everything(reg: str, mileage="", parts=PARTS) -> dict:
    """Type the reg once: the reg check, the model's features and today's value, or only the `parts` asked
    for. The check comes first, so a plate on retention or an unknown reg isn't paid for three times. A part
    that fails is named in `errors` and doesn't lose the rest. Without a mileage, the value is at the last
    MOT's mileage."""
    parts = [p for p in PARTS if p in parts]
    miles = str(mileage or "").strip()
    if not parts:
        raise LookupFailed("Pick what to look up.")
    if parts == ["valuation"]:  # nothing else here can be right, so say what's wrong instead of a half answer
        val = vdg_valuation(reg, miles)
    if "details" in parts:
        out = vdg_vehicle_check(reg)
    else:
        vrm = _vdg_reg(reg)
        out = {**_check_from(vrm, {}, None), "parts": dict.fromkeys(("details", "mot", "tax"), "not_checked"),
               "plate_retained": False, "warning": "", "errors": [], "billing": _bill()}
    out.update({"spec": None, "valuation": None, "valued_at_mot": False, "errors": list(out["errors"]),
                "asked": parts})
    if out["plate_retained"]:
        return out
    if not miles and out["last_mot_miles"] is not None:
        miles, out["valued_at_mot"] = str(out["last_mot_miles"]), True
    with ThreadPoolExecutor(max_workers=2) as pool:
        def start(fn, *args):  # each keeps who is asking, for the cost record
            return pool.submit(contextvars.copy_context().run, fn, *args)
        jobs = []
        if "spec" in parts:
            jobs.append(("spec", "Features", start(vdg_spec, reg)))
        if parts == ["valuation"]:
            out["valuation"] = val
        elif "valuation" in parts and miles:
            jobs.append(("valuation", "Value", start(vdg_valuation, reg, miles)))
        elif "valuation" in parts:
            out["errors"].append("Value: type the mileage, then press the button again.")
        for key, name, job in jobs:
            try:
                out[key] = job.result()
            except LookupFailed as e:
                out["errors"].append(f"{name}: {e}")
    found = [out[k] for k in ("spec", "valuation") if out[k]]
    if "details" not in parts:
        if not found:
            raise LookupFailed(" ".join(out["errors"]))
        out["warning"] = next((f["warning"] for f in found if f["warning"]), "")
        out["plate_retained"] = any(f["plate_retained"] for f in found)
    out["billing"] = _merge_bills([out["billing"], *(f["billing"] for f in found)])
    return out


def vdg_tyres(reg: str) -> dict:
    """Tyre sizes, pressures and wheel torque listed for the model."""
    vrm = _vdg_reg(reg)
    reply = _vdg_call("tyres", vrm)
    fits = facts.tyre_fits(reply["results"])
    if not fits:
        raise LookupFailed(f"Vehicle Data Global has no tyre details for {vrm}.")
    return {"reg": vrm, "fits": fits, "warning": reply["warning"], "billing": _bill(reply)}


def vdg_battery(reg: str) -> dict:
    """The starter batteries listed for the model."""
    vrm = _vdg_reg(reg)
    reply = _vdg_call("battery", vrm)
    batteries = facts.batteries(reply["results"])
    if not batteries:
        raise LookupFailed(f"Vehicle Data Global has no battery details for {vrm}.")
    return {"reg": vrm, "batteries": batteries, "warning": reply["warning"], "billing": _bill(reply)}


def vdg_addresses(postcode: str) -> dict:
    """The addresses at a postcode, each as lines ready for an invoice."""
    pc = re.sub(r"[^A-Z0-9]", "", str(postcode or "").upper())
    if not re.fullmatch(r"[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}", pc):
        raise LookupFailed("Enter a full UK postcode, e.g. UB3 1AA.")
    pc = f"{pc[:-3]} {pc[-3:]}"
    reply = _vdg_call("address", pc, by="Postcode")
    addresses = facts.addresses(reply["results"])
    if not addresses:
        raise LookupFailed(f"No addresses found for {pc}.")
    return {"postcode": pc, "addresses": addresses, "billing": _bill(reply)}
