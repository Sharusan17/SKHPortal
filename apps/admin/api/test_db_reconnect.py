"""The database cuts every connection when it sleeps or restarts: the admin opens new ones by itself.

These need DEALER_TEST_DATABASE_URL (see test_site_info.py); without it they skip."""
import threading
from concurrent.futures import ThreadPoolExecutor

import psycopg
import pytest

import db
import server
from test_site_info import ACE, SKH, URL, clean_env, env, needs_db, new_db, sign_in  # noqa: F401 (fixtures)

pytestmark = needs_db


def cut(url):
    """What the admin sees when the database goes to sleep: every connection to it ends."""
    with psycopg.connect(URL, autocommit=True) as c:
        return c.execute("SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE datname = %s",
                         (url.rsplit("/", 1)[1],)).fetchone()[0]


@pytest.fixture
def conn(new_db):
    c = db.connect(new_db, "books")
    c.execute("CREATE TABLE t (id serial, name text)")
    yield c
    c.close()


def idle(monkeypatch):
    monkeypatch.setattr(db, "IDLE_SECONDS", -1, raising=False)  # as if every connection had been idle a while


def test_an_idle_connection_that_was_cut_is_replaced(conn, new_db, monkeypatch):
    idle(monkeypatch)
    assert cut(new_db) == 1
    assert conn.execute("INSERT INTO t (name) VALUES (?)", ("a",)).lastrowid == 1  # still in its own schema
    cut(new_db)
    with conn:
        conn.execute("INSERT INTO t (name) VALUES (?)", ("b",))
    cut(new_db)
    conn.executemany("INSERT INTO t (name) VALUES (?)", [("c",)])
    assert [r["name"] for r in conn.execute("SELECT name FROM books.t ORDER BY id")] == ["a", "b", "c"]


def test_cut_while_busy_fails_once_then_recovers(conn, new_db):
    cut(new_db)
    with pytest.raises(psycopg.OperationalError):  # may have reached the database, so it isn't repeated
        conn.execute("INSERT INTO t (name) VALUES (?)", ("a",))
    assert conn.execute("SELECT count(*) FROM t").fetchone()[0] == 0


def test_a_half_done_save_is_undone_not_finished_elsewhere(conn, new_db, monkeypatch):
    idle(monkeypatch)
    with pytest.raises(psycopg.OperationalError):
        with conn:
            conn.execute("INSERT INTO t (name) VALUES (?)", ("a",))
            cut(new_db)
            conn.execute("INSERT INTO t (name) VALUES (?)", ("b",))
    assert conn.execute("SELECT count(*) FROM t").fetchone()[0] == 0


def test_the_pool_keeps_its_places_while_the_database_is_down(conn, monkeypatch):
    pool = db.Pool(conn, size=1)

    def down():
        raise psycopg.OperationalError("Connection refused")
    with monkeypatch.context() as m:
        m.setattr(conn, "clone", down)
        for _ in range(3):  # used to wait for ever on the second
            with pytest.raises(psycopg.OperationalError):
                pool.get()
    again = pool.get()
    assert again.execute("SELECT 1").fetchone()[0] == 1
    again.close()


def test_someone_waiting_for_a_place_gets_one_when_another_fails():
    entered, fail = threading.Event(), threading.Event()

    class First:
        def clone(self):
            if not entered.is_set():
                entered.set()
                fail.wait(5)
                raise psycopg.OperationalError("Connection refused")
            return "connected"
    pool = db.Pool(First(), size=1)
    with ThreadPoolExecutor(2) as ex:
        one = ex.submit(pool.get)
        entered.wait(5)
        two = ex.submit(pool.get)  # no place left, so it waits
        fail.set()
        with pytest.raises(psycopg.OperationalError):
            one.result(5)
        assert two.result(5) == "connected"


def test_both_businesses_sign_in_and_work_after_a_cut(new_db, env, monkeypatch):
    idle(monkeypatch)
    app = server.build_app(new_db)
    before = {key: sign_in(app, who, key) for who, key in ((SKH, "skh"), (ACE, "ace"))}
    for c in before.values():
        assert c.get("/admin/api/business").status_code == 200
    assert cut(new_db) >= 4
    for who, key in ((SKH, "skh"), (ACE, "ace")):
        assert before[key].get("/admin/api/business").status_code == 200  # still signed in
        cut(new_db)
        assert sign_in(app, who, key).get("/admin/api/cars").status_code == 200
        cut(new_db)
        r = before[key].post("/admin/api/auth/login", json={"email": "nobody@test.local", "password": "x"})
        assert r.status_code == 401  # looks the person up in the database; this was the 500
