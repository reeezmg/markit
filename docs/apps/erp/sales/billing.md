# Billing

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

## `apps/erp/pages/erp/billing.vue` — POS Billing

### Offline cash till

**Prepare offline till** downloads active items with a barcode and positive stock
for the selected company or branch. The till keeps the catalog and pending sales
in browser IndexedDB under the company and cashier. A prepared catalog refreshes
every 15 minutes while Billing is open and online and after a reconnect. Reloading
Billing reads the saved catalog. An incomplete download leaves the previous
catalog available.

Online barcode scans check the prepared catalog first and use the normal item
endpoint on a miss. Save checks cached prices against current prices before the
bill posts. The cashier can rescan a line if its price changed.

**Open offline till** opens a basic cash checkout with barcode lookup, quantities,
configured prices and tax, and a pending bills list. The service worker also
serves this screen if `/erp/billing` cannot reach the server. The offline till has
its own cart. Customer accounts, points, coupons, and invoice mode are available
in online Billing. Pending bills use the original request ID, bill time, and
amount charged. They sync when the connection returns or when the cashier selects
**Sync now**. The original cashier must have a valid session and access to the
branch. Sync errors retain the local bill. Server confirmation assigns the final
invoice number and removes the pending copy.

The catalog endpoint is `apps/erp/server/api/bill/offline-catalog.get.ts` and uses
existing company scope. `public/billing-offline/` owns the cached till and storage.
The existing `POST /api/bill/create` handler posts synced sales.

**Pay now / Invoice:** A single billing mode selector appears at the far right of
the ERP navbar on desktop and mobile, after the company selector. The billing page
owns it and teleports it into `ErpPageNavbar.vue`'s `page-navbar-actions` target
after hydration.
When **Enable invoicing workflow** is off for the billing company, this selector
is hidden and Billing stays in Pay now mode. The page waits for the company workflow
setting before initializing billing. Restored Invoice preferences and invoice-mode
links cannot switch it to Invoice; draft items and custom notes are retained.
Invoice hides tender and B2B/staff account controls, requires a linked customer and
positive total, and captures due date, payment terms and an optional Subject.
Invoice details persist per company-local draft. The selected mode is a company-local
preference in `markit_billing_mode:<companyId>` and survives Save, reset, new drafts,
draft switching, navigation and refresh until explicitly changed. On first use,
the first saved draft supplies the mode when no preference exists. Invoice drafts
load with Credit and default due date/terms when Invoice is selected; selecting Pay
now restores tender controls. `/erp/invoices` links to
`/erp/billing?billingMode=invoice`, preserving a single selected company through
`entryCompany`. The billing-mode query is consumed with a router replacement after
applying it, so refreshing cannot override a later manual selection. The billing
card and navbar mode selector are disabled during save.

Invoice and Sales table Preference buttons open `apps/erp/features/erp/shared/components/BillingPreferences.vue`, a right
drawer matching the quote preferences layout. Separate company defaults include
customer notes, terms and conditions, rows per page and summary-card visibility;
invoice preferences also select a preset/company-saved payment term. Receipt design
opens the owning company's Printer settings in a new tab. In a branch-filtered
table, preferences target that single branch; the all-stores view targets the active
company, identified in the drawer. Admin/manager/accountant roles can save; other
authorized users can view. Cancel discards unsaved edits and failed saves retain them.

Billing loads both document defaults before creating its draft state. New/reset
drafts adopt the selected mode's notes/terms; new invoice terms calculate the due
date from the invoice day. Mode changes replace untouched default text while
preserving entered text and existing invoice terms. Existing drafts and issued bills
are unchanged. Company row defaults apply when opening/reloading table preferences;
unconfigured Sales defaults preserve existing locally saved page size/pagination.
Column choices, filters and sort controls retain their existing persistence.
`npm run test:billing-preferences` checks permission/storage/draft contracts,
Sales hydration, and drawer save/cancel/failure/read-only behavior in Chrome.

On desktop, Payment terms and Due date occupy the second footer row
below Total and the return/redeemed amounts. Delete and Return sit directly below
them, aligned with Create invoice. Both billing toolbars show the invoice date
without a visible label, retaining its accessible name. Due date retains its minimum
invoice date and save lock. Subject sits at the far right of the Qty footer row on
desktop and mobile, with placeholder "Let your customer know what this invoice is
for"; it uses the existing draft reference binding and saved `subject` field. Mobile
keeps payment terms and due date in the header detail section and hides that section's
reference field. Desktop omits this header detail row entirely; the customer-selection
and unpaid-invoice helper message is removed. Bill edit uses the same placement:
desktop payment terms/due date in the footer, mobile details in the header, and
Subject at the right of the Qty row. `apps/erp/features/erp/shared/components/BillingInvoiceDetails.vue` still defaults to
showing all fields for other callers.

`apps/erp/features/erp/shared/components/BillingPaymentTerms.vue` replaces the invoice payment-term text box on desktop,
mobile and bill edit with a searchable dropdown: Due on Receipt, Due end of the
month, Due end of next month, Net 15/30/45/60, company-saved terms and Custom. The
footer action New Payment Term opens a Term Name / Due After (Days) modal with
Save and Cancel. Saving a named term selects it and calculates the due date from
the invoice day. Day and month-end rules use calendar dates, including leap years
and year boundaries. Invoice-date changes update a rule-calculated due date;
manual date overrides and legacy free-text terms remain editable through Custom.
Incomplete native date edits do not discard the last valid invoice day.
Billing and `InvoiceDetails.vue` explicitly import this control so rendering does
not depend on Nuxt component discovery. The footer browser check mounts the real
control and verifies its visible trigger, term selection and new-term modal with
mocked settings requests.

`GET/POST /api/settings/payment-terms` stores named terms in the owning company's
existing GeneralPreference `billing/payment-terms` JSON, with the preceding value
in `payment-terms-backup`. Company locks serialize additions and case-insensitive
duplicates (including preset names) reject. Billing roles can create terms. Names
are 1–100 characters and Due After is a whole number from 0 to 3650. Failures retain
the modal's entered values. Invoices retain their existing text/date snapshot;
adding a term does not change issued invoices or create database schema objects.

Invoice uses the same numbered `BILL` source and stock/posting transaction, forcing
`Credit` / `PENDING`. Existing `invoice_code` stores `INV-<invoice_number>`;
`due_date`, `invoice_payment_terms` and `subject` hold the entered details (subject
is the customer reference). `apps/erp/server/features/erp/billing/invoice-flow.ts` validates membership
and enabled ERP Accounting with an active receivable mapping before issuance.
No schema/setup/history import runs. Generic model writes cannot bypass invoice
validation. Edit loads/preserves these fields; active receipts still block edits.

The desktop and mobile footer Create invoice button uses the same green split-button
layout and persisted Print / Send / Download / None receipt selection as Pay now's
Save button. Invoice creation executes the selected receipt action. The separate
header row of create actions and invoice/payment links is removed. Send/upload/
download failure leaves the saved invoice available in the action dialog and invoice
list. Retrying Send shares the saved bill rather than creating another. Sending
never changes the payment status or creates a receipt.

Billing's ellipsis menu opens `apps/erp/features/erp/shared/components/BillingNotesModal.vue` with only Customer notes and
Terms and conditions. These values persist per company-local draft, survive draft
switching and are cleared for new/reset bills. Save stores them in existing Bill
`notes` / `termsAndConditions` fields; edit loads and updates them through the same
two-field modal. Server writes validate text limits (5,000 / 10,000 characters), and
omitted edit fields preserve saved values. Receipt reads, preview, custom designs,
original PDF and printer output include both through `billDocumentLines`.

`/erp/sales` is the unified Sales table for Pay now bills and invoices, with All sales,
Pay now, Invoices and Unpaid / overdue tabs. `/erp/invoices` redirects there with
`view=invoices`, retaining other query values such as `entryCompany` and `q`; its
separate sidebar link is removed. Invoice views add due date, payment terms, subject,
received, balance, overdue and sending status, and reuse the sales payment/receipt
actions. Invoice Send/Resend/PDF loads the saved owning-company receipt; it never
creates another bill. `/erp/payments` retains `apps/erp/features/erp/payments/components/BillingInvoiceWorkspace.vue` with a
table company scope and only Record payment in the header. Recurring and retainer
pages remain separate workflows.

Payments received lists date, invoice, customer, amount, method, receiving account,
reference and Received/Reversed status. Its picker searches outstanding customer
credit invoices, including legacy Credit/Split bills; staff debt stays in Staff
Accounting. Payment history allows removing a payment and its original posting.
Collections and removals leave the original sale/stock events intact. Outstanding derives from active `POS_CREDIT_RECEIPT`
rows and original tender, never the legacy `balance_due` cache.

Quotes and Payments received use `apps/erp/features/erp/shared/components/ErpDocumentTable.vue` for
the Sales-style summary cards, card header/date picker, debounced search, rows per
page (3/5/10/20/30/40), column picker, Download, Filters/Reset, selectable rows and
Showing/pagination footer. Row actions use three-dot menus. Column choices restore
after mount from per-page/company browser storage. Status and amount filters use
draft/apply controls; filters and sorting reset to page 1. All dates is the initial
range. Invoice dates and payment dates use India-day boundaries; quote dates are
date-only. Summaries cover all matching rows, not just the current page. Payment
Received totals exclude reversed receipts, which have their own total.

`server/utils/document-list.ts` validates dates, amount bounds, allowlisted sort
keys/directions, page and pageSize (1–500). `quote-list.ts` and `invoice-lists.ts`
filter before pagination and return rows/total/summary in one SQL statement.
`apps/erp/features/erp/shared/utils/erp-document-table.ts` snapshots filters for full filtered exports in
500-row requests; selected rows export instead when selection is present.
`apps/erp/features/erp/shared/utils/erp-document-export.client.ts` exports the visible data columns to PDF or
Excel, excluding action controls. Requests capture the selected company scope.
`npm run test:erp-tables` (`tests/erp-document-tables.test.ts`) covers parameter validation and export paging;
its opt-in `INVOICE_READONLY_DATABASE=1` check executes SELECTs in a read-only
transaction. The quote browser regression exercises shared table controls and
existing edit/print/delete behavior. No table schema changes are involved.

Invoice documents include due date, terms, reference, received and balance through
`apps/erp/features/erp/billing/shared/utils/invoice-flow.ts`. Every custom design appends that summary; original HTML/PDF
fallbacks include it too. UPI requests use the outstanding amount and disappear
after full settlement. Uploaded PDFs remain snapshots; regenerate to share an
updated balance. Sending status is provider acceptance, not delivery/read confirmation.

`npm run test:invoices` covers isolated type checks and mocked invoice creation,
drafts, resend, rendered balances/UPI, partial/full/reversed payments and source
guards. Set `INVOICE_READONLY_DATABASE=1` when running `tests/invoice-flow.test.ts`
for SELECT-only list checks and EXPLAIN without ANALYZE inside READ ONLY. Existing
`npm run test:billing` also covers invoice footer controls in isolated Chromium.
Verification does not create schemas or write live data.

Billing and bill edit use `apps/erp/features/erp/billing/shared/utils/billing-error.ts` for save, receipt and client/account form error toasts. Offline failures show "No internet connection"; connection failures and timeouts get actionable messages. Clean validation messages are retained, while request URLs and database/runtime details use a plain action-specific fallback. Camera errors give permission/device guidance.

`npm run test:billing` runs the database-free regression suite in `tests/billing/`
and the existing billing error tests. It executes current page declarations and
composables with real Vue reactivity and mocked requests/storage/devices; a hidden
Chrome/Edge fixture mounts the actual desktop summary templates with native UI
stand-ins. The folder README lists covered scenarios and integration limits.
Results and fixture screenshots are saved under its ignored `reports/` directory.
This is scenario coverage, not a 100% application/branch coverage claim.
Barcode requests use unique per-request tokens; a stale completion cannot clear
the latest request's loading/save guard, even when the same barcode is requested
again. Network lookup failures preserve the typed barcode and show connection
guidance. Both save handlers reject non-finite totals/quantities/rates; edit also
blocks empty entries, pending item requests, missing payment/split/date/session
and duplicate submissions before issuing requests.

Desktop billing/edit share `assets/css/billing-layout.css`: the card gives remaining panel space to a scrolling table, while the header and payment/action footer keep their natural height. `useBillingTableLayout` measures the table header plus one row and padding as its minimum height. The panel scrolls only when those minimum contents cannot fit; the table header stays visible during table scrolling. Mobile retains the stacked form.

The desktop summary uses five columns sharing three rows. The first is Subtotal / Discount / Save (including receipt-action dropdown); the second is Grand Total / Payment Method / Delete, with both total labels above their values. The third contains return-redeemed amounts / account / Sales Return, the fourth coupon selection / count-value / New and Search, and the last column client phone / name-points / loyalty actions. Sales Return and Delete use solid variants. New and Search are text-only buttons at the bottom of the fourth column; Add Client is a solid person-plus icon button beside the Cell No. input, and Add Account is a plus beside its selector. Qty/Invoice stays in a separate compact information strip. The measured footer height automatically gives the saved space to the table.
Field labels, input values and select triggers on Billing and Edit Sale use a consistent 12px font with 20px line height. The fixed-height **Save** button shows the selected receipt action's icon beside the single-line caption on desktop and mobile. The tooltip and dropdown name the full action. Billing in Invoice mode uses the **Create invoice** caption.
The desktop Cell No. controls use an explicit non-wrapping horizontal row: input and Add Client icon in billing; input, clear-client X and Add Client icon in bill edit. The input shrinks while the icon buttons remain 32px square with centered icons.

Billing's desktop and mobile client search closes its suggestions after selecting or adding a client, on blur, or on Escape. Up/Down highlights and wraps through matches while keeping the input ready for typing; Enter selects the highlighted match, or retains the existing exact/single-match behavior without a highlight. When a completed lookup has no matches, an **Add [entered value]** option opens the same Add Client modal as Enter and retains the entered phone/name. Loading never offers Add. Editing the search clears a previous selection and reopens results; programmatic selection does not reopen the list. The shared `useBillingClient` composable owns that state.
 The account selector uses "Account" as its placeholder and "Account Name" as its accessible label instead of a separate visible label; adjacent desktop actions reserve only button height.
The account selector aligns with the second row of inputs; Save, Delete, Sales Return and loyalty actions occupy the third row.

billing.vue is a **coordination layer**. Dedicated composables own drafts, items,
clients, coupons and camera state; the page retains save validation/payload/receipt
helpers, orchestration, DOM refs, keyboard navigation, table resizing and template.

**Composable architecture:**

| Composable | Owns | Key exports |
|---|---|---|
| `useBillingDraft` | All bill state refs, localStorage sync, draft CRUD | `billNo, date, items, discount, adjustment, redeemedAmt, grandTotal, subtotal, tQty, splitPayments, tempSplits, ...`, `createNewBill, deleteBill, resetDraft` |
| `useBillingItems` | Row add/remove, barcode fetch, per-row tax/value watchers, category-dedup watcher | `loadingStates, currentRequestIds, addNewRow, removeRow, fetchItemData, handleProductSelected, handleReturnData` |
| `useBillingClient` | Phone lookup, client-add flow, points redeem/revert | `isClientLoading, redeeming, handleEnterPhone, handleClientAdded, handleRedeemPoints` |
| `useBillingCoupons` | Coupon fetch, eligibility filter, discount calc, watchers | `allCoupons, selectedCouponId, eligibleCoupons, couponRefetch` |
| `useBillingCamera` | Quagga2 (web) + CapacitorBarcodeScanner (native) | `showCamera, videoRef, handleScan, stopCamera` |

**What stays in billing.vue:**
- DOM ref arrays: `barcodeInputs, nameInputs, qtyInputs, rateInputs, discountInputs, taxInputs, userInputs, categoryInputs`
- Single refs: `discountref, paymentref, saveref, resizableTable`
- Modal open/close state: `showSplitModal, isOpen, issalesReturnModelOpen, isClientAddModelOpen, isDeleteModalOpen, isProductSearchOpen`
- Keyboard nav: `focusInput, moveFocus, movecatgeory, handleEnterBarcode, handleEnterMainDiscount, handleEnterPayment, handleDiscountEnter, selectAllText`
- Table resize: `startResize, handleResize, stopResize`
- User tracking: `updateUserDetails, updateParentUserDetails`
- Account/category fetch: `getAccounts, getCategories`
- Print/send/download: `print, send, download, selectAction`
- `handleSave` helpers (module-scope pure functions): `validateBillEntries, buildEntriesData, computeBillPoints, buildBillPayload, buildPrintData`
- `reset()` — calls `resetDraft()` + clears `selectedCouponId` + focuses first barcode + calls `couponRefetch()`

**Extracted sub-components:**
- `BillingAccountModal` — B2B account creation modal; emits `account-created`; `v-model` for open state
- `BillingSplitModal` — split payment modal; props `:grand-total`, `:payment-options-in-split`, `v-model:tempSplits`; emits `confirmed(splitPayments[])`

**Draft system (localStorage):**
- In-progress bills are stored as a JSON array in company-specific `bills:<companyId>` localStorage keys; `companyStorageKey` handles adoption of the active company's legacy `bills` key
- Multiple bills can be open simultaneously — each has a sequential `billNo` (1, 2, 3...)
- Entire bill state auto-saved to localStorage on every change via `watch(currentBill, ...)` in `useBillingDraft`
- On mount: loads existing drafts; if none exist, creates a default empty bill
- `createNewBill()` / `deleteBill()` manage the array with re-sequencing after changes

**Item row structure:**
Each row in the bill table: `{ id, variantId, sn, barcode, category[], size, unit, name, qty, rate, discount, tax, value, sizes, totalQty, return, userCode, userId, user, cost }`
- `unit` is display-only in the bill grid and is sourced from the resolved variant (`variant.unit`) with a `Nos` fallback; the column is hidden entirely when only one billing unit is enabled in settings

**Keyboard navigation flow:**
- Barcode field → Enter (with valid barcode) → auto-fetch item + add new row, focus next barcode
- Barcode field → `/` plus 1–6 digits → Enter resolves the saved barcode for the selected company, padding the numeric part to six digits (`/123` → `1A000123` when that is the matching code). The lookup uses that company's `storecode` and the saved letter prefix, including multiple letters. Distinct matching prefixes require the full barcode; malformed shortcuts retain the input and show a validation message. Billing and bill edit replace the abbreviation with the returned full barcode before saving.
- Barcode field → Enter (empty) → jump to main discount field
- Barcode field → Enter (non-barcode text) → treat as category shortcut (lookup via `categoryStore.getCategoryByShortCut()`)
- Main discount → Enter → adjustment → Enter → payment method
- Payment method → Enter → Save button
- Shift+Enter → focus phone number field

**Barcode format:** `/^\d+[A-Z]\d{6}$/` — Capacitor scanner enforces this; Quagga2 accepts any CODE_128/EAN

Manual barcode entry on billing/edit additionally accepts multi-letter prefixes (`/^\d+[A-Z]+\d{6}$/`) and the numeric slash shortcut above. Native scanner validation is unchanged.

**Barcode scanning (useBillingCamera):**
- Web: Quagga2 (`code_128_reader`, `ean_reader`, `ean_8_reader`) with rear camera (`environment`)
- Native (Capacitor): `CapacitorBarcodeScanner` with `CODE_128` hint only
- `handleScan()` switches between modes based on `Capacitor.isNativePlatform()`
- Callback `onBarcodeScanned` wired in billing.vue to set barcode on last row, call `fetchItemData`, then `addNewRow`

**Item fetching (useBillingItems):**
- `GET /api/bill/findFirstItem?barcode=...` → fills: `name` (subcategory + variant + product name), `rate` (sprice), `discount` (dprice - sprice), `tax`, `sizes`, `cost` (pprice); intentionally returns the barcode even when item stock is `0` or negative so POS billing can oversell
- In-flight deduplication via `currentRequestIds` map — stale responses are ignored
- **Save guard:** `handleSave` blocks if `Object.keys(currentRequestIds.value).length > 0` (prevents race condition where item.value = 0 gets saved)

**Tax calculation (useBillingItems — deep watcher on items):**
- Reads category from `categoryStore` using `item.category[0].id`
- `FIXED` → `fixedTax`
- `VARIABLE` → `taxBelowThreshold` or `taxAboveThreshold` based on `item.value / item.qty` vs `thresholdAmount`
- If `isTaxIncluded = false` → tax added on top: `baseValue += (baseValue * tax%) / 100`
- If `isTaxIncluded = true` → tax already embedded in price (no addition)

**Discount logic:**
- Per-entry: negative = flat deduction from rate; positive = percentage off rate
- `apps/erp/features/erp/shared/components/BillingDiscountAdjustment.vue` splits the original discount space into equal-width Discount and Adjustment fields on desktop and mobile, for billing and bill edit.
- Discount accepts a positive percentage (`2` means 2% off) or a negative fixed deduction (`-2` means ₹2 off). The `+` key is blocked; pasted `+2` and invalid input prevent save with a validation message.
- Adjustment is a separate signed amount: `2` adds ₹2 and `-2` subtracts ₹2 after the discount. `apps/erp/features/erp/billing/shared/utils/bill-adjustments.ts` shares validation, total calculation and legacy loading.
- Drafts persist both inputs independently and reset both for a new bill. Existing `+` discount drafts and saved `surcharge` bills load with Discount zero and the old charge added to Adjustment, preserving totals.
- Source create/update and edit/receipt reads use existing `bills.adjustment`; discounts retain `flat` / `percentage` types. Older edit requests omitting adjustment preserve the saved amount. No schema changes are needed.
- Receipt total savings is computed from print data, not stored on the bill:
  - `lineSavings = tdiscount` from `buildPrintData()` (sum of per-entry discounts; negative entry discount is flat amount × qty, positive entry discount is percentage of rate × qty)
  - `billDiscountBase = ttvalue` (sum of final entry values after per-line discounts; fallback `subtotal`)
  - Main discount contribution:
    - Positive input (e.g. `10`) → `(billDiscountBase * 10) / 100`
    - Negative input (e.g. `-5`) → `+5` savings
    - Historical `+` prefixed receipt data remains supported as an added charge
  - Coupon discount (`couponValue`) and redeemed points (`redeemedPoints`) are also added to receipt savings
  - `totalSavings = max(0, round2(lineSavings + mainDiscountContribution - adjustment + couponValue + redeemedPoints))`
  - Receipt `DISC/ROUND OFF(+/-)` includes the net discount/adjustment change when adjustment is nonzero. Preview, original PDF, custom receipt summaries and printer bytes include the same signed adjustment and savings.
  - `apps/erp/features/erp/shared/utils/receipt-entry-amounts.ts` keeps print rows and totals consistent across billing, bill edit and saved reprints: returned quantities, gross/final amounts and line savings carry negative signs, matching the billing total.

**Columns visibility (computed `columns` array drives `<thead>`):**
- `user` column: only shown if `session.isUserTrackIncluded = true`
- `cost` column: only shown if `session.role = admin` AND `session.isCostIncluded = true`
- **Parent user code:** top-level "User Code" input field, stored as `parentUserCode/Id/Name` on draft. Resolves via `userStore.getuserByCode(code)`, updates all existing rows and pre-fills new rows. Persisted across draft save/load.

**Payment modes:** Cash, UPI, Card, Credit, Split
- Credit/Split-with-credit → `paymentStatus = 'PENDING'`
- Others → `paymentStatus = 'PAID'`
- Split: `tempSplits` map per method → `BillingSplitModal` emits confirmed `splitPayments[]` array

**Credit parties** use the **Credit account** label and placeholder on desktop and mobile. Select a B2B account or eligible staff member before choosing Credit or entering a Credit split amount. Account options save to `bills.account_id`. Staff options show `Name (code)`, are searchable by code and save to `bills.credit_user_id`. Billing selects Credit when a party is picked outside an existing split. Edit Sale keeps the original payment state and applies the account requirement to existing Credit tender changes.

**Points system (useBillingClient):**
- `billPoints = round(grandTotal / session.pointsValue)` — earned after bill if client is present
- **Skip Points toggle:** `skipPoints` ref (default `false`). When `true`, `billPoints` is forced to `0` — client earns no points for this bill. UI shows red "Skip Points" / green "Assign Points" toggle button next to the Redeem button. Reset on `reset()` / `resetRedeemState()`.
- Redeem is staged locally first; the actual client points mutation happens on save in the bill transaction (`bill/create` for billing, `bill/update` for edit), so the saved bill remains the source of truth.
- Cancel-redeem subtracts only `redeemedPoints` from `redeemedAmt` (preserves coupon portion)
- Guard: `company_clients.points >= redeemedPoints` enforced in SQL
- Thermal receipt prints `Total Points Available` below the customer phone only when available points are > 0. If points were redeemed, `Points Redeemed` is printed below grand total only when redeemed points are > 0.

**Coupon (useBillingCoupons):**
- Generated coupons are created inside `POST /api/bill/create` after the bill insert, inside the same SQL transaction; failed bill creation rolls back earned coupon rows too.
- `couponId` for the currently applied coupon is still passed to create API and recorded as `coupon_usages`.
- `POST /api/bill/update` now uses a raw SQL / pg transaction, applies loyalty point reconciliation inside the same transaction, and returns newly earned coupon vouchers.
- Earned coupon vouchers are returned as `generatedCoupons` with the coupon `code` as the printable barcode and are attached to `printData` after the server save succeeds.
- `selectedCouponId` watcher: recalculates `couponValue` and adjusts `redeemedAmt` on select/deselect
- GIFT coupon selection fetches `giftBarcode` via `/api/bill/findFirstItem`, adds that product as a bill row, and sets row discount to `100` so the gift line is free; deselecting/changing the coupon removes the tagged gift row.
- `watch([items, clientId])`: recalculates coupon discount on order value change
- Deselecting coupon subtracts `couponValue` from `redeemedAmt`; `couponValue` reset to 0
- Thermal receipt prints `Coupon Discount` below grand total only when `couponValue > 0`; this coupon value is included in receipt `SAVINGS`.
- Generated coupon vouchers are appended to receipt print/download output after the main receipt, with coupon details and a CODE128 barcode built from the coupon `code`. WhatsApp send posts the normal bill template, then sends a coupon-code text message for any earned coupons.

**handleSave flow:**
1. Guard: reject if `isSaving` or any barcode fetch in flight (`currentRequestIds`)
2. `await nextTick()` - flush reactive updates so `item.value` is fully calculated
3. `validateBillEntries()` - filter + validate items, throw on missing category/qty/rate
4. The bill INSERT trigger assigns the invoice number returned by `/api/bill/create`
5. `buildEntriesData()` - map items to Prisma entry shape
6. `buildBillPayload()` - pure function, assembles full bill payload
7. `buildPrintData()` - pure function, assembles thermal receipt data
8. `POST /api/bill/create` - raw SQL transaction; creates earned generated coupons and returns `generatedCoupons`
9. Attach returned `generatedCoupons` to `printData` after create succeeds
10. Trigger print/send/download based on `selectedAction`
11. `reset()`

**After-save action** (persisted to `localStorage` key `markit_selected_action`):
- `print` → `usePrint` composable (thermal receipt)
- Billing and bill-edit receipt actions use the company default design (including its printable width), loaded by `useWebUsbPrinter` through `usePrint`. Web requires a receipt WebUSB assignment; the native mobile app uses the selected Bluetooth printer in Settings > Printer. There is no localhost or browser-dialog transport. Fixed ESC/POS commands remain an internal pre-transmission rendering failsafe; USB errors never trigger a second print.

- `send` -> `POST /api/whatsapp/send-payment-template` (WhatsApp bill) plus `POST /api/whatsapp/send-coupon-message` when earned coupons exist
- `download` -> `generateThermalReceiptPDF` (dynamic import from `~/utils/thermal-receipt.client`; appends earned coupon voucher barcodes)
- `null` → no action after save
- After a successful create, the new `billId` is stored in localStorage under `markit_recent_bill_id`; the billing-page dropdown action `Recent Bill` and `F2` both open `/erp/edit/<recentBillId>`.

**Push notifications removed:** Saving a bill no longer calls a notification endpoint.

**Inline product search (`apps/erp/features/erp/shared/components/BillingInlineProductSearch.vue`):**
- Billing and bill edit place the shared field selector and search input immediately after the optional parent user-code input on desktop; mobile wraps the search onto its own toolbar row.
- Reuses the quote search field options and company-scoped `/api/bill/searchItems` endpoint, with a 250 ms debounce and five in-stock suggestions. Results show product/variant name, barcode, size, price and brand/category/collection metadata. Up/Down highlights and wraps through suggestions; Enter selects the highlighted option or a sole match. Selecting clears and closes results; typing opens them again. Escape clears, and leaving the control hides suggestions. These controls apply to both billing and bill edit through the shared component.
- The field preference persists across billing/edit in `erp:billing-product-search-field:v1`, separately from quote preferences and document data. Field/company changes, disabling and unmounting invalidate pending responses.
- Selection runs the existing barcode item lookup and row tax/pricing logic. Empty rows are reused, existing filled/saved rows remain intact, and a blank row is retained. Saving disables the control; bill edit also respects the marketplace-bill lock.
- Billing resets the search when switching drafts. The existing footer Search button still opens the product browser below.

**ProductSearch modal (`apps/erp/features/erp/billing/shared/components/BillingProductSearch.vue`):**
- Category → subcategory → product drill-down (all optional — category alone loads variants)
- Variant query filters by `productId` → `subcategoryId` → `categoryId` in priority order
- Loading spinner (`variantsLoading`) shown while variants fetch
- Multi-select items via checkbox; `done` emits selected barcodes array
- Billing and bill edit bind the dialog's `open` prop and `close` event; edit uses its existing barcode lookup to populate selected items without replacing saved entries.

**Sales return modal (`apps/erp/features/erp/shared/components/BillingSalesReturn.vue`):**
- No ZenStack hooks — uses `$fetch` for all data (categories via `GET /api/bill/findManyCategory`, entry lookup via `GET /api/bill/findFirstEntry`)
- Invoice number is optional
- If invoice is provided: barcode lookup via `GET /api/bill/findFirstEntry` (raw SQL, joins entries → bills + variants)
- If invoice is empty: barcode lookup falls back to product catalog lookup (`GET /api/bill/findFirstItem`)

---

## `POST /api/bill/create` — Bill Creation (source transaction)
Bill creation uses the shared `pg` pool and `apps/erp/server/features/erp/billing/create-bill-source.ts` (2026-10-21). Parameterized application DML replaces the missing `create_bill_source_plpgsql(jsonb)` dependency. The handler retains ownership locks, the atomic request receipt and transient transaction retries. Shared `applyBillStock`, staff-credit and generated-coupon helpers run on that same transaction; native database triggers retain invoice numbering and financial posting. Neither the handler nor helper executes schema DDL. Combined coupon eligibility filters the bill total by the owning company, so a shared customer's branch purchases cannot earn a head-office voucher.

**Source transaction flow:**
1. INSERT bill into `bills`; `trigger_generate_invoice_number` assigns `invoice_number`
2. INSERT all entries into `entries` from `payload.entries.create` JSONB
3. Update staff credit `user_ledger_entries` and recalculate balances when `credit_user_id` is present
4. Deferred native accounting triggers post Cash/UPI/Card/Credit/Split sources; old ledger rows are untouched
5. Apply `company_clients.points += billPoints - redeemedPoints` when a valid client exists
6. Derive sold/return stock deltas from the entries actually saved through `applyBillStock`, with stable item locks and company checks
7. Apply coupon usage, decrement generated-voucher usage when applicable, increment `coupons.times_used`, and create earned GENERATE vouchers in `coupon_clients`
8. Return `{ success, billId, invoiceNumber, generatedCoupons }`

**Retry:** 3 attempts with exponential backoff for transient PG errors
**Error logging:** Failed requests → `save_error_requests`

**Invoice number:** assigned by the DB trigger `trigger_generate_invoice_number` inside the bill insert. `POST /api/bill/findBillCounter` is deprecated/unused for billing saves.

---

## Recorded retry and owner-scope behavior

Verified retry/owner fixes (2026-10-06): Billing saves its request UUID in the
company-specific draft through `useBillingDraft`. Unchanged retries reuse it,
including draft reloads. `bill/create.post.ts` uses `saveSourceRequest` inside the
source transaction: a durable audit receipt returns the original result and a
changed payload with the same ID returns 409. Source, receipt and postings commit
together. Sales inline payment status and its paid modal explicitly send the
bill's company in body/header; dropdown owner scoping remains supported.
Payment-method changes still replace the native journal and preserve the archive.
