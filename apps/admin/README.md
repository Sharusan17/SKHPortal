# DealerPortal — Admin (`apps/admin`)

The private back office for SKH and ACE, served by the website at **`/admin`**. One page for both: the login decides
whose books open, and neither can see the other's. It holds the
stock book, invoices and credit notes, expenses and refunds, Tide bank import, and the
MTD VAT return (margin scheme and VAT-qualifying cars, from the VAT registration date).

It is its own service: **Python (FastAPI)** with a **React (Vite)** page. Its data lives in the
project's **PostgreSQL**, in its own schema for each business (`admin` for SKH,
`ace_admin` for ACE), so nothing mixes with the other business or the website's Prisma tables.
Receipts, invoice PDFs, car documents and the logo are stored in Postgres too: no volume needed.
The website (`apps/web`) forwards every `/admin/...` request to it.

```
apps/admin/
  api/         FastAPI server and all the accounting logic
    server.py        routes, sign-in guard; serves the built page
    db.py            PostgreSQL connection (DATABASE_URL, `admin` schema)
    core.py          VAT return, stock book, invoices, credit notes, expenses, periods
    auth.py          sign-in (hashed passwords, signed session cookie, lock-out)
    users.py         other users, roles (admin / user), what users may do, the approvals queue
    invoice_pdf.py   invoice layout (do not change coordinates, fonts or layout)
    credit_note_pdf.py, lookups.py (Companies House, HMRC VAT check, Vehicle Data Global, DVLA/DVSA),
    lookup_store.py (keeps paid lookups so they aren't paid for twice, and what each cost)
  web/         React page (pages at /admin, /admin/stock, /admin/invoices, /admin/car/12 ...)
  data/        local working copy of stored files (gitignored; rebuilt from Postgres on start)
  Dockerfile   builds the page and runs the API (Railway)
```

## Sign-in

Every page and API call needs the admin sign-in. Make the password hash and session secret:

```bash
cd apps/admin
python api/auth.py        # asks for the password twice, prints ADMIN_PASSWORD_HASH and SESSION_SECRET
```

Put them, with `ADMIN_EMAIL`, in `apps/admin/.env` locally or in the Railway service variables.
Five wrong passwords lock that device out for 15 minutes (20 across all devices locks sign-in).

`ADMIN_EMAIL` is SKH's owner: always an admin, and the way back in if every other account is lost.
`ACE_ADMIN_EMAIL` and `ACE_ADMIN_PASSWORD_HASH` are the same for ACE. One email opens one business.

### Users and roles

Admins add people on the Users page (the people icon at the top): first and last name, the email
they sign in with, a first password (8+ characters) and a role. Everyone can change their own
password from the sidebar; an admin can set a new one for someone who forgot theirs.

- **Marketer**: one page, Car photos: the unsold cars by name, and each one's photos to add, label,
  turn, put in order, download or delete, with a link to the car on the website. These save straight away. The server refuses everything else.
- **Admin**: everything; their changes apply straight away.
- **User**: everything on the Dealer side, saved straight away and including the paid lookups, plus
  Home, Expenses, Flags and Reports (never the bank, the VAT return, the investments, the business
  settings or other users; the server refuses those too). What they may change is switched on or off
  per area on the Users page. Expenses and receipts they save wait on the **Approvals** page until an
  admin approves them, which then applies it exactly as if the admin had made the change.

## Run locally

```bash
cd apps/admin
pip install -r requirements.txt
cp .env.example .env               # set DATABASE_URL and the sign-in settings
cd web && npm install && npm run build && cd ..
python api/server.py               # http://127.0.0.1:8501/admin
```

With the website too: run the admin as above, then `cd apps/web && npm run dev` and open
http://localhost:3000/admin (the website forwards it to `ADMIN_URL`, default port 8501).

Page development with hot reload: `cd apps/admin/web && npm run dev` (http://localhost:5173/admin/).

## Deploy on Railway

1. New service from this repo, **root directory `apps/admin`**, watch paths `apps/admin/**` (it builds the `Dockerfile`).
2. Variables: `DATABASE_URL` = `${{Postgres.DATABASE_URL}}` (a reference to the project's Postgres),
   `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET`, ACE's two, `PORT=8080`, plus any of the lookup keys in
   `.env.example`. No volume: everything is stored in Postgres. (`COOKIE_SECURE=1` is set by the Dockerfile.)
3. On the **web** service, set `ADMIN_URL` to the admin service's private address, e.g.
   `http://admin.railway.internal:8080` (use the admin's `PORT`), and redeploy it.
4. Open `https://<your site>/admin` and sign in. Fill in the Business page first.

Back up: Railway's Postgres backups cover it. The Business page's **Download backup** also gives a
portable copy (all tables as `vat.db` plus every stored file).

## Sign-in photos

`web/src/assets/signin-ace.webp` and `signin-skh.webp` are from Unsplash (free licence, photographer @jackwhite2803:
`LhI4d9IM6uI`, mirrored with the dealer name taken off the plate, and `NMULoAz4olo`). To use your own, replace the files.
