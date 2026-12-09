# ERP Api

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

## After-sales

`GET /api/settings/customer-product-numbering` returns company-scoped `prefix`,
`nextNumber` (string), `nextReference`, `available` and `canEdit`. PUT accepts `{prefix}`
for admin/manager/accountant and audits the preceding/new prefix without resetting
the counter. Writes require the separately authorized numbering migration; a missing
installation returns 503. Public checkout has no prefix-setting endpoint. POS, manual
and ecommerce registration allocate from the same locked company counter after
installation and otherwise retain legacy references for compatibility.

`/api/after-sales/*` owns staff-only, company-scoped configuration CRUD/preview/archive,
product linking reads, customer-unit registration, agreements, claims, visits, readings
and explicit service invoicing. The daily authenticated `/api/cron/after-sales` processor
generates due occurrences and internal alerts. Runtime source integrations are no-ops
before migration installation; feature APIs report 503. See [ARCH-after-sales.md](<../after-sales/AFTER-SALES.md>) for
the complete route table, lifecycle behavior and prepared migration boundary.

`GET /api/after-sales/staff` uses active, non-deleted `company_users` memberships and
excludes cleanup users. It returns User IDs with the company membership's name, using
account email as a fallback. Service assignment enforces the same eligibility.

`GET /api/after-sales/customers/:id` validates the customer's company membership and
returns `customer`, purchase `rows`, `total`, `page` and `pageSize`. `q` searches product,
barcode, serial, reference and invoice; page sizes are 10/20/50 (default 20). Registered
units retain their service IDs; unregistered stock quantities from non-deleted sale
bills have `customer_product_id=null`. The read excludes charge/return lines and never
creates historical registrations. See `after-sales-customer-history.ts`.

`GET /api/after-sales/catalog` searches charges and service products by `q` and accepts
`includeArchived=true` for charge management. `POST /api/after-sales/catalog/charges`
creates or updates company-owned defaults (`id?`, `name`, `description`, `rate` before
tax, `tax`, `unit`, `archived`) and returns `{id,category}`. The write atomically
ensures/reuses the company's Service Charges category; catalogue reads include
`chargeCategory` (or null) without creating it. A company-scoped preference retains
the category ID through renames; an inactive category is restored on charge save or
service invoice issuance. New custom/free service invoices also receive this category.
Category creation/restoration is audited and serialized by the after-sales lock.
`billEdit/findUniqueBill` additionally returns `isServiceInvoice` and
`serviceChargeCategory`; the editor uses these to preserve charge tax/rates and supply
available defaults for previously uncategorized charges on explicit save.
Job saves accept `details.charges` non-stock lines and
`details.parts` catalog stock lines. Charge lines cannot carry stock identities; product
lines validate company ownership. First service invoice issuance requires completion
and supports zero total; repeated calls reuse the linked invoice. Product create,
update and batch-save payloads accept optional `isServiceProduct`; read/PO payloads
return it. These additions require prepared migration `20261030170000_service_items`.

---

## bill/

Invoice issuance is an optional `payload.billingMode='invoice'` on `bill/create`.
It requires a linked customer, positive total, full Credit tender, due date,
optional `invoicePaymentTerms` and `subject` (customer reference), plus enabled ERP
Accounting with an active receivable mapping. `invoice-flow.ts` validates these in
the existing transaction, forces `BILL/PENDING` and writes the existing invoice
fields. The update route preserves/validates invoice details for marked invoices.
No schema/posting-function changes or payment creation occur during issuance.

Billing (POS) operations. Core transaction routes.

| Route | Method | Auth | Description |
|---|---|---|---|
| `bill/create` | POST | company-scoped | Parameterized source DML in `create-bill-source.ts`, inside the handler's ownership-locked, idempotent transaction. Inserts bill/entries, applies entry-derived stock, staff credit, loyalty and coupon effects. Native triggers retain invoice numbering and financial posting; no stored create function or runtime schema setup. Combined coupon spending is restricted to its owning company. Returns `{ success, billId, invoiceNumber, generatedCoupons }`; changed retries return 409 and transient failures retain transaction retries. |
| `bill/offline` | POST | session | Stock-only update: `{ requestId, items, returnedItems, companyId }`. Changes `items.qty` and `sold_qty` equally in opposite directions in one transaction, including net negative sold quantities after returns; enabled stock-control triggers post inventory adjustments. A durable request receipt prevents duplicate stock/native valuation on identical retries; changed details under the same ID return 409. Verified by rollback sidebar regression. Uses `pool` from `~/server/db` |
| `bill/update` | POST | session | Full bill edit in a raw SQL / pg transaction. **Batched (O(1) round-trips):** one batched SELECT of old entries, one bulk entry `UPDATE … FROM unnest(...)`, one bulk stock `UPDATE`, one batched DELETE — instead of per-row queries. Creates new entries, updates existing, prunes removed, adjusts stock, updates bill header (including separate `account_id` and `credit_user_id` credit-party columns), syncs the linked `user_credit_transactions` BILL/CREDIT row when staff credit is present or removes it when staff credit is cleared, reconciles loyalty points, and creates earned GENERATE coupon vouchers (`coupon_clients`, single-use). Returns `{ success, generatedCoupons }`. |
| `bill/status-history` | GET | session + authorized company read scope | `?id=&type=bill\|order\|checkout` (type defaults to bill). Returns `{ document: { id, companyId, paidAt } \| null, history }`. History includes sequence (string), field, previousStatus, status, changedAt, source and actorId; ordered by sequence. A deleted document can have retained history and a null document. Missing/out-of-scope records return 404; invalid type/id returns 400. Requires the document-status-history migration. |
| `bill/createAccount` | POST | — | Creates B2B `accounts` record + optional `addresses` row in transaction. Body: `{ name, phone, address?, companyId }` |
| `bill/findBillCounter` | POST | session | Atomically increments `companies.bill_counter`, stores in session, returns value. **DEPRECATED / no longer called** by `billing.vue` — invoice numbers now come from the `bills` BEFORE INSERT trigger (`trigger_generate_invoice_number`). Endpoint left in place but unused. |
| `bill/by-barcode` | GET | session | Barcode lookup for billing page: `?barcode=`. Returns `{ id, size, qty, variant: { id, name, sprice, product: { name, categoryId } } }` or null. Uses raw SQL |
| `bill/findFirstItem` | GET | session + selected company access | POS item lookup by full barcode or `/` plus 1–6 digits. Slash input is padded to six digits and resolves distinct saved barcodes matching the selected company's `storecode` + letter prefix + numeric part; multiple prefixes return 409 requesting the full barcode, malformed shortcuts return 400, and no match returns null. The response includes the full `barcode`, item, variant and category tax config (taxType, fixedTax, thresholds). Zero/negative stock remains allowed. Uses read-only parameterized SQL. |
| `bill/searchItems` | GET | session + selected company access | Quote and billing/edit item typeahead: `?q=&limit=3&field=all`. Field accepts all/barcode/product/variant/brand/category/subcategory/collection. Specific fields match only their name/barcode; Brand matches product and variant brands. All combines them with barcode-first ranking. Positive stock and active product/variant required; catalog joins are company-scoped. Returns Prisma-like item rows plus variant/product brand and product collection names. Limit is a positive integer capped at 10; unknown fields return 400. Uses `apps/erp/server/features/erp/quotes/quote-product-search.ts`. |
| `bill/redeemClientPoints` | POST | — | Redeem or revert client loyalty points. Body: `{ companyId, clientId, points, mode: 'redeem'\|'revert' }`. `redeem` uses `AND points >= $3` guard. Returns updated `points` |
| `bill/findManyAccount` | GET | — | Lists accounts for company: `?companyId=` returns `[{ id, name, phone }]`. With `includeUsers=true`, returns grouped selector rows with account ids prefixed as `account:<id>` and staff ids as `user:<userId>`; user labels include `Name (code)` so code search works in POS/edit account selector. |
| `bill/findManyCategory` | GET | — | Lists active categories: `?companyId=`. Returns `[{ id, name, hsn }]` |
| `bill/findManyCoupon` | GET | — | Active coupons for company (within valid dates, `isActive=true`): `?companyId=`. Returns full coupon including `giftBarcode`, with `clients[]` from `coupon_clients` (each row includes `usageLimit` for generated-voucher remaining balance) and `used_clients[]` from `coupon_usages` |
| `bill/findUniqueClient` | GET | session | Client lookup by phone: `?phone=`. Returns `{ id, name, email, phone, companies: [{ points }] }` or null |
| `bill/findManyClient` | GET | session | Client lookup for billing/edit and after-sales. An omitted/blank `q` lists the first 20 company-linked, non-deleted clients by name; `?q=` searches name or normalized phone digits, returning up to 5 rows with exact matches first. Raw SQL joins `clients` + `company_clients`, scoped through the authenticated company request context. Response shape: `[{ id, name, phone, email, points }]` |

---

## billEdit/

Bill edit page data helpers.

| Route | Method | Description |
|---|---|---|
| `billEdit/findUniqueBill` | GET | Full bill data for edit page: `?billId=&companyId=`. Returns bill + address + client + entries + coupon usage via raw SQL. Entries include item/variant shape |
| `billEdit/findEntriesToDelete` | POST | Entries to delete for a bill: `{ billId, companyId, excludeEntryIds? }`. Returns entries not in `excludeEntryIds`. Used to find stock to restore on edit |
| `billEdit/deleteBill` | POST | Soft-delete bill and reverse stock/loyalty/coupon/staff-credit effects in one transaction. Body: `{ billId, companyId }`. Returns 404 if already deleted. Uses shared `apps/erp/server/features/erp/billing/bill-stock.ts` (see lifecycle contract below). |

---

## billSale/

`POST /api/billSale/findManyBills` powers the unified Sales table. Optional
`salesView=all|paynow|invoices|unpaid` (default all) uses `server/utils/sales-view.ts`
to filter both paginated rows and matching totals. `dateFilter=all|range` defaults
to range, preserving older/online callers. All skips issue-date filtering and uses
all dates for the independent collection total. Rows include due/terms/subject,
amountReceived, balanceDue, overdue and sendStatus. Totals additionally include
received/balance/overdue. Collections remain independent of tab and sales filters.
Invoice-code/subject/customer nonnumeric searches are parameterized; sorts are
allowlisted, including due date and receipt-derived received/balance. No source,
stock, journal or schema writes occur. `billSale/invoices` remains available for
the payment and retainer pickers; its separate page redirects to unified Sales.

| Route | Method | Description |
|---|---|---|
| `billSale/invoices` | GET | Authorized table-company scope; `q`, `state` (unpaid/partial/paid/overdue), issued `from`/`to`, `min`/`max` total, `page`, `pageSize`, allowlisted `sort` and `order`. Returns `{rows,total,summary}` with invoice/customer/due data, receipt-derived balances and sending status. `collectible=1` additionally includes outstanding legacy customer Credit/Split bills for the payment picker. Staff/marketplace/deleted/cleanup-hidden sources are excluded. |
| `billSale/payments` | GET | Authorized company receipt history with `q`, optional payment `from`/`to`, `min`/`max` amount, receipt `status`, `page`, `pageSize`, allowlisted `sort` and `order`. Returns `{rows,total,summary}`; active/reversed receipts retain receiving account/method/date and references. Summary received/count exclude reversed receipts; reversed amounts have their own total. |

`apps/erp/server/features/erp/billing/invoice-lists.ts` builds these SELECTs. `receiptData.ts` enriches
marked invoice documents with terms/reference, due date and current balances.
Bill source create/update also persist the existing numeric `adjustment` field;
invalid signed amounts reject. Update preserves it when omitted. Bill edit and
receipt reads return it independently of `discount` / `discountType`, and receipt
reads preserve historical surcharge semantics.
Saved receipt data includes coupon value, redeemed points, current available client
points, unit visibility from the owning company's variant inputs, entry sizes and
return flags, and generated vouchers scoped to the bill's company/client. Signed
receipt row/totals mapping is shared with billing and bill edit. The Subject caption
is used consistently in invoice document footers.
Bill create/update also save existing `notes` / `terms_and_conditions` fields after
shared text validation (5,000 / 10,000 characters). Update preserves either field
when omitted. Bill edit reads, sales rows and receipt data return both fields; this applies to
ordinary bills and invoice mode. Quote preferences persist independent text-retention
booleans in their existing defaults JSON, and conversion copies only selected text
to draft/issued invoice snapshots and Bill fields. Email uses the issued Bill text.
`server/utils/document-list.ts` validates paging (pageSize defaults to 20, maximum
500 for exports), dates, amount bounds and sort options. Filters precede sorting
and pagination; summary amounts cover the complete filtered result. India-day
boundaries apply to invoice/payment timestamps. Quote list uses `quote-list.ts`
with the same controls and `{rows,total,summary}` response, plus quote status and
date-only quote dates; it retains its single owning-company scope.
`whatsapp/send-payment-template` records accepted/failed invoice sends in the
existing audit table (`resource='invoice-send'`, owning bill `resourceId`). Its
delivery status is separate from payment state. If provider acceptance succeeds
but audit recording fails, the response stays successful with `trackingWarning`;
it never reports an accepted send as failed or creates a payment.

Sales list page operations.

Bill stock lifecycle (`apps/erp/server/features/erp/billing/bill-stock.ts`): both delete routes and restore
hold the company-scoped bill row lock before reading saved entries. Quantities are
combined per item, with returns subtracting from the sale quantity. Restore adds
this net quantity to `sold_qty` and subtracts it from `qty`; deletion applies the
exact inverse. Item rows are company-scoped and locked in ID order; missing or
foreign linked items abort with 409. Entries without an item link and non-positive
quantities have no stock effect. Bill state, stock and other source effects commit
together; repeat requests in the wrong state return 404 before stock changes.
`bill/update` rejects deleted bills with 409 until restored, preventing edits from
moving stock while the original sale is reversed. Existing POS negative-stock
behavior is preserved. In-memory regression coverage:
`npx tsx --test tests/bill-stock-lifecycle.test.ts` (no database connection).

| Route | Method | Description |
|---|---|---|
| `billSale/findManyBills` | POST | Paginated, filtered, sorted bills list. Search rules (server-side): non-numeric → `clients.name ILIKE`; numeric AND fits int (≤ 2147483647) → `(b.invoice_number = N AND b.created_at > closingDate) OR c.phone ILIKE %N%` — invoice matches sorted to top via `invoice_match DESC`; numeric AND too large → `c.phone ILIKE` only. `closingDate` is read from the auth session and applies only to the invoice arm of the OR. Other filters: status, paymentMethods, min/maxGrandTotal, dateRange (date range is dropped when a search is active). Sort: invoiceNumber/createdAt/grandTotal/paymentStatus. Cleanup sessions use saved original bill/entry values where available for row values, min/max total filter, grand-total sort, and summary totals. Returns `{ rows[], total, totals, collections: { total, creditRepayments, byMethod: { Cash, UPI, Card, Bank, Cheque } } }`. Both collection totals and the method breakdown mean credit repayments only, excluding direct sale payments; method amounts retain dated reversal deductions. They use selected payment dates and authorized company IDs independently of invoice filters/pagination, including older-bill receipts and dated reversals through `billSalesSql`. Invalid or reversed date ranges return 400. |
| `billSale/deleteBill` | POST | Soft-delete bill and reverse stock/loyalty/coupon/staff-credit effects in one transaction: `{ billId, companyId }`. Returns `invoiceNumber`; already deleted returns 404. |
| `billSale/restoreBill` | POST | Restore a deleted bill from `/saleshistory`: `{ billId, companyId }`. Re-applies stock/loyalty/coupon/staff-credit effects in one transaction and returns `invoiceNumber`; an active or missing bill returns 404. |
| `billSale/receipt` | GET | Print data for a bill receipt: `?id=`. Returns formatted print payload with entries, company info, totals, UPI ID, GSTIN, tqty/tvalue/ttvalue/tdiscount. **Bug:** `console.log('SALE ENTRIES:', sale.entries)` |
| `billSale/history` | GET | `?id=&page=1` returns `{rows,total,page,pageSize:20}` for the Sales detail panel. Authorizes the bill against `getReadCompanyIds` before reading snapshots; ordinary sessions exclude precedence-marked bills/history. Rows expose snapshot ID/data/operation/changedAt and sort by changedAt DESC, ID DESC. Bill validation, count and page share a repeatable-read read-only transaction. Invalid pages return 400; absent/out-of-scope bills return 404. No schema changes or writes. |
| `billSale/updateBillNotes` | POST | Update bill notes: `{ billId, companyId, notes }` |
| `billSale/updatePaymentStatus` | POST | Scoped non-credit status correction; preserves `created_at`. Credit settlement returns 409 and directs to dated receipts. Active receipts block changing/reopening the bill; unchanged status is a no-op. |
| `billSale/share-receipt` | POST | Authenticated, authorized bill/company lookup; issues a 30-day HMAC receipt link without database writes. |
| `receipt-share` | GET | Public bearer token; validates signature/expiry and reads only its bill/company via receiptData. Returns current company receipt template; no-store response. |
| `billSale/receipts` | GET | Company-scoped `?billId=` returns outstanding, immutable payment history and active native CASH/BANK choices. Only active customer POS credit bills are supported. |
| `billSale/receipts` | POST | `{ billId, amount, paymentDate, paymentMethod, accountId, reference?, requestId, companyId? }`. Validates amount/date/account, locks the bill, inserts Payment + published balanced receipt journal and derives PENDING/PAID. Retains invoice date/method/splits and uses durable idempotency. Requires a posted ERP receivable source. |
| `billSale/reverseReceipt` | POST | `{ billId, receiptId, paymentDate, reference?, requestId, companyId? }`. Admin/manager/accountant only. Posts opposite journal on reversal date, retains original receipt/journal, marks source receipt reversed and reopens due. |
| `billSale/updatePaymentMethod` | POST | Scoped original-tender correction with a bill lock. PAID/PENDING customer Credit/Split bills can be corrected once all active collections are reversed, or immediately if none exist. Zero remaining original credit derives PAID, otherwise PENDING. Active receipts return 409 with `data.code=BILL_RECEIPTS_REQUIRE_REVERSAL`, shared with delete guards, so Sales opens reversal first. Reversed receipts/journals remain intact and no longer block correction. Staff credit still uses its source workflow. |

---

## category/

| Route | Method | Description |
|---|---|---|
| `category/stock-by-category.pdf` | GET | PDF report: stock quantity grouped by category + subcategory. Auth required. Generates jsPDF A4 with alternating row shading. Returns `application/pdf` |

---

## coupons/

| Route | Method | Description |
|---|---|---|
| `coupons/generate` | POST | Legacy standalone GENERATE coupon endpoint. Body: `{ clientId, grandTotal }`. Checks minBillAmount, isBillCombine (aggregates past bills), perClientLimit, usageLimit. Creates `CouponClient` rows. Current billing/edit save flows instead generate earned coupons transactionally inside `bill/create` and `bill/update`. |

---

## sales-orders/

Authenticated, selected-company ERP source routes; writes use the same staff roles
as quote source APIs. GET list accepts q/status/from/to/min/max/page/pageSize and
allowlisted orderNumber/orderDate/clientName/expectedShipmentDate/status/total sorting.
GET `sales-orders/:orderId` reads one consistent document/design snapshot. POST creates,
PUT `:orderId` updates with requestId/revision, and DELETE soft-deletes orders without
linked invoices. Creation reserves existing company numbering; all writes validate
owned customer/variants and compute totals. No bills, stock, receipts or journals are
created. Canonical fields include orderDate/expectedShipmentDate/deliveryMethod plus
customer, subject, staff, notes/terms, discount/adjustment and quote-compatible lines.

GET/PUT `sales-orders/preferences` manage independent sales-orders/defaults company
JSON with the prior value backed up. Management roles alone save settings. The shared
A4/A5/Letter design schema (legacy default A4), notes/terms/visibility and terminal-order editing policy apply;
quote approval/conversion fields have no sales-order workflow. Per-order metadata
uses existing GeneralPreference sales-orders/document:<id> keys. Generic SalesOrder/
SalesOrderItem and this preference namespace cannot bypass the source APIs. Delete
rejects live Bill links or invoiced=true. No schema or function installation occurs.

## quotes/

The ERP quote page uses the existing quote models through company-authorized raw-pg
routes and `apps/erp/server/features/erp/quotes/erp-quotes.ts`. GETs require an authenticated session and
company access; writes additionally allow admin/manager/accountant/biller/user roles.
Selected customers must be linked to that company and linked variants must belong to it.

| Route | Method | Description |
|---|---|---|
| `quotes` | GET | Selected company list. `q`, optional `status`, quote `from`/`to`, `min`/`max` total, `page`, `pageSize` (default 20, max 500), allowlisted `sort`/`order`; `{ rows, total, summary }`. Searches quote number, subject, reference and live/snapshotted customer name/phone. Excludes deleted quotes. |
| `quotes` | POST | Creates a validated quote and lines. Requires `requestId`; assigns a company-counter number in the source transaction. Returns `{ id, quoteNumber, revision, workflow }`; ACCEPTED can trigger configured invoice conversion. |
| `quotes/:quoteId` | GET | Company-owned quote, ordered lines with owned variant thumbnails, customer snapshot/current active address, pricing metadata, public `documentCompany` branding and current company `documentDesign`, read together in a repeatable-read, read-only transaction. |
| `quotes/:quoteId` | PUT | Requires the last `revision` and a fresh `requestId`; validates/replaces lines and recomputes totals atomically. Preserves unrelated custom-value JSON and fields outside this editor. Stale revisions return 409. |
| `quotes/:quoteId` | DELETE | Sets `deleted=true` only for the selected company's quote; retains source rows. |
| `quotes/preferences` | GET/PUT | Authorized company preferences. GET returns `{preferences,company,canManage}` with the selected company's public branding/contact profile; PUT requires admin/manager/accountant, validates A4/A5/Letter documentDesign with optional tableStyle and text borders/booleans/text/conversion/due days (2 MB JSON request limit) and backs up/upserts GeneralPreference JSON (`quotes/defaults`). |
| `quotes/:quoteId/share` | POST | Authorized repeatable-read snapshot; returns a 30-day signed revision-bound `/quote/:token` path for manual sharing. No message is sent and stored status is unchanged. |
| `quote-share` | GET/POST | Public bearer-token read/response. GET returns only quote/company/response availability. POST accepts token and ACCEPTED/DECLINED; validates current revision, enabled policy/status and expiry under company/quote locks. Records a final response and invokes acceptance conversion. Same-decision retries are idempotent. |

Quote detail/designer/public reads use `apps/erp/server/features/erp/quotes/quote-document.ts` for selected
company branding and linked active customer addresses. Only public logo/contact/
address/tax fields are selected; bank/authentication fields are excluded. Customer
addresses owned by another company cannot be selected. `readQuote` joins variant
images on both variant ID and the quote company. These presentation reads do not
change documents, stock or quote/invoice conversion behavior.
| `quotes/:quoteId/workflow` | POST | Authorized quote writer; `{action:retry\|issue\|email}` retries conversion, issues a current quote-backed invoice draft or retries invoice email. Returns `{success,workflow}`. Errors remain visible and cannot create a second linked invoice. |

POST/PUT accept `clientId`, `quoteDate`, optional `expiryDate`, `referenceNumber`,
`subject`, `salesperson`, `status`, `notes`, `termsAndConditions`, `paymentTerms`,
`deliveryEstimate`, `discount`, `discountType` (`amount`/`percent`), `adjustment`,
optional legacy `pdfTemplate` (classic/modern/compact, retained for compatibility), boolean `hideZeroValueItems`, and
1–200 items. Each item has a unique client line `id`, optional `variantId`,
`name`, `description`, `barcode`, `size`, `unit`, `quantity`, `rate`, `discount` and
`tax`. Rates include tax; discounts are percentages per line. The server calculates
line amounts and document totals and stores extra pricing details under `_erpQuote`
in existing `quote_custom_field_values.field_values`. These routes never create
database objects. Acceptance conversion can invoke the existing bill source, stock
and native posting; it never records payment. Drafts stay in quote workflow metadata
and are listed with `GET quotes?drafts=1` until issue. The shared source-request
audit receipt makes unchanged retries idempotent. Generated model writes cannot
bypass quote source or preference APIs.

## Removed document APIs

The 2026-06-15 cleanup moved the former `general-preferences/`, `quotes/`, `sales-orders/next-number`, `invoices/next-number`, and `payments/next-number` route files out of active `storetools/server/api/`. The dedicated ERP quote routes now implement persistence, preferences and workflows. The old generic preferences, service-invoice and received-payment document APIs remain removed; dedicated sales-order source APIs now implement the ERP order module; current customer receipts use the separate billSale receipt APIs.

---

## discount/

| Route | Method | Description |
|---|---|---|
| `discount/apply` | POST | Bulk discount apply: `{ companyId, discountPercentage, filters }`. Filters: categoryId, subcategoryId, status, dateRange, brand, minRating, maxSprice, minMargin. Updates `variants.discount` + `variants.d_price` (= sprice - sprice×discount/100). Returns `updatedCount`. Creates own `Pool` (inline). |

---

## options/

Dropdown option loaders for filter UIs. All require `useAuthSession`.

| Route | Description |
|---|---|
| `options/brands` | Distinct brand names for company (active products). Returns `[{ label, value }]` |
| `options/categories` | Category options for company |
| `options/distributors` | Distributor options for company |
| `options/ratings` | Rating options for company products |

---

## products/

| Route | Method | Description |
|---|---|---|
| `products/create` | POST | **Product creation transaction** (raw SQL, own `Pool`). Body: `{ payload{name,brandId,description,status}, variants, companyId, poId?, category?, subcategory?, categoryTax?, deliveryType, productId? }`. One transaction, **batched** multi-row variant + item inserts (items seed `initial_qty = qty`). Writes `brand_id` (earlier `brand` non-existent-column bug fixed). Accepts optional caller `productId`. Retry on transient PG errors. Logs failures to `save_error_requests` |
| `products/[id]` | GET | session | Raw SQL product read (product + brand/category/subcategory + variants + items including `initialQty` and `soldQty`), camelCase shape. Replaces `useFindUniqueProduct` (edit page) |
| `products/update` | POST | session | Raw SQL product update (one txn): COALESCE product fields, prune removed variants/items, **batched** multi-row variant + item upserts (`ON CONFLICT`), server-side tax recalc. `initial_qty` seeded on INSERT. Existing item stock is computed as `initial_qty - sold_qty - supplier-return quantity` using the latest stored sold counter and company-scoped purchase-return rows. `updateInitialQty: true` interprets submitted qty as purchased qty; otherwise initial qty is preserved unless that item explicitly sends `updateInitialQty: true`. Item `initialQty` supplies the new baseline (legacy purchase callers supply `qty`). Incoming current/sold counters and `updateStockQty` cannot reset stored counters. Returns item `initialQty` and `soldQty` alongside `qty`. Used by normal product edit and purchase product edit; `syncPurchaseOrder: true` recalculates PO totals. Replaces nested `useUpdateProduct` |
| `products/by-ids` | POST | session | Read-only company-scoped product list by `{ ids }`, including `companyId`, `purchaseorderId`, `productNo`, variant `variantNo`, brand/category/subcategory and items with `initialQty`. Used by the purchase draft to load selected saved products. |
| `products/unassigned` | GET | Read-only, single authorized form company. Optional `search` matches product/variant name, variant code or product/variant number. Returns up to 50 product choices with no PO link. Selection does not reserve or modify records; Save validates again under locks. |
| `products/delete` | POST | session | Raw SQL product delete `{ id }` (company-scoped; variants/items cascade). Replaces `useDeleteProduct` |
| `products/category-tax` | GET | session | Category tax fields `?id=` for variant tax recalc. Replaces `useFindUniqueCategory` |
| `products/save-batch` | POST | One transaction saves new `products` and/or links `existingProductIds` to a new PO (`po`) or an existing PO (`poId`); rejects both PO options together. Existing-only saves are supported. `purchase-product-links.ts` locks the owning PO and selected company-scoped products, rejects missing/foreign records or another PO assignment, and permits idempotent links to the same PO. New records, links, server-recalculated totals and accounting commit/roll back together. Existing item quantities and settlements stay intact. Returns new products with `productNo`, `variantNo` and trigger barcodes. Requires the separately deployed catalog-number migration. |

---

## purchaseorder/

| Route | Method | Description |
|---|---|---|
| `purchaseorder/create` | POST | Creates empty `PurchaseOrder` for session company. Returns `{ id }`. Used by distributor/PO flows that route to `/products/purchase?poId=...`; `/products/add` no longer calls it up front. **Bug:** `console.log('res', res)` |
| `purchaseorder/save` | POST (session) | Atomic new PO: increments the company purchase counter (number = counter-1), validates and links selected `productIds` through `purchase-product-links.ts`, recalculates totals from linked products, and registers the PO source. Credit POs create no DC; paid POs create one numbered DP. Invalid/missing/foreign/other-PO selections roll back the entire transaction. |
| `purchaseorder/options` | GET | Read-only single authorized form company. Searches saved PO number, supplier bill or supplier name; returns up to 50 choices for the product-list Link to Purchase order modal. |
| `purchaseorder/update` | POST (session) | Raw SQL atomic PO edit: PO row/source update preserving actual payments and standalone credits. Replaces `syncEditedPurchasePayment`. Existing same-supplier purchase accounting is updated in place by `purchase-accounting-update.ts`, preserving journal identity and auditing its previous values before commit; the deferred trigger sees the synchronized signature. |
| `purchaseorder/[id]` | GET (session) | Raw SQL PO read (PO + products with `productNo` + variants with `variantNo` + items incl. `initialQty`). Replaces `useFindUniquePurchaseOrder` |

---

## report/

Analytics and reporting endpoints. All auth via `useAuthSession`.

| Route | Method | Description |
|---|---|---|
| `report/report` | GET | Daily source sales/credit collections, expenses/payroll/purchases, transfers, Receive/Pay, investments, category/brand sales and posted fund movement. Authorizes one selected company. The screen starts `block=sales|expenses|transfers|transactions|investments|movement|items` concurrently. `details` returns salary rows only; `print` batches credit bills and expense detail. Compatibility `money`/`balances` and omitted-block complete responses remain supported; invalid blocks return 400. Cleanup sessions use preserved originals; `showCleanedValues=true` selects current values and excludes precedence bills. See [ARCH-pages-reports.md](<../reports/REPORTS.md>) for query structure and verification. |
| `report/dashboard` | GET | **Main accounts report**: `?startDate=&endDate=`. 10 parallel SQL queries for pre-period opening balances (cash+bank each: sales, expenses, distributor, money, transfers). Then period queries for: sales breakdown (cash/UPI/card/credit + split), brand sales, credit sales, expenses, distributor payments, category sales, transfers, money transactions. Returns full balances + cashBalance/bankBalance + revenueByCategory + categorySales + brandSales |
| `report/profit` | GET | Profit report: `?startDate=&endDate=`. Entry-level COGS calculation using `v.p_price` or category margin fallback. Returns `{ summary, bills[], categoryProfit[], categoryProfitChart[] }` |
| `report/account` | GET | **Accounts report** (Finance page): `?from=&to=`. Calculates cash+bank opening balances, then period: sales/expenses/distributor/money/transfers/investments/account_transfers. Returns `{ balances, breakdown, pnl, charts }` with cash/bank flow chart data |
| `report/online` | GET | Markit (online) sales report: `?startDate=&endDate=`. Same as report/report but filtered to `is_markit=true`. Returns `totalSales, salesByPaymentMethod, revenueByCategory, categorySales, billCount` |
| `report/onlinebills` | GET | Online bills list |
| `report/generate-sales.pdf` | GET | Daily PDF: period cash/bank movement, separate customer dues, sales/collections, expenses/salary, purchase payments, transfers, Receive/Pay, investments, Daily Sales and Daily Expenses tables, and expense-category totals. SQL groups daily totals by India calendar dates; daily expense totals include paid expenses and salary. Uses three data queries; no individual invoice/expense/salary rows or opening/closing calculation. Cleanup sessions use original bill totals where available. Returns `application/pdf` |
| `report/generate-sales.excel` | GET | Daily workbook with the same grouped source loader and three-query budget as PDF; Daily Sales and Daily Expenses sheets have numeric totals, ascending dates and period totals; individual Bills/Expense Details/Salary Given sheets are omitted |
| `report/generate-profit.pdf` | GET | Profit summary PDF: Sales, COGS, Profit, Total Expense, Net Profit. Simple 5-row table. Returns `application/pdf` |
| `report/gstr1` | GET | GSTR-1 (outward supplies). Sources from `bills + entries` filtered to `b.deleted=false`, `b.payment_status IN (PAID,PENDING)`, `b.is_markit=false`. Returns kpi + rate-wise + HSN summary. |
| `report/gstr3b` | GET | GSTR-3B summary. Outward values use bill sources. Table 4 ITC reads positive purchase orders directly through company-scoped product/variant/item joins, using the PO date once per order. Existing per-item tax and `v.tax > 0` rules remain. |
| `report/gstr2b` | GET | GSTR-2B inward supplies. Positive POs join directly to company-scoped products/variants/items once per order, using the PO date/supplier. Standalone product credits are included at 0% tax; received-money credits are excluded. Returns kpi, rateSummary and distributorSummary. |
| `report/generate-gstr1.excel` | GET | Excel export of GSTR-1. |
| `report/generate-gstr3b.excel` | GET | Excel export of GSTR-3B. Same Table 4 ITC source change as `gstr3b.get.ts`. |
| `report/generate-gstr2b.excel` | GET | Excel export of GSTR-2B. Same purchase orders plus standalone product credits source as `gstr2b.get.ts`; writes Summary / Rate-wise ITC / Distributor-wise sheets. |

---

## downloads/

Per-distributor and per-PO PDF/Excel export endpoints. All auth via `useAuthSession`.

| Route | Method | Description |
|---|---|---|
| `downloads/distributor-po.pdf` | GET | Distributor PO list PDF: `?distributorId=&startDate=&endDate=&search=&paymentType=&dueOnly=`. |
| `downloads/distributor-po.excel` | GET | Excel version of the above. |
| `downloads/distributor-credits.pdf` | GET | **Distributor transactions PDF.** `?distributorId=&startDate=&endDate=&type=ALL\|PURCHASE\|CREDIT\|PAYMENT\|PURCHASE RETURN`. When `startDate`/`endDate` are omitted (called by the main-table "Download Transactions" action), the endpoint returns the all-time ledger. Sources: `distributor_credits` (split into PURCHASE if `purchase_order_id` is set else CREDIT) + `distributor_payments` (PAYMENT or PURCHASE RETURN if `payment_type='RETURN'`, with `return_no` joined from `purchase_returns`). Layout: TRANSACTIONS centered title → company name + address (street/locality/city/state/pincode/phone/GSTIN from `companies` LEFT JOIN `addresses`) → distributor name (14pt) + address (9pt grey) → single-line meta `PERIOD: From – To    GENERATED: ...` → table (Date · No · Type · Remarks · Debit · Credit) with green/red row backgrounds via `didParseCell` → footer with **Opening Balance · Total Debit · Total Credit · Closing Balance (Due)**. Opening balance = `distributor_companies.opening_due` + (credits − payments before `startDate`) when a window is set; closing = opening + total credit − total debit. |
| `downloads/distributor-credits.excel` | GET | Excel version with the same shape: title row, period row, header (Date/No/Type/Remarks/Debit/Credit), data rows with green/red fills, then a footer block with Opening Balance / Total Debit / Total Credit / Closing Balance. |
| `downloads/purchase-return.pdf` | GET | Single purchase-return PDF: `?purchaseReturnId=`. Bill-receipt style header (company + RETURN TO distributor) and items table. |
| `downloads/user-sales.{pdf,excel}` | GET | Per-user sales export. |
| `downloads/user-expenses.{pdf,excel}` | GET | Per-user expenses export. |

---

### Recurring invoices and retainers

`GET/POST /api/recurring-invoices`, `GET/PUT /api/recurring-invoices/:id`, and
`POST /api/recurring-invoices/:id/actions` own profile listing, create/edit/read and
`pause`, `resume`, `generate`, `issue` actions (`occurrenceId` selects a saved draft).
`GET/POST /api/retainer-invoices`, `GET/PUT /api/retainer-invoices/:id`,
`GET /api/retainer-invoices/options`, and `POST /api/retainer-invoices/:id/actions`
own advance requests, account choices and `sent`, `void`, `collect`, `apply`, `refund`,
`unapply` actions. Financial payloads include date/amount/reference; collections/refunds
also need paymentMethod/accountId, applications billId, removals eventId.

`invoice-program-route.ts` authorizes through `quoteCompany`, opens repeatable-read
read-only transactions for GET, or bounded write transactions for mutations. Mutations
require requestId and saves require the last revision for edits. Database tenant comes
from the authorized request context. Domain services use parameterized SQL, company and
document locks, and durable `saveSourceRequest` receipts. Missing module tables report a
setup-needed 503; no route executes DDL. Generic and nested generated mutations are
blocked. `GET /api/billSale/invoices?clientId=...` adds a bound customer filter used by
the application picker, preserving existing company/date/state/pagination filters.

`GET /api/cron/recurring-invoices` requires the configured CRON_SECRET Bearer token;
unauthenticated/development bypasses are absent. It invokes the bounded per-occurrence
processor and reports failed work with HTTP 500. See [ARCH-pages-erp.md](<../sales/WORKFLOWS.md>) for the dates,
accounting lifecycle, atomicity, limits and local-only migration deployment boundary.

### Invoice payment terms

`GET /api/settings/payment-terms` reads saved named terms for one authorized company
and returns `canCreate`. `POST` accepts `{name,days}` for admin, manager, accountant,
biller and user roles. It validates a 1–100-character name and integer days 0–3650,
locks the company, rejects duplicate preset/custom names and a 100-term limit, then
backs up the previous JSON and saves the new list in the same transaction.
`apps/erp/server/features/erp/billing/invoice-payment-terms.ts` uses existing GeneralPreference keys
`billing/payment-terms` and `payment-terms-backup`; no DDL or schema setup runs.
Request company selection is authorized by `getReadCompanyId`, independent of any
company ID in the body. Built-in date rules and Custom are supplied by the UI;
issued invoice text and due dates continue to use the existing Bill fields.

`GET/PUT /api/settings/sales-workflow` manages company-specific workflow navigation
setting in `general_preferences` (`sales-workflow/defaults`). GET returns
`{preferences:{version:1,includeInvoicing,includeAfterSales},canManage}` without writing;
absent flags default to disabled. Company & Branches owns the editor; after-sales
controls its group in both ERP and Storefront sidebars. PUT requires
admin/manager/accountant and at least one boolean `includeInvoicing` or
`includeAfterSales`; unknown fields and invalid booleans are rejected. It checks the
authorized company, locks its row, merges omitted flags from the saved value, backs up
prior JSON at `defaults-backup` and saves atomically. Generic model writes cannot
modify this preference page. Invoicing controls its workflow UI; after-sales controls
related navigation/inputs and new automatic POS/seller-order registrations. Existing
service integrity protections, document authorization, source postings and history
remain intact. See [ARCH-after-sales.md](<../after-sales/AFTER-SALES.md>) for the component and lifecycle gates.

`GET/PUT /api/settings/billing-preferences?document=invoice|sale` manages separate
company defaults in existing GeneralPreference `invoices/defaults` or
`sales/defaults`, with prior JSON retained under `defaults-backup`. GET returns
`preferences`, `configured`, `canManage`, and invoice payment-term choices. PUT
requires admin/manager/accountant, validates version-1 text limits (5,000/10,000),
page size (3/5/10/20/30/40), summary visibility and company-owned invoice payment
term IDs, then locks the authorized company and saves/backs up atomically. Company
selection uses the authorized request header, never a body company ID. Generic
preference writes cannot bypass this API. No schema changes or posting functions run.

### Company print designs

`GET /api/settings/print-templates` returns version-1 templates and receipt/label default IDs for the authorized request company. `PUT` requires admin/manager and validates IDs, dimensions, element bounds, logo data and matching default kinds through `apps/erp/features/print-design/shared/utils/print-templates.ts`. It updates only that company's existing preference namespace (`printer/templates`) and backs up the prior JSON under `printer/templates-backup` in one Prisma transaction. Limits: 12 templates, 40 elements each, 2 MB request JSON; images are inline PNG/JPEG data URLs after client normalization of PNG/JPEG/WebP uploads. Text sections accept optional heading/border flags; item tables accept optional validated tableStyle sizing/typography. Receipt JSON supports optional paperSize A4/A5/Letter and image placement flow/absolute; labels retain 100 x 150 mm limits. Sheet images are bounded to the first sheet. No DDL or database schema changes. `GET /api/billSale/receipt` also returns `companyId` and `printTemplate` from the bill's owning company for consistent cross-store receipt rendering.

`GET /api/settings/label-variables` returns active product/variant custom-field picker definitions for the authorized request company. `POST` accepts up to 500 combined item IDs/barcodes and returns only the catalogue-selected label values. `apps/erp/server/features/print-design/shared/labelVariables.ts` scopes item, variant and product to the request company, discards foreign category/brand/collection/purchase relations, and derives the distributor through the company-linked purchase order. The routes are read-only; no schema changes.

### Recurring expenses

`/api/accounts/recurring-expenses` GET/POST lists or creates fixed monthly schedules
for `useCompanyRequestSession`'s authorized company. `/:id` PUT edits future values and
PATCH toggles `active` without overwriting dates/amounts. Both constrain writes by company.
Categories are checked and locked within the save transaction; amounts use the shared
expense-tax validator. POST `/process` generates due entries only for that company.
GET `/api/cron/recurring-expenses` requires `CRON_SECRET` bearer authentication and
processes active companies globally. It returns a 500 when any occurrence fails; successful
occurrences stay committed. Both processors return created/failed/remaining counts
(on cron failure these are in error data). `apps/erp/server/features/erp/recurring-expenses/recurring-expenses.ts` owns the
bounded, atomic processor. See [ARCH-pages-erp.md](<../sales/WORKFLOWS.md>) for scheduling, setup and retry semantics.

### Receipt PDF sharing

`POST /api/billSale/share-receipt` accepts `{ billId, companyId?, pdf? }`. It authorizes company access and reads the owned bill before accepting a bounded PDF data URI. PDFs are stored as `application/pdf` under server-generated `receipts/{companyId}/{billId}/{uuid}.pdf` keys in R2. Returns `{ path, receiptId, expiresInDays: 30 }`; PDF paths include `pdf=1`. Calls without a PDF retain the previous signed viewer link behavior. `GET /api/receipt-share?token=...&pdf=1` verifies the signed document key, checks the bill still exists and redirects to a short-lived R2 download URL. Ordinary token reads still return receipt data. Upload/signing failures do not return a share link.

## Root-level routes

| Route | Method | Auth | Description |
|---|---|---|---|
| `dashboard.get` | GET | session | **Legacy dashboard** — fetches all data via Prisma (products, items, variants, bills+entries+expenses) and computes everything in JS. Returns 20+ computed fields. Deprecated in favor of `lib/api/useDashboardData.ts` ZenStack hooks. **Bugs:** `console.log("here")`, date filter uses `new Date(undefined)` if no query params |
| `gettax.get` | GET | session | Returns company categories with tax config: `{ id, shortCut, fixedTax, taxBelowThreshold, taxAboveThreshold, thresholdAmount, taxType }` |
| `item.post` | POST | session | Create initial items for company-owned variants without existing items. `{ variants }` seeds `initialQty = qty`, `soldQty = 0`. Locks variants and writes in one serializable transaction. Existing items return 409 directing callers to product edit, preserving barcodes and sales history. |
| `items/findFirst` | GET | session | Find item by `?sPrice=&categoryId=`. Used for manual price entry in billing. Returns item + variant + category tax |
| `stock-aggregate.post` | POST | — | Stock aggregation: `{ companyId, filters, groupBy }`. Groups variants by category/brand/rating/date/distributor. Returns `[{ [groupBy], stock, purchaseStock, qty }]`. **Bug:** `console.log` dumps full category breakdown on every category-grouped request |
