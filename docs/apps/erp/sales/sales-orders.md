# Sales Orders

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

## `apps/erp/pages/erp/sales-orders/` - Sales orders

ERP Sales orders opens `/erp/sales-orders`, with Add at `/erp/sales-orders/add` and
edit at `/erp/sales-orders/edit/:orderId`. Both sidebar variants include the link
without a subpage icon. Links carry `entryCompany`; saved orders lock their company.
The list uses `apps/erp/features/erp/shared/components/ErpDocumentTable.vue`: summary amounts, customer/order/reference/subject
search, order-date/status/amount filters, sorts, paging, persisted columns and PDF/Excel.
Its statuses are the existing SalesOrderStatus values DRAFT, CONFIRMED, CLOSED, CANCELLED.

The branch access editor grants viewing, creating/editing, status changes,
deletion, and preference/design management independently. The order writer
checks status changes against the saved order under its transaction lock.
Read-only staff can inspect and print saved orders. [Sales order source](<../../../../apps/erp/server/features/erp/sales-orders/sales-orders.ts>)

Add/edit reuse `apps/erp/features/erp/shared/components/QuotesEditor.vue` in sales-order mode: customer and prepared-by search,
catalogue field priorities, custom lines, tax-inclusive prices/discounts/adjustments,
order date, expected shipment date, reference, subject, payment terms, delivery method,
notes and terms. `apps/erp/features/erp/shared/utils/sales-order.ts` adapts the shared UI DTO to canonical order
fields. New drafts/status preferences use separate `erp:sales-order-{draft,status}:v1`
keys scoped to the form's company/user. Successful save clears only that document's
draft; existing order edits never replace the new-order remembered status.

Preference reuses the right drawer and full-page designer at
`/erp/sales-orders/design`, with independent company defaults at
GeneralPreference `sales-orders/defaults` and backup at `defaults-backup`. It controls
notes/terms, zero-value lines and editing of closed/cancelled orders. Quote customer
approval/automatic conversion controls are hidden. Design/printing uses the shared
`apps/erp/features/erp/quotes/shared/components/QuotesDocument.vue` with SALES ORDER and expected-shipment/delivery-method labels;
quote designs remain separate. Closed/cancelled orders are locked unless their own
preference permits editing. Invoiced/payment flags are read-only. Orders with stored
invoiced=true or live linked Bills cannot be deleted.

`apps/erp/server/features/erp/sales-orders/sales-orders.ts` writes existing SalesOrder/SalesOrderItem rows in one
transaction, with company-first locks, customer/variant ownership checks, collision-aware
sales_order_prefix/counter numbering, source-request idempotency, calculated line/totals
and revision checks. GeneralPreference `sales-orders/document:<id>` stores the revision,
subject, customer snapshot, per-line discount/tax/barcode/size and item visibility;
attachments and existing invoice/payment links are preserved. Generic model mutations
of SalesOrder/Item or their preference namespace cannot bypass these source APIs.
Saving or changing an order status does not create Bills, receipts, stock movements,
loyalty or journals. No schema changes or posting functions are installed. Read-only
schema planning validates the source SQL; source/API tests mock transactions and the
browser fixture exercises list/add/edit, local restoration, failed-save retry, design,
print, terminal locks and delete. Set SALES_ORDER_READONLY_DATABASE=1 for the additional
READ ONLY / EXPLAIN test in `tests/sales-orders.test.ts` (no source writes are executed).
