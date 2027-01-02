"""JSON API over core.py for the React front end, which it also serves from web/dist."""
import hashlib
import hmac
import io
import json
import os
import re
import threading
import time
from datetime import date
from pathlib import Path

import pandas as pd
from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.encoders import jsonable_encoder
from fastapi.responses import FileResponse, JSONResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles
from starlette.concurrency import run_in_threadpool
from PIL import Image
from pydantic import BaseModel

import auth as admin_auth
import core
import db as dbconn
import bank_pdf
import lookup_store
import lookups
import users
import alerts
import vehicle_facts
import email_signature
import flags
import dealer
import investments
import jobs
import business_profiles
import car_history
import car_photos
import listings
import live
import site_info as site
import site_settings
import sold_cars
import reviews
import web_inbox
import service_invoices

load_dotenv(Path(__file__).resolve().parent.parent / ".env")
DIST = Path(__file__).resolve().parent.parent / "web" / "dist"


def plural(n: int, word: str) -> str:
    return f"{n} {word}{'' if n == 1 else 's'}"


def money(v) -> str:
    return f"£{v:,.2f}"


def bad(msg: str, status: int = 400):
    raise HTTPException(status, msg)


# ---------------------------------------------------------------- request bodies

class LoginIn(BaseModel):
    email: str = ""
    password: str = ""


class BusinessIn(BaseModel):
    company_number: str = ""
    company_name: str = ""
    company_status: str = ""
    registered_office: str = ""
    sic_codes: str = ""
    incorporation_date: str = ""
    directors: str = ""
    vrn: str = ""
    stagger: str = "MAR"
    vat_reg_date: date | None = None
    accounting_scheme: str = core.ACCOUNTING_SCHEMES[0]
    uses_margin_scheme: bool = True
    trading_name: str = ""
    email: str = ""
    phone: str = ""
    sort_code: str = ""
    account_no: str = ""
    invoice_start: int | None = None
    stock_start: int | None = None
    year_end: str = ""
    owner_name: str = ""  # who uses the admin: the Home page greets them by name


class CarIn(BaseModel):
    reg: str
    make_model: str = ""
    scheme: str = core.MARGIN
    purchase_date: date
    purchase_price: float
    purchase_vat: float | None = None
    purchase_invoice_no: str = ""
    seller_name: str = ""
    colour: str = ""
    first_reg: date | None = None
    mileage: str = ""
    buyer_fee: float | None = None  # an auction's fee, with the VAT shown on it if any
    buyer_fee_vat: float | None = None


class CarsSave(BaseModel):
    rows: list[dict]
    shown_ids: list[int]


class SaleIn(BaseModel):
    sale_date: date
    sale_price: float
    px_allowance: float | None = None
    px_reg: str = ""
    px_make_model: str = ""


class PreviewIn(BaseModel):
    car_id: int
    sale_price: float


class TxnEdit(BaseModel):
    id: int
    category: str
    vat: float | None = None
    notes: str = ""
    date: str | None = None         # blank keeps the date as imported
    description: str | None = None  # blank keeps the description as imported


class Rule(BaseModel):
    keyword: str
    category: str


class FiledIn(BaseModel):
    filed_on: date


class ExpenseIn(BaseModel):
    date: date
    description: str
    amount: float
    expense_type: str
    paid_by: str = "Cash"
    vat: float | None = None
    car_id: int | None = None
    notes: str = ""
    refund: bool = False


class CreditNoteIn(BaseModel):
    kind: str
    credit_date: date
    amount: float | None = None
    reason: str = ""


class PaymentIn(BaseModel):
    paid_on: date
    amount: float
    method: str = ""
    note: str = ""


# ---------------------------------------------------------------- app

def create_app(db_path: str | None = None, auth: "admin_auth.Auth | None" = None,
               biz: site.Business | None = None, used_elsewhere=lambda email: "") -> FastAPI:
    """One business's admin API and page. With `auth`, every /api call except signing in needs the session
    cookie; build_app (what runs online) always passes it."""
    app = FastAPI(title="VAT Return", docs_url=None, redoc_url=None, openapi_url=None)
    conn = core.connect(db_path, biz=biz)
    core.tidy_saved_logo(conn, core.logo_file(conn))  # a logo from before the tidy-up, once
    lock = threading.Lock()  # guards `conn`, the first connection (sign-in and user admin)
    users.ensure(conn)
    alerts.ensure(conn, auth.email if auth else None)
    flags.ensure(conn)
    dealer.ensure(conn)
    jobs.ensure(conn)
    investments.ensure(conn)
    business_profiles.ensure(conn)
    service_invoices.ensure(conn)
    sold_cars.ensure(conn)
    car_history.ensure(conn)
    try:
        listings.fill_specs(conn)
    except Exception as e:  # the admin must start even if the website's tables can't be written
        print(f"website specs failed: {e}", flush=True)
    saved_lookups = lookup_store.Store(conn)
    # Page requests each borrow one of a few connections, so they run side by side.
    pool = dbconn.Pool(conn, size=max(1, int(os.environ.get("ADMIN_DB_POOL", "4"))))

    # Who's signed in and the user permissions are read on every request; keep them for a few
    # seconds so a page that makes many requests doesn't look them up each time.
    CACHE_SECONDS = 15
    seen: dict[str, tuple[float, object]] = {}

    def cached(key: str, load):
        hit = seen.get(key)
        if hit and time.monotonic() - hit[0] < CACHE_SECONDS:
            return hit[1]
        value = load()
        seen[key] = (time.monotonic(), value)
        return value

    def forget() -> None:
        """Call after users or permissions change, so the next request sees it."""
        seen.clear()

    # ---------------------------------------------------------------- sign in
    changes = live.Changes()
    open_paths = {"/api/auth/login", "/api/auth/me", "/api/auth/logout", "/api/version"}
    OWNER = {"email": "", "first_name": "Owner", "last_name": "", "name": "Owner", "role": "admin", "owner": True}

    def person_of(request: Request) -> dict | None:
        """Who is making this request: an admin's approved change being applied, the signed-in
        person, or (with sign-in switched off, as in local tests) the owner."""
        actor = request.scope.get("skh_actor")
        if actor:
            return actor
        if auth is None:
            return OWNER
        email = auth.session_email(request.cookies.get(admin_auth.COOKIE))
        if not email:
            return None

        def load():
            with lock:
                return users.who(conn, auth, email)
        return cached(f"who:{email}", load)

    def current_permissions() -> dict:
        def load():
            with lock:
                return users.permissions(conn)
        return cached("permissions", load)

    def local_path(request: Request) -> str:
        path, root = request.scope["path"], request.scope.get("root_path", "")
        return path[len(root):] if root and path.startswith(root) else path

    def client_id(request: Request) -> str:
        fwd = request.headers.get("x-forwarded-for", "")
        return fwd.split(",")[0].strip() or (request.client.host if request.client else "unknown")

    @app.middleware("http")
    async def log_slow(request: Request, call_next):
        """Write any request slower than half a second to the log (Railway: the service's Logs)."""
        t = time.perf_counter()
        response = await call_next(request)
        ms = (time.perf_counter() - t) * 1000
        if ms > 500:
            print(f"slow request: {request.method} {local_path(request)} took {ms:.0f} ms", flush=True)
        return response

    @app.middleware("http")
    async def require_login(request: Request, call_next):
        """Signed in, and allowed: admins do anything; a user's changes to the accounts are held for approval."""
        path = local_path(request)
        if not path.startswith("/api/") or path in open_paths or path.startswith("/api/public/"):
            return await call_next(request)
        # Database work happens in a worker thread, never on the event loop, so one slow
        # request can't hold up every other one.
        person = await run_in_threadpool(person_of, request)
        if person is None:
            return JSONResponse({"detail": "Please sign in."}, status_code=401)
        perms = await run_in_threadpool(current_permissions)
        action, why = users.decide(person, request.method, path, perms)
        if action == "deny":
            return JSONResponse({"detail": why}, status_code=403)
        if action == "queue":
            body = await request.body()

            def put_in_queue():
                with lock:
                    return users.queue(conn, person, request.method, path, request.url.query,
                                       request.headers.get("content-type", ""), body)
            req = await run_in_threadpool(put_in_queue)
            live.request_made(pool, person, req)
            return JSONResponse({"pending": True, "request": req,
                                 "message": f"Sent to an admin for approval: {req['summary']}."}, status_code=202)
        return await call_next(request)

    @app.middleware("http")
    async def count_changes(request: Request, call_next):
        """Anything saved is counted, so other open pages know to load again (see live.py)."""
        response = await call_next(request)
        path = local_path(request)
        if (request.method not in ("GET", "HEAD", "OPTIONS") and response.status_code < 400
                and path.startswith("/api/") and not path.startswith("/api/me/") and not users.is_lookup(request.method, path)):
            changes.add(live.tab_of(request))
        return response

    @app.get("/api/auth/me")
    def auth_me(request: Request):
        person = person_of(request)
        if auth is None:
            base = {"signed_in": True, "required": False}
        else:
            base = {"signed_in": person is not None, "required": True, "configured": auth.configured}
        if person is None:  # the sign-in page wears the look of the business this address belongs to
            here = site.only_business(request.headers.get("x-forwarded-host") or "")
            if here != conn.biz.key:  # one address for every business
                return {**base, "site": {"title": site.PORTAL}}
            return {**base, "site": {"title": conn.biz.title, "business": here}}
        base["site"] = site.info(conn.biz)
        if person["role"] == "marketer":  # only who they are: no counts from the rest of the admin
            return {**base, "user": person, "pages": users.MARKETER_PAGES}
        with lock:
            pending = users.pending_count(conn, person)
            perms = users.permissions(conn)
            flag_counts = flags.counts(conn, person.get("email") or "")
            made = email_signature.used_by(conn.biz)  # ACE's is filled in for them; at SKH they write their own
            person = {**person, "signature": email_signature.text(conn, person) if made else users.signature(conn, person.get("email")),
                      "signature_made": made}
        return {**base, "user": person, "pending_requests": pending, "permissions": perms, "flags": flag_counts,
                "pages": None if person["role"] == "admin" else users.USER_PAGES}

    def password_hash(email: str) -> str | None:
        """The stored hash this email signs in with here: the owner's, or an active user's."""
        if auth is None:
            return None
        if auth.is_owner(email):
            return auth.password_hash
        with lock:
            account = users.get_by_email(conn, email)
        return account["password_hash"] if account and account["active"] else None

    def has_account(email: str) -> bool:
        with lock:
            return users.get_by_email(conn, email) is not None

    app.state.password_hash, app.state.has_account = password_hash, has_account  # for Portal, which signs people in

    @app.post("/api/auth/logout")
    def auth_logout():
        res = JSONResponse({"ok": True})
        res.delete_cookie(admin_auth.COOKIE, path="/admin")
        return res

    # ---------------------------------------------------------------- people and approvals

    def me(request: Request) -> dict:
        person = person_of(request)
        if person is None:
            bad("Please sign in.", 401)
        return person

    @app.post("/api/me/password")
    def change_password(body: dict, request: Request):
        person = me(request)
        if person.get("owner"):
            bad("The owner's password is set on Railway (ADMIN_PASSWORD_HASH): run python api/auth.py for a new one.")
        try:
            with lock:
                users.change_own_password(conn, person["email"], body.get("current", ""), body.get("new", ""))
        except ValueError as e:
            bad(str(e))
        return {"message": "Password changed."}

    @app.get("/api/me/signature")
    def show_signature(request: Request):
        person = me(request)
        with lock:
            return {"html": email_signature.preview(conn, person) if email_signature.used_by(conn.biz) else ""}

    @app.post("/api/me/signature")
    def change_signature(body: dict, request: Request):
        person = me(request)
        if email_signature.used_by(conn.biz):
            bad("Your signature is filled in for you.")
        try:
            with lock:
                text = users.set_signature(conn, person.get("email"), body.get("signature"))
        except ValueError as e:
            bad(str(e))
        return {"message": "Signature saved." if text else "Signature cleared.", "signature": text}

    @app.get("/api/users")
    def list_people():
        with lock:
            return {"users": jsonable_encoder(users.list_users(conn)), "roles": users.ROLES,
                    "permissions": users.permissions(conn), "permission_labels": users.PERMISSIONS,
                    "owner_email": auth.email if auth else "", "min_password": users.MIN_PASSWORD,
                    "owner": users.owner_name(conn)}

    @app.put("/api/owner")
    def set_owner(body: dict):
        """The owner's name (shown on Users, Home, comments). Email and password stay on Railway."""
        try:
            with lock:
                o = users.set_owner_name(conn, body.get("first_name", ""), body.get("last_name", ""))
        except ValueError as e:
            bad(str(e))
        forget()
        return {**o, "message": f"Owner's name saved: {o['name']}."}

    @app.post("/api/users")
    def add_person(body: dict):
        other = used_elsewhere(str(body.get("email") or "").strip().lower())
        if other:
            bad(f"That email already signs in to {other}. Use a different one: each email opens one business.")
        try:
            with lock:
                u = users.create_user(conn, body, auth.email if auth else "")
            forget()
        except ValueError as e:
            bad(str(e))
        return {**jsonable_encoder(u), "message": f"{u['name']} can now sign in with {u['email']}."}

    @app.patch("/api/users/{user_id}")
    def change_person(user_id: int, body: dict, request: Request):
        try:
            with lock:
                u = users.update_user(conn, user_id, body, me(request)["email"])
            forget()  # e.g. a switched-off user is signed out straight away
        except ValueError as e:
            bad(str(e))
        return {**jsonable_encoder(u), "message": f"Saved {u['name']}."}

    @app.put("/api/settings/permissions")
    def set_permissions(body: dict):
        with lock:
            perms = users.set_permissions(conn, body)
        forget()
        return {"permissions": perms, "message": "Saved what users can do."}

    @app.get("/api/approvals")
    def approvals(request: Request, status: str = ""):
        person = me(request)
        with lock:
            return jsonable_encoder(users.list_requests(conn, person, status or None))

    async def apply_change(req: dict, admin: dict) -> tuple[int, dict]:
        """Run a held change now, as the approving admin, through the app itself (same checks,
        same code as if the admin had done it). Returns the status and the JSON reply."""
        body = users.body_of(req)
        scope = {
            "type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": req["method"],
            "scheme": "http", "path": req["path"], "raw_path": req["path"].encode(), "root_path": "",
            "query_string": (req["query"] or "").encode(), "client": ("127.0.0.1", 0), "server": ("internal", 80),
            "headers": [(b"content-type", (req["content_type"] or "").encode()),
                        (b"content-length", str(len(body)).encode())],
            "skh_actor": admin,
        }
        sent = {"done": False}

        async def receive():
            if sent["done"]:
                return {"type": "http.disconnect"}
            sent["done"] = True
            return {"type": "http.request", "body": body, "more_body": False}

        reply = {"status": 500, "chunks": []}

        async def send(message):
            if message["type"] == "http.response.start":
                reply["status"] = message["status"]
            elif message["type"] == "http.response.body":
                reply["chunks"].append(message.get("body", b""))

        await app(scope, receive, send)
        raw = b"".join(reply["chunks"])
        try:
            data = json.loads(raw) if raw else {}
        except ValueError:
            data = {}
        return reply["status"], data if isinstance(data, dict) else {}

    @app.get("/api/approvals/{request_id}/data")
    def approval_data(request_id: int, request: Request):
        """What the user sent, as data (admins only): to preview an invoice or amend it first."""
        if me(request)["role"] != "admin":
            bad("Only an admin can do that.", 403)
        with lock:
            req = users.get_request(conn, request_id)
        if not req:
            bad("Request not found.", 404)
        data = None
        if "application/json" in (req["content_type"] or "") and req.get("body"):
            try:
                data = json.loads(users.body_of(req))
            except ValueError:
                data = None
        return jsonable_encoder({"id": req["id"], "method": req["method"], "path": req["path"],
                                 "status": req["status"], "summary": req["summary"], "data": data})

    @app.post("/api/approvals/{request_id}/approve")
    async def approve(request_id: int, request: Request):
        """Approve a held change as it is, or with the admin's amended version ({"data": {...}},
        for changes sent as JSON, e.g. an invoice edited on the invoice form before approving)."""
        admin = me(request)
        raw = await request.body()
        amended = None
        if raw:
            try:
                amended = (json.loads(raw) or {}).get("data")
            except (ValueError, AttributeError):
                bad("That amended version couldn't be read.")
        with lock:
            req = users.get_request(conn, request_id)
        if not req or req["status"] != "pending":
            bad("That request isn't waiting any more.", 409)
        if amended is not None:
            if "application/json" not in (req["content_type"] or ""):
                bad("Only changes made in a form can be amended.")
            import base64 as _b64
            req = {**req, "body": _b64.b64encode(json.dumps(amended).encode()).decode()}
        status, data = await apply_change(req, admin)
        if status >= 400:
            # Leave it waiting, so it can be looked at or rejected; say why it didn't go through.
            bad(f"Couldn't apply it: {data.get('detail') or f'error {status}'}", 409)
        with lock:
            users.close_request(conn, request_id, "approved", admin,
                                ("Amended by the admin before approving. " if amended is not None else "")
                                + (data.get("message") or ""))
        return {"message": f"{'Amended and approved' if amended is not None else 'Approved'}: {req['summary']}.",
                "result": data}

    @app.post("/api/approvals/{request_id}/reject")
    def reject(request_id: int, body: dict, request: Request):
        admin = me(request)
        with lock:
            req = users.get_request(conn, request_id)
            if not req or req["status"] != "pending":
                bad("That request isn't waiting any more.", 409)
            users.close_request(conn, request_id, "rejected", admin, str(body.get("note") or ""))
        return {"message": f"Rejected: {req['summary']}."}
    hmrc_confirmed: set[str] = set()  # VRNs HMRC has confirmed while the server has been running

    def db():
        c = pool.get()
        try:
            yield c
        finally:
            pool.put(c)

    def biz(conn) -> dict:
        b = core.get_business(conn)
        if not b:
            bad("Set up the business first.", 409)
        return b

    def quarter(conn, q: str) -> core.Quarter:
        try:
            start = date.fromisoformat(q)
        except ValueError:
            bad("Unknown quarter.")
        return core.quarter_for(start, biz(conn)["stagger"])

    def csv_response(data: bytes, name: str, kind: str = "text/csv") -> Response:
        return Response(data, media_type=kind,
                        headers={"Content-Disposition": f'attachment; filename="{name}"'})

    # ---------------------------------------------------------------- reference data

    # The code and web page as they were when this server started. If either changes on disk, the
    # running server is out of date (it doesn't reload), so the page asks for a restart.
    here = Path(__file__).parent
    watched = [here / "core.py", here / "server.py", DIST / "index.html"]
    stamp = lambda: [f.stat().st_mtime if f.exists() else 0 for f in watched]  # noqa: E731
    started = stamp()

    @app.get("/api/version")
    def version():
        return {"stale": stamp() != started}

    @app.get("/api/meta")
    def meta():
        return {
            "categories": core.CATEGORIES, "uncategorised": core.UNCATEGORISED,
            # so a screen can fill the default VAT the moment a category is picked (see core.default_vat)
            "vat_categories": sorted(core.VAT_CATEGORIES), "expense_categories": sorted(core.EXPENSE_CATEGORIES),
            "car_sale": core.CAR_SALE, "exclude": core.EXCLUDE,
            "other_sale_categories": [core.OTHER_SALE_VAT, core.OTHER_SALE_NO_VAT],
            "expense_vat": core.EXPENSE_VAT, "car_schemes": core.CAR_SCHEMES,
            "staggers": core.STAGGERS, "accounting_schemes": core.ACCOUNTING_SCHEMES,
            "box_labels": core.BOX_LABELS, "receipt_types": core.RECEIPT_TYPES,
            "starter_rules": core.STARTER_RULES, "today": date.today(),
            "car_statuses": core.CAR_STATUSES, "car_stages": core.CAR_STAGES,
            "expense_types": [{"name": k, "vat": v == core.EXPENSE_VAT} for k, v in core.EXPENSE_TYPES.items()],
            "paid_by": core.PAID_BY,
            "lookups": {"companies_house": lookups.companies_house_available(),
                        "hmrc": lookups.hmrc_available(), "hmrc_sandbox": lookups.hmrc_sandbox(),
                        "dvla": lookups.dvla_available(), "mot": lookups.mot_available(),
                        "vdg": lookups.vdg_available(), "vdg_prices": lookups.VDG_PRICES,
                        "vdg_pence": lookups.VDG_PENCE},
        }

    # ---------------------------------------------------------------- business

    @app.get("/api/business")
    def get_business(conn=Depends(db)):
        b = core.get_business(conn)
        if b:
            b["uses_margin_scheme"] = bool(b.get("uses_margin_scheme"))
            b["vrn_formatted"] = core.format_vrn(b["vrn"])
            b["numbers_locked"] = core.has_invoices(conn)
            b["next_invoice_no"] = core.next_invoice_no(conn)
            b["next_stock_no"] = core.next_stock_no(conn)
            b["has_logo"] = core.logo_file(conn).exists()
        return b

    @app.put("/api/business")
    def save_business(body: BusinessIn, conn=Depends(db)):
        vrn = core.normalise_vrn(body.vrn)
        problems = []
        if not body.company_name.strip():
            problems.append("Company name is required.")
        if not core.vrn_shape_ok(vrn):
            problems.append("VAT number must be 9 digits (or 12 with a branch code).")
        elif not core.vrn_checksum_ok(vrn) and vrn not in hmrc_confirmed:
            problems.append("VAT number fails the check-digit test. Verify it with HMRC or correct it.")
        if not body.vat_reg_date:
            problems.append("VAT effective registration date is required.")
        if body.stagger not in core.STAGGERS:
            problems.append("Pick a VAT stagger.")
        if problems:
            bad(" ".join(problems))
        data = {k: v.strip() if isinstance(v, str) else v for k, v in body.model_dump().items()}
        data["company_number"] = lookups.normalise_company_number(data["company_number"])
        data["vrn"] = vrn
        data["vat_reg_date"] = body.vat_reg_date.isoformat()
        data["uses_margin_scheme"] = 1 if body.uses_margin_scheme else 0
        if data["year_end"] and not re.fullmatch(r"(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])", data["year_end"]):
            bad("Enter the year end as month and day, e.g. 03-31.")
        for f in ("invoice_start", "stock_start"):
            if data[f] is not None and not 1 <= data[f] <= 9999:
                bad("Invoice and stock numbers run from 1 to 9999.")
        try:
            core.save_business(conn, data)
        except ValueError as e:
            bad(str(e))
        return get_business(conn)

    @app.get("/api/logo")
    def get_logo(conn=Depends(db)):
        logo = core.logo_file(conn)
        if not logo.exists():
            bad("No logo uploaded.", 404)
        return FileResponse(logo, headers={"Cache-Control": "no-store"})

    @app.post("/api/logo")
    def upload_logo(file: UploadFile = File(...), conn=Depends(db)):
        try:
            img = Image.open(io.BytesIO(file.file.read()))
            img.load()
        except Exception:  # anything PIL can't read
            bad("That file isn't an image. Upload a PNG or JPG logo.")
        logo = core.logo_file(conn)
        logo.parent.mkdir(parents=True, exist_ok=True)
        core.save_logo(core.tidy_logo(img), logo)
        if logo.resolve().is_relative_to(conn.files_dir.resolve()):  # keep it in the database too
            core.store_file(conn, logo)
        return {"message": "Logo saved and tidied. Re-generate any existing invoices to use it."}

    @app.get("/api/vrn-check")
    def vrn_check(vrn: str):
        v = core.normalise_vrn(vrn)
        return {"vrn": v, "shape_ok": core.vrn_shape_ok(v), "checksum_ok": core.vrn_checksum_ok(v),
                "hmrc_confirmed": v in hmrc_confirmed, "formatted": core.format_vrn(v)}

    @app.post("/api/lookup/companies-house")
    def ch_lookup(body: dict):
        try:
            return lookups.companies_house_lookup(body.get("company_number", ""))
        except lookups.LookupFailed as e:
            bad(str(e))

    @app.post("/api/lookup/hmrc")
    def hmrc_lookup(body: dict):
        try:
            result = lookups.hmrc_check_vat_number(body.get("vrn", ""))
        except lookups.LookupFailed as e:
            bad(str(e))
        hmrc_confirmed.add(core.normalise_vrn(result["vrn"]))
        name = body.get("company_name") or ""
        result["name_matches"] = not name or lookups.names_match(result["name"], name)
        return result

    # ---------------------------------------------------------------- quarters and return

    @app.get("/api/quarters")
    def quarters(conn=Depends(db)):
        b, today = biz(conn), date.today()
        reg = core.business_start(b) or core.to_date(b["vat_reg_date"])
        qs = core.recent_quarters(b["stagger"], today, reg) or [core.quarter_for(reg, b["stagger"])]
        out = []
        for q in qs:
            deadline, filing = core.filing_deadline(q), core.get_filing(conn, q)
            if filing:
                status = "filed"
            elif q.contains(today):
                status = "in_progress"
            elif today <= deadline:
                status = "due"
            else:
                status = "overdue"
            out.append({"id": q.start, "start": q.start, "end": q.end, "label": q.label,
                        "deadline": deadline, "status": status,
                        "filed_on": filing["filed_on"] if filing else None})
        return jsonable_encoder(out)

    @app.get("/api/return")
    def vat_return(q: str, conn=Depends(db)):
        qq = quarter(conn, q)
        r = core.calculate_return(conn, qq)
        p = core.quarter_progress(conn, qq)
        today = date.today()
        return jsonable_encoder({
            "quarter": {"id": qq.start, "label": qq.label, "start": qq.start, "end": qq.end},
            "deadline": core.filing_deadline(qq), "in_progress": qq.contains(today),
            "ended": today > qq.end, "filed_on": r.filed_on,
            "boxes": {n: r.box_str(n) for n in range(1, 10)}, "net": r.boxes[5],
            "registered": r.registered, "vat_from": r.vat_from,
            "warnings": r.warnings, "cars_sold": r.cars_sold, "detail": r.detail,
            "progress": {"total": p.total, "categorised": p.categorised,
                         "receipts_needed": p.receipts_needed, "receipts_attached": p.receipts_attached,
                         "money_in": p.money_in, "money_out": p.money_out, "fraction": p.fraction},
        })

    @app.post("/api/filing")
    def mark_filed(q: str, body: FiledIn, conn=Depends(db)):
        qq = quarter(conn, q)
        if date.today() <= qq.end:
            bad("You can file once the quarter has ended.")
        if body.filed_on > date.today():
            bad("The filing date can't be in the future.")
        try:
            core.mark_filed(conn, qq, body.filed_on)
        except ValueError as e:
            bad(str(e))
        return {"ok": True}

    @app.delete("/api/filing")
    def unmark_filed(q: str, conn=Depends(db)):
        core.unmark_filed(conn, quarter(conn, q))
        return {"ok": True}

    @app.get("/api/export/quarter.csv")
    def export_quarter(q: str, conn=Depends(db)):
        qq = quarter(conn, q)
        return csv_response(core.export_quarter_csv(conn, qq), f"vat_{qq.label.replace(' ', '_')}.csv")

    @app.get("/api/export/boxes.csv")
    def export_boxes(q: str, conn=Depends(db)):
        qq = quarter(conn, q)
        return csv_response(core.bridging_csv(core.calculate_return(conn, qq)),
                            f"vat_boxes_{qq.label.replace(' ', '_')}.csv")

    @app.get("/api/export/receipts.zip")
    def export_receipts(q: str, conn=Depends(db)):
        qq = quarter(conn, q)
        data = core.receipts_zip(conn, qq)
        if not data:
            bad("No receipts attached this quarter.", 404)
        return csv_response(data, f"receipts_{qq.label.replace(' ', '_')}.zip", "application/zip")

    @app.get("/api/backup.zip")
    def backup(conn=Depends(db)):
        return csv_response(core.backup_zip(conn), f"vat_backup_{date.today():%Y-%m-%d}.zip",
                            "application/zip")

    # ---------------------------------------------------------------- stock book

    @app.get("/api/cars")
    def cars(conn=Depends(db)):
        return jsonable_encoder(core.list_cars(conn))

    @app.post("/api/cars")
    def add_car(body: CarIn, conn=Depends(db)):
        if not body.reg.strip():
            bad("Enter the reg.")
        if body.purchase_price <= 0:
            bad("Enter the purchase price.")
        if body.scheme not in core.CAR_SCHEMES:
            bad("Pick Margin or Standard.")
        if body.scheme == core.STANDARD and not (body.purchase_vat or 0) > 0:
            bad("Enter the purchase VAT for a Standard car, or choose Margin.")
        fee, fee_vat = body.buyer_fee or 0, body.buyer_fee_vat or 0
        if fee < 0 or fee_vat < 0 or fee_vat > fee:
            bad("The buyer's fee VAT can't be more than the fee itself.")
        car_id = core.add_car(conn, body.reg, body.make_model, body.scheme, body.purchase_date,
                              body.purchase_price, body.purchase_vat if body.scheme == core.STANDARD else None,
                              purchase_invoice_no=body.purchase_invoice_no, seller_name=body.seller_name,
                              colour=body.colour, first_reg=body.first_reg, mileage=body.mileage)
        if fee:
            core.update_car(conn, car_id, {"buyer_fee": fee, "buyer_fee_vat": fee_vat})  # matches payments too
        else:
            core.match_car_payments(conn)
        return {"message": f"{body.reg.strip().upper()} added to stock.", "id": car_id}

    @app.put("/api/cars")
    def save_cars(body: CarsSave, conn=Depends(db)):
        try:
            n = core.save_cars(conn, body.rows, shown_ids=set(body.shown_ids))
        except ValueError as e:
            bad(str(e))
        core.match_car_payments(conn)
        return {"message": f"Stock book saved ({plural(n, 'car')} shown)."}

    def stock_car(conn, car_id: int) -> dict:
        car = next((c for c in core.list_cars(conn) if c["id"] == car_id), None)
        if not car:
            bad("Car not found.", 404)
        return car

    @app.post("/api/sale-preview")
    def sale_preview(body: PreviewIn, conn=Depends(db)):
        car = stock_car(conn, body.car_id)
        vat, margin, profit = core.sale_figures(car["scheme"], car["purchase_price"],
                                                car["purchase_vat"], core.dec(body.sale_price))
        return jsonable_encoder({"vat": vat, "margin": margin, "profit": profit})

    @app.post("/api/cars/{car_id}/sale")
    def record_sale(car_id: int, body: SaleIn, conn=Depends(db)):
        car = stock_car(conn, car_id)
        px = body.px_allowance or 0
        if body.sale_price <= 0:
            bad("Enter the sale price.")
        if car["purchase_date"] and body.sale_date < car["purchase_date"]:
            bad("The sale date is before the purchase date.")
        if px > 0 and not body.px_reg.strip():
            bad("Enter the part-ex car's reg.")
        if px > body.sale_price:
            bad("The part-ex allowance can't be more than the sale price, which should include it.")
        core.record_sale(conn, car_id, body.sale_date, body.sale_price, px or None,
                         body.px_reg, body.px_make_model)
        msg = f"{car['reg']} recorded as sold for {money(core.dec(body.sale_price))}."
        if px > 0:
            msg += f" {body.px_reg.strip().upper()} added to stock as a part-exchange."
        return {"message": msg}

    @app.get("/api/stock")
    def stock(conn=Depends(db)):
        return jsonable_encoder(core.car_overview(conn))

    @app.get("/api/home")
    def home(p: str = "", conn=Depends(db)):
        biz(conn)
        return jsonable_encoder(core.home_summary(conn, period=period(conn, p) if p else None))

    @app.patch("/api/cars/{car_id}")
    def update_car(car_id: int, body: dict, conn=Depends(db)):
        try:
            car = core.update_car(conn, car_id, body)
        except ValueError as e:
            bad(str(e))
        return {"message": f"{car['reg']} saved."}

    def look_up(request: Request, find, *args, again: bool = False, saved: bool = False):
        """Run a lookup: what's saved is used if it's still good, otherwise it's paid for and saved. `again`
        pays for an update; `saved` only shows what's saved (None if there's nothing) and never pays."""
        with lookup_store.asking(saved_lookups, me(request)["name"], "saved" if saved else "new" if again else ""):
            try:
                return find(*args)
            except lookups.LookupFailed as e:
                if saved:
                    return None
                bad(str(e))

    @app.get("/api/vehicle-lookup")
    def vehicle_lookup(request: Request, reg: str, only: str = ""):
        """only=name is the cheapest way to a make and model."""
        if only == "name":
            return jsonable_encoder(look_up(request, lookups.vehicle_name, reg))
        found = look_up(request, lookups.vehicle_lookup, reg)
        return jsonable_encoder({**found, "listing": listings.suggestions(found.get("details"), found.get("fuel"), found.get("engine_cc"))})

    # Vehicle Data Global (paid per lookup): model equipment for the listing's feature ticks, and values.
    @app.get("/api/vehicle-spec")
    def vehicle_spec(request: Request, reg: str, again: bool = False, saved: bool = False):
        return jsonable_encoder(look_up(request, lookups.vdg_spec, reg, again=again, saved=saved))

    @app.get("/api/vehicle-valuation")
    def vehicle_valuation(request: Request, reg: str, mileage: str = "", again: bool = False, saved: bool = False):
        find = lookups.saved_valuation if saved else lookups.vdg_valuation
        return jsonable_encoder(look_up(request, find, reg, mileage, again=again, saved=saved))

    @app.get("/api/vehicle-saved")
    def vehicle_saved(request: Request, reg: str, mileage: str = ""):
        """What each lookup would cost for this reg now, given what's already saved. Free."""
        return jsonable_encoder(look_up(request, lookups.saved_parts, reg, mileage))

    # Add a car: the parts picked (details, spec, valuation), in one go (paid).
    @app.get("/api/vehicle-everything")
    def vehicle_everything(request: Request, reg: str, mileage: str = "", parts: str = ",".join(lookups.PARTS)):
        found = look_up(request, lookups.everything, reg, mileage, parts.split(","))
        found["listing"] = listings.suggestions(found.get("details"), found.get("fuel"), found.get("engine_cc"))
        return jsonable_encoder(found)

    # Both of these are paid.
    @app.get("/api/vehicle-history")
    def vehicle_history(request: Request, reg: str, again: bool = False, saved: bool = False):
        return jsonable_encoder(look_up(request, lookups.vdg_history, reg, again=again, saved=saved))

    @app.get("/api/buying-check")
    def buying_check(request: Request, reg: str, mileage: str = "", again: bool = False, saved: bool = False):
        return jsonable_encoder(look_up(request, lookups.buying_check, reg, mileage, again=again, saved=saved))

    @app.get("/api/vehicle-tyres")
    def vehicle_tyres(request: Request, reg: str):
        return jsonable_encoder(look_up(request, lookups.vdg_tyres, reg))

    @app.get("/api/vehicle-battery")
    def vehicle_battery(request: Request, reg: str):
        return jsonable_encoder(look_up(request, lookups.vdg_battery, reg))

    @app.get("/api/address-lookup")
    def address_lookup(request: Request, postcode: str):
        return jsonable_encoder(look_up(request, lookups.vdg_addresses, postcode))

    @app.get("/api/lookup-costs")
    def lookup_costs(month: str = "", conn=Depends(db)):
        if month and not re.fullmatch(r"\d{4}-\d{2}", month):
            bad("Unknown month.")
        return jsonable_encoder(lookup_store.month(conn, month))

    @app.put("/api/cars/{car_id}/vehicle-details")
    def save_vehicle_details(car_id: int, body: dict, conn=Depends(db)):
        try:
            car = core.save_vehicle_details(conn, car_id, vehicle_facts.clean_details(body))
        except ValueError as e:
            bad(str(e))
        return {"message": f"Details saved on {car['reg'] or 'the car'}."}

    @app.post("/api/cars/{car_id}/check")
    def check_car(car_id: int, request: Request, only: str = "", again: bool = False, conn=Depends(db)):
        """only=mot buys just today's MOT history (the car's details don't change); only=saved puts a saved lookup
        on the car and never buys anything. Otherwise a saved lookup is used first, unless again=true."""
        car = stock_car(conn, car_id)
        reg = car["reg"] or ""
        saved = only in ("saved", "today")  # "today": a page opened before the update
        result = look_up(request, lookups.vdg_mot_check, reg, again=True) if only == "mot" else \
            look_up(request, lookups.vehicle_lookup, reg, again=again, saved=saved)
        if result is None:
            bad("Nothing is saved for that reg yet.")
        try:
            if result.get("plate_retained"):
                return jsonable_encoder({"message": "Nothing saved: that plate is on retention.",
                                         "warnings": [], "result": result})
            core.apply_vehicle_check(conn, car_id, result)
        except ValueError as e:
            bad(str(e))
        result["listing"] = listings.suggestions(result.get("details"), result.get("fuel"), result.get("engine_cc"))
        warn = result["mileage_warnings"]
        who = "Vehicle Data Global" if result.get("source") == "vdg" else "the DVLA and DVSA"
        msg = f"{car['reg']} checked with {who}." if not result["errors"] else \
            f"{car['reg']} checked. {' '.join(result['errors'])}"
        return jsonable_encoder({"message": msg, "warnings": warn, "result": result})

    @app.get("/api/reminders")
    def reminders(conn=Depends(db)):
        return jsonable_encoder(core.reminders(conn) + old_values(conn))

    def old_values(conn) -> list[dict]:
        """Cars in stock whose value is over 30 days old. It's only looked up again if someone presses Update."""
        if not lookups.vdg_available():
            return []
        valued, out = lookup_store.valued(conn), []
        for car in conn.execute("SELECT id, reg, mileage FROM cars WHERE sale_date IS NULL").fetchall():
            miles = re.sub(r"\D", "", str(car["mileage"] or ""))
            on = next((day for day, at in valued.get(lookups.normalise_reg(car["reg"] or ""), [])
                       if lookups.near_miles(int(miles) if miles else None, at)), None)
            days = lookup_store.days_old(on) if on else 0
            if days > lookups.SAVED_DAYS:
                out.append({"kind": "value", "level": "soon", "text": f"{car['reg']}: value is {days} days old",
                            "link": f"#/car/{car['id']}", "date": None})
        return out

    @app.get("/api/cars/{car_id}/paperwork")
    def car_paperwork(car_id: int, conn=Depends(db)):
        return jsonable_encoder(core.car_paperwork(conn, car_id))

    @app.post("/api/cars/{car_id}/purchase-payment")
    def link_purchase_payment(car_id: int, body: dict, conn=Depends(db)):
        txn_id, link = int(body.get("txn_id") or 0), body.get("link", True) is not False
        try:
            core.link_purchase_payment(conn, car_id, txn_id, link)
        except ValueError as e:
            bad(str(e))
        return {"message": "Purchase payment linked: bill marked paid." if link else "Purchase payment unlinked."}

    @app.get("/api/cars/{car_id}/documents")
    def car_documents(car_id: int, conn=Depends(db)):
        return core.list_car_documents(conn, car_id)

    @app.post("/api/cars/{car_id}/documents")
    def add_car_documents(car_id: int, files: list[UploadFile] = File(...), kind: str = Form("Purchase invoice"),
                          conn=Depends(db)):
        for f in files:
            if Path(f.filename or "").suffix.lower().lstrip(".") not in core.RECEIPT_TYPES:
                bad(f"{f.filename}: documents must be {', '.join(core.RECEIPT_TYPES)}.")
        try:
            for f in files:
                core.add_car_document(conn, car_id, kind, f.filename, f.file.read())
        except ValueError as e:
            bad(str(e))
        return {"message": f"Kept {plural(len(files), 'document')} with the car."}

    @app.get("/api/documents/{doc_id}/file")
    def car_document_file(doc_id: int, conn=Depends(db)):
        row = conn.execute("SELECT * FROM car_documents WHERE id = ?", (doc_id,)).fetchone()
        path = core.documents_dir(conn) / row["path"] if row else None
        if not path or not path.exists():
            bad("Document not found.", 404)
        return FileResponse(path, filename=row["filename"], content_disposition_type="inline")

    @app.patch("/api/documents/{doc_id}")
    def rename_car_document(doc_id: int, body: dict, conn=Depends(db)):
        try:
            doc = core.rename_car_document(conn, doc_id, body.get("filename", ""))
        except ValueError as e:
            bad(str(e))
        return {**doc, "message": f"Renamed to {doc['filename']}."}

    @app.delete("/api/documents/{doc_id}")
    def delete_car_document(doc_id: int, conn=Depends(db)):
        core.delete_car_document(conn, doc_id)
        return {"ok": True}

    @app.get("/api/reconciliation")
    def reconciliation(q: str, conn=Depends(db)):
        rec = core.car_reconciliation(conn, quarter(conn, q))
        rec["unlinked_txns"] = [{**t, "amount": core.dec(t["amount"])} for t in rec["unlinked_txns"]]
        return jsonable_encoder(rec)

    # ---------------------------------------------------------------- bank

    def period(conn, p: str) -> core.Period:
        biz(conn)
        try:
            return core.period_by_id(conn, p)
        except ValueError as e:
            bad(str(e))

    @app.get("/api/periods")
    def periods(conn=Depends(db)):
        biz(conn)
        return jsonable_encoder({"kinds": core.PERIOD_KINDS,
                                 "options": {k: [vars(x) for x in v] for k, v in core.period_options(conn).items()}})

    @app.get("/api/report")
    def report(p: str, by: str = "month", conn=Depends(db)):
        """Profit and loss, VAT and cash flow by month or VAT quarter (the Reports page)."""
        if by not in ("month", "quarter", "car"):
            bad("Split by month, quarter or car.")
        if by == "car":
            return jsonable_encoder(core.report_by_car(conn, period(conn, p)))
        return jsonable_encoder(core.report(conn, period(conn, p), by))

    @app.get("/api/period-summary")
    def period_summary(p: str, conn=Depends(db)):
        return jsonable_encoder(core.period_summary(conn, period(conn, p)))

    @app.get("/api/transactions")
    def transactions(q: str = "", p: str = "", conn=Depends(db)):
        # p=all: every transaction, whatever its date (so nothing imported is out of sight)
        span = None if p == "all" else period(conn, p) if p else quarter(conn, q)
        df = core.get_transactions_df(conn, span)
        links = {r["id"]: r for r in conn.execute("SELECT id, car_id, paid_by FROM transactions")}
        regs = {r["id"]: r["reg"] for r in conn.execute("SELECT id, reg FROM cars")}
        paid = {r["txn_id"]: (r["invoice_id"], r["invoice_no"]) for r in conn.execute(
            "SELECT p.txn_id, p.invoice_id, i.invoice_no FROM invoice_payments p "
            "JOIN invoices i ON i.id = p.invoice_id WHERE p.txn_id IS NOT NULL")}
        rows = []
        for t in df.to_dict("records"):
            car_id = links[t["id"]]["car_id"]
            inv = paid.get(t["id"])
            rows.append({**t, "car_id": car_id, "car_reg": regs.get(car_id),
                         "paid_by": links[t["id"]]["paid_by"] or "Bank",
                         "invoice_id": inv[0] if inv else None, "invoice_no": inv[1] if inv else None})
        return jsonable_encoder(rows)

    @app.patch("/api/transactions")
    def update_transactions(edits: list[TxnEdit], conn=Depends(db)):
        df = pd.DataFrame([e.model_dump() for e in edits],
                          columns=["id", "category", "vat", "notes", "date", "description"]).astype(object)
        df["vat"] = df["vat"].astype(object).where(df["vat"].notna(), None)
        n = core.update_transactions(conn, df)
        return {"message": f"Saved changes to {plural(n, 'transaction')}."}

    @app.get("/api/expenses")
    def expenses(p: str, conn=Depends(db)):
        return jsonable_encoder(core.expenses(conn, period(conn, p)))

    @app.post("/api/expenses")
    def add_expense(body: ExpenseIn, conn=Depends(db)):
        try:
            txn = core.add_expense(conn, body.date, body.description, body.amount, body.expense_type,
                                   body.paid_by, body.vat, body.car_id, body.notes, body.refund)
        except ValueError as e:
            bad(str(e))
        return {"message": f"Expense added: {body.description.strip()} {money(core.dec(body.amount))}.", "id": txn}

    @app.get("/api/expenses/{txn_id}")
    def get_expense(txn_id: int, conn=Depends(db)):
        try:
            return jsonable_encoder(core.get_expense(conn, txn_id))
        except ValueError as e:
            raise HTTPException(404, str(e))

    # ---------------------------------------------------------------- flags

    def everyone(conn) -> list[dict]:
        owner_email = auth.email if auth else ""
        owner_name = (core.get_business(conn) or {}).get("owner_name") or "Owner"
        return flags.people(conn, owner_email, owner_name)

    @app.get("/api/people")
    def people(conn=Depends(db)):
        return everyone(conn)

    @app.get("/api/flags")
    def list_flags(request: Request, status: str = "open", conn=Depends(db)):
        person = me(request)
        return jsonable_encoder(flags.list_flags(conn, status, person.get("email") or ""))

    @app.get("/api/flags/{txn_id}")
    def get_flag(txn_id: int, conn=Depends(db)):
        try:
            return jsonable_encoder(flags.get_flag(conn, txn_id))
        except ValueError as e:
            raise HTTPException(404, str(e))

    @app.post("/api/flags/{txn_id}/comments")
    def add_flag_comment(txn_id: int, body: dict, request: Request, conn=Depends(db)):
        person = me(request)
        try:
            f = flags.add_comment(conn, txn_id, person, body.get("body", ""), body.get("ask_email", ""),
                                  everyone(conn))
        except ValueError as e:
            bad(str(e))
        live.question_asked(pool, conn, txn_id, body.get("ask_email", ""))
        forget()  # the sidebar's "waiting on me" count changes
        return jsonable_encoder(f)

    @app.post("/api/flags/{txn_id}/state")
    def set_flag_state(txn_id: int, body: dict, request: Request, conn=Depends(db)):
        try:
            flags.set_state(conn, txn_id, str(body.get("state") or ""), me(request))
        except ValueError as e:
            bad(str(e))
        return {"message": "Flag resolved." if body.get("state") == "resolved" else "Flag reopened."}

    @app.patch("/api/expenses/{txn_id}")
    def update_expense(txn_id: int, body: dict, request: Request, conn=Depends(db)):
        try:
            if set(body) <= {"expense_type", "car_id", "flagged"}:  # quick edits from the list
                if "flagged" in body:
                    flags.set_flag(conn, txn_id, bool(body["flagged"]), person_of(request))
                    if set(body) == {"flagged"}:
                        return {"message": "Expense flagged." if body["flagged"] else "Flag removed."}
                if "expense_type" in body:
                    core.set_expense_type(conn, txn_id, body["expense_type"] or None)
                if "car_id" in body:
                    core.link_transaction(conn, txn_id, int(body["car_id"]) if body["car_id"] else None)
            else:
                core.update_expense(conn, txn_id, body)
        except ValueError as e:
            bad(str(e))
        return {"message": "Expense saved."}

    @app.delete("/api/expenses/{txn_id}")
    def delete_expense(txn_id: int, conn=Depends(db)):
        try:
            core.delete_expense(conn, txn_id)
        except ValueError as e:
            bad(str(e))
        return {"message": "Expense deleted."}

    @app.post("/api/transactions/{txn_id}/link")
    def link_transaction(txn_id: int, body: dict, conn=Depends(db)):
        car_id = body.get("car_id")
        try:
            core.link_transaction(conn, txn_id, int(car_id) if car_id else None)
        except ValueError as e:
            bad(str(e))
        return {"message": "Linked to the car." if car_id else "Unlinked from the car."}

    @app.delete("/api/transactions/{txn_id}/pay-invoice")
    def unpay_invoice(txn_id: int, conn=Depends(db)):
        try:
            no = core.unpay_invoice_from_bank(conn, txn_id)
        except ValueError as e:
            bad(str(e))
        return {"message": f"Removed from invoice {no}." if no else "It wasn't paying an invoice."}

    @app.post("/api/transactions/{txn_id}/pay-invoice")
    def pay_invoice(txn_id: int, body: dict, conn=Depends(db)):
        try:
            core.pay_invoice_from_bank(conn, txn_id, int(body.get("invoice_id") or 0))
        except ValueError as e:
            bad(str(e))
        return {"message": "Recorded as a payment against the invoice."}

    @app.post("/api/transactions/auto-categorise")
    def auto_categorise(conn=Depends(db)):
        n = core.auto_categorise(conn)
        return {"message": f"Categorised {plural(n, 'transaction')}.", "count": n}

    def read_statement(upload: UploadFile) -> tuple[pd.DataFrame, bool]:
        """A Tide CSV, or a bank statement PDF (Barclays). Returns the rows and whether it was a PDF."""
        data = upload.file.read()
        if bank_pdf.is_pdf(data):
            try:
                return bank_pdf.read_statement(data), True
            except Exception as e:  # unreadable or not a statement
                bad(f"Couldn't read that PDF statement: {e}")
        try:
            return core.read_bank_csv(data), False
        except Exception as e:  # malformed CSV of any kind
            bad(f"Couldn't read that CSV: {e}")

    @app.post("/api/import/preview")
    def import_preview(file: UploadFile = File(...), mapping: str = Form(""), account: str = Form("")):
        """Every line read from the statement, ready to check and edit before importing. `mapping`
        (CSV columns) and `account` are optional: blank means detect them."""
        raw, pdf = read_statement(file)
        guess = core.detect_columns(list(raw.columns))
        if mapping:
            picked = {k: (v or None) for k, v in json.loads(mapping).items()}
            guess = {**guess, **picked}
            if picked.get("paid_in") or picked.get("paid_out"):
                guess["amount"] = None
        account = account or ("Barclays" if pdf else "Tide")
        try:
            rows, failed = core.statement_rows(raw, guess, account)
        except ValueError as e:
            bad(str(e))
        return jsonable_encoder({
            "columns": list(raw.columns), "guess": guess, "rows": rows, "failed": failed,
            "pdf": pdf, "account": account, "accounts": core.BANK_ACCOUNTS})

    @app.post("/api/import")
    def import_checked(body: dict, conn=Depends(db)):
        """Import the rows as checked on screen: {account, rows: [{key?, date, description, paid_in, paid_out}]}."""
        account, rows = body.get("account") or "Tide", body.get("rows") or []
        if not rows:
            bad("There are no rows to import.")
        try:
            res = core.import_rows(conn, rows, account)
        except ValueError as e:
            bad(str(e))
        skipped = f", skipped {res.skipped} already imported" if res.skipped else ""
        return {"message": f"Added {plural(res.added, account + ' transaction')} ({res.categorised} categorised "
                           f"automatically, {plural(res.cars_matched, 'car payment')} matched to the "
                           f"stock book){skipped}.",
                "failed": res.failed}

    # ---------------------------------------------------------------- receipts

    @app.get("/api/transactions/{txn_id}/receipts")
    def receipts(txn_id: int, conn=Depends(db)):
        return [{"id": r["id"], "filename": r["filename"], "uploaded_at": r["uploaded_at"]}
                for r in core.list_receipts(conn, txn_id)]

    @app.post("/api/transactions/{txn_id}/receipts")
    def add_receipts(txn_id: int, files: list[UploadFile] = File(...), conn=Depends(db)):
        for f in files:
            ext = Path(f.filename or "").suffix.lower().lstrip(".")
            if ext not in core.RECEIPT_TYPES:
                bad(f"{f.filename}: receipts must be {', '.join(core.RECEIPT_TYPES)}.")
        for f in files:
            core.add_receipt(conn, txn_id, f.filename, f.file.read())
        return {"message": f"Attached {plural(len(files), 'receipt')}."}

    @app.get("/api/receipts/{receipt_id}/file")
    def receipt_file(receipt_id: int, conn=Depends(db)):
        row = conn.execute("SELECT * FROM receipts WHERE id = ?", (receipt_id,)).fetchone()
        path = core.receipts_dir(conn) / row["path"] if row else None
        if not path or not path.exists():
            bad("Receipt not found.", 404)
        return FileResponse(path, filename=row["filename"])

    @app.delete("/api/receipts/{receipt_id}")
    def delete_receipt(receipt_id: int, conn=Depends(db)):
        core.delete_receipt(conn, receipt_id)
        return {"ok": True}

    # ---------------------------------------------------------------- invoices

    def invoice_or_404(conn, invoice_id: int) -> dict:
        inv = core.get_invoice(conn, invoice_id)
        if not inv:
            bad("Invoice not found.", 404)
        return inv

    def invoice_out(conn, inv: dict) -> dict:
        path = core.invoice_path(conn, inv)
        return jsonable_encoder({**inv, "pdf_exists": bool(path and path.exists()),
                                 "payment": core.payment_status(conn, inv),
                                 "credit_notes": core.list_credit_notes(conn, inv["id"])})

    def invoice_call(conn, fn, *args) -> dict:
        try:
            return invoice_out(conn, fn(conn, *args))
        except ValueError as e:
            bad(str(e))

    @app.get("/api/invoices")
    def invoices(conn=Depends(db)):
        return [invoice_out(conn, inv) for inv in core.list_invoices(conn)]

    @app.get("/api/invoices/customers")
    def invoice_customers(conn=Depends(db)):
        return core.customers(conn)

    @app.get("/api/invoices/{invoice_id}/payments")
    def payments(invoice_id: int, conn=Depends(db)):
        inv = invoice_or_404(conn, invoice_id)
        return jsonable_encoder({"payments": core.invoice_payments(conn, invoice_id),
                                 **core.payment_status(conn, inv)})

    @app.post("/api/invoices/{invoice_id}/payments")
    def add_payment(invoice_id: int, body: PaymentIn, conn=Depends(db)):
        try:
            core.add_payment(conn, invoice_id, body.paid_on, body.amount, body.method, body.note)
        except ValueError as e:
            bad(str(e))
        return {"message": f"Payment of {money(core.dec(body.amount))} recorded."}

    @app.post("/api/invoices/{invoice_id}/credit-notes")
    def create_credit_note(invoice_id: int, body: CreditNoteIn, conn=Depends(db)):
        try:
            cn = core.create_credit_note(conn, invoice_id, body.kind, body.credit_date, body.amount, body.reason)
        except ValueError as e:
            bad(str(e))
        what = "the car is back in stock" if cn["kind"] == "return" else "the price is reduced"
        return jsonable_encoder({**cn, "message": f"Credit note {cn['credit_no']} issued for {money(cn['amount'])}; {what}."})

    @app.get("/api/credit-notes")
    def credit_notes(conn=Depends(db)):
        return jsonable_encoder(core.list_credit_notes(conn))

    @app.get("/api/credit-notes/{cn_id}/pdf")
    def credit_note_pdf(cn_id: int, download: bool = False, conn=Depends(db)):
        cn = next((c for c in core.list_credit_notes(conn) if c["id"] == cn_id), None)
        path = core.credit_note_path(conn, cn) if cn else None
        if not path or not path.exists():
            bad("Credit note PDF not found.", 404)
        return FileResponse(path, media_type="application/pdf", filename=path.name,
                            content_disposition_type="attachment" if download else "inline")

    @app.post("/api/invoices/{invoice_id}/refunds")
    def add_refund(invoice_id: int, body: PaymentIn, conn=Depends(db)):
        inv = invoice_or_404(conn, invoice_id)
        owed = core.payment_status(conn, inv)["refund_owed"]
        amount = core.dec(body.amount)
        if not amount or amount <= 0 or amount > owed:
            bad(f"Enter a refund up to the {money(owed)} owed.")
        core.add_payment(conn, invoice_id, body.paid_on, -amount, "Refund", body.note)
        return {"message": f"Refund of {money(amount)} recorded."}

    @app.delete("/api/payments/{payment_id}")
    def delete_payment(payment_id: int, conn=Depends(db)):
        core.delete_payment(conn, payment_id)
        return {"ok": True}

    @app.get("/api/invoices/defaults")
    def invoice_defaults(conn=Depends(db)):
        b = core.get_business(conn)
        return {"next_invoice_no": core.next_invoice_no(conn), "salesperson": core.last_salesperson(conn),
                "seller": core.seller_details(b), "seller_problems": core.seller_problems(b),
                "margin_scheme_text": core.MARGIN_SCHEME_TEXT}

    @app.post("/api/invoices/totals")
    def invoice_totals(body: dict):
        items = [{"cost": float(core.dec(it.get("cost")) or 0), "qty": int(core.dec(it.get("qty")) or 1)}
                 for it in body.get("items") or [] if it.get("desc") or it.get("cost") not in (None, "")]
        pricing = {k: float(core.dec((body.get("pricing") or {}).get(k)) or 0) for k in core.INVOICE_PRICING}
        out = core.invoice_totals(items, pricing)
        out["vat_line"] = core.standard_vat_line(pricing) if body.get("standard") else None
        out["vat"] = core.vat_split(items, pricing) if body.get("standard") else None
        return out

    def editing(conn, body: dict) -> dict | None:
        return invoice_or_404(conn, int(body["invoice_id"])) if body.get("invoice_id") else None

    @app.post("/api/invoices/check")
    def invoice_check(body: dict, conn=Depends(db)):
        return core.invoice_check(conn, body, editing(conn, body))

    @app.post("/api/invoices/draft.png")
    def invoice_draft(body: dict, conn=Depends(db)):
        try:
            png = core.draft_png(conn, body, editing(conn, body))
        except ValueError as e:
            bad(str(e))
        return Response(png, media_type="image/png", headers={"Cache-Control": "no-store"})

    @app.post("/api/invoices/draft.pdf")
    def invoice_draft_pdf(body: dict, conn=Depends(db)):
        try:
            pdf = core.draft_pdf(conn, body, editing(conn, body))
        except ValueError as e:
            bad(str(e))
        return Response(pdf, media_type="application/pdf",
                        headers={"Cache-Control": "no-store", "Content-Disposition": 'inline; filename="draft.pdf"'})

    @app.get("/api/invoices/{invoice_id}")
    def get_invoice(invoice_id: int, conn=Depends(db)):
        return invoice_out(conn, invoice_or_404(conn, invoice_id))

    @app.post("/api/invoices")
    def create_invoice(body: dict, conn=Depends(db)):
        inv = invoice_call(conn, core.create_invoice, body)
        return {**inv, "message": f"Invoice {inv['invoice_no']} created and {inv['reg']} marked sold."}

    @app.put("/api/invoices/{invoice_id}")
    def update_invoice(invoice_id: int, body: dict, conn=Depends(db)):
        inv = invoice_call(conn, core.update_invoice, invoice_id, body)
        return {**inv, "message": f"Invoice {inv['invoice_no']} saved and its PDF re-generated."}

    @app.post("/api/invoices/{invoice_id}/regenerate")
    def regenerate_invoice(invoice_id: int, conn=Depends(db)):
        inv = invoice_call(conn, core.regenerate_invoice_pdf, invoice_id)
        return {**inv, "message": f"Invoice {inv['invoice_no']} PDF re-generated."}

    @app.post("/api/invoices/{invoice_id}/void")
    def void_invoice(invoice_id: int, conn=Depends(db)):
        inv = invoice_call(conn, core.void_invoice, invoice_id)
        return {**inv, "message": f"Invoice {inv['invoice_no']} voided; {inv['reg']} is back in stock."}

    @app.get("/api/invoices/{invoice_id}/pdf")
    def invoice_pdf_file(invoice_id: int, download: bool = False, conn=Depends(db)):
        inv = invoice_or_404(conn, invoice_id)
        path = core.invoice_path(conn, inv)
        if not path or not path.exists():
            bad("Invoice PDF not found. Use Re-generate PDF.", 404)
        return FileResponse(path, media_type="application/pdf", filename=path.name,
                            content_disposition_type="attachment" if download else "inline")

    @app.get("/api/invoices/{invoice_id}/preview.png")
    def invoice_preview(invoice_id: int, conn=Depends(db)):
        try:
            png = core.invoice_png(conn, invoice_id)
        except ValueError as e:
            bad(str(e), 404)
        return Response(png, media_type="image/png", headers={"Cache-Control": "no-store"})

    # ---------------------------------------------------------------- rules

    @app.get("/api/rules")
    def rules(conn=Depends(db)):
        return [{"keyword": k, "category": c} for k, c in core.get_rules(conn)]

    @app.put("/api/rules")
    def save_rules(body: list[Rule], conn=Depends(db)):
        n = core.save_rules(conn, [(r.keyword, r.category) for r in body])
        return {"message": f"Saved {plural(n, 'rule')}."}

    @app.post("/api/rules")
    def quick_rule(body: Rule, conn=Depends(db)):
        if not body.keyword.strip():
            bad("Enter a keyword.")
        core.add_rules(conn, [(body.keyword.strip(), body.category)])
        n = core.auto_categorise(conn)
        return {"message": f"Rule added; categorised {plural(n, 'transaction')}."}

    @app.post("/api/rules/starter")
    def starter_rules(conn=Depends(db)):
        n = core.add_rules(conn, core.STARTER_RULES)
        m = core.auto_categorise(conn)
        return {"message": f"Added {plural(n, 'rule')}; categorised {plural(m, 'transaction')}."}

    # ---------------------------------------------------------------- dealer

    dealer.register(app, db, biz, period, jobs.mot_jobs)
    jobs.register(app, db, me, car_history.missing_cars)
    car_history.register(app, db)
    investments.register(app, db, period)
    business_profiles.register(app, db)
    service_invoices.register(app, db)
    car_photos.register(app, db)
    listings.register(app, db)
    sold_cars.register(app, db)
    web_inbox.register(app, db)
    reviews.register(app, db)
    live.register(app, db, me, changes)
    alerts.register(app, db, me, live.history)
    site_settings.register(app, db)

    @app.middleware("http")
    async def keep_website_in_step(request: Request, call_next):
        """After a change to cars, photos or invoices, bring the website's stock into line (a car
        sold shows as sold there, a deleted one comes off, new photos appear)."""
        response = await call_next(request)
        path = local_path(request)
        if (request.method not in ("GET", "HEAD") and response.status_code < 400
                and re.match(r"/api/(cars|photos|invoices|credit-notes|payments|approvals)\b", path)):
            def sync():
                c = pool.get()
                try:
                    listings.sweep(c)
                except Exception as e:  # never let the website sync break the change itself
                    print(f"website sync failed: {e}", flush=True)
                finally:
                    pool.put(c)
            await run_in_threadpool(sync)
        return response

    # ---------------------------------------------------------------- front end

    if DIST.exists():
        app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

        @app.get("/{path:path}", include_in_schema=False)
        def spa(path: str):
            if path.startswith("api/"):
                bad("Not found.", 404)
            file = (DIST / path).resolve()
            inside = file.is_relative_to(DIST.resolve())  # never serve files outside the build
            return FileResponse(file if path and inside and file.is_file() else DIST / "index.html")

    return app


class Portal:
    """One admin page for every business. Who signs in decides which business opens: each has its own
    app, connection, files, people and session secret, and this only picks between them.

    A request goes to the business whose signature is on the session cookie. The page also says which
    business it is showing (X-Business), so a tab left open from before someone signed in as the other
    business is refused instead of reading or saving in the wrong books.

    Once ACE has its own domain, each address takes only its own business's login (site.only_business)."""

    def __init__(self, apps: dict[str, tuple[site.Business, FastAPI, admin_auth.Auth]]):
        self.apps = apps
        self.default = next(iter(apps.values()))
        self.door = admin_auth.Auth("", "", "")  # counts wrong passwords, whichever business they were for

    @staticmethod
    def only(request: Request) -> str | None:
        """The one business allowed at the address the visitor used, which the website passes on."""
        return site.only_business(request.headers.get("x-forwarded-host") or "")

    def signed_in(self, cookie: str | None, only: str | None = None):
        for key, entry in self.apps.items():
            if only in (None, key) and entry[2].session_email(cookie):
                return entry
        return None

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.default[1](scope, receive, send)
        request = Request(scope, receive)
        root = scope.get("root_path", "")
        path = scope["path"][len(root):] if root and scope["path"].startswith(root) else scope["path"]

        # Website photos: no one is signed in, the address names the business.
        m = re.fullmatch(r"/api/public/([a-z][a-z0-9_]*)/(photos/.+)", path)
        if m:
            entry = self.apps.get(m[1])
            if not entry:
                return await JSONResponse({"detail": "Not found."}, 404)(scope, receive, send)
            inner = f"{root}/api/public/{m[2]}"
            return await entry[1]({**scope, "path": inner, "raw_path": inner.encode()}, receive, send)
        if path.startswith("/api/public/"):
            return await self.default[1](scope, receive, send)

        if path == "/api/auth/login" and request.method == "POST":
            return await (await self.login(request))(scope, receive, send)

        only = self.only(request)
        if only and only not in self.apps:
            return await JSONResponse({"detail": "This admin isn't available right now."}, 503)(scope, receive, send)
        entry = self.signed_in(request.cookies.get(admin_auth.COOKIE), only)
        if entry and path.startswith("/api/") and not path.startswith("/api/auth/"):
            key = entry[0].key
            shown = request.headers.get("x-business", "")
            # Pages from before there were two businesses don't say; they can only be SKH's.
            if not shown and request.method not in ("GET", "HEAD"):
                shown = site.SKH.key
            if shown and shown != key:
                return await JSONResponse(
                    {"detail": f"You're now signed in to {entry[0].name}. Reload this page. Nothing was saved.",
                     "business": key}, 409)(scope, receive, send)
        # Nobody signed in: any business can say so, but at a business's own address it must be that one,
        # as another would accept its own session.
        return await (entry or (self.apps[only] if only else self.default))[1](scope, receive, send)

    async def login(self, request: Request) -> Response:
        try:
            body = LoginIn(**json.loads(await request.body() or b"{}"))
        except (ValueError, TypeError):
            return JSONResponse({"detail": "Enter your email and password."}, 400)
        fwd = request.headers.get("x-forwarded-for", "")
        client = fwd.split(",")[0].strip() or (request.client.host if request.client else "unknown")
        return await run_in_threadpool(self.sign_in, client, body, request.headers.get("x-forwarded-proto") == "https",
                                       self.only(request))

    def sign_in(self, client: str, body: LoginIn, https: bool, only: str | None = None) -> Response:
        if not any(auth.configured for _, _, auth in self.apps.values()):
            return JSONResponse({"detail": "Sign-in isn't set up yet: add ADMIN_EMAIL, ADMIN_PASSWORD_HASH and "
                                           "SESSION_SECRET."}, 503)
        # This device after 5 wrong tries, and every device together after 20 (so changing IP doesn't help).
        for key, limit in ((client, admin_auth.MAX_FAILS), ("*", admin_auth.MAX_FAILS * 4)):
            wait = self.door.locked_for(key, limit)
            if wait:
                return JSONResponse({"detail": f"Too many wrong tries. Try again in {max(1, round(wait / 60))} minutes."}, 429)
        email = (body.email or "").strip().lower()
        for biz, app, auth in self.apps.values():
            if auth.configured and admin_auth.check_password(body.password or "", app.state.password_hash(email) or ""):
                if only not in (None, biz.key):  # the right password at the wrong address: not a wrong try
                    return JSONResponse({"detail": f"This page is only for {self.apps[only][0].name if only in self.apps else only.upper()}. "
                                                   f"{biz.name} signs in at {site.admin_address(biz)}."}, 403)
                self.door._fails.pop(client, None)  # signed in: this device starts afresh
                res = JSONResponse({"ok": True, "business": biz.key})
                res.set_cookie(admin_auth.COOKIE, auth.make_session(email), max_age=admin_auth.SESSION_HOURS * 3600,
                               httponly=True, secure=https or os.environ.get("COOKIE_SECURE") == "1",
                               samesite="strict", path="/admin")
                return res
        self.door.record_fail(client)
        self.door.record_fail("*")
        return JSONResponse({"detail": "Wrong email or password."}, 401)


def sign_in_for(biz: site.Business, taken: set[str]) -> admin_auth.Auth:
    """The owner's sign-in for one business. SKH's is ADMIN_EMAIL and ADMIN_PASSWORD_HASH as before;
    the others put their key in front (ACE_ADMIN_EMAIL, ACE_ADMIN_PASSWORD_HASH) and never fall back
    to SKH's. Sessions are signed with a secret of the business's own, made from SESSION_SECRET."""
    if biz.key == site.SKH.key:
        return admin_auth.Auth()
    env = lambda name: os.environ.get(f"{biz.key.upper()}_{name}", "").strip()
    base, email = os.environ.get("SESSION_SECRET", ""), env("ADMIN_EMAIL").lower()
    if email and email in taken:
        print(f"{biz.name}: {biz.key.upper()}_ADMIN_EMAIL is already another business's sign-in, so it is ignored. "
              "Use a different email.", flush=True)
        email = ""
    secret = hmac.new(base.encode(), f"business:{biz.key}".encode(), hashlib.sha256).hexdigest() if len(base) >= 16 else ""
    return admin_auth.Auth(email, env("ADMIN_PASSWORD_HASH"), secret)


def build_app(db_path: str | None = None) -> FastAPI:
    """The admin site as the website serves it: everything under /admin (pages at /admin/...,
    the API at /admin/api/...), for every business. Run with: uvicorn server:build_app --factory"""
    root = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)
    url = db_path or os.environ.get("DATABASE_URL")
    if not url:
        raise RuntimeError("DATABASE_URL isn't set: point it at the PostgreSQL database.")
    found: list[site.Business] = []
    dbconn.connect(url, "portal", before=lambda c: found.extend(site.register(c))).close()
    apps, owners = {}, set()

    def used_elsewhere(key: str, email: str) -> str:
        """The other business this email already signs in to, if any: one email opens one business."""
        for other, app, auth in apps.values():
            if other.key != key and (auth.is_owner(email) or app.state.has_account(email)):
                return other.name
        return ""

    for biz in found:
        try:
            auth = sign_in_for(biz, owners)
            app = create_app(url, auth, biz, lambda email, key=biz.key: used_elsewhere(key, email))
        except Exception as e:
            if biz.key == site.SKH.key:
                raise
            print(f"{biz.name} couldn't start, so its sign-in is off. The others are not affected: {e}", flush=True)
            continue
        apps[biz.key] = (biz, app, auth)
        owners.add(auth.email)
    root.mount("/admin", Portal(apps))

    @root.get("/", include_in_schema=False)
    def to_admin():
        return RedirectResponse("/admin/")

    # "/admin" itself is the home page too (no redirect, so a proxy that strips the trailing
    # slash can't loop).
    @root.get("/admin", include_in_schema=False)
    def admin_home():
        if not (DIST / "index.html").exists():
            bad("The web page isn't built: run npm run build in apps/admin/web.", 404)
        return FileResponse(DIST / "index.html")

    return root


if __name__ == "__main__":
    import os
    import webbrowser

    import uvicorn
    port = int(os.environ.get("PORT", 8501))
    threading.Timer(1.5, webbrowser.open, [f"http://127.0.0.1:{port}/admin/"]).start()
    uvicorn.run(build_app(), host="127.0.0.1", port=port)
