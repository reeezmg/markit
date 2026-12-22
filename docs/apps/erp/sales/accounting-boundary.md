# Accounting Boundary

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

## New Accountant posting

Operational source writes no longer maintain the old Accounts ledger (2026-10-06).
The source documents, stock effects and native deferred posting transactions remain.
Legacy historical ledger rows are preserved; see [ARCH-pages-accounts.md](<../../finance/reference/WORKFLOWS.md>).

Billing, Sales and Expenses use company-scoped defaults configured under
Settings → Account; their Accounting buttons have been removed.
`/api/accountant/erp` GET/PUT and POST `/enable` are implemented by
`apps/finance/server/features/accountant/shared/erp.ts`. Setup requires admin/manager/accountant access.
Enabling records existing bills/expenses as excluded; only new documents auto-post.
Billing and Sales share one bill source, not separate journals.
The 2026-10-21 test-branch activation also provisioned its company-owned chart and
enabled staff accounting without importing history (see [ARCH-pages-accounts.md](<../../finance/reference/WORKFLOWS.md>)).
`tests/branch-billing-write.integration.test.ts` and
`tests/branch-expense-write.integration.test.ts` now require ERP enabled for both
offices instead of skipping branch journal assertions. Billing checks exact mapped
sales/tax/settlement amounts and customer receipt/reversal lines; expenses check
exact recovery/accrual/payment amounts through creation, edits and deletion.
Ordinary ERP posting requires bill `type = BILL` (null defaults to BILL). A linked
ecommerce invoice with `type = STANDARD` does not post through ordinary ERP history.
Its accounting belongs to the separate ecommerce connection; disabled connections
and excluded historical orders require their own history review. Enabling that
connection does not silently backfill old orders.
`20260927170000_erp_party_links` stores `sourceParties` ID/name snapshots on every
ERP journal line: bill client, bill staff user, bill credit recipient, and expense
selected user (`from_id`). `20260930140000_customer_account_links` additionally
snapshots the bill's company-scoped B2B `account_id` as `creditAccount` (ID/name).
This customer identity can coexist with client/staff dimensions on the shared
receivable account. `/api/accountant/erp/customers/:id` sums published receivable
lines tagged with that identity, including reversals, to return its due balance.
Company membership is validated for new/changed links.
These dimensions do not create separate accounts or turn a staff user into a debtor.
Party changes refresh the current journal through the prepared source correction
policy. Historical journals retain their snapshots. Current posted sources are
enriched by migration without changing balances; superseded journals
are not assigned unverified historical identities. Journal details and account
transaction rows display these labels. Excluded history remains excluded.


`20260927150000_erp_accounting` adds settings/source snapshots and deferred triggers
on bills, entries, expenses and distributor-payment links. Writes and journals commit
together. The prepared source correction migration updates the current journal on
edit, withdraws it on deletion, and reuses it on restoration. See
[Source Corrections](../../finance/reference/source-corrections.md).
Accounts are frozen per source. Company/date locks and balanced journals are enforced.
Cash/bank/credit/split bills post sales and output tax; entry tax is extracted from
tax-inclusive values and allocated proportionately to invoice totals. COGS uses the
variant purchase price captured per entry/variant on first posting, including returns;
unknown purchase prices contribute zero. This is not FIFO inventory valuation.
Only non-Markit `BILL` documents in PAID/PENDING state post. Under the source
correction policy, other states withdraw the current posting.
Paid expenses credit cash/bank; pending/unpaid expenses credit accrued expenses.
Expense quick-add and edit forms capture total inclusive of tax, included tax and
an explicit full/none/partial recovery choice. `Expense.recoverableTaxAmount` alone
posts to Input GST; the remaining total posts to expense. POST/PUT validate finite
two-decimal amounts and require a choice for positive tax. Existing expense tax
treatment is preserved by `20260927160000_expense_tax_recovery`; new raw expenses
default to zero recoverable tax. Recording the choice does not verify eligibility.
Expenses linked to distributor payments never post a second expense journal.

Install with `npm run db:erp-accounting`. From Storetools, preview setup with
`npx tsx scripts/connect-erp-accounting.ts --company=<id>`; add `--apply` to connect.
Repeat company arguments for several companies. Preview rolls back database changes.
No existing history or cash/bank opening balances are imported by this command.

Explicit historical adoption uses `scripts/import-erp-history.mjs` with selected
enabled companies, `--through=YYYY-MM-DD` and optional `--apply`. It force-imports
bill/expense sources, reverses prior source-matched cash migration journals (including
their clearing counterpart), and retains those originals for audit. Existing stock
quantities and source documents are not replayed. Exact source errors block the batch;
current journal/account amounts, balance and repeat no-op checks run before commit.
Historical client snapshots may retain the bill's recorded client when current
membership is absent, with an audit entry. See `scripts/ERP-HISTORY-IMPORT.md`.

Historical `test:erp-accounting` fixtures create an isolated schema and must not be
run under the current no-schema-change policy. Customer receipt verification uses
the schema-free tests documented below.
`npm run test:erp-accounting:api` exercises actual billing/expense handlers against
installed database functions with test authentication. It wraps handler commits in
savepoints and flushes deferred triggers, then rolls back all test records, counters
and journals. It requires an enabled company with staff, a client and categories.
It does not test browser login. `node scripts/verify-erp-accounting.mjs` verifies
existing postings inside a rolled-back transaction.

`npm run test:products-distributor-accounting:api` additionally exercises the combined
purchase-to-sale lifecycle, including purchased stock, COGS and sale quantity changes,
using actual handlers with rollback-only fixtures.


Head-office admins default to the active head office plus active direct branches. Each table uses `useCompanyScope('table')` and `CompanyTableFilter.vue`; filters remain local to the component and participate in query keys. `CompanyFormField.vue` is inside add/edit forms: new forms default to the active head office, while edits load the stored owner through `/api/organization/context`. Related quick-add fields inherit their enclosing form company. Sales, online sales, B2B accounts, and expense tables use the local scope. Expense forms load categories and staff for their selected company. Billing drafts use company-specific storage keys. Requests use explicit company IDs without updating the authentication session or sidebar company. `useOrganizationActions.ts` resolves row ownership locally. Changing an existing record's company opens the transfer preview, requires explicit destination mappings and linked-record confirmation, then moves the saved record in a transaction. Save other form changes before confirming a transfer. See [API.md](<../../../architecture/API.md>) for transfer and authorization details.

**Files:**
 - `apps/erp/pages/erp.vue` — Parent ERP shell with `UDashboardPage`/`UDashboardPanel`; exact `/erp` path redirects to `/erp/billing`
- `apps/erp/pages/erp/billing.vue` — Main POS billing page (~1,700 lines; coordination layer only)
- `apps/erp/pages/erp/quotes/index.vue` — Saved quotes table; `add.vue` and `edit/[quoteId].vue` use the shared quote editor
- `apps/erp/pages/erp/sales.vue` — Sales list with print/edit/delete
- `apps/erp/pages/erp/expenses.vue` — Expense management
- `apps/erp/pages/erp/accounts.vue` — Credit accounts (B2B) with bills
- `apps/erp/pages/erp/edit/[salesId].vue` — Edit an existing bill
- `apps/erp/features/erp/billing/shared/components/BillingAddClient.vue` — Shared add/link client modal (also used in /client)
- `apps/erp/features/erp/billing/shared/components/BillingProductSearch.vue` — Product search modal for adding items to bill
- `apps/erp/features/erp/shared/components/BillingInlineProductSearch.vue` — Inline quote-style product suggestions beside the toolbar staff-code input on billing and bill edit
- `apps/erp/features/erp/shared/components/BillingSalesReturn.vue` — Sales return modal
- `apps/erp/features/offline/index/components/BillingStockReturn.vue` — Stock return modal
- `apps/erp/features/erp/billing/components/BillingAccountModal.vue` — B2B account creation modal (extracted from billing.vue)
- `apps/erp/features/erp/shared/components/BillingSplitModal.vue` — Split payment modal (extracted from billing.vue)
- `apps/erp/features/erp/billing/composables/useBillingDraft.ts` — All bill state refs, localStorage sync, draft CRUD
- `apps/erp/features/erp/billing/composables/useBillingItems.ts` — Row add/remove, barcode fetch, per-row tax/value watchers
- `apps/erp/features/erp/billing/composables/useBillingClient.ts` — Phone lookup, client-add flow, points redemption
- `apps/erp/features/erp/billing/composables/useBillingCoupons.ts` — Coupon fetch, eligibility, discount calc, coupon watchers
- `apps/erp/features/erp/billing/composables/useBillingCamera.ts` — Quagga2 (web) + CapacitorBarcodeScanner (native) lifecycle
- `apps/erp/features/erp/expenses/shared/components/ExpenseForm.vue` — Add/edit expense form
- `apps/erp/features/erp/expenses/shared/components/ExpenseList.vue` — Expense list component

**Server API routes (bill):**

| Route | Method | Implementation | Purpose |
|---|---|---|---|
| `/api/bill/findBillCounter` | POST | Raw SQL (pg pool) | Deprecated for billing saves. Invoice numbering belongs to the bill INSERT trigger. |
| `/api/bill/create` | POST | Parameterized source DML through `apps/erp/server/features/erp/billing/create-bill-source.ts` and shared `pg` pool | Creates source/entries and applies stock, staff credit, loyalty and coupons in the request transaction. Native deferred triggers post financial entries; the INSERT trigger assigns the invoice number. No stored create function or legacy ledger writes. |
| `/api/bill/update` | POST | Raw SQL / pg transaction | Edit bill entries |
| `/api/bill/offline` | POST | Raw SQL (pg pool) | Offline stock updates (qty/soldQty sync) |
| `/api/bill/findUniqueClient` | GET | Prisma | Look up client by phone |
| `/api/bill/findManyClient` | GET | Raw SQL (pg pool) | Suggest up to 5 company-linked clients by name or phone digits for billing/edit client search |
| `/api/bill/findManyCategory` | GET | Raw SQL (pg pool) | List categories for billing (id, name, hsn) |
| `/api/bill/findFirstEntry` | GET | Raw SQL (pg pool) | Find entry by barcode + companyId + invoiceNumber. Joins `entries` → `bills` + `variants`. Used by SalesReturn for invoice-constrained barcode lookup. |
| `/api/bill/findManyCoupon` | GET | Prisma | List applicable coupons |
| `/api/bill/findManyAccount` | GET | Raw SQL | List credit accounts; with `includeUsers=true`, returns account/user selector options for POS credit billing |
| `/api/bill/createAccount` | POST | Prisma | Create a new credit account |
| `/api/bill/findFirstItem` | GET | Raw SQL (pg pool) | Fetch item by full barcode or numeric slash shortcut for billing/edit, returning the resolved full barcode and including zero/negative stock items. Shortcuts resolve only the selected company's storecode and reject ambiguous prefixes. |
| `/api/bill/searchItems` | GET | Raw SQL (pg pool) | Quote and billing/edit product suggestions from the selected company: `q`, `field` (all/barcode/product/variant/brand/category/subcategory/collection), and `limit`. All includes each supported field; specific fields restrict matching. Returns in-stock active product/variant rows with tax, brand and collection metadata. |
| `/api/bill/redeemClientPoints` | POST | Raw SQL (pg pool) | Redeem or revert loyalty points |
| `/api/bill/by-barcode` | GET | — | Lookup by barcode (not read) |
| `/api/billSale/findManyBills` | POST | Raw SQL (pg pool) | Paginated bill list for sales page. Supports: `selectedPaymentMethods[]`, `minGrandTotal`, `maxGrandTotal` filters. Reads `cleanup` from session and the cleanup-only `showCleanedValues` body flag: normal users always exclude soft-deleted bills (`precedence IS NOT TRUE`); cleanup users with the toggle off see original cleanup values plus `precedence=true` rows; cleanup users with the toggle on see current cleaned values and exclude `precedence=true` rows. Returns `b.precedence` in SELECT. |
| `/api/billSale/updatePaymentMethod` | POST | Raw SQL (pg pool) | Updates a bill's `payment_method` and optional `split_payments`, leaving `payment_status` unchanged. Used by the sales page "Change method" action. |
| `/api/billSale/receipt` | GET | — | Bill receipt |
| `/api/billEdit/findUniqueBill` | GET | Raw SQL (pg pool) | Fetch full bill for edit page |
| `/api/billEdit/deleteBill` | POST | Raw SQL (pg pool) | Soft delete bill |
| `/api/billEdit/findEntriesToDelete` | POST | — | Find entry IDs to remove during edit |
| `/api/billSale/updateBillNotes` | POST | — | Legacy single-field bill notes update |
| `/api/billEdit/updatePaymentStatus` | POST | — | Update payment status |
| `/api/discount/apply` | POST | Raw SQL (pg pool) | Bulk apply discount% to variants |
| `/api/accounts/expenses` | GET | Raw SQL (pg pool) | List expenses with search (note/category/user name via JOINs), status/paymentMode/category/user/amount/date filters, whitelisted sort columns (incl. nested `expensecategory.name`/`user.name`), pagination. Returns `{ rows, total }`. Rows shaped with nested `expensecategory {id,name}` + `user {userId,name,phone}` and `createdAt`. |
| `/api/accounts/expenses` | POST | Raw SQL CTE (pg pool, transaction) | Validates amounts/tax recovery, locks company references, reserves the expense counter and inserts the source including recoverable tax in one CTE. Native deferred triggers post at commit. No legacy ledger or runtime function/schema setup. Returns `{ success, id, expenseNumber }`. |
| `/api/accounts/expenses/[id]` | PUT | Raw SQL (pg pool, transaction) | Update expense; native ERP trigger reverses/reposts the source |
| `/api/accounts/expenses/[id]` | DELETE | Raw SQL (pg pool, transaction) | Delete expense; native ERP trigger reverses its journal and retains old ledger history |
| `/api/accounts/expenses/status` | POST | Raw SQL (pg pool, transaction) | Bulk "Mark as" update for `{ ids, status }`; native ERP triggers update paid/unpaid postings in the same transaction. Old ledger rows stay unchanged. |
| `/api/accounts/expense-categories` | GET | Raw SQL (pg pool) | List `{id,name}` categories for the company |
| `/api/accounts/expense-categories` | POST | Raw SQL (pg pool) | Create a category; returns `{id,name}` |
| `/api/accounts/expense-categories/[id]` | DELETE | Raw SQL (pg pool) | Delete a category; maps PG FK error `23503` → HTTP 409 "used in expenses" |
| `/api/accounts/company-users` | GET | Raw SQL (pg pool) | List company users (`deleted=false`); `?activeOnly=1` also requires `status=true`. Returns `userId,name,phone,status` |

**ZenStack hooks used:**
- `expenses.vue`, `apps/erp/features/erp/expenses/shared/components/ExpenseList.vue`, `ExpenseForm.vue`, `ExpenseQuickAdd.vue`: **none** — the entire expense feature was migrated off ZenStack to the raw-pg `/api/accounts/expense*` + `/api/accounts/company-users` endpoints above (see expenses section below).
- `accounts.vue`: `useFindManyAccount`, `useCountAccount`, `useCreateAccount`, `useUpdateAccount`, `useDeleteAccount`, `useUpdateBill`, `useFindManyCompanyUser` (for user filter in expense list)

**Tables touched:** `bills`, `entries`, `items`, `clients`, `company_clients`, `coupons`, `coupon_usages`, `companies`, `accounts`, `addresses`, `expenses`, `expense_categories`, `company_users`

---
