# DealerPortal: SKH and ACE on one set of services

One Railway project, one website service, one backend, one admin and one database run both businesses.

| | SKH | ACE |
|---|---|---|
| Website | skhinc.co.uk (group page, plus its own car pages) | ACE's own domain |
| Admin | skhinc.co.uk/admin, SKH's login | `/admin` on ACE's domain, ACE's login |
| In the database | `admin` and `public` sections | `ace_admin` and `ace_site` sections |
| Business id / key | 1 / `skh` | 2 / `ace` |

`portal.businesses` in the database lists them. SKH's data stays exactly where it was; ACE starts with empty books.

**What picks the business**

- **Website:** the domain. ACE's domain (`ACE_URL`) shows ACE; every other address shows SKH.
- **Admin:** the login. One email opens one business. Once ACE has its domain, each address takes only its own
  business's login, and shows that business's logo, colours and sign-in photo.
- **Backend:** each request says which business it is for. One that names no known business gets nothing.

**Good to know**

- One outage, one bad update or one full database restore affects both businesses.
- They share the connection limit, and the Vehicle Data Global bill and daily cap.
- They are kept apart by the code and by separate sections, which is weaker than two databases.

## Go live

### 1. Before merging

1. **Back up the database.** Railway > `skh-portal` > Postgres > Backups > create one.
2. If the separate `ace-portal` project exists, disconnect its three services from this GitHub repo (each service >
   Settings > Source > Disconnect). They can't run the new version. Keep the project until step 3 is done.
3. If `BUSINESS` is set on any service in `skh-portal`, delete it.

### 2. Merge, then add ACE's login

Merge the backend and admin pull request first. When both services are running again, merge the website one.

Visitors see no difference after the merges: `/prestige` carries on as before.

On the **admin** service add:

| Variable | Value |
|---|---|
| `ACE_ADMIN_EMAIL` | the email for ACE's login, different from SKH's |
| `ACE_ADMIN_PASSWORD_HASH` | run `python api/auth.py` in `apps/admin` and copy the hash (not the secret) |

Then:

1. Open `skhinc.co.uk/admin` and sign in as SKH. Everything should be as it was.
2. Sign out, sign in with ACE's login. It should say **ACE Admin** and be empty.
3. Fill in ACE's Business page (company, VAT number, logo).
4. Check ACE's **Website** page: hours, phone, email and socials start from the standard ones, so anything changed
   earlier for `/prestige` must be set again here.
5. Add ACE's cars. The Website page shows a preview of ACE's site, also at `skhinc.co.uk/ace-preview`.
6. Do the same for SKH's own car pages: preview at `skhinc.co.uk/skh-preview/stock`.

### 3. Connect ACE's domain

1. On the **website** service: Settings > Networking > Custom Domain. Add ACE's domain with and without `www`, and add
   the records Railway shows where the domain was bought. Wait until both say they are ready.
2. Set `ACE_URL` to ACE's address (such as `https://www.example.co.uk`, no slash at the end) on the **website**,
   **backend** and **admin** services.
3. Redeploy the **website** last: it reads `ACE_URL` when it is built.

From then on:

- ACE's domain shows ACE's website with ACE's cars, and ACE's admin at `/admin`.
- Old `skhinc.co.uk/prestige` addresses forward to ACE's domain.
- `skhinc.co.uk/stock` and the other car pages show SKH's cars in SKH's look. The home page stays the group page.
- Cars already in SKH's admin are SKH's stock. Enquiries and reservations made through `/prestige` stay in SKH's inbox.

### 4. Check it

1. `https://<backend address>/health` says `"businesses":["skh","ace"]`.
2. ACE's domain opens ACE's site, with and without `www`.
3. `skhinc.co.uk/prestige` forwards to ACE's domain.
4. `/admin` on ACE's domain lets ACE's login in and turns SKH's away. SKH's `/admin` does the opposite.
5. Send a test enquiry on each site. Each should appear only in its own admin's inbox.

## Undo

- **Step 3:** delete `ACE_URL` from the three services and redeploy the website. `/prestige` comes back, showing SKH's
  section as before. Cars and enquiries added for ACE stay in ACE's admin and don't show there.
- **Step 2:** undo step 3 first (the earlier version reads `ACE_URL` too, and does something different with it). Then in Railway, roll each service back to the deployment before the merge. The earlier version ignores ACE's
  sections, and SKH's data is untouched. Nothing entered for ACE is lost; it is there when you upgrade again.
- **Last resort:** restore the backup. This puts **both** businesses back to that moment, so anything entered since is lost.

## Settings

Set per service on Railway. Everything not listed is in each app's `.env.example`.

| Variable | Service | What for |
|---|---|---|
| `ACE_URL` | all three | ACE's address, once its domain is connected |
| `ACE_GOOGLE_VERIFICATION` | website | the "HTML tag" code from Google Search Console, which proves ACE's site is yours |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD_HASH`, `SESSION_SECRET` | admin | SKH's login, and the secret both logins are signed with |
| `ACE_ADMIN_EMAIL`, `ACE_ADMIN_PASSWORD_HASH` | admin | ACE's login |
| `SKH_URL` | admin | optional: SKH's address in the "signs in at" message (skhinc.co.uk if not set) |
| `INSTAGRAM_TOKEN`, `SKH_INSTAGRAM_TOKEN` | backend | ACE's and SKH's Instagram posts |
| `ALERT_FROM`, `SKH_ALERT_FROM` | backend | who ACE's and SKH's emails come from. Without the second, SKH's use ACE's sender address under SKH's name |

Where alert emails **go** is set in each admin, on the Website page.

**Live updates.** While the admin is open it asks `GET /api/live` every 10 seconds (`apps/admin/api/live.py`,
`web/src/live.jsx`). New website messages, reservations, requests to approve and questions on flags pop up and wait
under the bell until seen (kept per browser). When anything else changes, the open page loads again by itself, but
not while something on it is typed and unsaved. Changes are counted in memory, so the admin must stay one process.
Everyone is told about everything, whatever their role, less what they switch off under the bell (Settings); what they
may open or approve is unchanged. A marketer, who only has the car photos, gets none. History, next to it, keeps the latest ones and where each stands.

**Alerts with the admin closed.** Each person turns them on for each phone or computer: bell, Settings, "Alerts when the
admin is closed". On an iPhone the admin must be on the Home Screen first (the page says how). Website messages and
reservations are sent by the website's API (`apps/api/src/push.ts`), so the admin can stay asleep; requests and questions on
flags by the admin (`apps/admin/api/alerts.py`). There is nothing to set on Railway: each business's signing keys are made on
first start and kept in its `app_settings` (`push_keys`). Replacing them turns alerts off on a device until its owner next opens
the admin. Signing out stops that device's alerts until the same person signs in on it again.

SKH's example cars have been removed. ACE's site still has one, the Range Rover Sport (labelled Example, kept out of
Google). Once ACE's real cars are in, remove it in the database's Data tab. This also deletes any reservations made on it:

```sql
DELETE FROM ace_site."Vehicle" WHERE slug LIKE 'example-%';
```

## Adding a third business

It is a small code change, not a new project: an entry in `apps/admin/api/site_info.py` and `apps/api/src/businesses.ts`
(next id, key, section names), a brand file in `apps/web/sites/<key>/brand.ts`, its site in
`apps/web/shared/lib/site.ts` and domain in `apps/web/next.config.mjs`, and its colours in
`apps/web/shared/components/theme.css`.
