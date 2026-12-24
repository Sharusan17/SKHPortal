"""Turns Vehicle Data Global replies into plain facts for the dealer kit. Nothing here makes a lookup.

Every path is spelled out rather than searched for: each document in a reply has its own StatusCode, and
an empty list ("no finance found") must never be confused with a missing one ("finance not checked")."""
from __future__ import annotations

import re
from datetime import date, timedelta

DOC_OK = (None, 0, 1, 21, 24, 25)  # a document's own status: usable data, perhaps with a warning
DOC_EMPTY = (2, 14, 26)            # looked, and nothing came back
KM = 0.621371


def node(obj, *path):
    """The value at an exact path, or None."""
    for key in path:
        if not isinstance(obj, dict):
            return None
        obj = obj.get(key)
    return obj


def doc(results, name: str) -> dict | None:
    """A named document from a reply, only if it's there and its own status says it holds data."""
    d = node(results, name)
    return d if isinstance(d, dict) and d.get("StatusCode") in DOC_OK else None


def day(v) -> str | None:
    v = str(v or "")[:10]
    return v if re.fullmatch(r"\d{4}-\d{2}-\d{2}", v) else None


def number(v):
    """A number, or None. 0 is a real answer (an electric car's CO2), so it's kept."""
    if isinstance(v, bool) or v is None:
        return None
    try:
        n = float(str(v).replace(",", ""))
    except ValueError:
        return None
    return int(n) if n == int(n) else round(n, 2)


def _add_months(iso_day: str, months: int) -> str:
    d = date.fromisoformat(iso_day)
    y, m = divmod(d.month - 1 + months, 12)
    first = date(d.year + y, m + 1, 1)
    last = (first.replace(day=28) + timedelta(days=4)).replace(day=1) - timedelta(days=1)
    return first.replace(day=min(d.day, last.day)).isoformat()


# ---------------------------------------------------------------- MOT

def miles_of(reading, unit) -> int | None:
    try:
        n = int(str(reading if reading is not None else "").replace(",", "").strip())
    except ValueError:
        return None
    return round(n * KM) if str(unit or "mi").strip().lower().startswith("k") else n


def mot_facts(mot: dict) -> dict:
    raw = [t for t in mot.get("MotTestDetailsList") or [] if isinstance(t, dict)]
    # a retest can carry the same time as the fail it follows: the pass comes after it
    raw.sort(key=lambda t: (str(t.get("TestDate") or ""), bool(t.get("TestPassed"))))
    tests = [{"date": day(t.get("TestDate")) or "", "result": "PASSED" if t.get("TestPassed") else "FAILED",
              "miles": miles_of(t.get("OdometerReading"), t.get("OdometerUnit")),
              "expiry": day(t.get("ExpiryDate"))} for t in raw]
    notes = [a for a in (raw[-1].get("AnnotationList") or [] if raw else []) if isinstance(a, dict)]
    return {"tests": tests,
            "expiry": day(mot.get("MotDueDate")) or next((t["expiry"] for t in reversed(tests) if t["expiry"]), None),
            "advisories": [a.get("Text") or "" for a in notes
                           if str(a.get("Type") or "").upper() in ("ADVISORY", "MINOR") and a.get("Text")],
            "make": mot.get("Make") or "", "model": mot.get("Model") or "", "colour": mot.get("Colour") or "",
            "fuel": mot.get("FuelType") or "", "first_used": day(mot.get("FirstUsedDate"))}


# ---------------------------------------------------------------- the car itself

def ulez(fuel: str, euro: str) -> str:
    """'yes', 'no' or 'unknown' against the ULEZ car standards: petrol Euro 4, diesel Euro 6, electric free.
    A hybrid whose engine isn't named only gets an answer when it would pass either way."""
    f = (fuel or "").upper()
    if re.fullmatch(r"\s*(BATTERY |PURE )?ELECTRIC(ITY)?\s*", f):
        return "yes"
    m = re.search(r"\d", str(euro or ""))
    level = int(m.group()) if m else None
    if level is None:
        return "unknown"
    if "DIESEL" in f:
        return "yes" if level >= 6 else "no"
    if "PETROL" in f:
        return "yes" if level >= 4 else "no"
    return "yes" if level >= 6 else "no" if level < 4 else "unknown"


def details(results: dict) -> dict:
    """What the dealer can save on the car: only the keys that came back."""
    v, m = doc(results, "VehicleDetails") or {}, doc(results, "ModelDetails") or {}
    train, perf = node(m, "Powertrain") or {}, node(m, "Performance") or {}
    ident, tech = node(v, "VehicleIdentification") or {}, node(v, "DvlaTechnicalDetails") or {}
    fuel = str(ident.get("DvlaFuelType") or train.get("FuelType") or "")
    euro = node(m, "Emissions", "EuroStatus")
    kw = number(node(perf, "Power", "Kw")) or number(tech.get("MaxNetPowerKw"))
    bhp = number(node(perf, "Power", "Bhp")) or (round(kw * 1.34102) if kw else None)
    mpg = number(node(perf, "FuelEconomy", "CombinedMpg")) \
        or number(node(perf, "FuelEconomy", "Wltp", "CombinedMpg", "Average"))
    co2 = number(node(v, "VehicleStatus", "VehicleExciseDutyDetails", "DvlaCo2"))
    if co2 is None:
        co2 = number(node(m, "Emissions", "ManufacturerCo2"))
    rate = node(v, "VehicleStatus", "VehicleExciseDutyDetails", "VedRate") or {}
    batteries = node(train, "EvDetails", "TechnicalDetails", "BatteryDetailsList") or []
    battery = batteries[0] if isinstance(batteries, list) and batteries and isinstance(batteries[0], dict) else {}
    ev = node(train, "EvDetails", "Performance", "RangeFigures") or {}
    first = day(ident.get("DateFirstRegisteredInUk")) or day(ident.get("DateFirstRegistered"))
    months = number(node(m, "AdditionalInformation", "VehicleWarrantyInformation", "ManufacturerWarrantyMonths"))
    cc = number(tech.get("EngineCapacityCc")) or number(node(train, "IceDetails", "EngineCapacityCc"))
    dims, stats = node(m, "Dimensions") or {}, node(perf, "Statistics") or {}
    ports = [(number(p.get("MaxChargePowerKw")) or 0, p)
             for p in node(train, "EvDetails", "TechnicalDetails", "ChargePortDetailsList") or [] if isinstance(p, dict)]
    fastest, port = max(ports, key=lambda x: x[0], default=(0, {}))
    times = [t for t in node(port, "ChargeTimes", "AverageChargeTimes10To80Percent") or [] if isinstance(t, dict)]
    quickest = min((number(t.get("TimeInMinutes")) for t in times if number(t.get("TimeInMinutes"))), default=None)
    out = {
        "variant": node(m, "ModelIdentification", "ModelVariant"),
        "gearbox": node(train, "Transmission", "TransmissionType"),
        "gears": number(node(train, "Transmission", "NumberOfGears")) or None,
        "drive": node(train, "Transmission", "DriveType"),
        "body": node(m, "BodyDetails", "BodyStyle") or ident.get("DvlaBodyType"),
        "doors": number(node(m, "BodyDetails", "NumberOfDoors")) or None,
        "seats": number(tech.get("NumberOfSeats")) or number(node(m, "BodyDetails", "NumberOfSeats")) or None,
        "engine_cc": cc or None, "power_bhp": bhp or None, "mpg": mpg or None, "co2": co2,
        "euro": str(euro) if euro not in (None, "") else None, "ulez": ulez(fuel, euro),
        "road_tax": number(node(rate, "Standard", "TwelveMonths")),
        "road_tax_premium": number(node(rate, "PremiumVehicle", "TwelveMonths")),
        "warranty_months": months or None,
        "warranty_miles": number(node(m, "AdditionalInformation", "VehicleWarrantyInformation",
                                      "ManufacturerWarrantyMiles")) or None,
        "warranty_until": _add_months(first, int(months)) if first and months else None,
        "ev_range": number(ev.get("RealRangeMiles")) or number(ev.get("ZeroEmissionMiles")) or None,
        "battery_kwh": number(battery.get("UsableCapacityKwh")) or number(battery.get("TotalCapacityKwh")) or None,
        "ncap": number(node(m, "Safety", "EuroNcap", "NcapStarRating")) or None,
        "keepers": keepers_of(results),
        "zero_sixty": number(stats.get("ZeroToSixtyMph")) or None, "top_speed": number(stats.get("MaxSpeedMph")) or None,
        "torque_nm": number(node(perf, "Torque", "Nm")) or None,
        "length_mm": number(dims.get("LengthMm")) or None, "width_mm": number(dims.get("WidthMm")) or None,
        "height_mm": number(dims.get("HeightMm")) or None,
        "weight_kg": number(node(m, "Weights", "KerbWeightKg")) or None,
        "tow_kg": number(tech.get("MaxPermissibleBrakedTrailerMassKg")) or None,
        "charge_kw": fastest or None, "charge_minutes": quickest,
    }
    return {k: v for k, v in out.items() if v not in (None, "")}


DETAIL_KEYS = ("variant", "gearbox", "gears", "drive", "body", "doors", "seats", "engine_cc", "power_bhp", "mpg",
               "co2", "euro", "ulez", "road_tax", "road_tax_premium", "warranty_months", "warranty_miles",
               "warranty_until", "ev_range", "battery_kwh", "ncap", "keepers", "zero_sixty", "top_speed", "torque_nm",
               "length_mm", "width_mm", "height_mm", "weight_kg", "tow_kg", "charge_kw", "charge_minutes")


def clean_details(raw) -> dict:
    """What the browser sends back to save: known keys, short plain values."""
    if not isinstance(raw, dict):
        raise ValueError("Nothing to save.")
    out = {}
    for k in DETAIL_KEYS:
        v = raw.get(k)
        if isinstance(v, bool) or v in (None, ""):
            continue
        if isinstance(v, (int, float)):
            out[k] = v
        elif isinstance(v, str):
            out[k] = v.strip()[:80]
    if not out:
        raise ValueError("Nothing to save.")
    return out


# ---------------------------------------------------------------- things to look into before buying

def _flag(level: str, text: str) -> dict:
    return {"level": level, "text": text}


def uk(iso_day) -> str:
    d = day(iso_day)
    return f"{d[8:]}/{d[5:7]}/{d[:4]}" if d else ""


def record_flags(results: dict, today: date | None = None) -> list[dict]:
    """Red and amber points from the DVLA record: scrapped, exported, imported, colour, plate, keepers."""
    today = today or date.today()
    v = doc(results, "VehicleDetails")
    if not v:
        return []
    st, hist = node(v, "VehicleStatus") or {}, node(v, "VehicleHistory") or {}
    out = []
    if st.get("IsScrapped") and not st.get("IsUnscrapped"):
        out.append(_flag("red", f"Recorded as scrapped {uk(st.get('DateScrapped'))}".strip() + "."))
    elif st.get("IsUnscrapped"):
        out.append(_flag("red", "Was recorded as scrapped, then put back on the road."))
    if st.get("CertificateOfDestructionIssued"):
        out.append(_flag("red", "A certificate of destruction was issued."))
    if st.get("IsExported"):
        out.append(_flag("red", f"Recorded as exported {uk(st.get('DateExported'))}".strip() + "."))
    if st.get("IsImported") or st.get("IsImportedFromOutsideEu") or st.get("IsImportedFromNi"):
        where = " from outside the EU" if st.get("IsImportedFromOutsideEu") else \
            " from Northern Ireland" if st.get("IsImportedFromNi") else ""
        out.append(_flag("amber", f"Imported{where} {uk(st.get('DateImported'))}".strip()
                         + ". Check the spec, the speedometer and the insurance price."))
    if node(v, "VehicleIdentification", "VehicleUsedBeforeFirstRegistration"):
        out.append(_flag("amber", "Used before it was first registered."))
    col = hist.get("ColourDetails") or {}
    n = number(col.get("NumberOfColourChanges")) or 0
    if n:
        was = str(col.get("OriginalColour") or col.get("PreviousColour") or "").lower()
        out.append(_flag("amber", f"Colour changed {n} time{'s' if n != 1 else ''}"
                         + (f", first {was}" if was else "") + ". Look for repairs or a wrap."))
    plates = [p for p in hist.get("PlateChangeList") or [] if isinstance(p, dict)]
    if plates:
        old = ", ".join(dict.fromkeys(str(p["PreviousVrm"]) for p in plates if p.get("PreviousVrm")))
        out.append(_flag("amber", f"Number plate changed {len(plates)} time{'s' if len(plates) != 1 else ''}"
                         + (f" (was {old})" if old else "") + ". Check the history under the old plate too."))
    elif st.get("DvlaCherishedTransferMarker"):
        out.append(_flag("amber", "Has had a private plate. Check the history under the old plate too."))
    keepers = [k for k in hist.get("KeeperChangeList") or [] if isinstance(k, dict)]
    count = max((number(k.get("NumberOfPreviousKeepers")) or 0 for k in keepers), default=0)
    if count >= 5:
        out.append(_flag("amber", f"{count} previous keepers."))
    starts = sorted(d for d in (day(k.get("KeeperStartDate")) for k in keepers) if d)
    year_ago = (today - timedelta(days=365)).isoformat()
    recent = [d for d in starts if d >= year_ago]
    if len(recent) >= 2:
        out.append(_flag("amber", f"Changed keeper {len(recent)} times in the last year."))
    elif starts and starts[-1] >= (today - timedelta(days=90)).isoformat():
        out.append(_flag("amber", f"The current keeper has only had it since {uk(starts[-1])}."))
    return out


def keepers_of(results: dict) -> int | None:
    v = doc(results, "VehicleDetails")
    lst = node(v, "VehicleHistory", "KeeperChangeList")
    if not isinstance(lst, list) or not lst:
        return None
    return max(number(k.get("NumberOfPreviousKeepers")) or 0 for k in lst if isinstance(k, dict))


def mot_flags(check: dict, mileage=None, today: date | None = None) -> list[dict]:
    """Red and amber points from the MOT history, and from the mileage the seller gives."""
    today = today or date.today()
    out = [_flag("red", w) for w in check.get("mileage_warnings") or []]
    last = next((t for t in reversed(check.get("mileage_history") or []) if t.get("miles") is not None), None)
    typed = number(mileage)
    if typed is not None and last and typed < last["miles"]:
        out.append(_flag("red", f"The mileage given ({typed:,}) is lower than at the last MOT "
                         f"({last['miles']:,} on {uk(last['date'])})."))
    tests = check.get("mileage_history") or []
    if tests and tests[-1]["result"] != "PASSED":
        out.append(_flag("red", f"Failed its last MOT on {uk(tests[-1]['date'])} with no pass since."))
    elif check.get("mot_expiry") and check["mot_expiry"] < today.isoformat():
        out.append(_flag("amber", f"MOT ran out on {uk(check['mot_expiry'])}."))
    return out


# ---------------------------------------------------------------- full history check

def _part(state: str, text: str, records: list | None = None) -> dict:
    return {"state": state, "text": text, "records": records or []}


def _missing(results: dict, name: str) -> dict:
    """Never 'clear' without an answer: 'none' when they looked and had no record, else 'not_checked'."""
    d = node(results, name)
    if isinstance(d, dict) and d.get("StatusCode") in DOC_EMPTY:
        return _part("none", "No record came back. That isn't the same as clear: check another way.")
    why = d.get("StatusMessage") if isinstance(d, dict) else None
    return _part("not_checked", "Not checked" + (f" ({why})." if why else ": no answer came back."))


def _records(results: dict, name: str, key: str) -> list | None:
    """The records to report: any that came back, whatever the status; an empty list only counts as an
    answer when the document's own status is plain success."""
    rows = node(results, name, key)
    if isinstance(rows, list) and (rows or node(results, name, "StatusCode") == 0):
        return rows
    return None


def history_parts(results: dict, mot_warnings: list[str] | None = None) -> dict:
    """Finance, write-off, stolen and mileage. Each is clear, found, none (no record) or not_checked.
    Bad news shows however it arrives; "clear" needs a plain success for that very part."""
    out = {}
    rows = _records(results, "FinanceDetails", "FinanceRecordList")
    if rows is not None:
        recs = [{"title": r.get("FinanceCompany") or "Finance company not named",
                 "lines": [x for x in (r.get("AgreementType"),
                                       f"Started {uk(r.get('AgreementDate'))}" if day(r.get("AgreementDate")) else None,
                                       f"{r['AgreementTerm']} months" if r.get("AgreementTerm") else None,
                                       f"Agreement {r['AgreementNumber']}" if r.get("AgreementNumber") else None,
                                       f"Call {r['ContactNumber']}" if r.get("ContactNumber") else None) if x]}
                for r in rows if isinstance(r, dict)]
        out["finance"] = _part("found", "Outstanding finance is recorded. Get a settlement letter before you pay.", recs) \
            if rows else _part("clear", "No outstanding finance recorded.")
    else:
        out["finance"] = _missing(results, "FinanceDetails")

    rows = _records(results, "MiaftrDetails", "WriteOffRecordList")
    if rows is not None:
        recs = [{"title": f"Category {r['Category']}" if r.get("Category") else "Category not given",
                 "lines": [x for x in (r.get("LossType"),
                                       f"Loss {uk(r.get('LossDate'))}" if day(r.get("LossDate")) else None,
                                       r.get("InsurerName"), r.get("Status"),
                                       f"Removed from the register {uk(r.get('DateRemoved'))}"
                                       if day(r.get("DateRemoved")) else None) if x]}
                for r in rows if isinstance(r, dict)]
        out["writeoff"] = _part("found", "Recorded as an insurance write-off. You must tell a buyer.", recs) \
            if rows else _part("clear", "No insurance write-off recorded.")
    else:
        out["writeoff"] = _missing(results, "MiaftrDetails")

    pnc = node(results, "PncDetails") or {}
    if pnc.get("IsStolen") is True:
        out["stolen"] = _part("found", "Recorded as stolen. Don't buy it.", [{
            "title": pnc.get("CurrentStatusOnRecord") or "Stolen",
            "lines": [x for x in (f"Reported {uk(pnc.get('DateReportedStolen'))}"
                                  if day(pnc.get("DateReportedStolen")) else None, pnc.get("PoliceForceName")) if x]}])
    elif pnc.get("IsStolen") is False and pnc.get("StatusCode") == 0:
        out["stolen"] = _part("clear", "Not recorded as stolen.")
    else:
        out["stolen"] = _missing(results, "PncDetails")

    mil = node(results, "MileageCheckDetails") or {}
    rows = [r for r in mil.get("MileageResultList") or [] if isinstance(r, dict)]
    rows.sort(key=lambda r: str(r.get("DateRecorded") or ""))
    odd = [{"title": f"{number(r.get('Mileage')) or 0:,} miles",
            "lines": [x for x in (uk(r.get("DateRecorded")), r.get("DataSource")) if x]}
           for r in rows if r.get("InSequence") is False]
    # the MOT history in the same reply can show a drop their own check doesn't call out
    odd += [{"title": w, "lines": []} for w in mot_warnings or []]
    if mil.get("MileageAnomalyDetected") is True or odd:
        out["mileage"] = _part("found", "A mileage reading doesn't fit the others.", odd)
    elif mil.get("MileageAnomalyDetected") is False and mil.get("StatusCode") == 0:
        out["mileage"] = _part("clear", f"No odd readings in {len(rows)} record{'s' if len(rows) != 1 else ''}.") \
            if rows else _part("none", "No mileage records came back, so there was nothing to compare.")
    else:
        out["mileage"] = _missing(results, "MileageCheckDetails")
    return out


# ---------------------------------------------------------------- workshop and address helpers

def _pressure(tyre, key: str) -> dict | None:
    p = node(tyre, "Pressure", key) or {}
    psi, bar = number(p.get("Psi")), number(p.get("Bar"))
    return {"psi": psi, "bar": bar} if psi or bar else None


def _axle(end) -> dict | None:
    tyre = node(end, "Tyre") or {}
    if not tyre.get("SizeDescription"):
        return None
    rating = f"{tyre.get('LoadIndex') or ''}{tyre.get('SpeedIndex') or ''}"
    return {"size": tyre["SizeDescription"], "rating": rating, "run_flat": tyre.get("IsRunFlat") is True,
            "rim": node(end, "Rim", "SizeDescription") or "", "pressure": _pressure(tyre, "TyrePressure"),
            "laden": _pressure(tyre, "TyrePressureLaden")}


def tyre_fits(results: dict) -> list[dict]:
    """Each wheel and tyre size listed for the model, the standard one first."""
    out = []
    for t in (doc(results, "TyreDetails") or {}).get("TyreDetailsList") or []:
        front, rear = _axle(node(t, "Front")), _axle(node(t, "Rear"))
        if not (front or rear):
            continue
        fit = {"standard": t.get("IsStandardFitmentForVehicle") is True, "front": front, "rear": rear,
               "torque_nm": number(node(t, "Fixing", "TorqueNm")) or None,
               "head_mm": number(node(t, "Fixing", "HeadSizeMm")) or None,
               "thread": node(t, "Fixing", "ThreadType") or "", "pcd": node(t, "Hub", "Pcd") or ""}
        if fit not in out:
            out.append(fit)
    return sorted(out, key=lambda f: not f["standard"])


def batteries(results: dict) -> list[dict]:
    out = []
    for b in (doc(results, "BatteryDetails") or {}).get("StarterBatteryList") or []:
        if isinstance(b, dict) and b.get("BatteryCode"):
            ss = b.get("StartStopCompatible")
            years = "-".join(str(y) for y in (b.get("StartYear"), b.get("EndYear")) if y)
            row = {"code": str(b["BatteryCode"]), "start_stop": ss if isinstance(ss, bool) else None,
                   "fits": " ".join(str(x) for x in (b.get("Make"), b.get("Model"), years) if x)}
            if row not in out:
                out.append(row)
    return out


def addresses(results: dict) -> list[dict]:
    """[{label, lines}]: the lines go on an invoice, so blanks and repeats are dropped."""
    d = doc(results, "AddressDetails") or {}
    out = []
    for a in d.get("AddressList") or []:
        f = node(a, "FormattedAddressLines") or {}
        first = " ".join(x for x in (str(f.get("Premises") or "").strip(), str(f.get("Street") or "").strip()) if x)
        lines = [str(x).strip() for x in (f.get("Organisation"), first, f.get("Locality"), f.get("PostTown"),
                                          f.get("County"), f.get("Postcode") or d.get("Postcode")) if str(x or "").strip()]
        lines = list(dict.fromkeys(lines))
        if len(lines) > 1:
            out.append({"label": node(a, "SummaryAddress") or ", ".join(lines), "lines": lines})
    return out
