# ERP Known Issues

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

## Bugs

| File | Bug |
|---|---|
| `billSale/updatePaymentMethod.post.ts` | Legacy ledger disconnection is intentional; native ERP journals follow the changed source. |
| `bill/findBillCounter.post.ts` | `console.log('res', res?.billCounter)`; also now-unused (invoice numbering moved to DB trigger) |
| `billSale/receipt.get.ts` | `console.log('SALE ENTRIES:', sale.entries)` on every receipt load |
| `purchaseorder/create.post.ts` | `console.log('res', res)` |
| `item.post.ts` | Stock initialization only; existing items cannot be deleted/recreated by this endpoint. |
| `items/findFirst.get.ts` | `console.log('Query:', query)` on every barcode lookup |
| `stock-aggregate.post.ts` | Full category breakdown `console.log` on every request |
| `dashboard.get.ts` | `console.log("here")` on every request; `new Date(undefined)` if dates missing |

## Consolidated Bug Index

|---|---|
| `apps/erp/features/print-design/shared/components/DocumentDesignerPrintEditor.vue`, `apps/erp/features/print-design/shared/utils/print-template-renderer.client.ts` | **FIXED** - Fill/Background/light Stroke edits disappeared in the monochrome editor preview; the editor preserves colour; printing packs the chosen fonts/layout into monochrome raster data without a separate Thermal preview toggle. Lines apply Fill to their rule, growing tables keep fill behind independent text, transparent shapes stay empty and ellipse strokes follow the shape inside its bounds. Empty linked text keeps explicit backgrounds/strokes; collapsed text selections use their flow position instead of overlapping the company heading. |
| `apps/erp/features/print-design/shared/utils/print-template-renderer.client.ts`, `composables/useWebUsbPrinter.ts` | **FIXED** - TSPL label raster jobs omitted reference/shift resets, allowing remembered printer placement to move the full image; failed selected-label rendering could silently switch to a fixed native layout. Each TSPL raster now resets origin/shift and selected label failures abort before transmission. Full left-margin pixels are checked at 203/300 DPI; physical calibration remains device-dependent. |
| `apps/erp/features/print-design/shared/utils/print-designer.ts`, `apps/erp/features/print-design/shared/components/DocumentDesignerPrintEditor.vue`, `ElementProperties.vue`, `apps/erp/features/print-design/shared/utils/print-template-renderer.client.ts` | **FIXED** - combination audit found grouping offsets with stored frame padding, quantized ungroup coordinates, numeric resize mode split from its Undo transaction, cropped rotated receipt bottoms, and subtree operations exceeding eight nesting levels. Exact frame coordinates, atomic dimension edits, transformed-corner cropping and pre-mutation depth guards now cover these interactions. |
| `pages/settings/products.vue`, `apps/erp/server/api/product-custom-fields/index.post.ts` | **FIXED** — built-in/dimension settings used separate writes; now one nested upsert. Custom-field replacement now rejects missing arrays, duplicate IDs and foreign-company IDs atomically. |
| `apps/erp/server/api/bill/startNewYear.post.ts` | **FIXED** — financial-year action now checks role, company and date, locks its company and uses typed timestamp/integer parameters. |
| `apps/erp/server/api/billSale/updatePaymentMethod.post.ts` | **Resolved by retirement:** all source workflows leave old ledgers frozen and maintain native journals. |
| `apps/erp/pages/products/index.vue` | **FIXED** - product-list deletion bypassed PO/accounting recalculation through a model delete; now uses `/api/products/delete` with row company and cache invalidation. |
| `apps/erp/pages/erp/billing.vue` | `console.log` statements left in production |
| `apps/erp/pages/products/stocks/index.vue` | Debug `console.log` dumps full category breakdown on every load |
| `apps/erp/features/distributor/shared/components/DistributorForm.vue` | **Fixed (2026-10-29):** full-page profile/account form uses one scoped save transaction and address upsert; new forms prefill company defaults and edits preserve supplier choices. |
| `apps/erp/pages/distributor/index.vue` | ~~`console.log(distributors.value)` on every data change~~ **FIXED** (page rewritten; old `Dlist.vue` console.log removed). Transactions tab rebuilt: Date·No·Type·Remarks·Debit·Credit columns, PURCHASE/CREDIT/PAYMENT/PURCHASE-RETURN taxonomy, Add-Credit modal gained PRODUCT vs AMOUNT toggle (AMOUNT path creates a linked MoneyTransaction → flows through cash/bank ledgers). |
| `apps/erp/pages/distributor/purchaseOrder.vue` | `watch` logs all PO rows on every update |
| `apps/erp/server/api/report/gstr2b.get.ts` + `generate-gstr2b.excel.get.ts` + `gstr3b.get.ts` (Table 4) + `generate-gstr3b.excel.get.ts` | ~~ITC sourced from `purchase_return_items / purchase_returns` (semantically inverted — returns reduce ITC, they shouldn't be the source)~~ **FIXED** — switched to `distributor_credits WHERE money_transaction_id IS NULL`, joined to `purchase_orders → products → variants → items` for per-rate tax breakdown. |
| `apps/erp/pages/coupon/index.vue` | ~~`console.log(coupon)` on every open/save~~ **FIXED**; ~~Details action opens delete modal~~ **FIXED** (Details action removed; detail view via `CouponDetail` panel) |
| `apps/erp/features/coupon/index/components/CouponList.vue` | `useCountCoupon` unused; pagination broken for large datasets; GIFT missing from type filter; ~~GENERATE missing from audience filter~~ **FIXED** |
| `apps/erp/features/erp/expenses/shared/components/ExpenseList.vue` | ~~"Mark as" bulk status passed `selectedRows.id` (always `undefined`)~~ **FIXED** — now passes `selectedRows.map(r => r.id)` to `/api/accounts/expenses/status`. Whole expense feature migrated off ZenStack to raw-pg `/api/accounts/expense*` endpoints; add flow moved to inline `ExpenseQuickAdd` bar with Add-button spinner (modal now edit-only, also with Save spinner). |
| `apps/erp/pages/reports/online.vue` | Multiple `console.log(res)` after data fetch |
| `apps/erp/pages/reports/users.vue` | `console.log` on every date change and data update |
| `apps/erp/pages/receipt/[id].vue` | `console.log('PRINT DATA:', res)` on every load |
| `apps/erp/pages/saleshistory/[billId].vue` | `console.log(newData?.data)` on every load |
