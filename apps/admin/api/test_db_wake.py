"""The database may still be waking up when the admin starts: wait for it, but not for real mistakes."""
import psycopg
import pytest

import db


def _failing(monkeypatch, *errors):
    """psycopg.connect raises each error in turn, then connects."""
    left, tries = list(errors), []

    def connect(*_a, **_k):
        tries.append(1)
        if left:
            raise psycopg.OperationalError(left.pop(0))
        return "connected"
    monkeypatch.setattr(db.psycopg, "connect", connect)
    monkeypatch.setattr(db.time, "sleep", lambda _s: None)
    return tries


def test_waits_while_it_wakes(monkeypatch):
    tries = _failing(monkeypatch, "FATAL:  the database system is starting up", "Connection refused", "connection timeout expired")
    assert db._open("postgresql://x") == "connected"
    assert len(tries) == 4


def test_a_wrong_password_fails_at_once(monkeypatch):
    tries = _failing(monkeypatch, 'FATAL:  password authentication failed for user "x"')
    with pytest.raises(psycopg.OperationalError):
        db._open("postgresql://x")
    assert len(tries) == 1


def test_gives_up_in_the_end(monkeypatch):
    _failing(monkeypatch, *["Connection refused"] * 3)
    monkeypatch.setattr(db, "WAKE_SECONDS", 0)
    with pytest.raises(psycopg.OperationalError):
        db._open("postgresql://x")
