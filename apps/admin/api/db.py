"""PostgreSQL connection for the admin, shaped like the sqlite3 API the accounting code is written
against: conn.execute(sql, params) with ? placeholders, rows readable by name or position,
cursor.lastrowid, `with conn:` as a transaction.

All admin tables live in their own schema (default "admin"), so they never mix with the website's
Prisma tables in the same database.
"""
import re
import time
from datetime import date, datetime
from decimal import Decimal

import psycopg
from psycopg import sql as pgsql

_INSERT = re.compile(r"^\s*INSERT\b", re.I)


class Row(tuple):
    """A result row: row["column"], row[0], dict(row) and tuple unpacking all work."""

    def __new__(cls, values, names):
        row = super().__new__(cls, values)
        row._names = names
        return row

    def keys(self):
        return list(self._names)

    def __getitem__(self, key):
        if isinstance(key, str):
            try:
                return tuple.__getitem__(self, self._names.index(key))
            except ValueError:
                raise KeyError(key) from None
        return tuple.__getitem__(self, key)

    def get(self, key, default=None):
        return self[key] if key in self._names else default


def _row_factory(cursor):
    names = [d.name for d in cursor.description] if cursor.description else []
    return lambda values: Row(values, names)


def _param(v):
    # SQLite stored everything as text; keep the same values going in.
    if isinstance(v, bool):
        return int(v)
    if isinstance(v, (datetime, date)):
        return v.isoformat()
    if isinstance(v, Decimal):
        return str(v)
    return v


def _translate(query: str) -> str:
    """? placeholders -> %s (a literal % in SQL becomes %%)."""
    return query.replace("%", "%%").replace("?", "%s")


class Cursor:
    def __init__(self, cur, lastrowid=None):
        self._cur = cur
        self.lastrowid = lastrowid
        self.rowcount = cur.rowcount

    def fetchone(self):
        return self._cur.fetchone() if self._cur.description else None

    def fetchall(self):
        return self._cur.fetchall() if self._cur.description else []

    def __iter__(self):
        return iter(self.fetchall())


# The database sleeps when nobody is using it and takes a few seconds to wake, just like the admin.
WAKE_SECONDS = 30
IDLE_SECONDS = 5  # a connection unused for longer than this is checked before it is used again
_WAKING = re.compile(r"starting up|shutting down|closed the connection|refused|timed? ?out|timeout expired|unreachable", re.I)


def _open(url: str):
    """Connect, waiting for a database that is still waking up. Anything else that's wrong, such as a
    bad password, fails straight away."""
    end = time.monotonic() + WAKE_SECONDS
    while True:
        try:
            return psycopg.connect(url, autocommit=True, row_factory=_row_factory, connect_timeout=10,
                                   tcp_user_timeout=10000)  # notice within 10 seconds if the other end has gone
        except psycopg.OperationalError as e:
            if not _WAKING.search(str(e)) or time.monotonic() >= end:
                raise
            time.sleep(0.5)


class Connection:
    def __init__(self, url: str, schema: str = "admin", before=None):
        self.schema = schema
        self.url = url
        self._pg = _open(url)
        self._used = time.monotonic()
        self._tx = []
        if before:  # e.g. site.register: runs before anything here is created
            try:
                before(self)
            except BaseException:
                self._pg.close()
                raise
        self._pg.execute(pgsql.SQL("CREATE SCHEMA IF NOT EXISTS {}").format(pgsql.Identifier(schema)))
        self._use_schema(self._pg)

    def _use_schema(self, pg) -> None:
        pg.execute(pgsql.SQL("SET search_path TO {}").format(pgsql.Identifier(self.schema)))

    def _live(self):
        """The connection to run something on. The database cuts every connection when it sleeps or restarts,
        so one that has been idle is tried with a harmless query first, and replaced if it's dead. Nothing
        is ever run twice, and a transaction that loses its connection fails as a whole."""
        if not self._tx:
            if self.healthy and time.monotonic() - self._used > IDLE_SECONDS:
                try:
                    self._pg.execute("SELECT 1")
                except psycopg.OperationalError:
                    self._pg.close()
            if not self.healthy:
                self._pg.close()
                pg = _open(self.url)
                try:
                    self._use_schema(pg)
                except BaseException:
                    pg.close()
                    raise
                self._pg = pg
        self._used = time.monotonic()
        return self._pg

    def execute(self, query: str, params=()):
        params = tuple(_param(p) for p in params)
        q = _translate(query)
        returning = _INSERT.match(q) and "RETURNING" not in q.upper()
        cur = self._live().execute(q + " RETURNING *" if returning else q, params or None)
        lastrowid = None
        if returning and cur.description:
            first = cur.fetchone()
            lastrowid = first.get("id") if first else None
        return Cursor(cur, lastrowid)

    def executemany(self, query: str, seq):
        with self._live().cursor() as cur:
            cur.executemany(_translate(query), [tuple(_param(p) for p in params) for params in seq])

    def executescript(self, script: str):
        self._live().execute(script)

    def commit(self):  # autocommit, or committed when `with conn:` ends
        pass

    def close(self):
        self._pg.close()

    @property
    def healthy(self) -> bool:
        """False once the server has dropped the connection (e.g. after a long idle)."""
        return not (self._pg.closed or self._pg.broken)

    def clone(self) -> "Connection":
        """Another connection to the same database and schema (for the request pool)."""
        other = Connection(self.url, self.schema)
        for name, value in vars(self).items():  # carry extras set by core.connect: biz, files_dir
            if name not in ("_pg", "_tx", "_used", "schema", "url"):
                setattr(other, name, value)
        return other

    # `with conn:` runs the block as one transaction (nested blocks join the outer one).
    def __enter__(self):
        tx = self._live().transaction()
        tx.__enter__()
        self._tx.append(tx)
        return self

    def __exit__(self, *exc):
        return self._tx.pop().__exit__(*exc)


class Pool:
    """A few connections shared by the web workers, so requests run side by side instead of
    queueing for one. Connections are opened when first needed."""

    def __init__(self, first: Connection, size: int = 4):
        import queue
        self._first, self._free, self._size, self._made = first, queue.Queue(), size, 0
        import threading
        self._made_lock = threading.Lock()

    def get(self) -> Connection:
        """One that has dropped replaces itself when it's next used."""
        import queue
        wait = 0
        while True:
            try:
                return self._free.get(timeout=wait) if wait else self._free.get_nowait()
            except queue.Empty:
                wait = 1  # look again now and then: a place may have been given back below
            with self._made_lock:
                if self._made >= self._size:
                    continue
                self._made += 1
            try:
                return self._first.clone()
            except BaseException:  # the database is down: give the place back, or the pool would run dry
                with self._made_lock:
                    self._made -= 1
                raise

    def put(self, conn: Connection) -> None:
        self._free.put(conn)


def connect(url: str, schema: str = "admin", before=None) -> Connection:
    return Connection(url, schema, before)
