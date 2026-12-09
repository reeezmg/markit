# Storetools — Nuxt Server API Routes + Server Utilities

## App-owned references

- [CRM APIs](<../apps/crm/reference/API.md>)
- [Storefront API.md](<../apps/storefront/reference/API.md>)
- [ERP APIs](<../apps/erp/reference/API.md>)
- [Finance API.md](<../apps/finance/reference/API.md>)
- [Payroll API.md](<../apps/payroll/reference/API.md>)
- [Connect API.md](<../apps/connect/reference/API.md>)

Use [the generated page map](<../ARCH-INDEX.md>) to trace a screen to candidate
handlers, and [`generated/page-map.json`](<../generated/page-map.json>) for the complete static
inventory: 448 host/app-layer handler files and 40 under `auth/server/api/`.
These are file counts, not a count of distinct operations: catch-all handlers can
dispatch several paths or methods. Generated model APIs are not an exhaustive
request/response catalog here. Read the owning handler and its guards for
authorization, accepted parameters and response fields.

App-owned HTTP route entries live under `apps/<app>/server/api/`; their helpers
live under `apps/<app>/server/features/`. Host endpoints, settings helpers and shared
server infrastructure remain in the root server tree. URL paths and API methods
are preserved. See [the directory contract](<ORGANIZATION.md>). The sections
below explain maintained behavior; the generated map supplies source navigation.

## Sidebar settings

`GET/PUT /api/settings/sidebar-navigation` reads/saves company sidebar choices through `server/features/settings/sidebar/sidebar-navigation.ts`. Reads require active membership and authorized company scope. Same-origin writes require a live admin/manager role, strict preferences, a company row lock, matching JSON revision and transactional backup under GeneralPreference `sidebar-navigation/defaults-backup`. Generic generated mutations of this namespace are rejected. No runtime DDL or schema migration is involved. See [SIDEBAR.md](<SIDEBAR.md>).

## Server Utilities (`storetools/server/`)

### Prisma clients

| File | Export | Notes |
|---|---|---|
| `server/prisma.ts` | `prisma` - bare `PrismaClient` | No payment middleware is registered. The unused supplier-payment middleware was removed; it referenced the nonexistent `PurchaseOrder.paidAmount` field. |
| `server/utils/prisma.ts` | `prisma` — `PrismaClient` with `$use` middleware | Auto-creates `Notification` rows on `Bill.create` (`ORDER_RECEIVED`) and `Expense.create` (`EXPENSE_CREATED`). Use this import when notifications should fire. |
| `server/db.ts` | `pool` — `pg.Pool` | Shared raw SQL pool, `DATABASE_URL` env var. Used by most routes needing raw queries. |

**Critical:** Routes importing from `~/server/prisma` do **not** get auto-notifications. Routes importing from `~/server/utils/prisma` do.

### Middleware (global Nitro middleware)

| File | Behavior |
|---|---|
| `server/middleware/cors.ts` | Adds CORS headers for Capacitor origins (`capacitor://localhost`, `http://localhost`, `http://localhost:3000`). Handles OPTIONS preflight (204). |
| `server/middleware/force-logout.ts` | On every request (except `/api/clientauth/*`): checks `session.authSessionVersion` against `AUTH_SESSION_VERSION` env var. Mismatch → deletes `nuxt-session` cookie + redirects to `/login`. Used to force re-login after breaking session schema changes. |

### Utils

| File | Export | Description |
|---|---|---|
| `server/utils/otp.ts` | `generateOtp()` | Returns 6-digit random number string (`Math.floor(100000 + Math.random() * 900000)`) |
| `server/utils/mailer.ts` | `sendEmailWithOtp(to, otp)` | Sends OTP email via nodemailer using `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, and `SMTP_PASS`. Port 465 uses implicit TLS; the sender is `SMTP_USER`. |
| `server/utils/generateSign.ts` | `generateSign(requestOption, app_secret)` | TikTok Shop HMAC-SHA256 request signing: sort params alphabetically → `{path}{params}{body}` → wrap with `app_secret` → HMAC-SHA256 hex. |
| `server/utils/tiktokDB.ts` | `updateCompanyForTiktok(...)` | Updates `Company` row with TikTok OAuth tokens (`tiktokAccessToken`, `tiktokRefreshToken`, `tiktokCipher`, `tiktokStoreName`, expiry fields). Uses `server/prisma` (bare). |
| `apps/storefront/server/features/cleanup/shared/cleanUpDel.ts` | `applyBillDeletionCleanup(opts)` | Hard-deletes bills and re-sequences invoice numbers. Renumbering is set-based raw SQL (`UPDATE ... FROM` with `ROW_NUMBER()`) so cleanup does not issue one update round-trip per remaining bill. Bug fixed: inner `prisma.bill.update` changed to `tx.bill.update` to correctly participate in the Prisma transaction. |
| `apps/storefront/server/features/cleanup/shared/cleanUpGet.ts` | `previewBillsForReduction(opts)` | Dry-run: finds bills matching cleanup criteria. Returns the existing deletion plan plus `reductionPlan` / `reductionAmount` for exact amount-reduction cleanup. Reduce preview accepts repeatable `reductionRules[]` (`fromAmount`, `toAmount`, `reducePercent`); `toAmount = 0` means no upper limit, and each bill uses the first matching rule by bill total. Bug fixed: `timePref` was not used in `orderBy` — now applies `{ createdAt: timePref === 'oldest' ? 'asc' : 'desc' }`. Also adds `precedence: { not: true }` to exclude already-soft-deleted bills from candidates. |
| `apps/storefront/server/features/cleanup/shared/cleanUpReduce.ts` | `applyBillReductionCleanup(opts)` | Cleanup amount-reduction utility. Requires schema-owned `original_*` columns and locks/rejects bills with receipt history; stores first real bill/entry amounts (`bills.original_subtotal`, `bills.original_grand_total`, `bills.original_discount`, `entries.original_rate`, `entries.original_value`, `entries.original_discount`), then lowers `entries.rate`, `entries.value`, `bills.subtotal`, and `bills.grand_total` from the preview `reductionPlan`, recalculates `entries.tax` from the linked category tax config using the reduced per-unit value (`value / qty`), and sets visible bill/entry discounts to `0`. Treats `0` snapshot values as missing so accidental zero originals are backfilled from the current real value before reduction. |
| `apps/storefront/server/features/cleanup/shared/cleanUpSoftDel.ts` | `applySoftBillDeletionCleanup(opts)` | New utility. Sets `precedence = true` on matched `bills` and their `billHistories`, then re-sequences invoice numbers for remaining non-soft-deleted bills with one set-based raw SQL update. |
| `server/utils/db.ts` | — | Additional DB helpers for server routes |

### WebSocket server

**`server/ws/server.ts`** — standalone `ws` WebSocket server on **port 3003**.

- `clients: Map<companyId, Set<WebSocket>>` — tracks connected clients per company
- Connection: client must pass `?companyId=` query param, else closed with code 4001
- `broadcastToCompany(companyId, notification)` sends `Notification` JSON to open company sockets. No active notification API route imports it.
- Cleans up empty company sets on disconnect

Legacy standalone module. The active `useNotifications` client refreshes through authenticated REST instead.

---

## Nuxt API Routes (`storetools/server/api/`)

All files under `storetools/server/api/`. These are Nuxt H3 route handlers, **distinct from the Express `server/` folder**.

Auth: most routes call `useAuthSession(event)` and read `session.data.companyId`.

### Branch management

| Route | Method | Behavior |
|---|---|---|
| `branches` | GET | Returns the selected company and its direct branches. |
| `branches/head-office` | POST | Checks active admin membership and marks a root company as a head office. |
| `branches` | POST | Checks active head office admin membership and creates a branch company, owner membership, input defaults, expense category, and pipeline in one transaction. |

`POST /api/auth/switch-company` is in the auth Nuxt layer; it checks active user membership or head-office admin access before rebuilding the company-scoped session.
`GET /api/auth/accessible-companies` lists permitted companies. Only admins of the actual active head office receive direct active branch access. `POST /api/auth/switch-company` changes the actual sidebar/session company; `keepOrganization` is rejected. The obsolete `read-scope` and `view-scope` endpoints return 410.

`useCompanyScope.ts` and `useCompanyFetch.ts` send `x-company-filter` (one ID or `*`) for table reads and `x-company-id` for form/row operations. `organizationReadScope.ts` expands `*` to authorized IDs and authorizes URL `companyId` selections for single-company exports. Invalid array filters are rejected. `organizationModelScope.ts` caps generated reads and included company-owned lists without broadening explicit filters. Generated writes validate ownership/relations inside a serializable transaction with a 30-second execution deadline and a 15-second maximum connection wait. `company-request.ts` checks custom SQL request relations, rejects conflicting header/query/body ownership and retains the selected company in request context; `lockCompanyRequest.ts` holds referenced ownership locks through writes. `companyRequestScope.ts` supplies company-owned settings and selected account defaults without changing the login session. Daily, GST, Summary, Users and Dashboard use one-company selectors; Accounts, Profit and Online support table filters.

The seller `/api/model/*` endpoint requires authentication before constructing the enhanced client. BillHistory reads inherit the optional bill's company; generic history mutations and generic Company hierarchy changes are rejected. Nested company mutations through another model are rejected; use company settings or the branch APIs. Existing BillHistory detail pages resolve the bill owner through `/api/organization/context`. Orphan history has no authorized company scope. Bill creation and bill-edit loading no longer issue runtime `ALTER TABLE`; schema changes belong in `schema.zmodel`.

`POST /api/coupons/generate` requires an authorized request company and a customer membership in that company. Coupon candidates and combined bill totals are company-scoped. Notification list/read-all/individual-read endpoints authorize their company; notification creation authorizes the company and uses the authenticated sender, and push notification sends authorize the target company. Cleanup requests additionally require the cleanup session flag.

`GET /api/organization/context` returns an authorized company settings whitelist; model/id lookup resolves existing form ownership from the database. `POST /api/organization/transfer` accepts a preview or confirmed transfer. `companyTransfer.ts` discovers dependent records from schema relationships and logical ledger source IDs, returns explicit destination mapping requirements, and fingerprints the preview. Confirmation locks company counters and affected records, checks the fingerprint/mappings, moves linked documents, allocates destination numbers, reuses supplier/customer identities through destination links, adjusts stock and customer points, and recalculates source/destination account and staff ledgers. Supplier invoice references are retained. After moving linked documents, each transferred PO registers its header as the destination company purchase source; no PO-linked DC is needed. Failures roll back the transaction; serialization/deadlock conflicts return 409 for a fresh preview. Transfer confirmation moves the saved record immediately; forms reload or close afterward.

Quantity-only branch movement uses the separate ERP `/api/stock-transfers` routes,
implemented by `apps/erp/server/features/products/transfers/stock-transfers.ts`:

| Route | Behavior |
|---|---|
| `GET /api/stock-transfers` | Rechecks active head-office admin membership, returns active organization companies, installation readiness, user/company draft identity and the latest 50 immutable snapshots. |
| `GET /api/stock-transfers/stock` | Requires an authorized `sourceCompanyId`; supports text `q` or exact `barcode`. Returns up to 12 matching products with their available variant/size rows and exact item matches. All product/variant/item joins enforce the same company. |
| `POST /api/stock-transfers` | `preview:true` validates 1–500 unique item/whole-quantity lines in a repeatable-read read-only transaction and returns a review token and balances. Confirmation requires the token and `requestKey`, serializes organization transfers, locks/rechecks membership, company and stock rows, and commits catalog lineage, available stock, transfer counters and audit snapshot together. Duplicate keys replay the saved result only for the same payload. |

The actual session head office owns authorization; caller company headers cannot
select another organization. Barcode preservation and lineage do not move existing
sales/purchase documents. Destination conflicts reject the complete transaction;
serialization/deadlock failures return 409. The prepared branch-stock migration is
unapplied; GET exposes readiness and POST returns 503 before installation. See
[ARCH-pages-products.md](<../apps/erp/products/PRODUCTS.md>) for UI, stock formula and deployment constraints.

Verification: `npm run test:company-scope` exercises request filters/authorization and real PostgreSQL transfer fixtures, including missing mappings, insufficient-stock rollback, stale preview rejection, stock/ledger reconciliation, purchase-return stock reversal, and linked payment/expense create-update-delete handlers. Fixtures are rolled back. `scripts/check-company-scope.mjs` checks changed Vue/TypeScript syntax.
`npm run test:branches` is the database-free branch regression entrypoint (shared scopes, 133 model read boundaries, history ownership, API rejections, all-page syntax and real Chrome company controls). The read-only report API/export suite is `node --import tsx --test tests/report-pages.integration.test.ts`. Other integration suites must be inspected before execution; some older accounting/report fixtures create schemas and remain prohibited.
`node --import tsx --test tests/branch-readonly.test.ts` checks an existing active head-office admin and its branches using SELECT-only inspection: accessible companies, request filters, URL selection, generated model counts and outside-company rejection. It skips without creating fixtures when no existing head-office admin is available.
DB: routes use either `pool` from `~/server/db` (raw SQL) or `prisma` from `~/server/prisma` / `~/server/utils/prisma`.

---

## Infrastructure (shared)

| File | Purpose |
|---|---|
| `~/server/db.ts` | `pool` — `pg.Pool` for raw SQL (accounts/ledger/bill routes) |
| `~/server/prisma.ts` | `prisma` - bare `PrismaClient`; no payment middleware is registered |
| `~/server/utils/prisma.ts` | `prisma` (separate instance) with `$use` auto-notification middleware: creates `Notification` on Bill.create (ORDER_RECEIVED) and Expense.create (EXPENSE_CREATED) |
| `~/server/ws/server.ts` | Legacy raw `ws` WebSocket on port 3003; no active notification API caller |
| `~/server/middleware/cors.ts` | CORS: allows Capacitor + localhost origins; OPTIONS preflight |
| `~/server/middleware/force-logout.ts` | Compares `session.authSessionVersion` vs `AUTH_SESSION_VERSION` env; deletes cookie + redirects on mismatch |

---

## notifications/

In-app notification system. Uses authenticated Prisma operations; clients refresh through REST every 30 seconds while visible and on focus.

| Route | Method | Description |
|---|---|---|
| `notifications/index` | GET | Requires seller authentication and authorizes `companyId`. Returns the last 50 company notifications excluding the authenticated user's own records; a supplied `userId` cannot impersonate another user. |
| `notifications/notify` | POST | Requires seller authentication and access to `companyId`; uses the authenticated user ID. Body type is `BILL`, `EXPENSE`, `ORDER` or `LOW_STOCK`. Returns after saving, with no placeholder broadcast dependency. Low-stock lookup requires a variant belonging to that company and sums its item quantities; missing variants return 404. |
| `notifications/[id]/read` | PATCH | Mark single notification read: route param `id` |
| `notifications/read-all` | PATCH | Mark all company notifications read: `?companyId=` |

---

## Root-level routes

| Route | Method | Auth | Description |
|---|---|---|---|
| `aify.post` | POST | — | AI product image: `{ url, key, view?, categoryName?, targetAudience? }`. Fetches image from URL, sends to Gemini 2.5 Flash (up to 3 attempts), resizes to 1024×1024 WebP, uploads to Cloudflare R2. Falls back to original on AI failure. Returns `{ success, url, usedAiImage, aiAttempts }` |
| `r2/upload.post` | POST | seller session | Validates an image data URI and object key, then uploads it through the server-only R2 client; browser code never receives R2 credentials |
| `r2/signed-url.post` | POST | seller session | Validates an object key and returns a server-generated signed R2 GET URL with a one-hour expiry |
| `r2/upload-url.post` | POST | seller session | `{ key, contentType }` → presigned R2 **PUT** URL (15 min) for a direct browser→R2 upload, plus the public `https://images.markit.co.in/{key}`. Content type must be `image/*` or `video/*`. Used by the gallery CMS for files too large to base64 through a serverless route (Vercel caps request bodies at ~4.5MB). Requires PUT + the storetools origin in the R2 bucket's CORS policy. |
| `r2/delete.post` | POST | seller session | `{ keys: string[] }` → deletes uploaded media from R2 after the row referencing it was removed or its image replaced. Any key a row still points at is **skipped** (see `server/utils/mediaCleanup.ts`), which is what makes the endpoint safe to call from the browser — a caller can only ever delete an already-detached key. Returns `{ deleted, count }`. Never throws on cleanup failure. |
| `gemini.js` | POST | — | **Cloudflare Worker** source file (not a Nuxt route). HMAC-signed upload secret auth, calls Gemini 2.5 Flash, stores AI image to R2 |
| `mails.ts` | GET | — | Returns hardcoded mock mail data (Nuxt UI template stub, not in use) |
| `model/[...].ts` | — | — | ZenStack model proxy (forwards requests to ZenStack runtime) |
| `secret.ts` | GET | session (requireAuth) | Auth test endpoint. Returns email from session. Not used in production |
| `send-otp.ts` | POST | — | Send OTP to email: `{ email }`. Generates 6-digit OTP, stores in `EmailOtp` with 10min expiry, sends via SMTP configured by `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, and `SMTP_PASS` (`utils/mailer`). Port 465 uses implicit TLS. |
| `verify-otp.ts` | POST | — | Verify email OTP: `{ email, otp }`. Checks expiry, validates match, deletes record on success |
| `updateCompany.put` | PUT | — | Update company with Shopify store name + access token: `{ shopifyStoreName, shopifyAccessToken, companyId }`. Delegates to `utils/db.updateCompany` |
| `upload.ts` | POST | — | **Main image upload handler** (fire-and-forget). Accepts `{ base64, key, isAiImage?, view?, categoryName?, targetAudience? }`. Responds immediately with `{ received: true }`, then processes in background via `setTimeout`. Background: if `isAiImage=true`, sends to Gemini (3 retries), resizes to 1024×1024 WebP, uploads to R2. If `isAiImage=false`, uploads original directly |
| `cron/whatsapp-notifications` | GET | CRON_SECRET bearer | Five-minute committed-state scan and bounded delivery of enabled active companies. Missing setup returns readiness false. No source business writes or runtime DDL. |

---

## Bugs

| File | Bug |
|---|---|
| `notifications/index.get.ts` | `console.log(userId)` on every request |
