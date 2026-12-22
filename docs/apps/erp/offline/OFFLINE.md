# ERP offline sales



### `apps/erp/pages/offline/index.vue`

The **Open the simplified Offline Sales page** grant enables the category and
barcode lookups for the selected branch. **Record offline stock sales and
returns** enables Save and is checked again by the server before updating stock.
A **simplified billing page** for free/lite plan users — no customer tracking, no payment types, no points, no tax. Only captures item + qty + category for stock deduction.

**Purpose:** Allow stock to be marked as sold without creating a full bill record (no `bills` table entry).

**Item row shape (simplified vs billing.vue):**
```
{ id, variantId, name, sn, barcode, category[], size, item, qty, rate, sizes, totalQty, return }
```
Missing vs billing.vue: no `discount`, `tax`, `value`, `user`, `userCode`, `userId`, `cost`, `paymentType`

**Draft bill system:** Uses `companyStorageKey('bills', companyId, activeCompanyId)` like full billing, so each company has `bills:<companyId>` drafts. The legacy `bills` key is adopted once with a legacy-owner marker; switching stores cannot adopt the same legacy draft again. Multiple concurrent drafts retain billNo re-sequencing on create/delete. This is browser draft storage, independent of the removed local-first experiment.

**Barcode lookup:** `GET /api/bill/by-barcode?barcode=` — same endpoint as billing.vue. Sets item name, category, rate, sizes, variantId.

**Save flow:**
1. Validates: items not empty, each item has a category
2. POSTs to `POST /api/bill/offline` (non-blocking `.then()/.catch()`)
3. On success: `queryClient.invalidateQueries(['zenstack', 'Product', 'findMany'])` + `reset()`
4. On error: keep the draft/request ID and show the server error; do not rebuild an unchanged draft.

**No payment captured** — purely a stock deduction tool.

Verified retry regression (2026-10-06): `bill/offline.post.ts` saves a request
receipt in the source transaction. Identical retries return that receipt without
another stock or native inventory movement. `scripts/probe-erp-sidebar-accounting.ts`
checks this through the actual handler and installed stock-control triggers inside
an outer rollback, asserting quantities and account totals do not change twice.

**Stock Return:** `BillingStockReturn` component (same as billing.vue). Returned items appended to `items` with `return: true`.

**Keyboard navigation:** Full arrow-key grid navigation (up/down/left/right) across barcode/category/name/rate/qty columns. Same `moveFocus()` / `focusInput()` pattern as billing.vue.

**Category navigation:** `movecatgeory(rowIndex)` — opens USelectMenu dropdown on ArrowLeft/ArrowRight/Enter, wires ArrowRight → name input, ArrowLeft → barcode input.

**Barcode scanning:**
- Web: Quagga2 (`code_128_reader`, `ean_reader`, `ean_8_reader`) — same format validation `/^\d+[A-Z]\d{6}$/`
- Native: `CapacitorBarcodeScanner` with `CODE_128` hint

**Resizable columns:** `mousedown`/`mousemove`/`mouseup` drag handlers on `<th>` dividers (desktop only).

**Mobile vs desktop:** `isMobile = window.innerWidth < 1024`. Mobile shows card-per-row layout; desktop shows traditional table.

**ZenStack hooks:** `useFindFirstItem`, `useFindManyCategory`

---


Offline stock retry fix (2026-10-06): `apps/erp/pages/offline/index.vue` persists a request
ID with its draft, waits for storage synchronization and disables overlapping Saves.
`bill/offline.post.ts` validates company/quantity and uses `saveSourceRequest`
inside the stock transaction. The same payload returns its saved receipt without
moving quantities or native valuation twice; a changed payload under that ID
requires review (409). This server-backed stock workflow is independent of the removed local-first experiment.

Offline stock adjustment now uses a page form company scope and Company / branch
field. Requests carry the selected company, and drafts use that company's key.
Legacy draft adoption compares against the actual login company, preventing a
branch selected from head office from adopting old head-office drafts. The parent
remounts the child on route changes so selections load the correct draft context.
