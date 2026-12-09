# Storefront Api

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

## Pickup handover list and carrier schedule

`POST /api/ecommerce-cms/pickup/add` accepts `{requestId,shipmentIds}` where parcel
IDs are `<orderId>:forward|exchange`. The authorized company comes from
`useCompanyRequestSession`. A transaction locks an open carrier-backed pickup and
the selected company-owned orders, rechecks the shared pending-parcel query for
carrier/location/availability, sets the per-leg pickup tag and updates local counts.
Retries return `added: 0`; stale selections return 409 without writes. The response
includes `carrierUpdated: false`: no carrier AWB-assignment call exists here.

`POST /api/ecommerce-cms/pickup/schedule` accepts `{requestId,date,startTime,endTime}`
and validates a real calendar date and a same-day 24-hour `HH:mm` range. It stores
`carrierSchedule` with source `manual` and an audit timestamp on the authorized
company's open carrier pickup. It records an allocated slot from the portal;
it does not reschedule it. Creation preserves requested date/time and the raw
carrier response. Creation and slot recording check the separately authorized
schedule migration before writing; creation checks before contacting the carrier.
The history reader tolerates absent new columns and reports unknown carrier slots.
See [ARCH-pages-orders.md](<../orders/WORKFLOWS.md>) and [SCHEMA.md](<../../../database/SCHEMA.md>) for field/migration details.

## cart/

Store frontend cart persistence (customer-facing e-commerce).

| Route | Method | Description |
|---|---|---|
| `cart/get` | GET | Get cart items: `?companyId=&clientId=`. Returns `{ items }` from `CartCompanyClient.cart.items`. Uses `utils/prisma` |
| `cart/update` | POST | Upsert cart: `{ companyId, clientId, items }`. Creates `CartCompanyClient` + `Cart` if not exists. **Bug:** `console.log('Cart updated:', cart)` |
| `cart/merge` | POST | Merge guest (local) cart with server cart after login: `{ guestItems, companyId, clientId }`. Adds quantities for matching variantId+size. **Bug:** `clientId` defaults to hardcoded UUID `'1db12f74-...'` as fallback |
| `cart/index.ts` | — | Index file (re-export or placeholder) |

---

## cleanup/

| Route | Method | Description |
|---|---|---|
| `cleanup/getCleanupBill` | POST | Preview bill cleanup (dry-run). Delegates to `previewBillsForReduction(body)` from `utils/cleanUpGet`. Already-soft-deleted bills (`precedence = true`) are excluded from candidates. Returns both deletion fields (`deleteBillIds`, `leastInvoice`) and amount-reduction fields (`reductionPlan`, `reductionRules`, `reductionAmount`, `reductionRemainingAmount`, `reducedBillsCount`). `reductionRules[]` caps how much each eligible bill can be reduced by amount range; legacy/default behavior is one `0, 0, 100` rule. |
| `cleanup/deleteCleanupBill` | POST | Execute bill cleanup. Accepts `deleteType: 'soft' \| 'permanent' \| 'reduce'` in request body. Routes to `applyBillReductionCleanup` when `deleteType === 'reduce'`, `applySoftBillDeletionCleanup` when `deleteType === 'soft'`, else `applyBillDeletionCleanup` (hard delete + renumber). Delete paths batch invoice resequencing into a single SQL update instead of per-bill Prisma updates. |
| `cleanup/bulkPaymentMethod` | POST | Cleanup-only bulk payment method shift. Accepts date range, `sourceMethods[]`, `targetMethod`, `amount`, sort preferences, and `dryRun`. Preview returns affected bill plan. Apply updates affected bills in one set-based `UPDATE ... FROM jsonb_to_recordset`, converting partial simple-method bills to `Split` and editing existing `split_payments` while keeping split totals equal to `grand_total`. |

---

## ecommerce-cms/

Custom storefront CMS APIs. Auth via `requireAuthSession(event)`, company-scoped by `session.data.companyId`, using `pool` raw SQL and table creation helpers in `apps/storefront/server/features/ecommerce-cms/shared/ecommFaqs.ts`.

Seller shipping under `ecommerce-cms/shipping/*` uses `useCompanyRequestSession` and
the in-process TypeScript implementation in `server/utils/shipping/`. It no longer
proxies to Python or reads `SHIPPING_SERVICE_URL`/`SHIPPING_SERVICE_TOKEN`.
Existing order-preview/create, bulk-preview/create, providers, serviceability,
tracking, cancellation/update, e-waybill, label-size/data/PDF, NDR, reverse/exchange
and pickup-location registration URLs retain their request/response shapes.
`create` and `bulk-label` accept POST; `label?trackingId` accepts GET;
`labels-zip` accepts POST with optional `orderIds` and streams a ZIP, including
`errors.txt` for skipped labels. Pickup requests continue through `ecommerce-cms/pickup/raise`.
Delhivery retains its full operation set; existing legacy transports retain their
limited create/track/cancel behavior, with unavailable capabilities rejected.
The public `webhooks/shipping/[companyId]/[provider]` handler verifies the enabled
carrier's company-specific secret locally, then forwards to the existing private
ecommerce webhook using `CUSTOM_API_URL` and `CUSTOM_API_SERVICE_TOKEN`. It does
not require a seller session and never accepts a destination URL from the caller.
See [ARCH-pages-orders.md](<../orders/WORKFLOWS.md>) and `server/utils/shipping/README.md` for lifecycle and setup.

| Route | Method | Description |
|---|---|---|
| `ecommerce-cms/storefront-source` | GET | Returns only the authenticated company's setup/readiness state, stable preview branch alias, and preview/production build statuses. While provisioning, it refreshes both initial deployments and their Vercel aliases, and marks the source ready only when both builds plus stable preview/production aliases are available; immutable deployment URLs, provider identifiers, and errors remain private. |
| `ecommerce-cms/storefront-source` | POST | Idempotently provisions the authenticated company's private GitHub repository and Vercel project. The server reads `companies.store_unique_name`, serializes concurrent attempts with a PostgreSQL advisory lock, connects the repository as a Vite project, disables Vercel SSO protection, upserts the shared custom-API base URL and server-derived company ID into Preview/Production Vite environments, sets the editor-origin allowlist only for Preview while keeping its Production value blank, then triggers `main` production plus `preview` preview deployments. The request accepts no seller-controlled provider, repository, company ID, branch, or build options. |
| `ecommerce-cms/storefront-agent/chat` | POST | Starts a stored background Antigravity interaction for the authenticated company's ready storefront. Accepts a browser-generated conversation ID, bounded prompt, and up to four bounded image inputs; repository identity, GitHub credentials, branch policy, agent instructions, and environment setup are server-derived. |
| `ecommerce-cms/storefront-agent/status` | GET | Polls only the authenticated company's stored interaction for the supplied conversation ID. Returns sanitized status/final model output while interaction and environment IDs remain server-side. On completion it compares the current `preview` commit with the request's starting SHA and, when changed, explicitly starts and records a Vercel preview deployment. |
| `ecommerce-cms/storefront-agent/sessions` | GET | Lists up to 30 recent company-scoped storefront agent sessions with title, lifecycle status/stage, timestamps and message count; private Gemini and repository identifiers are omitted. |
| `ecommerce-cms/storefront-agent/session` | GET | Loads one authenticated company's persisted storefront conversation messages and lifecycle state by conversation ID so the editor can reopen the same Antigravity interaction/environment chain. |
| `ecommerce-cms/faq` | GET/POST | Lists and creates company FAQ rows in `ecomm_faqs`; fields are `question`, `answer`, `sortOrder`, `status`. |
| `ecommerce-cms/faq/[id]` | PUT/DELETE | Updates or deletes a company FAQ row. |
| `ecommerce-cms/feedback` | GET/POST | Lists and creates custom storefront testimonials in `ecomm_feedback`, optionally linked to an existing company client via `company_clients`; fields include `customerName`, `title`, `message`, `rating`, `sortOrder`, `status`. |
| `ecommerce-cms/feedback/clients` | GET | Returns up to 200 clients linked to the current company for the feedback client selector. |
| `ecommerce-cms/feedback/[id]` | PUT/DELETE | Updates or deletes a company feedback row. PUT can clear or set `clientId` when the field is explicitly submitted. |
| `ecommerce-cms/blogs` | GET/POST | Lists and creates company blog rows in `ecomm_blogs`; fields include `title`, `slug`, `excerpt`, rich HTML `content`, optional image key, `tag`, `readMinutes`, `sortOrder`, `status`. |
| `ecommerce-cms/blogs/[id]` | PUT/DELETE | Updates or deletes a company blog row. |
| `ecommerce-cms/gallery` | GET/POST | Lists and creates storefront media rows in `ecomm_gallery`. Fields: `name`, `type` (`PHOTO`\|`VIDEO`), `mediaKey` (uploaded R2 object), `url` (YouTube link for VIDEO, image URL for PHOTO), `sortOrder`, `status`. At least one of `mediaKey`/`url` is required; both may be set. GET adds a computed `mediaUrl` and normalises legacy `YOUTUBE` rows to `VIDEO`. |
| `ecommerce-cms/gallery/[id]` | PUT/DELETE | Updates or deletes a gallery row. PUT merges against the stored row before validating, so a `{ status }`-only toggle does not trip the "needs an upload or a link" rule; `type` can be changed, `mediaKey`/`url` can be cleared by sending them as `null`. Deleting a row does **not** delete the R2 object. |

---

## like/

Store frontend wishlist (mirrors cart/ pattern).

| Route | Method | Description |
|---|---|---|
| `like/get` | GET | Get liked items: `?companyId=&clientId=`. Returns `{ items: variantIds[] }` from `LikeCompanyClient.like.variantIds` |
| `like/update` | POST | Upsert liked items (similar to cart/update) |
| `like/merge` | POST | Merge guest likes after login (similar to cart/merge) |

---

## Root-level routes

| Route | Method | Auth | Description |
|---|---|---|---|
| `applyPromoCode.post` | POST | — | Apply promo code: `{ code }`. **Bug:** calls `prisma.promoCode` but model is `Coupon` — runtime error |
| `create-order.post` | POST | — | Razorpay order creation: `{ amount }`. Returns Razorpay order object. Uses `RAZORPAY_KEY_ID`/`RAZORPAY_SECRET` env vars |
| `shopifyRegister.post` | POST | — | Shopify login: `{ email, password }`. Looks up user by email, compares hashed password. Returns `{ companies }`. **Bug:** references undefined `shopifyLogin` function (should be `import { shopifyLogin }`) |
| `shopify/shopifyProduct` | POST | session | Create product on Shopify: `{ productData }`. Uses `session.shopifyAccessToken`. Hardcoded to `bazaartests.myshopify.com` |
| `shopify/shopifyImage` | POST | session | Shopify image operations |
