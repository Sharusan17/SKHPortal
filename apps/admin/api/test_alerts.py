"""Alerts on phones and computers: who gets them, on which devices, and what is sent."""
from __future__ import annotations

import types
from dataclasses import replace

import pytest
from fastapi.testclient import TestClient
from pywebpush import WebPushException

import alerts
import auth as admin_auth
import core
import flags
import server
import users
from test_web_inbox import conn  # noqa: F401 (the fixture)

BOSS = {"role": "admin", "email": "boss@x.test", "name": "Boss", "owner": True}
SAM = {"role": "user", "email": "sam@x.test", "name": "Sam", "owner": False}


def sub(n, host="fcm.googleapis.com"):
    return {"endpoint": f"https://{host}/send/{n}", "keys": {"p256dh": "B" + "x" * 86, "auth": "y" * 22}}


def _person(conn, email, active=1, role="user"):
    with conn:
        conn.execute("INSERT INTO users (first_name, email, password_hash, role, active, created_at) VALUES ('A', ?, 'x', ?, ?, '2026-01-01')",
                     (email, role, active))


@pytest.fixture
def db(conn):  # noqa: F811
    users.ensure(conn)
    alerts.ensure(conn)
    flags.ensure(conn)
    _person(conn, "sam@x.test")
    return conn


def test_who_gets_what(db):
    _person(db, "gone@x.test", active=0)
    _person(db, "mo@x.test", role="marketer")  # turned alerts on as a user, then became a marketer
    alerts.add_device(db, {**SAM, "email": "mo@x.test"}, sub("mo"))
    for i, p in enumerate((BOSS, SAM, {**SAM, "email": "gone@x.test"}, {**SAM, "email": "never@x.test"})):
        alerts.add_device(db, p, sub(i))
    for kind in ("messages", "reservations", "requests", "flags"):  # everyone, whatever their role
        assert {d["email"]: bool(d["admin"]) for d in alerts.devices(db, kind)} == {"boss@x.test": True, "sam@x.test": False}
    alerts.save_prefs(db, SAM, {"requests": False, "sound": False, "nonsense": False})
    assert [d["email"] for d in alerts.devices(db, "requests")] == ["boss@x.test"]
    assert {d["email"]: d["sound"] for d in alerts.devices(db, "messages")} == {"boss@x.test": True, "sam@x.test": False}
    assert [d["email"] for d in alerts.devices(db, "messages", but="boss@x.test")] == ["sam@x.test"]
    alerts.ensure(db, "newowner@x.test")  # the owner's sign-in changed
    assert [d["email"] for d in alerts.devices(db)] == ["sam@x.test"]


def test_devices(db):
    alerts.add_device(db, BOSS, sub(1))
    alerts.add_device(db, SAM, sub(1))  # the same browser, someone else signed in
    assert [d["email"] for d in alerts.devices(db)] == ["sam@x.test"]
    alerts.remove_device(db, BOSS, sub(1)["endpoint"])  # not theirs to remove
    assert len(alerts.devices(db)) == 1
    alerts.remove_device(db, SAM, sub(1)["endpoint"])
    assert alerts.devices(db) == []
    for i in range(alerts.MAX_DEVICES + 3):
        alerts.add_device(db, SAM, sub(i))
    assert len(alerts.devices(db)) == alerts.MAX_DEVICES
    for bad in ("http://fcm.googleapis.com/x", "https://evil.test/x", "https://fcm.googleapis.com.evil.test/x", "https://127.0.0.1/x",
                "https://a@fcm.googleapis.com/x", "https://fcm.googleapis.com:8080/x", ""):
        with pytest.raises(ValueError):
            alerts.add_device(db, SAM, {**sub(1), "endpoint": bad})
    for host in ("web.push.apple.com", "updates.push.services.mozilla.com", "wns2-ln2p.notify.windows.com"):
        alerts.add_device(db, SAM, sub(1, host))


def test_keys_are_made_once(db):
    keys = alerts._keys(db)
    alerts.ensure(db)
    assert alerts._keys(db) == keys and len(keys["public"]) == 87 and len(keys["private"]) == 43


@pytest.fixture
def admin(db, monkeypatch):
    """The real admin with the owner and a user signed in, and what it sends kept in `sent`."""
    sent = []

    def fake(device, data, **kw):
        sent.append((device["endpoint"], data, kw))
        code = {"gone": 410, "busy": 500}.get(device["endpoint"].rsplit("/", 1)[1])
        if code:
            raise WebPushException("no", response=types.SimpleNamespace(status_code=code))

    class Now(alerts.threading.Thread):  # so a test needn't wait
        def start(self):
            self.run()

    monkeypatch.setattr(alerts, "webpush", fake)
    monkeypatch.setattr(alerts, "threading", types.SimpleNamespace(Thread=Now))
    auth = admin_auth.Auth("boss@x.test", admin_auth.hash_password("pw-pw-pw-1"), "s" * 32)
    app = server.create_app(db.url, auth, replace(db.biz, admin_schema=db.schema))

    def person(email):
        c = TestClient(app, base_url="https://testserver")
        c.cookies.set(admin_auth.COOKIE, auth.make_session(email))
        return c
    return person, sent


def test_through_the_admin(db, admin):
    person, sent = admin
    boss, sam = person("boss@x.test"), person("sam@x.test")
    assert sam.post("/api/me/alerts/test").status_code == 400  # nothing turned on yet
    for c, n in ((boss, "b"), (sam, "s")):
        assert c.post("/api/me/alerts/device", json=sub(n)).json() == {"ok": True}  # a user's is not held for approval
    assert sam.post("/api/me/alerts/device", json=sub("x", "evil.test")).status_code == 400
    assert sam.put("/api/me/alerts", json={"sound": False}).json()["prefs"]["sound"] is False
    assert sam.post("/api/me/alerts/test").status_code == 200
    assert [s[0][-1] for s in sent] == ["s"] and '"silent": true' in sent[0][1]
    sent.clear()

    r = sam.post("/api/expenses", json={"description": "Fuel", "amount": 5, "date": "2026-12-01"})
    assert r.status_code == 202
    assert [s[0][-1] for s in sent] == ["b"]  # not the person who asked
    assert "Waiting for your approval" in sent[0][1] and '"url": "/admin/approvals"' in sent[0][1]
    sent.clear()

    with db:
        t = db.execute("INSERT INTO transactions (date, description, amount, row_hash) VALUES ('2026-12-01', 'Parts', -20, 'x1') "
                       "RETURNING id").fetchone()["id"]
    assert boss.post(f"/api/flags/{t}/comments", json={"body": "What for?", "ask_email": "sam@x.test"}).status_code == 200
    assert [s[0][-1] for s in sent] == ["s"] and f"/admin/expense/{t}" in sent[0][1]
    sent.clear()
    assert boss.post(f"/api/flags/{t}/comments", json={"body": "Never mind"}).status_code == 200
    assert sent == []
    assert [i["kind"] for i in sam.get("/api/me/alerts/history").json()["items"]] == ["flag"]


def test_a_device_that_is_gone_is_forgotten(db, admin):
    person, sent = admin
    boss = person("boss@x.test")
    for n in ("gone", "busy"):
        boss.post("/api/me/alerts/device", json=sub(n))
    assert "couldn't be sent" in boss.post("/api/me/alerts/test").json()["detail"]
    assert len(sent) == 2 and [d["endpoint"][-4:] for d in alerts.devices(db)] == ["busy"]
