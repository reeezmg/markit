# Sales

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

## `apps/erp/pages/erp/sales.vue` — Sales List

### Staff Sales access

**ERP settings → ERP access** supports named branch profiles and individual
staff grants. **Use existing role access** removes the assignment and restores
the staff member's role defaults. See [ERP staff access](../ARCHITECTURE.md#erp-staff-access).

**Own bills** matches the saved bill operator. **All bills in this branch**
shows branch-wide history subject to the Sales filters. The Online Sales grant
allows Markit-origin bills within that history scope. Lists, totals, direct
detail, receipts and archived history enforce the saved scope. Receipt sharing,
Sales exports, bill editing, payment correction and deletion each have an
action grant. Customer payment history, collection and reversals use their own
grants. Bill edit windows and accounting rules continue to apply. [Sales authorization](../../../../apps/erp/server/features/erp/billing/sales-access.ts) ·
[Payment controls](customer-credit.md)

Clicking a sale row, its invoice number or Details opens a distributor-style split
view: a compact searchable/paginated list on the left and `apps/erp/features/erp/sales/components/SalesDetailPanel.vue`
on the right (stacked on small screens). Close returns to the full sales table.
The panel has exactly Bill and History tabs. Bill reads the selected owner's
`billSale/receipt` payload and renders `ThermalReceipt`. Its Print action passes
that same loaded receipt and saved design directly to printing. Table Print also
loads this owner-scoped receipt instead of rebuilding it from list rows. History reads paginated saved snapshots through `billSale/history`, newest
first, with expandable historical items, totals, notes and split methods. Table
payment/notes/action controls retain their own clicks. Selection updates/clears
with refreshed rows and company changes; data saves refresh the panel. Receipt
and history requests explicitly pin both company headers to the selected sale.
Independent loading/errors/retry states and request versions prevent stale bill
responses after switching records or closing the panel. `tests/sales-detail.test.ts`
checks row selection, stale responses, scope, history pagination and compilation.

This page also owns the invoice table. `apps/erp/features/erp/shared/utils/sales-view.ts` defines its four URL
tabs (`view=all|paynow|invoices|unpaid`) and the old invoice-link redirect. All sales
retains the complete existing sales dataset. Pay now filters `invoice_code IS NULL`;
Invoices requires an invoice code on a non-marketplace BILL without staff credit.
Unpaid / overdue shows positive receipt-derived balances excluding staff credit.
All sales and Pay now default to the date range; Invoices and Unpaid default to All
dates, so old outstanding invoices remain visible. The date selector can be changed
in every view. Switching tabs resets status/method filters and pagination. Explicit
invoice links override stale saved search/amount filters. Existing company scopes,
cleanup visibility, entry expansion and source edit/payment protections remain.

`server/utils/sales-view.ts` supplies the SQL tab predicate, original credit obligation,
active receipt sum, received amount, outstanding and IST overdue expression to the
same `findManyBills` rows/totals query. Filters run before LIMIT/OFFSET. Retainer-mode
receipts use the same active receipt status; reversed receipts are excluded. The API
adds received/balance/overdue totals without adding collections to revenue. Invoice
view summary cards show total/received/balance/overdue; other views keep tender cards.
One Preference action opens the existing reusable drawer for the current invoice or
sale defaults. No database schema or stored sale records change for this unification.

In All sales or Pay now, **Preference → Bill controls** lets administrators set company-wide rules for sales and invoices. Bill edits can be disabled, allowed forever, or limited to a number of hours after creation. The server checks the selected roles and edit window for full edits, notes, payment method and payment status changes. Timed editing uses the original save receipt or insertion history. A bill without either timestamp is locked in timed mode.

**After-save actions** controls the receipt choices in Billing and Edit Bill. All four actions are available by default. With one action enabled, the Save button uses it directly. With several enabled, the dropdown lists those choices and keeps the operator's last choice when it is still available.

Item and overall discount caps default to 100% each. Flat item discounts use the unit rate, and flat overall discounts use the net row total after item discounts and returns. Positive and negative adjustment limits are separate currency amounts. Blank means unlimited and zero disallows adjustments in that direction.

Sales and online-sales selected columns compare stable column keys, so recreated responsive column objects preserve the same table columns during SSR and hydration.

- Fetches bills via `POST /api/billSale/findManyBills` — **raw SQL** with `pg` pool
- Search logic:
  - Non-numeric → bound search by client name/phone, invoice code or subject
  - Numeric that fits integer range (≤ 2,147,483,647) → match `invoice_number` exactly OR `phone ILIKE`
  - Numeric ≥ 3 chars and exceeds integer range (e.g. full phone numbers) → search by `phone ILIKE` only (skips invoice match to avoid PostgreSQL integer overflow)
  - **Date range filter is SKIPPED when search is active** (intentional design — the WHERE clause excludes date filter if `normalizedSearch` is truthy)
- Filters: payment status (PAID/PENDING), payment method (`Cash`, `UPI`, `Card`, `Credit`, `Split`), min/max `grandTotal`, date range
- Filter UX: All dates / Date range selector in the header; Date range exposes the existing date picker. Other filters open in the explicit Apply Filter modal.
- Sort allowlist includes invoiceNumber, createdAt, grandTotal, paymentStatus, customer, paymentMethod, notes, dueDate, amountReceived and balanceDue.
- Export: Download generates XLSX or PDF for the current dataset in batches of 500. Tab, company and filter values are frozen before paging. Invoice views export issued invoice codes, customer, due date, total, received, balance and payment state; other views retain the original sales columns. Export filenames identify the tab and date mode.
- **Table state:** the page patches the [Sales Pinia store](../../../../apps/erp/stores/salesTableStore.ts) with search, filters, sort, page, page size and selected column keys. It restores state on mount and gives applicable route query values precedence. The current store keeps state in memory for the app session. For browser persistence and filter change guidance, see [Tables, filters and preferences](../../../standards/TABLES.md).
- Table columns omit `subtotal`; the sales grid now shows a `Method` column with plain text, and clicking `Split` opens the shared split modal instead of a hover popover
- Cleanup sessions (`session.cleanup === true`) render a cleanup-only `Cleaned values` toggle. Off is the original cleanup view: bill `subtotal`, `discount`, and `grandTotal` use saved original columns where available; entry `rate`, `discount`, and `value` use saved original entry columns; `precedence=true` rows are included. On switches the same sales list/export API to current cleaned values and filters out `precedence=true` rows. The API returns explicit original fields only for the original cleanup view. Non-cleanup sessions continue to read current visible values and never render the toggle.
- Summary cards use the totals response from `/api/billSale/findManyBills`; `Split` bills are broken down by `split_payments` and their amounts are folded into the existing Cash/Card/UPI/Credit totals so the top cards reflect mixed payments.
- Credit and credit-containing Split rows show Collect / Remove payment actions with a read-only payment status. Collect opens the receipt form and is disabled for fully paid bills. Remove payment opens receipt history to withdraw an active collection's original posting. Other rows retain the PAID/PENDING dropdown. The receipt modal's optional `mode` defaults to `collect`.
- The date/search toolbar shows Collections: credit repayments only, net of dated reversals, from `collections.creditRepayments`. It follows the selected date mode and authorized company scope independently of tab/search/status/method/pagination. All dates is labeled explicitly. Collections do not increase sales totals; loading/errors hide the previous amount. Hovering or activating the Collections button opens a payment-method breakdown (Cash, UPI, Card, Bank, Cheque) from `collections.byMethod`, with negative dated reversals retained. The breakdown shares the total's loading/error handling and SSR hydration snapshot.
- Bills with `isMarkit = true` → show only "Open" action (no edit/print — marketplace orders)
- Bill actions include Print (via `usePrint`), Change method (opens the payment-method modal and the shared split modal for Split), Details (expands entries inline), Edit (opens `edit/[salesId].vue`), and Delete (soft deletes via `POST /api/billSale/deleteBill`).
- Deleted bills stay visible under the current Sales filters with a red background and a Deleted badge. Staff with permission to delete the bill can select Undo in Actions to restore it via `POST /api/billSale/restoreBill`. Sales totals, collections, and exports exclude deleted bills.

---

## `apps/erp/pages/erp/edit/[salesId].vue` — Bill Edit

- Fetches bill via `GET /api/billEdit/findUniqueBill` — **raw SQL** (returns bill + entries + client + coupon usages)
- Resolves the bill's owning company, then loads its category options before assigning the bill to the form watcher; saved entry categories are matched by ID during row initialization.
- Same UI as billing.vue (barcode rows, camera scanning, keyboard nav, tax calc, split payments, skip points toggle, separate Discount/Adjustment inputs); the table shows `unit` next to `qty` only when multiple billing units are enabled in settings
- After-sales registration uses the shared `BillingSerialNumbers` icon beside Delete on desktop and mobile, with staged serial/delivery/installation fields and exact return selection. The old registration panels are absent from the header. A shield icon in the toolbar opens registered-unit history/removal controls; changes to existing unit details still use service history. All service controls require the owning company's after-sales setting. Save waits for the shared registration lookup before validation.
- The responsive toolbar groups date, optional staff code, inline product search, the saved bill/invoice identifier, Add item and Notes menu; search wraps onto its own row on mobile. Invoice edit places Payment terms and Due date below the totals on desktop, above Delete/Return, and uses the shared invoice-details section on mobile without duplicating Subject. Subject remains bound to the saved invoice reference in the Qty footer row. The card is inert while saving, and marketplace bills retain their disabled controls.
- Linked service invoices identify their non-stock charge rows on load. These retain the service's tax and tax-inclusive rate rather than adopting category tax or adding tax again in tax-exclusive companies. A missing legacy charge category uses the company's automatic Service Charges category when available, persisted only on explicit save; product rows retain their own category/tax behavior.
- The Account Name selector mirrors billing.vue: existing `accountId` values load as `account:<id>`, staff-credit `creditUserId` values load as `user:<id>`, and save back into separate bill columns.
- **Payment** is a dropdown for saved sales. Staff with both bill edit and payment correction access can correct the tender while preserving the recorded payment status and credit obligation. Split edits apply when confirmed. For a split containing credit, the original amounts already paid stay fixed. Dated payment actions handle collections.
- User tracking parity with billing: supports top-level user code input (near date); applying it updates all existing rows and pre-fills newly added rows
- Tracks `oldClientId` vs `newClientId` for points reversal on client change
- Bill update via `POST /api/bill/update` — **raw SQL / pg transaction**:
  - Creates new entries (items without `entryId`)
  - Updates existing entries (items with `entryId`)
  - Deletes removed entries (via `POST /api/billEdit/findEntriesToDelete`)
  - Stock reversal for old entries; stock deduction for updated entries
  - Coupon edit support: if the saved coupon is cleared or changed, the update route removes the previous `coupon_usages` row, restores one generated-voucher use in `coupon_clients.usage_limit` when the old coupon was `GENERATE`, and then applies the newly selected coupon if one is still chosen
  - Loyalty points reconciliation now happens inside the same raw SQL transaction, so edit save does not need a second client-side points round-trip

---
