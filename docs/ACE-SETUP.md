# Setting up ACE as its own business

One set of code runs both businesses. Each has its own website, API, admin and database on Railway, so no
data, file or sign-in is shared. A fix merged here reaches both.

| | SKH | ACE |
|---|---|---|
| Website | skhinc.co.uk (group site) | ACE's own domain |
| Admin | skhinc.co.uk/admin | ACE's domain /admin |
| Services | the ones you have | `ace-web`, `ace-api`, `ace-admin` |
| Database | the one you have | `ace-postgres`, new and empty |

**What keeps them apart:** the first time a service opens a database it marks it SKH or ACE. After that, a
service set up as the other business refuses to start on it, and changes nothing. A website pointed at the
other business's API gets nothing back.

SKH needs no new settings for the merge: with no `BUSINESS` set, a service is SKH. Merge this and let the SKH
services redeploy **before** creating any ACE service, so the SKH database is marked first.

## 1. Create the ACE services

In the same Railway project:

1. **Database:** Create > Database > PostgreSQL. Rename it `ace-postgres`.
2. **Three services** from the same GitHub repo: `ace-api`, `ace-admin`, `ace-web`. Create them new. Don't
   duplicate the SKH ones: a duplicate brings SKH's database address and passwords with it.
3. Set each one's root directory and watch paths, and its variables, before its first deploy:

| Service | Root directory | Watch paths |
|---|---|---|
| `ace-api` | `apps/api` | `apps/api/**` |
| `ace-admin` | `apps/admin` | `apps/admin/**` |
| `ace-web` | `apps/web` | `apps/web/**` |

**ace-api**

| Variable | Value |
|---|---|
| `BUSINESS` | `ace` |
| `DATABASE_URL` | `${{ace-postgres.DATABASE_URL}}` (not `${{Postgres.DATABASE_URL}}`, which is SKH's) |
| `CORS_ORIGIN` | ACE's website address, with and without `www`, comma-separated |

Then Settings > Networking > Generate Domain.

**ace-admin** (no public domain)

| Variable | Value |
|---|---|
| `BUSINESS` | `ace` |
| `DATABASE_URL` | `${{ace-postgres.DATABASE_URL}}` |
| `PORT` | `8080` |
| `ADMIN_EMAIL` | the ACE owner's email |
| `ADMIN_PASSWORD_HASH`, `SESSION_SECRET` | new ones: run `python api/auth.py` in `apps/admin` |

**ace-web**

| Variable | Value |
|---|---|
| `BUSINESS` | `ace` |
| `NEXT_PUBLIC_SITE_URL` | ACE's website address, such as `https://www.example.co.uk` |
| `NEXT_PUBLIC_API_URL` | the address generated for `ace-api`, with `https://` |
| `ADMIN_URL` | `http://ace-admin.railway.internal:8080` |

The website reads these when it is built, so **redeploy it after changing any of them**.

Lookup and email keys (`VDG_API_KEY`, `RESEND_API_KEY`, `INSTAGRAM_TOKEN`...) are optional and set per service.
Using SKH's Vehicle Data Global key for ACE shares the bill, not the data.

## 2. Domain

On `ace-web`: Settings > Networking > Custom Domain, then add the records Railway shows where the domain was
bought. Until then, Generate Domain gives an address to test with (put it in `NEXT_PUBLIC_SITE_URL` and
`CORS_ORIGIN` for now).

## 3. Check it

1. Open `https://<ace-api address>/health`. It should say `"business":"ace"`.
2. Open ACE's website, then `/admin` on the same address. The sign-in page should say **ACE Admin**.
3. Sign in and fill in the Business page: ACE's company and VAT details, and its logo.
4. Open `skhinc.co.uk/admin`. It should say **SKH Admin**, with everything as it was.

If a service won't start and its log says the database belongs to the other business, one of two things happened:

- Its `DATABASE_URL` points at the other business's database. Correct it.
- An ACE service ran once without `BUSINESS=ace`, so the new database was marked SKH. While `ace-postgres` is still
  new and empty, delete it, create it again, and set `BUSINESS` before deploying.

A new ACE database starts with the example cars from the website (labelled Example, kept out of Google).
To remove them, run this on `ace-postgres`: `DELETE FROM "Vehicle" WHERE slug LIKE 'example-%';`

## 4. Switch over

Until this step, ACE's pages also stay at `skhinc.co.uk/prestige`, run from the SKH admin.

1. Add ACE's cars, opening hours and contact details in the ACE admin, and check its website.
2. Deal with any open ACE enquiries and reservations in the SKH admin. They stay there; nothing is copied.
3. Set `ACE_URL` to ACE's website address (such as `https://www.example.co.uk`, no slash at the end) on the
   SKH **web**, **api** and **admin** services. Redeploy the web one.

From then on skhinc.co.uk links to ACE's site, old `/prestige` addresses forward there, the SKH admin no longer
publishes cars, and SKH's own enquiry emails carry SKH's name and go to `info@skhinc.co.uk` (or `ALERT_TO`).
To go back, delete `ACE_URL` from all three and redeploy.
