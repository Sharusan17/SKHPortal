"""Main packs: what counts as one, and what the dealer may save."""
import re
from pathlib import Path

import pytest

import listings
import lookups as lk
import packs
from test_vehicle_data import vdg  # noqa: F401


@pytest.mark.parametrize("variant, trim", [
    ("320d M Sport 4dr Step Auto", "M Sport"), ("M340i xDrive M Sport Pro Edition", "M Sport Pro"),
    ("C220d AMG Line Premium Plus 4dr 9G-Tronic", "AMG Line Premium Plus"), ("35 TFSI S Line", "S line"),
    ("40 TDI Quattro Black Edition", "Black Edition"), ("2.0 TDI R-Line", "R-Line"), ("D300 R-Dynamic SE", "R-Dynamic SE"),
    ("1.0 EcoBoost ST-Line X", "ST-Line X"), ("1.5 TSI SE", None), ("Autobiography LWB", "Autobiography"),
    ("", None), (None, None), ("HSEV", None)])
def test_trim_comes_from_the_full_name(variant, trim):
    assert packs.trim_of(variant) == trim


def _item(name, fitment="Option", inside=()):
    return {"Name": name, "Fitment": fitment, "PackageContentList": [{"Description": x} for x in inside]}


def test_which_equipment_is_a_pack():
    got = packs.from_equipment([
        _item("Heated front seats"), _item("Winter pack", inside=["Heated seats", "Heated seats", ""]),
        _item("M Sport Pro pack", inside=["M Sport brakes"]), _item("Visibility", inside=["Matrix LED"]),
        _item("First aid pack"), _item("Smoker's pack"), _item("Lithium battery pack", "Standard"),
        _item("M Sport package", "Optional"), _item("M Sport Package", "Standard", ["Sport seats"]), "junk", None, {"Name": None}])
    assert got["standard"] == [{"name": "M Sport Package", "includes": ["Sport seats"]}]
    # the ones buyers look for first
    assert got["optional"] == [{"name": "M Sport Pro Pack", "includes": ["M Sport brakes"]},
                               {"name": "Winter Pack", "includes": ["Heated seats"]}, {"name": "Visibility", "includes": ["Matrix LED"]}]
    assert packs.from_equipment(None) == {"standard": [], "optional": []}


def test_only_tidy_packs_are_saved():
    assert packs.clean([{"name": "  M  Sport "}, {"name": "m sport pack"}, {"name": ""}, {"name": "Tech", "includes": [" HUD ", ""]}]) == [
        {"name": "M Sport", "includes": []}, {"name": "Tech", "includes": ["HUD"]}]
    for bad in ("M Sport", ["M Sport"], [{"name": "x", "includes": "y"}], [{"name": f"P{i}"} for i in range(13)]):
        with pytest.raises(ValueError):
            packs.clean(bad)
    assert packs.stored(None) is None and packs.stored("[]") == [] and packs.stored("oops") == []


def test_repeats_and_capitals_are_tidied():
    got = packs.from_equipment([_item("COMFORT PACK", inside=["Keyless entry", "KEYLESS ENTRY"]), _item("Comfort package"), _item("AMG LED pack")])
    assert got["optional"] == [{"name": "Comfort Pack", "includes": ["Keyless entry"]}, {"name": "AMG LED Pack", "includes": []}]


def test_a_price_is_only_offered_for_an_optional_pack():
    def price(fitment, cost):
        return {**_item("Tech pack", fitment), "Price": cost}
    assert packs.from_equipment([price("Option", 1315.4)])["optional"] == [{"name": "Tech Pack", "includes": [], "price": 1315}]
    for none in (None, 0, "", "POA", -5, True):
        assert packs.from_equipment([price("Option", none)])["optional"] == [{"name": "Tech Pack", "includes": []}]
    assert packs.from_equipment([price("Option", 900), price("Standard", 900)]) == {"standard": [{"name": "Tech Pack", "includes": []}], "optional": []}


def test_a_packs_price_and_name():
    assert packs.clean([{"name": "Tech", "price": "£1,315"}]) == [{"name": "Tech", "includes": [], "price": 1315}]
    assert packs.clean([{"name": "Tech", "price": " "}]) == [{"name": "Tech", "includes": []}]
    # the same pack twice keeps what either says
    assert packs.clean([{"name": "Tech"}, {"name": "Tech pack", "includes": ["HUD"], "price": 5}]) == [{"name": "Tech", "includes": ["HUD"], "price": 5}]
    for bad in ({"name": "Tech", "price": "lots"}, {"name": "Tech", "price": -1}, {"name": "Tech", "price": 0}, {"name": "Tech", "price": "9999999"},
                {"name": "", "includes": ["HUD"]}):
        with pytest.raises(ValueError):
            packs.clean([bad])
    assert packs.clean([{"name": "", "includes": [""], "price": ""}]) == []  # an empty row is left out


def test_the_website_knows_every_trim():
    ts = (Path(__file__).parents[2] / "web/shared/lib/packs.ts").read_text(encoding="utf-8")
    known = re.compile(re.search(r"const TRIM = /(.+)/i;", ts)[1], re.I)
    assert [n for _, n in packs._TRIMS if not known.search(n)] == []
    assert not any(known.search(n) for n in ("M Sport Package", "Technology Pack", "Winter tyres", "Black Pack"))


def test_the_lookups_carry_them(vdg):  # noqa: F811
    assert lk.vdg_spec("AB12CDE")["packs"] == {"standard": [], "optional": [{"name": "Parking Pack", "includes": ["Rear view camera"], "price": 900}]}
    check = lk.vdg_vehicle_check("AB12CDE")
    assert listings.suggestions(check["details"], check["fuel"])["trim"] == "S line"
