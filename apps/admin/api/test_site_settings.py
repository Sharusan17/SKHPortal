"""Website settings: validation, defaults, saving (a value equal to its default removes the row), and who
may change them."""
from __future__ import annotations

import uuid
from dataclasses import replace

import json

import pytest
from fastapi import FastAPI

import core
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
    assert users.decide(user, "PUT", "/api/dealer/website/settings", perms) == ("queue", "dealer")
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


def test_email_settings():
    out = ss.clean({"alert_email": " me@example.com ", "alert_valuation": "off", "customer_emails": "on"})
    assert out == {"alert_email": "me@example.com", "alert_valuation": "off", "customer_emails": "on"}
    assert ss.clean({"alert_email": ""}) == {"alert_email": ""}  # blank: alerts go to the contact email
