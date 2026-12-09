# ERP Internals

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

### `apps/erp/stores/billStore.ts` — `useBillStore`

Minimal reactive signal store. State: `{ lastUpdate: Date.now() }`. Action: `notifyUpdate()` sets `lastUpdate` to current timestamp.

Used by `useBillEvents` composable to trigger bill list re-fetch after a `bill:success` Socket.io event.

Not persisted.

### `apps/erp/stores/category.ts` — `useCategoryStore`

Fetches and caches company categories. Not persisted.

- `fetchCategories()` / `refreshCategories()` — `GET /api/gettax`
- `getCategoryById(id)` — find by `id`
- `getCategoryByShortCut(shortCut)` — find by `shortCut`

State: `categories`, `loading`, `error`

### `types/dashboard.ts` — Dashboard types

| Type | Description |
|---|---|
| `BillWithRelations` | `Bill` + `client?`, `address?`, `entries?: EntryWithRelations[]` |
| `EntryWithRelations` | `Entry` + `variant?`, `category?`, `bill?` |
| `DashboardComposable` | Full interface for `useCompanyDashboard()` return value |
| `KpiItem` | `{ KPI: string, Value: string \| number }` — used in PDF generation |
| `PdfReportMeta` | `{ companyName, logoUrl?, dateRange, reportTitle?, generatedAt? }` |

### `apps/erp/features/distributor/shared/utils/export-csv.ts` — `exportToCSV(data, filename?)`

Converts an array of objects to CSV and triggers browser download.
- Auto-generates headers from `Object.keys(data[0])`
- Escapes double quotes in values
- Default filename: `'report.csv'`

### `utils/generate-sales-report-pdf.client.ts` — `generateSalesReportPDF(kpis, bills, meta, filename?)`

Formatted sales report PDF. Client-only. Uses `KpiItem`, `BillWithRelations`, `PdfReportMeta` from `types/dashboard.ts`.

**Layout:**
1. Header: title, company name, date range, generated date
2. KPI table (`theme: 'grid'`, indigo header)
3. Bills table: Invoice, Date, Client, Subtotal, Tax, Discount, Total (slate header)
4. Per-page footer: company name + page number

Uses `Rs ` as currency symbol (not ₹).

### `utils/thermal-receipt.client.ts` — `generateThermalReceiptPDF(data, filename?)`

127mm-wide thermal-style receipt PDF. Client-only. Uses `jspdf` (sync import, not lazy).

**Dynamic height:** calculates exact page height based on item count + wrapped description text before creating the document.

**Layout sections:**
- Header: company name (bold 14pt), address lines, GSTIN
- Bill info: invoice number, date, payment method, client name/phone (if present)
- Item table: SL / DESCRIPTION / QTY / MRP / TAX / DISC / HSN / T.VALUE
- Totals row + DISC/ROUND OFF line
- Grand total (bold 16pt)
- Savings box (bordered rectangle)
- Footer: thank you note, return policy, refund policy, customer care phone

Used by: `components/ThermalReceipt.vue` (web print) and `usePrintBill` (web fallback path via print server).
