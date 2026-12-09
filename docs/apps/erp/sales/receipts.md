# Receipts and sales history

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

## Receipt PDF sending

Billing, bill edit and online bill detail generate the selected receipt PDF in the browser, using the same monochrome canvas as preview and ESC/POS for Tax, No Tax and custom designs. Send uploads the PDF through `shareReceiptPDF` and passes the resulting signed PDF suffix to the existing WhatsApp `invoice_1` URL button. It sends a PDF download link, rather than a WhatsApp document attachment; the approved template is unchanged. Online detail uses the bill ID for sharing. Upload and WhatsApp failures show an error instead of receipt-send success. Generated coupon messages remain after successful invoice notification. Legacy Original receipt retains its existing PDF layout.

## Receipt & History Detail Pages

### `apps/erp/pages/receipt/[id].vue` — Thermal Receipt Viewer
Route: `/receipt/:id`

**Purpose:** Renders a printable thermal receipt for a given bill ID, with PDF download and Copy PDF link. Authenticated staff create a cloud-stored PDF from the same rendered receipt image before copying its signed link; recipients need no staff login. Receipt download actions no longer offer HTML. Sales offers View / share receipt.

**Data:** Authenticated `GET /api/billSale/receipt?id={id}` (optional authorized companyFilter). Links with a share token use `GET /api/receipt-share?token=...`; HMAC binds bill/company and expires after 30 days. `POST /api/billSale/share-receipt` verifies access before issuing the token. Ordinary viewer reads call `apps/erp/server/features/receipt/shared/receiptData.ts` and use the current company receipt default. PDF links include `pdf=1` and a signed `documentKey`: the receipt page opens `/api/receipt-share?token=...&pdf=1`, which checks token expiry and bill existence before redirecting to a one-hour signed R2 PDF download. The stored PDF retains the appearance at sharing time even when the company design later changes. Deleted bills remain unavailable. Receipt pages suppress referrers and indexing, and are excluded from last-route persistence/restoration. Signing uses RECEIPT_SHARE_SECRET or NUXT_SESSION_SECRET/SESSION_SECRET (minimum 32 characters); missing configuration fails closed. `GET /api/billSale/receipt?id={id}` — fetches bill data for receipt

**Rendering:** Passes response data to `<ThermalReceipt :data="printData" />` component. For custom receipt table columns, `apps/erp/server/features/receipt/shared/receiptData.ts` resolves related item/product/variant data inside the bill company and returns only the configured formatted cell values. Receipt data includes the bill company's isTaxIncluded setting for the tax summary. Billed quantity/rate/amount fields remain the bill values; product relations are current catalogue values. Unmatched or ambiguous product links produce blank related cells.

`definePageMeta({ layout: false })` — no app shell

**Validation:** Shared links expose one signed bill/document only, with no-store API responses; PDF generation and ordinary downloads run in the browser. PDF uploads validate MIME, header/EOF and an 8 MiB data-URI limit; server-generated unique keys prevent overwriting older documents. Storage credentials remain server-side. No database changes are involved.

---

### `apps/erp/pages/saleshistory/[billId].vue` — Bill History Snapshot Viewer
Route: `/saleshistory/:billId`

**Purpose:** Read-only view of a `BillHistory` record — shows the exact state of a bill at the time of a past operation.

**Data:** `useFindUniqueBillHistory({ where: { id: route.params.billId } })` — fetches by BillHistory ID (not Bill ID)

**View:** Read-only version of the billing form — all inputs are `disabled`. Shows:
- Date, entries table (barcode, category, name, qty, rate, discount, tax, value)
- Footer: total qty, discount, subtotal, grand total, return amount, payment method, account, client name/phone/points
- Split payment modal (view-only with disabled inputs)

**Resizable columns:** Implements mouse-drag column resize via `startResize / handleResize / stopResize` on table headers

**Bugs:** `console.log(newData?.data)` in watch callback — logs full BillHistory data on load

---
