"""Website settings: validation, defaults, saving (a value equal to its default removes the row), and who
may change them."""
from __future__ import annotations

import re
import uuid
from dataclasses import replace
from pathlib import Path

import json

import pytest
from fastapi import FastAPI

import core
import email_signature
import site_settings as ss
import users
from test_investments import _db_url


def test_clean_accepts_and_trims():
    data = {"phone": " 07398 984736 ", "email": "a@b.co.uk", "instagram": "https://www.instagram.com/x",
            "announcement_link": "/prestige/stock", "announcement": "Bank holiday opening", "whatsapp": ""}
    assert ss.clean(data) == {
        "phone": "07398 984736", "email": "a@b.co.uk", "instagram": "https://www.instagram.com/x",
        "announcement_link": "/prestige/stock", "announcement": "Bank holiday opening", "whatsapp": "",
    }
    assert ss.clean({"announcement": None, "announcement_link": "/"}) == {"announcement": "", "announcement_link": "/"}
    assert ss.clean({"announcement_link": "https://example.org/offer"}) == {"announcement_link": "https://example.org/offer"}


@pytest.mark.parametrize("data, text", [
    ({"nope": "x"}, "Unknown setting"),
    ({"phone": "07398 ext 12"}, "numbers, spaces"),
    ({"whatsapp": "call me"}, "numbers, spaces"),
    ({"email": "not-an-email"}, "email"),
    ({"instagram": "http://insecure.example"}, "https://"),
    ({"youtube": "www.youtube.com/x"}, "https://"),
    ({"announcement": "x" * 161}, "160"),
    ({"facebook": "https://" + "x" * 200}, "200"),
    ({"phone": ""}, "can't be blank"),
    ({"announcement_link": "//evil.example"}, "announcement link"),
    ({"announcement_link": "javascript:alert(1)"}, "announcement link"),
    ({"email": 5}, "must be text"),
    ({"hours": "not json"}, "didn't come through"),
    ({"hours": '{"mon":["08:00","20:00"]}'}, "every day"),
    ({"hours": json.dumps({**ss.DEFAULT_HOURS, "sat": ["20:00", "08:00"]})}, "closing time must be after"),
    ({"hours": json.dumps({**ss.DEFAULT_HOURS, "tue": ["8am", "20:00"]})}, "Pick an opening"),
    ({"hours": json.dumps({d: None for d in ss.DAYS})}, "At least one day"),
    ({"closed_dates": '[{"date": "2026-02-30"}]'}, "real date"),
    ({"closed_dates": '[{"date": "25/12/2026"}]'}, "must be a date"),
    ({"announcement_style": "green"}, "dark, cyan or red"),
    ({"alert_email": "not-an-email"}, "email"),
    ({"alert_enquiry": "yes"}, "on or off"),
    ({"customer_emails": ""}, "on or off"),
    ({"autocare": "yes"}, "on or off"),
    ({"autocare_lookup": "yes"}, "on or off"),
    ({"autocare_hidden": "remap, <b>"}, "didn't come through"),
    ({"reviews": "not json"}, "didn't come through"),
    ({"reviews": '["text"]'}, "didn't come through"),
    ({"reviews": '[{"name": "Jo", "stars": 5, "text": " "}]'}, "Review 1 needs"),
    ({"reviews": '[{"name": "", "stars": 5, "text": "Good"}]'}, "Review 1 needs"),
    ({"reviews": '[{"name": "Jo", "stars": 6, "text": "Good"}]'}, "1 to 5 stars"),
    ({"reviews": '[{"name": "Jo", "stars": true, "text": "Good"}]'}, "1 to 5 stars"),
    ({"reviews": json.dumps([{"name": "Jo", "stars": 5, "text": "x" * 601}])}, "600"),
    ({"reviews": json.dumps([{"name": "Jo", "stars": 5, "text": "x"}] * 31)}, "30 reviews"),
    ({"announcement_from": "2026-12-27", "announcement_until": "2026-12-20"}, "end date"),
])
def test_clean_rejects(data, text):
    with pytest.raises(ValueError, match=text):
        ss.clean(data)


def test_routes_and_who_can_use_them():
    app = FastAPI()

    def fake_db():
        yield None

    ss.register(app, fake_db)
    assert "/api/dealer/website/settings" in {r.path for r in app.routes}
    user, perms = {"role": "user"}, {k: True for k in users.PERMISSIONS}
    assert users.decide(user, "GET", "/api/dealer/website/settings", perms) == ("allow", "")
    assert users.decide(user, "PUT", "/api/dealer/website/settings", perms) == ("allow", "")
    assert users.decide(user, "PUT", "/api/dealer/website/settings", {**perms, "dealer": False})[0] == "deny"


# ---------------------------------------------------------------- database

SETTINGS_SQL = """
CREATE TABLE "{s}"."SiteSetting" (
  key TEXT PRIMARY KEY, value TEXT NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP);
"""


@pytest.fixture
def conn(tmp_path, monkeypatch):
    schema = f"settings_test_{uuid.uuid4().hex[:10]}"
    site = f"site_test_{uuid.uuid4().hex[:10]}"
    c = core.connect(_db_url(), schema=schema, files_dir=tmp_path)
    c.executescript(f'CREATE SCHEMA "{site}";' + SETTINGS_SQL.format(s=site))
    monkeypatch.delenv("ACE_URL", raising=False)
    c.biz = replace(c.biz, site_schema=site)
    yield c
    c.executescript(f'DROP SCHEMA "{schema}" CASCADE; DROP SCHEMA "{site}" CASCADE')
    c.close()


@pytest.mark.parametrize("changed, lines", [
    ({}, ["Monday \u2013 Saturday | 8:00am \u2013 8:00pm", "Sunday | 10:00am \u2013 4:00pm", "Closed Bank Holidays"]),
    ({**{d: ["09:00", "17:00"] for d in ss.DAYS[:5]}, "sat": None, "sun": None},
     ["Monday \u2013 Friday | 9:00am \u2013 5:00pm", "Closed Saturdays, Sundays & Bank Holidays"]),
    # A closed day splits the days round it, and so does a late night.
    ({"wed": None, "fri": ["00:30", "12:00"], "sun": None},
     ["Monday \u2013 Tuesday | 8:00am \u2013 8:00pm", "Thursday | 8:00am \u2013 8:00pm", "Friday | 12:30am \u2013 12:00pm",
      "Saturday | 8:00am \u2013 8:00pm", "Closed Wednesdays, Sundays & Bank Holidays"]),
])
def test_the_email_signature_has_the_websites_hours(conn, changed, lines):
    ss.save(conn, {"hours": json.dumps({**ss.DEFAULT_HOURS, **changed})})
    text = email_signature.text(conn, {"name": "Jo"})
    assert text.split("Working Hours\n")[1].split("\n\n")[0].split("\n") == lines
    assert "<br>".join(lines).replace("&", "&amp;") in email_signature.html(conn, {"name": "Jo"})


def _rows(conn):
    return {r["key"]: r["value"] for r in conn.execute(f'SELECT key, value FROM "{ss.website_schema(conn)}"."SiteSetting"')}


def test_defaults_until_changed(conn):
    assert ss.current(conn) == ss.DEFAULTS
    saved = ss.save(conn, {"phone": "07000 111222", "announcement": "Bank holiday opening"})
    assert saved["phone"] == "07000 111222" and saved["email"] == ss.DEFAULTS["email"]
    assert _rows(conn) == {"phone": "07000 111222", "announcement": "Bank holiday opening"}


def test_value_equal_to_default_deletes_row(conn):
    ss.save(conn, {"phone": "07000 111222", "announcement": "Hi"})
    ss.save(conn, {"phone": ss.DEFAULTS["phone"]})
    ss.save(conn, {"announcement": ""})
    assert _rows(conn) == {}
    assert ss.current(conn)["phone"] == ss.DEFAULTS["phone"]


def test_bad_input_saves_nothing(conn):
    ss.save(conn, {"phone": "07000 111222"})
    with pytest.raises(ValueError):
        ss.save(conn, {"phone": "07000 111222", "email": "broken"})
    assert _rows(conn) == {"phone": "07000 111222"}


def test_not_set_up_yet(conn, monkeypatch):
    conn.biz = replace(conn.biz, site_schema="no_such_schema_for_settings")
    assert ss.ready(conn) is False
    assert ss.current(conn) == ss.DEFAULTS
    with pytest.raises(ValueError):
        ss.save(conn, {"phone": "07000 111222"})


def test_hours_and_closed_dates_are_normalised():
    hours = {**ss.DEFAULT_HOURS, "sun": None}
    out = ss.clean({"hours": json.dumps(hours, indent=2)})
    assert json.loads(out["hours"]) == hours and " " not in out["hours"]
    closed = ss.clean({"closed_dates": json.dumps([
        {"date": "2026-12-26", "note": " Boxing Day "}, {"date": "2026-12-25", "note": "Christmas Day"},
        {"date": "2026-12-25", "note": "again"}])})["closed_dates"]
    assert json.loads(closed) == [{"date": "2026-12-25", "note": "Christmas Day"}, {"date": "2026-12-26", "note": "Boxing Day"}]


def test_reviews_start_empty_and_save_in_order(conn):
    assert ss.current(conn)["reviews"] == "[]"  # nothing made up: the website hides the section until there is one
    sent = [{"name": " Zoë ", "stars": 4, "text": "Straight answers "}, {"name": "Al", "stars": 5, "text": "Great"}]
    saved = ss.save(conn, {"reviews": json.dumps(sent)})["reviews"]
    assert saved == '[{"name":"Zoë","stars":4,"text":"Straight answers"},{"name":"Al","stars":5,"text":"Great"}]'
    assert _rows(conn) == {"reviews": saved}
    ss.save(conn, {"reviews": "[]"})
    assert _rows(conn) == {}


def test_email_settings():
    out = ss.clean({"alert_email": " me@example.com ", "alert_valuation": "off", "customer_emails": "on"})
    assert out == {"alert_email": "me@example.com", "alert_valuation": "off", "customer_emails": "on"}
    assert ss.clean({"alert_email": ""}) == {"alert_email": ""}  # blank: alerts go to the contact email


def test_autocare_starts_off_and_saves(conn):
    assert ss.DEFAULTS["autocare"] == "off" and ss.DEFAULTS["autocare_hidden"] == ""
    ss.save(conn, {"autocare": "on", "autocare_hidden": "remap,ppf-full"})
    rows = {r["key"]: r["value"] for r in conn.execute(f'SELECT key, value FROM "{conn.biz.site_schema}"."SiteSetting"').fetchall()}
    assert rows == {"autocare": "on", "autocare_hidden": "remap,ppf-full"}
    ss.save(conn, {"autocare": "off", "autocare_hidden": ""})
    assert not conn.execute(f'SELECT 1 FROM "{conn.biz.site_schema}"."SiteSetting"').fetchall()


def test_find_my_car_is_on_until_switched_off(conn):
    assert ss.DEFAULTS["autocare_lookup"] == "on"
    ss.save(conn, {"autocare_lookup": "off"})
    rows = {r["key"]: r["value"] for r in conn.execute(f'SELECT key, value FROM "{conn.biz.site_schema}"."SiteSetting"').fetchall()}
    assert rows == {"autocare_lookup": "off"}


def test_the_admin_and_the_website_list_the_same_autocare_services():
    apps = Path(__file__).resolve().parents[2]
    web = apps / "web/sites/ace/autocare/services.ts"
    if not web.exists():
        pytest.skip("only the admin is here")
    site = re.findall(r'^    s\("([a-z-]+)", "([^"]+)"', web.read_text(encoding="utf-8"), re.M)
    admin = re.findall(r'^    \["([a-z-]+)", "([^"]+)"\]', (apps / "admin/web/src/pages/dealer/autocare.js").read_text(encoding="utf-8"), re.M)
    assert site == admin and len(site) == len(dict(site)) == 30
    everything = ",".join(i for i, _ in site)
    assert ss.clean({"autocare_hidden": everything}) == {"autocare_hidden": everything}
