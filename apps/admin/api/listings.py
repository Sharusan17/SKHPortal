"""Website listings: a stock car's advert on the business's car website.

Each car can have one listing (title, specs, price, description) kept in car_listings. Publishing
copies it into the website's own tables (the API's Prisma "Vehicle" and "VehicleImage", in the
shared database's public schema), so the website needs no change. The car's photos go with it,
main photo first, as links to /admin/api/public/photos/... which the website forwards here.

`sweep` keeps the website in step with the stock book: a sold car shows as sold, a sale undone
puts it back on sale, and a car deleted from the stock book comes off the website. The server
runs it after any change to cars or invoices.

Routes sit under /api/dealer (open to users), plus
the open photo route under /api/public, which only serves photos of cars that are live.
"""
from __future__ import annotations

import json
import re
import uuid
from datetime import date, datetime

from fastapi import Depends, HTTPException
from fastapi.responses import FileResponse

import car_photos
import packs
import core
import site_info as site

BODY_TYPES = ["SUV", "Hatchback", "Saloon", "Estate", "Coupe", "Convertible", "MPV"]
FUELS = ["Petrol", "Diesel", "Hybrid", "Electric"]
GEARBOXES = ["Manual", "Automatic"]
TEXT_FIELDS = ("title", "brand", "body", "fuel", "gearbox", "description", "colour")
INT_FIELDS = ("year", "mileage", "price", "monthly", "engine_cc", "seats")
# Optional specification: what an error calls it, and the most it can sensibly be.
SPEC_LIMITS = {"engine_cc": ("engine size", 10000), "seats": ("number of seats", 20), "mpg": ("MPG", 1000)}
MAX_DESCRIPTION = 4000

# "Features & comfort" on the car page: key -> label, in groups for the tick-list. The website has
# the same keys (apps/web/shared/lib/features.tsx) with an icon for each; unknown keys are ignored there.
FEATURE_GROUPS = [
    ("Comfort", [("heated_seats", "Heated seats"), ("ventilated_seats", "Cooled seats"),
                 ("heated_wheel", "Heated steering wheel"), ("leather", "Leather seats"),
                 ("electric_seats", "Electric seats"), ("climate", "Climate control"),
                 ("keyless", "Keyless entry and start"), ("cruise", "Cruise control"),
                 ("adaptive_cruise", "Adaptive cruise control"),
                 ("memory_seats", "Memory seats"), ("sports_seats", "Sports seats"), ("heated_screen", "Heated windscreen"),
                 ("ambient_lights", "Ambient lighting"), ("paddle_shift", "Paddle shift")]),
    ("Tech", [("sat_nav", "Sat nav"), ("carplay", "Apple CarPlay"), ("android_auto", "Android Auto"),
              ("bluetooth", "Bluetooth"), ("premium_audio", "Premium sound system"),
              ("wireless_charging", "Wireless phone charging"), ("head_up", "Head-up display"),
              ("digital_dash", "Digital dashboard"), ("dab", "Digital radio")]),
    ("Safety and parking", [("rear_camera", "Reversing camera"), ("camera_360", "360° camera"),
                            ("parking_sensors", "Parking sensors"), ("park_assist", "Self parking"),
                            ("lane_assist", "Lane assist"), ("blind_spot", "Blind spot monitor"),
                            ("isofix", "ISOFIX child seat points")]),
    ("Exterior", [("panoramic_roof", "Panoramic roof"), ("sunroof", "Sunroof"), ("led_lights", "LED headlights"),
                  ("alloys", "Alloy wheels"), ("power_tailgate", "Electric tailgate"), ("tow_bar", "Tow bar"),
                  ("privacy_glass", "Privacy glass"), ("sports_exhaust", "Sports exhaust")]),
]
FEATURES = {k: label for _, items in FEATURE_GROUPS for k, label in items}


def _features(raw) -> list[str]:
    """Stored JSON list -> known keys, in catalogue order."""
    try:
        keys = set(json.loads(raw)) if raw else set()
    except (TypeError, ValueError):
        keys = set()
    return [k for k in FEATURES if k in keys]


MAX_TOP, MAX_AUDIO, WHEELS = 10, 40, (12, 26)


def _clean_info(raw) -> dict:
    """What goes with the ticked features: {"top": keys to show first, in order, "audio": the sound system's
    brand, "wheels": the wheel size in inches}."""
    if not isinstance(raw, dict) or not isinstance(raw.get("top") or [], list):
        raise ValueError("The feature details aren't in the right form.")
    top = list(dict.fromkeys(k for k in raw.get("top") or [] if isinstance(k, str) and k in FEATURES))
    if len(top) > MAX_TOP:
        raise ValueError(f"Pick up to {MAX_TOP} features to show first.")
    audio = " ".join(str(raw.get("audio") or "").split())
    if len(audio) > MAX_AUDIO:
        raise ValueError("The sound system's name is too long.")
    size = re.sub(r"\s*(\"|”|''|-?\s*in(ch(es)?)?)?\s*$", "", str(raw.get("wheels") or "").strip(), flags=re.I)
    if size and not (re.fullmatch(r"\d{2}", size) and WHEELS[0] <= int(size) <= WHEELS[1]):
        raise ValueError(f"The wheel size should be a number from {WHEELS[0]} to {WHEELS[1]}, like 19.")
    return {"top": top, "audio": audio, "wheels": int(size) if size else None}


def _info(raw, features: list[str]) -> dict:
    """The saved feature details. A feature that has since been unticked isn't shown first."""
    try:
        info = _clean_info(json.loads(raw) if raw else {})
    except (TypeError, ValueError):
        info = _clean_info({})
    return {**info, "top": [k for k in info["top"] if k in features]}


# What the website shows from the reg check saved on the car (vehicle_facts.DETAIL_KEYS). Left in the dealer
# kit: previous keepers, and road tax, ULEZ and the maker's warranty, which are only guides.
WEB_SPECS = ("variant", "gears", "drive", "doors", "power_bhp", "torque_nm", "zero_sixty", "top_speed", "co2", "euro",
             "ev_range", "battery_kwh", "charge_kw", "charge_minutes", "length_mm", "width_mm", "height_mm",
             "weight_kg", "tow_kg", "ncap")


def web_info(car, r) -> dict:
    """The website's featureInfo: the feature details, and the specs from the car's saved reg check."""
    info = _info(_val(r, "feature_info"), _features(_val(r, "features")))
    try:
        d = json.loads(_val(car, "vehicle_details") or "{}")
    except ValueError:
        d = {}
    specs = {k: d[k] for k in WEB_SPECS if d.get(k) not in (None, "")}
    electric = _val(r, "fuel") == "Electric"
    if not electric and not specs.get("co2"):
        specs.pop("co2", None)  # 0 is only real on an electric car
    # Blank on the advert: the reg check's own figure. An engine size of 0 was cleared by the dealer.
    for k in ("engine_cc", "mpg", "seats"):
        if d.get(k) and _val(r, k) is None and not (electric and k != "seats"):
            specs[k] = d[k]
    return {**info, **({"specs": specs} if specs else {})}


def _plate(reg) -> str:
    """A stock book reg as it goes on a plate: capitals, one space before the last three (AB12 CDE)."""
    s = re.sub(r"[^A-Z0-9]", "", str(reg or "").upper())
    return f"{s[:-3]} {s[-3:]}" if re.fullmatch(r"[A-Z]{2}\d{2}[A-Z]{3}", s) else s

# The car_listings table is made with the rest of the schema in core.py (the stock board reads it).


def website_schema(conn) -> str:
    """The section holding this business's website tables."""
    return conn.biz.site_schema


def _t(conn, name: str) -> str:
    return f'"{website_schema(conn)}"."{name}"'


def website_ready(conn) -> bool:
    """Whether this business's website tables are in the database (they aren't in tests or a bare setup)."""
    r = conn.execute("SELECT to_regclass(?) AS t", (f'"{website_schema(conn)}"."Vehicle"',)).fetchone()
    return bool(r and r["t"])


def _table_exists(conn, table: str) -> bool:
    r = conn.execute("SELECT to_regclass(?) AS t", (f'"{website_schema(conn)}"."{table}"',)).fetchone()
    return bool(r and r["t"])


def _has_column(conn, table: str, column: str) -> bool:
    """Columns added by a newer website migration (wasPrice, views) may not exist yet."""
    r = conn.execute("SELECT 1 FROM information_schema.columns WHERE table_schema = ? AND table_name = ? "
                     "AND column_name = ?", (website_schema(conn), table, column)).fetchone()
    return bool(r)


def photo_url(conn, photo_id: int, size: str = "full") -> str:
    """The photo's public address. No one is signed in on the website, so the address itself names the
    business (SKH's keep the form they always had)."""
    who = "" if conn.biz.key == "skh" else f"{conn.biz.key}/"
    return f"/admin/api/public/{who}photos/{photo_id}/{size}"


def page_url(conn, slug: str | None) -> str | None:
    return site.website_path(conn.biz, f"/stock/{slug}") if slug else None


def _slug(title: str, year, car_id: int) -> str:
    words = re.sub(r"[^a-z0-9]+", "-", f"{year or ''} {title}".lower()).strip("-")
    return f"{words[:70].rstrip('-') or 'car'}-{car_id}"


def _car(conn, car_id: int):
    car = conn.execute("SELECT * FROM cars WHERE id = ?", (car_id,)).fetchone()
    if not car:
        raise LookupError("Car not found.")
    return car


def _val(r, key):
    """A column that older databases may not have yet (added by core's migrations)."""
    try:
        return r[key]
    except (KeyError, IndexError):
        return None


def _row(conn, car_id: int):
    return conn.execute("SELECT * FROM car_listings WHERE car_id = ?", (car_id,)).fetchone()


# Makes of more than one word. Keep in step with TWO_WORD_MAKES in web/src/components/MakeModel.jsx.
TWO_WORD_MAKES = re.compile(r"(land rover|range rover|aston martin|alfa romeo|rolls royce|mercedes benz|great wall|"
                            r"general motors)(?=\s|$)", re.I)


def make_of(name: str) -> str:
    """The make at the start of a car's name: "Land Rover Defender" gives "Land Rover"."""
    found = TWO_WORD_MAKES.match(name)
    return found.group(0) if found else name.split(" ")[0]


def defaults(car) -> dict:
    """A first draft of the listing from what the stock book already knows."""
    mm = (car["make_model"] or "").strip()
    year = None
    if car["first_reg"]:
        m = re.match(r"(\d{4})", str(car["first_reg"]))
        year = int(m.group(1)) if m else None
    miles = re.sub(r"[^\d]", "", str(car["mileage"] or ""))
    sold_for = None
    if car["sale_price"] not in (None, ""):
        try:
            sold_for = int(round(float(str(car["sale_price"]))))
        except ValueError:
            pass
    cc = re.sub(r"[^\d]", "", str(_val(car, "engine_cc") or ""))
    return {"title": mm, "brand": make_of(mm), "body": "", "fuel": "", "gearbox": "",
            "year": year, "mileage": int(miles) if miles else None, "price": sold_for, "monthly": None,
            "description": "", "featured": False, "features": [], "feature_info": _info(None, []), "packs": None,
            "show_reg": False,
            "colour": str(car["colour"] or "").strip().capitalize(), "engine_cc": int(cc) or None if cc else None,
            "mpg": None, "seats": None}


# Words in a DVLA or Vehicle Data Global record -> our choices. The first rule that fits wins.
_BODY_WORDS = [(r"convertible|cabrio|roadster|spider|spyder", "Convertible"),
               (r"suv|4x4|crossover|sports? utility", "SUV"), (r"hatch", "Hatchback"),
               (r"estate|tourer|touring|avant", "Estate"), (r"saloon|sedan", "Saloon"), (r"coup[eé]", "Coupe"),
               (r"mpv|people carrier|multi.?purpose", "MPV")]
_GEARBOX_WORDS = [(r"auto|cvt|dct|dsg|dual.?clutch|single.?speed|direct drive", "Automatic"), (r"manual", "Manual")]
_FUEL_WORDS = [(r"hybrid|electric.*(petrol|diesel)|(petrol|diesel).*electric", "Hybrid"), (r"electric", "Electric"),
               (r"diesel|heavy oil", "Diesel"), (r"petrol", "Petrol")]


def _choice(text, rules) -> str | None:
    return next((opt for rx, opt in rules if re.search(rx, str(text or ""), re.I)), None)


def suggestions(details: dict | None, fuel=None, engine_cc=None) -> dict:
    """What the reg check can fill in on the advert, in our own words. Only offered: the dealer checks it,
    fills it in with a click and saves. Anything we can't match to a choice is left for the dealer."""
    d = details or {}
    out = {"fuel": _choice(fuel, _FUEL_WORDS), "gearbox": _choice(d.get("gearbox"), _GEARBOX_WORDS),
           "body": _choice(d.get("body"), _BODY_WORDS), "trim": packs.trim_of(d.get("variant"))}
    for k, v in (("engine_cc", d.get("engine_cc") or engine_cc), ("mpg", d.get("mpg")), ("seats", d.get("seats"))):
        try:
            n = float(v)
        except (TypeError, ValueError):
            continue
        if 0 < n <= SPEC_LIMITS[k][1]:
            out[k] = round(n, 1) if k == "mpg" else int(n)
    if out["fuel"] == "Electric":
        out.pop("engine_cc", None)
        out.pop("mpg", None)
    return {k: v for k, v in out.items() if v}


def get(conn, car_id: int) -> dict:
    car = _car(conn, car_id)
    r = _row(conn, car_id)
    base = defaults(car)
    if r:
        base.update({k: _val(r, k) if _val(r, k) is not None else base.get(k) for k in TEXT_FIELDS + INT_FIELDS})
        base["engine_cc"] = base["engine_cc"] or None  # 0 = cleared by the dealer (see save)
        base["mpg"] = _val(r, "mpg")
        base["featured"] = bool(r["featured"])
        base["features"] = _features(_val(r, "features"))
        base["feature_info"] = _info(_val(r, "feature_info"), base["features"])
        base["packs"] = packs.stored(_val(r, "packs"))
        base["show_reg"] = bool(_val(r, "show_reg"))
        base["show_sold"] = bool(_val(r, "show_sold"))
    live = bool(r and r["published"])
    return {
        "car_id": car_id, **base, "saved": bool(r), "published": live,
        "published_at": r["published_at"] if r else None, "slug": r["slug"] if r else None,
        "url": page_url(conn, r["slug"]) if live else None, "sold": bool(car["sale_date"]),
        "photos": len(car_photos.list_photos(conn, car_id)),
        "website_ready": website_ready(conn),
        "reg": _plate(car["reg"]),
        "suggest": suggestions(json.loads(_val(car, "vehicle_details") or "{}"), _val(car, "fuel_type"),
                               _val(car, "engine_cc")),
        "options": options(),
    }


def options() -> dict:
    """The choices the Website tab offers."""
    return {"body": BODY_TYPES, "fuel": FUELS, "gearbox": GEARBOXES,
            "features": [{"group": g, "items": [{"key": k, "label": lab} for k, lab in items]} for g, items in FEATURE_GROUPS]}


def _clean(data: dict) -> dict:
    out = {}
    for k in TEXT_FIELDS:
        if k in data:
            v = str(data.get(k) or "").strip()
            if k == "description" and len(v) > MAX_DESCRIPTION:
                raise ValueError(f"Keep the description under {MAX_DESCRIPTION} characters.")
            if k != "description" and len(v) > 120:
                raise ValueError(f"The {k} is too long.")
            for opt_key, opts in (("body", BODY_TYPES), ("fuel", FUELS), ("gearbox", GEARBOXES)):
                if k == opt_key and v and v not in opts:
                    raise ValueError(f"Pick a {k} from the list.")
            out[k] = v or None
    for k in INT_FIELDS:
        if k in data:
            v = data.get(k)
            if v in (None, ""):
                out[k] = None
                continue
            try:
                n = int(round(float(str(v).replace(",", "").replace("£", ""))))
            except ValueError:
                raise ValueError(f"The {SPEC_LIMITS.get(k, (k,))[0]} must be a number.") from None
            if k in SPEC_LIMITS and not 0 < n <= SPEC_LIMITS[k][1]:
                raise ValueError(f"That {SPEC_LIMITS[k][0]} doesn't look right.")
            if n < 0 or (k == "year" and not 1950 <= n <= datetime.now().year + 1):
                raise ValueError(f"That {k} doesn't look right.")
            out[k] = n
    if "mpg" in data:
        v = str(data.get("mpg") if data.get("mpg") is not None else "").strip()
        try:
            out["mpg"] = round(float(v), 1) if v else None
        except ValueError:
            raise ValueError("The MPG must be a number.") from None
        if out["mpg"] is not None and not 0 < out["mpg"] <= SPEC_LIMITS["mpg"][1]:
            raise ValueError("That MPG doesn't look right.")
    if "featured" in data:
        out["featured"] = 1 if data.get("featured") else 0
    if "show_reg" in data:
        out["show_reg"] = 1 if data.get("show_reg") else 0
    if "features" in data:
        raw = data.get("features") or []
        if not isinstance(raw, list) or any(not isinstance(k, str) for k in raw):
            raise ValueError("Features must be a list.")
        unknown = [k for k in raw if k not in FEATURES]
        if unknown:
            raise ValueError(f"Unknown feature: {unknown[0]}.")
        out["features"] = json.dumps([k for k in FEATURES if k in set(raw)])
    if data.get("feature_info") is not None:
        out["feature_info"] = json.dumps(_clean_info(data["feature_info"]))
    if data.get("packs") is not None:  # None: nothing has been picked, so it stays that way
        out["packs"] = json.dumps(packs.clean(data["packs"]))
    return out


def save(conn, car_id: int, data: dict) -> dict:
    known = defaults(_car(conn, car_id))
    fields = _clean(data)
    # Colour and engine size start from the stock book. Emptied by the dealer, they are kept as ""
    # and 0, so the stock book's value doesn't come back.
    for k, empty in (("colour", ""), ("engine_cc", 0)):
        if k in fields and not fields[k] and known[k]:
            fields[k] = empty
    now = datetime.now().isoformat(timespec="seconds")
    with conn:
        if _row(conn, car_id):
            if fields:
                conn.execute(f"UPDATE car_listings SET {', '.join(f'{k} = ?' for k in fields)}, updated_at = ? "
                             "WHERE car_id = ?", [*fields.values(), now, car_id])
        else:
            first = {**{k: v for k, v in known.items()
                        if k not in ("featured", "features", "feature_info", "packs", "show_reg")}, **fields}
            first.setdefault("featured", 0)
            first["featured"] = 1 if first["featured"] else 0
            conn.execute(f"INSERT INTO car_listings (car_id, {', '.join(first)}, published, updated_at) "
                         f"VALUES (?, {', '.join('?' for _ in first)}, 0, ?)", [car_id, *first.values(), now])
    if _row(conn, car_id)["published"]:
        push(conn, car_id)
    return get(conn, car_id)


def _missing(listing: dict) -> list[str]:
    need = [("title", "a title"), ("brand", "the make"), ("year", "the year"), ("mileage", "the mileage"),
            ("price", "a price"), ("body", "the body type"), ("fuel", "the fuel"), ("gearbox", "the gearbox")]
    return [words for k, words in need if listing.get(k) in (None, "")]


def publish(conn, car_id: int, data: dict | None = None) -> dict:
    if data:
        save(conn, car_id, data)
    elif not _row(conn, car_id):
        save(conn, car_id, {})
    listing = get(conn, car_id)
    missing = _missing(listing)
    if missing:
        raise ValueError("Before it goes live, add " + ", ".join(missing) + ".")
    if not listing["website_ready"]:
        raise ValueError("The website's stock tables aren't in this database, so it can't be published here.")
    with conn:
        conn.execute("UPDATE car_listings SET published = 1, published_at = COALESCE(published_at, ?), "
                     "slug = COALESCE(slug, ?) WHERE car_id = ?",
                     (datetime.now().isoformat(timespec="seconds"),
                      _slug(listing["title"], listing["year"], car_id), car_id))
    push(conn, car_id)
    return get(conn, car_id)


def unpublish(conn, car_id: int) -> dict:
    r = _row(conn, car_id)
    if not r or not r["published"]:
        raise ValueError("This car isn't on the website.")
    with conn:
        _take_down(conn, r)
        conn.execute("UPDATE car_listings SET published = 0, vehicle_id = NULL, show_sold = 0 WHERE car_id = ?", (car_id,))
    return get(conn, car_id)


def show_as_sold(conn, car_id: int, on: bool, data: dict | None = None) -> dict:
    """Show any car on the website as sold, or stop. Only the website changes: the car stays in the stock
    book with everything on it. No price is needed, as the website never shows one for a sold car."""
    with conn:
        if not on:
            conn.execute("UPDATE car_listings SET show_sold = 0 WHERE car_id = ?", (car_id,))
            r = _row(conn, car_id)
            if r and r["published"] and r["price"] is None:
                return unpublish(conn, car_id)  # it can't be for sale without a price
            push(conn, car_id)
            return get(conn, car_id)
        listing = save(conn, car_id, {k: v for k, v in (data or {}).items() if k != "price"})
        missing = _missing({**listing, "price": 0})
        if missing:
            raise ValueError("To show it on the website, add " + ", ".join(missing) + ".")
        if not listing["website_ready"]:
            raise ValueError("The website's stock tables aren't in this database, so it can't be shown from here.")
        conn.execute("UPDATE car_listings SET show_sold = 1, published = 1, published_at = COALESCE(published_at, ?), "
                     "slug = COALESCE(slug, ?) WHERE car_id = ?",
                     (datetime.now().isoformat(timespec="seconds"), _slug(listing["title"], listing["year"], car_id), car_id))
        push(conn, car_id)
    return get(conn, car_id)


# ---------------------------------------------------------------- the website's tables

def _take_down(conn, r) -> None:
    """Remove a car from the website. One with a reservation stays, marked sold, so the reservation
    isn't lost; enquiries about it keep their message (the website unlinks them)."""
    if not r["vehicle_id"] or not website_ready(conn):
        return
    import jobs  # here, not at the top: jobs reads the inbox, which reads this module
    jobs.keep_web_leads(conn)  # so the people who asked about it stay with the car
    held = conn.execute(f'SELECT 1 FROM {_t(conn, "Reservation")} WHERE "vehicleId" = ? LIMIT 1',
                        (r["vehicle_id"],)).fetchone()
    if held:
        conn.execute(f'UPDATE {_t(conn, "Vehicle")} SET status = \'SOLD\', "updatedAt" = now() WHERE id = ?',
                     (r["vehicle_id"],))
    else:
        conn.execute(f'DELETE FROM {_t(conn, "Vehicle")} WHERE id = ?', (r["vehicle_id"],))


def _was_price(current, new, was):
    """The crossed-out price on the website. It is set when the price comes down (to the highest price
    seen since it was last cleared), kept while the price stays down, and cleared when the price goes
    up or comes back to the old one."""
    if current is None or new is None:
        return None
    if new < current:
        was = max(current, was) if was is not None else current
    elif new > current:
        was = None
    if was is not None and new >= was:
        was = None
    return was


def push(conn, car_id: int) -> None:
    """Write a live listing (and its photos) into the website's tables."""
    if not website_ready(conn):
        return
    r = _row(conn, car_id)
    if not r or not r["published"]:
        return
    car = _car(conn, car_id)
    vid = r["vehicle_id"]
    has_was = _has_column(conn, "Vehicle", "wasPrice")
    cols = "status, price, \"wasPrice\"" if has_was else "status, price"
    current = conn.execute(f'SELECT {cols} FROM {_t(conn, "Vehicle")} WHERE id = ?', (vid,)).fetchone() if vid else None
    import jobs  # here, not at the top: jobs reads the inbox, which reads this module
    jobs.keep_web_leads(conn)  # a reservation cancelled in the inbox must not hold the car again
    if car["sale_date"] or _val(r, "show_sold"):
        status = "SOLD"
    elif car_id in jobs.reserved_cars(conn):
        status = "RESERVED"  # held for someone here, before it went live or since
    elif current and current["status"] == "RESERVED":
        status = "RESERVED"  # a £99 reservation taken on the website stands
    else:
        status = "AVAILABLE"
    values = {"slug": r["slug"], "name": r["title"], "brand": r["brand"], "body": r["body"], "fuel": r["fuel"],
              "gearbox": r["gearbox"], "year": r["year"], "mileage": r["mileage"], "price": r["price"] or 0,
              "monthly": r["monthly"] or 0, "description": r["description"]}
    # The website's "featured" is a real boolean, but the db layer sends Python booleans as 1/0
    # (the admin's own tables keep flags as integers), so it goes in as a literal.
    featured = "TRUE" if r["featured"] else "FALSE"
    # reg (only when switched on) and features, once the website has those columns
    if _has_column(conn, "Vehicle", "reg"):
        values["reg"] = _plate(car["reg"]) or None if _val(r, "show_reg") else None
    if _has_column(conn, "Vehicle", "features"):
        values["features"] = _features(_val(r, "features"))
    if _has_column(conn, "Vehicle", "featureInfo"):
        values["featureInfo"] = json.dumps(web_info(car, r))
    if _has_column(conn, "Vehicle", "packs"):
        values["packs"] = json.dumps(packs.stored(_val(r, "packs")) or [])
    if _has_column(conn, "Vehicle", "engineCc"):  # colour, mpg and seats came in the same migration
        values.update({"colour": _val(r, "colour") or None, "engineCc": _val(r, "engine_cc") or None,
                       "mpg": _val(r, "mpg"), "seats": _val(r, "seats")})
    with conn:
        if current:
            was = _was_price(current["price"], r["price"], current["wasPrice"]) if has_was else None
            extra = ', "wasPrice" = ?' if has_was else ""
            conn.execute(f'UPDATE {_t(conn, "Vehicle")} SET {", ".join(f"{_q(k)} = ?" for k in values)}, '
                         f'featured = {featured}, status = ?::"{website_schema(conn)}"."VehicleStatus", '
                         f'"updatedAt" = now(){extra} WHERE id = ?',
                         [*values.values(), status, *([was] if has_was else []), vid])
        else:
            vid = str(uuid.uuid4())
            conn.execute(f'INSERT INTO {_t(conn, "Vehicle")} (id, {", ".join(_q(k) for k in values)}, featured, status, '
                         f'"createdAt", "updatedAt") VALUES (?, {", ".join("?" for _ in values)}, {featured}, '
                         f'?::"{website_schema(conn)}"."VehicleStatus", now(), now())',
                         [vid, *values.values(), status])
            conn.execute("UPDATE car_listings SET vehicle_id = ? WHERE car_id = ?", (vid, car_id))
        conn.execute(f'DELETE FROM {_t(conn, "VehicleImage")} WHERE "vehicleId" = ?', (vid,))
        for i, p in enumerate(car_photos.list_photos(conn, car_id)):
            conn.execute(f'INSERT INTO {_t(conn, "VehicleImage")} (id, "vehicleId", url, alt, position, "createdAt") '
                         f"VALUES (?, ?, ?, ?, ?, now())",
                         (str(uuid.uuid4()), vid, photo_url(conn, p["id"]), f"{r['title']} - {p['label']}", i))


def _q(col: str) -> str:
    return f'"{col}"'


def sweep(conn) -> None:
    """Bring the website into line with the stock book: sold, unsold, deleted cars, new photos."""
    if not website_ready(conn):
        return
    for r in conn.execute("SELECT l.*, c.id AS car FROM car_listings l LEFT JOIN cars c ON c.id = l.car_id "
                          "WHERE l.published = 1").fetchall():
        if r["car"] is None:  # the car was deleted from the stock book
            with conn:
                _take_down(conn, r)
                conn.execute("DELETE FROM car_listings WHERE car_id = ?", (r["car_id"],))
        else:
            push(conn, r["car_id"])


def fill_specs(conn) -> None:
    """Give cars already on the website the specs from their saved reg checks. Only changed ones are written."""
    if not website_ready(conn) or not _has_column(conn, "Vehicle", "featureInfo"):
        return
    with conn:
        for r in conn.execute("SELECT l.*, c.vehicle_details FROM car_listings l JOIN cars c ON c.id = l.car_id "
                              "WHERE l.published = 1 AND l.vehicle_id IS NOT NULL AND c.vehicle_details IS NOT NULL").fetchall():
            info = json.dumps(web_info(r, r))
            conn.execute(f'UPDATE {_t(conn, "Vehicle")} SET "featureInfo" = ?::jsonb '
                         'WHERE id = ? AND "featureInfo" IS DISTINCT FROM ?::jsonb', (info, r["vehicle_id"], info))


def live_car_ids(conn) -> set[int]:
    return {r["car_id"] for r in conn.execute("SELECT car_id FROM car_listings WHERE published = 1")}


def by_vehicle(conn, vehicle_id: str) -> dict:
    """The stock car behind a website vehicle, for the website's "Edit this car" link."""
    r = conn.execute("SELECT car_id, slug FROM car_listings WHERE vehicle_id = ? AND published = 1",
                     (vehicle_id,)).fetchone()
    if not r:
        raise LookupError("No live car has that vehicle.")
    return {"car_id": r["car_id"], "slug": r["slug"], "url": page_url(conn, r["slug"])}


def _date_or_none(v):
    try:
        return core.to_date(v)
    except ValueError:
        return None


def stats(conn, today: date | None = None) -> dict:
    """How each live car is doing: views and enquiries from the website, its status, days in stock.
    A car unsold for more than 60 days is marked stale. Missing website tables count as zero."""
    today = today or date.today()
    live = conn.execute("SELECT l.car_id, l.slug, l.vehicle_id, l.show_sold, c.purchase_date, c.sale_date "
                        "FROM car_listings l JOIN cars c ON c.id = l.car_id WHERE l.published = 1").fetchall()
    ready_web = website_ready(conn)
    vehicles: dict = {}
    enquiries: dict = {}
    reservations: dict = {}
    has_views = False
    if ready_web:
        has_views = _has_column(conn, "Vehicle", "views")
        cols = 'v.id, v.status::text AS status' + (", v.views" if has_views else "")
        for v in conn.execute(f'SELECT {cols} FROM {_t(conn, "Vehicle")} v').fetchall():
            vehicles[v["id"]] = v
        if _table_exists(conn, "Enquiry"):
            for r in conn.execute(f'SELECT "vehicleId" AS vid, COUNT(*) AS n FROM {_t(conn, "Enquiry")} '
                                  'WHERE "vehicleId" IS NOT NULL GROUP BY "vehicleId"').fetchall():
                enquiries[r["vid"]] = r["n"]
        if _table_exists(conn, "Reservation"):
            for r in conn.execute(f'SELECT "vehicleId" AS vid, COUNT(*) AS n FROM {_t(conn, "Reservation")} '
                                  'GROUP BY "vehicleId"').fetchall():
                reservations[r["vid"]] = r["n"]
    out = {}
    for r in live:
        v = vehicles.get(r["vehicle_id"]) if r["vehicle_id"] else None
        sold = bool(_date_or_none(r["sale_date"]))
        bought = _date_or_none(r["purchase_date"])
        days = (((_date_or_none(r["sale_date"]) or today) - bought).days) if bought else None
        out[r["car_id"]] = {
            "views": int((v["views"] if v and has_views else 0) or 0),
            "enquiries": enquiries.get(r["vehicle_id"], 0) if r["vehicle_id"] else 0,
            "reservations": reservations.get(r["vehicle_id"], 0) if r["vehicle_id"] else 0,
            "status": v["status"] if v else ("SOLD" if sold else "AVAILABLE"),
            "url": page_url(conn, r["slug"]),
            "days_in_stock": days,
            "stale": bool(not sold and not r["show_sold"] and days is not None and days > STALE_DAYS),
        }
    return {"cars": out, "ready": ready_web}


STALE_DAYS = 60


# ---------------------------------------------------------------- routes

def register(app, db) -> None:
    def fail(e: Exception):
        raise HTTPException(404 if isinstance(e, LookupError) else 400, str(e)) from None

    def run(fn, *args):
        try:
            return fn(*args)
        except (ValueError, LookupError) as e:
            fail(e)

    # Registered before /{car_id} so "stats" and "by-vehicle" aren't read as a car id.
    @app.get("/api/dealer/listings/stats")
    def get_stats(conn=Depends(db)):
        return stats(conn)

    @app.get("/api/dealer/listings/by-vehicle/{vehicle_id}")
    def get_by_vehicle(vehicle_id: str, conn=Depends(db)):
        return run(by_vehicle, conn, vehicle_id)

    @app.get("/api/dealer/listings/{car_id}")
    def get_listing(car_id: int, conn=Depends(db)):
        return run(get, conn, car_id)

    @app.patch("/api/dealer/listings/{car_id}")
    def put_listing(car_id: int, body: dict, conn=Depends(db)):
        out = run(save, conn, car_id, body)
        return {**out, "message": "Listing saved" + (" and the website updated." if out["published"] else ".")}

    @app.post("/api/dealer/listings/{car_id}/publish")
    def post_publish(car_id: int, body: dict | None = None, conn=Depends(db)):
        out = run(publish, conn, car_id, body or None)
        return {**out, "message": "On the website, shown as sold." if out["sold"] else "Live on the website."}

    @app.post("/api/dealer/listings/{car_id}/show-as-sold")
    def post_show_as_sold(car_id: int, body: dict, conn=Depends(db)):
        out = run(show_as_sold, conn, car_id, bool(body.get("on")), body)
        return {**out, "message": "On the website, shown as sold. It's still in your stock." if out.get("show_sold")
                else "For sale on the website again." if out["published"] else "Taken off the website: it has no price to be for sale at."}

    @app.post("/api/dealer/listings/{car_id}/unpublish")
    def post_unpublish(car_id: int, conn=Depends(db)):
        out = run(unpublish, conn, car_id)
        return {**out, "message": "Taken off the website."}

    @app.get("/api/public/photos/{photo_id}/{size}")
    def public_photo(photo_id: int, size: str, conn=Depends(db)):
        """Open to anyone (the website shows these), but only photos of cars that are live."""
        if size not in car_photos.SIZES:
            raise HTTPException(404, "Not found.")
        r = conn.execute("SELECT p.car_id FROM car_photos p JOIN car_listings l ON l.car_id = p.car_id "
                         "WHERE p.id = ? AND l.published = 1", (photo_id,)).fetchone()
        if not r:
            raise HTTPException(404, "Not found.")
        path = car_photos._path(conn, r["car_id"], photo_id, size)
        if not path.exists():
            raise HTTPException(404, "Not found.")
        return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=3600"})
