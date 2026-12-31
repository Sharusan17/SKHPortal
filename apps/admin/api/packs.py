"""The packs shown on a car's advert ("Main packs"): its trim, and the packs its maker sold.

They come from what Vehicle Data Global already sends us. The trim is part of the model's full name in the
car's details ("320d M Sport"). The packs are in the model's equipment list, each marked standard or
optional. The list is for the MODEL: a standard pack is on every one, but an optional one may not be on
this car, so those are only offered and the dealer picks the ones it has.
"""
from __future__ import annotations

import json
import re

import vehicle_facts as facts

MAX_PACKS, MAX_INCLUDES, MAX_NAME, MAX_ITEM, MAX_PRICE = 12, 20, 80, 120, 100_000

# What a trim looks like in the model's full name -> how it's shown. The first that fits wins, so the
# longer names come first.
_TRIMS = [(re.compile(rf"(?<![\w-]){rx}(?![\w-])", re.I), name) for rx, name in [
    (r"M Sport Pro", "M Sport Pro"), (r"M Sport Plus", "M Sport Plus"), (r"M Sport Shadow", "M Sport Shadow Edition"),
    (r"M Sport", "M Sport"), (r"x ?Line", "xLine"),
    (r"AMG Line Night Edition Premium Plus", "AMG Line Night Edition Premium Plus"),
    (r"AMG Line Night Edition", "AMG Line Night Edition"), (r"AMG Line Premium Plus", "AMG Line Premium Plus"),
    (r"AMG Line Premium", "AMG Line Premium"), (r"AMG Line Executive", "AMG Line Executive"), (r"AMG Line", "AMG Line"),
    (r"S[ -]?Line Black Edition", "S line Black Edition"), (r"S[ -]?Line Competition", "S line Competition"),
    (r"Black Edition", "Black Edition"), (r"Vorsprung", "Vorsprung"), (r"S[ -]?Line", "S line"),
    (r"R[ -]Line", "R-Line"), (r"R[ -]Dynamic HSE", "R-Dynamic HSE"), (r"R[ -]Dynamic SE", "R-Dynamic SE"),
    (r"R[ -]Dynamic S", "R-Dynamic S"), (r"R[ -]Dynamic", "R-Dynamic"),
    (r"Autobiography", "Autobiography"), (r"HSE Dynamic", "HSE Dynamic"), (r"Vogue SE", "Vogue SE"), (r"Vogue", "Vogue"),
    (r"HSE", "HSE"), (r"ST[ -]Line Vignale", "ST-Line Vignale"), (r"ST[ -]Line X", "ST-Line X"), (r"ST[ -]Line", "ST-Line"),
    (r"Titanium X", "Titanium X"), (r"Titanium", "Titanium"), (r"GT[ -]Line S", "GT-Line S"), (r"GT[ -]Line", "GT-Line"),
    (r"N[ -]Line", "N Line"), (r"Monte Carlo", "Monte Carlo"), (r"R[ -]Design", "R-Design"),
]]

_PACK = re.compile(r"\b(packs?|packages?|pkg)\b", re.I)
# "Pack" in the name, but nothing a buyer would call one.
_NOT_A_PACK = re.compile(r"battery pack|smok|first.?aid|breakdown|tool|puncture|tyre repair|service pack|safety kit|delivery", re.I)
# The ones buyers look for go first.
_MAIN = re.compile(r"sport|amg|s line|premium|pro\b|technology|\btech|comfort|luxury|executive|dynamic|black|night|carbon|performance", re.I)


def trim_of(variant) -> str | None:
    """The trim in a model's full name: "320d M Sport 4dr" -> "M Sport"."""
    text = " ".join(str(variant or "").split())
    return next((name for rx, name in _TRIMS if rx.search(text)), None)


def _text(v, most: int) -> str:
    return " ".join(str(v or "").split())[:most].strip()


def _tidy(name: str) -> str:
    """"COMFORT PACK" -> "Comfort Pack". Short names in capitals (AMG, LED, S) stay as they are."""
    if name.isupper():
        name = " ".join(w if len(w) < 4 or re.search(r"\d", w) else w.capitalize() for w in name.split())
    return re.sub(r"\bpack(age)?(s?)\b", lambda m: f"Pack{m[1] or ''}{m[2]}", name)


def _items(raw) -> list[str]:
    """What's in a pack, once each however it's typed."""
    once: dict[str, str] = {}
    for x in raw:
        t = _text(x, MAX_ITEM)
        if t:
            once.setdefault(t.lower(), t)
    return list(once.values())[:MAX_INCLUDES]


def _price(raw) -> int | None:
    """What a pack cost when the car was new, in whole pounds."""
    text = str(raw if raw is not None else "").replace("£", "").replace(",", "").strip()
    if not text:
        return None
    if not re.fullmatch(r"\d{1,7}(\.\d{1,2})?", text) or not 0 < round(float(text)) <= MAX_PRICE:
        raise ValueError("A pack's price when new must be a number of pounds, such as 1315. Leave it blank if you don't know.")
    return round(float(text))


def _pack(name: str, includes: list[str], price: int | None) -> dict:
    return {"name": name, "includes": includes, **({"price": price} if price else {})}


def _key(name) -> str:
    """"M Sport Package" and "m sport" are the same thing said twice."""
    return re.sub(r"[^a-z0-9]", "", _PACK.sub("", str(name).lower()))


def from_equipment(items) -> dict:
    """The packs in a model's equipment list: {"standard": [...], "optional": [...]}, each
    {"name", "includes"} and, for an optional one, its "price" when new if the list gives it. Standard beats
    optional when a pack is listed as both."""
    found: dict[str, dict] = {}
    for it in items if isinstance(items, list) else []:
        if not isinstance(it, dict):
            continue
        name = _text(it.get("Name") or it.get("Description"), MAX_NAME)
        inside = it.get("PackageContentList") if isinstance(it.get("PackageContentList"), list) else []
        if not name or not (inside or _PACK.search(name)) or _NOT_A_PACK.search(name):
            continue
        name = _tidy(name)
        includes = _items(c.get("Description") or c.get("Name") for c in inside if isinstance(c, dict))
        cost = facts.number(it.get("Price"))
        price = round(cost) if cost and 0 < cost <= MAX_PRICE else None
        standard = str(it.get("Fitment") or "").lower().startswith("standard")
        key = _key(name) or name.lower()
        cur = found.get(key)
        if not cur or (standard and not cur["standard"]):
            found[key] = {"name": name, "includes": includes or (cur or {}).get("includes", []), "price": price, "standard": standard}
        else:
            cur["includes"] = cur["includes"] or includes
            cur["price"] = cur["price"] or (None if standard else price)
    ordered = sorted(found.values(), key=lambda p: not _MAIN.search(p["name"]))
    pick = lambda std: [_pack(p["name"], p["includes"], None if std else p["price"]) for p in ordered if p["standard"] is std]  # noqa: E731
    return {"standard": pick(True), "optional": pick(False)}


def clean(raw) -> list[dict]:
    """What the dealer saved, checked."""
    if not isinstance(raw, list) or any(not isinstance(p, dict) or not isinstance(p.get("includes") or [], list) for p in raw):
        raise ValueError("Main packs must be a list.")
    out: dict[str, dict] = {}
    for p in raw:
        name, includes, price = _text(p.get("name"), MAX_NAME), _items(p.get("includes") or []), _price(p.get("price"))
        if not name:
            if includes or price:
                raise ValueError("Give each pack a name.")
            continue
        same = out.setdefault(_key(name) or name.lower(), {"name": name, "includes": includes, "price": price})
        same["includes"], same["price"] = same["includes"] or includes, same["price"] or price
    if len(out) > MAX_PACKS:
        raise ValueError(f"Pick up to {MAX_PACKS} main packs.")
    return [_pack(**p) for p in out.values()]


def stored(raw) -> list[dict] | None:
    """Saved packs. None means nobody has saved any yet, so the page can fill them in."""
    if raw is None:
        return None
    try:
        return clean(json.loads(raw))
    except (TypeError, ValueError):
        return []
