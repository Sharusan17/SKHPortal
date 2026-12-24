"""Two businesses, one set of code: names and links per business, and the lock that keeps their databases apart."""
import os
import uuid

import psycopg
import pytest

import core
import site_info as site

URL = os.environ.get("DEALER_TEST_DATABASE_URL")
needs_db = pytest.mark.skipif(not URL, reason="needs DEALER_TEST_DATABASE_URL")


@pytest.fixture(autouse=True)
def clean_env(monkeypatch):
    for k in ("BUSINESS", "ACE_URL", "ADMIN_DB_SCHEMA"):
        monkeypatch.delenv(k, raising=False)


def test_skh_is_the_default_and_keeps_its_links():
    assert site.info() == {"business": "skh", "title": "SKH Admin", "website": True, "website_home": "/prestige",
                           "reply_name": "ACE Prestige Motors"}
    assert site.website_path("/stock/a") == "/prestige/stock/a"


def test_ace_has_its_own_name_and_links(monkeypatch):
    monkeypatch.setenv("BUSINESS", "ACE")
    assert site.info()["title"] == "ACE Admin" and site.info()["website_home"] == "/"
    assert site.website_path("/stock/a") == "/stock/a"


def test_skh_stops_running_the_car_website_once_ace_has_its_own(monkeypatch):
    monkeypatch.setenv("ACE_URL", "https://ace.example")
    assert not site.website_here() and site.info()["reply_name"] == "SKH Inc"


def test_an_unknown_business_is_refused(monkeypatch):
    monkeypatch.setenv("BUSINESS", "acme")
    with pytest.raises(RuntimeError, match="BUSINESS must be"):
        site.business()


@pytest.fixture
def new_db():
    """A brand new, empty database."""
    name = f"lock_{uuid.uuid4().hex[:10]}"
    with psycopg.connect(URL, autocommit=True) as c:
        c.execute(f'CREATE DATABASE "{name}"')
    yield URL.rsplit("/", 1)[0] + "/" + name
    with psycopg.connect(URL, autocommit=True) as c:
        c.execute(f'DROP DATABASE "{name}" WITH (FORCE)')


def tables(url):
    with psycopg.connect(url) as c:
        return c.execute("SELECT table_schema, table_name, column_name FROM information_schema.columns WHERE table_schema "
                         "NOT IN ('pg_catalog', 'information_schema') ORDER BY 1, 2, 3").fetchall()


@needs_db
@pytest.mark.parametrize("first, second", [("skh", "ace"), ("ace", "skh")])
def test_the_other_business_cannot_open_a_marked_database(new_db, tmp_path, monkeypatch, first, second):
    monkeypatch.setenv("BUSINESS", first)
    core.connect(new_db, files_dir=tmp_path).close()
    core.connect(new_db, files_dir=tmp_path).close()  # its own business can come back
    before = tables(new_db)
    monkeypatch.setenv("BUSINESS", second)
    with pytest.raises(RuntimeError, match=f"belongs to {first.upper()}"):
        core.connect(new_db, schema="other", files_dir=tmp_path)
    assert tables(new_db) == before


@needs_db
@pytest.mark.parametrize("ddl", ["CREATE SCHEMA admin; CREATE TABLE admin.business (id INT)",
                                 'CREATE TABLE public."Vehicle" (id TEXT)'])
def test_only_skh_may_take_an_unmarked_database_with_data(new_db, tmp_path, monkeypatch, ddl):
    with psycopg.connect(new_db, autocommit=True) as c:
        c.execute(ddl)
    before = tables(new_db)
    monkeypatch.setenv("BUSINESS", "ace")
    with pytest.raises(RuntimeError, match="already holds"):
        core.connect(new_db, files_dir=tmp_path)
    assert tables(new_db) == before
