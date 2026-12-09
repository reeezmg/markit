# ERP Components

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

## Dashboard Components

Charts use Apache ECharts with `vue-echarts` as the Vue wrapper. The unused
`DashboardRevenueChart.vue` Chart.js implementation was removed together with
`chart.js` and `vue-chartjs`; the active monthly revenue chart is
`DashboardRevenueEChart.vue`.

All dashboard components use the `useCompanyDashboard()` composable from `lib/api/useDashboardData` for their data. None make direct ZenStack hook or API calls.

### `DashboardCards.vue`
Top-level dashboard card grid — renders KPI cards + supplementary panels.
- **KPI cards (via `KpiCard`):** Items count, Revenue, Expenses, Profit (computed: Revenue − Expenses)
- **Low Stock panel:** lists `lowStockEntries` (items with qty below threshold) — name + qty remaining
- **Tax Collected KPI card:** `totalTaxCollected`
- **Customer Outstanding panel:** top 5 clients with unpaid bill total + count
- **Currency format:** `Intl.NumberFormat('en-IN', currency: 'INR')`

### `KpiCard.vue`
Simple metric card wrapper with icon slot, title, and value.
- Used by `DashboardCards.vue`

### `RevenueEChart.vue`
Monthly revenue bar chart using Apache ECharts (via `vue-echarts`, async-loaded, SSR disabled).
- **Data:** `useCompanyDashboard().revenueGraph` — `{ month, total }[]`
- **Chart:** vertical bar, indigo bars, `₹{value}` y-axis labels, labels on top of bars
- **Note:** first implementation is commented out (entire `<script setup>` block); active version is below the comment. Both implementations are identical — the comment was a fix for a "document not found" SSR issue.
- **Setup:** `useEChartsSetup()` called in `onMounted`

### `CategoryRevenuePie.vue`
Pie chart of revenue by category. Reusable — accepts data as prop.
- **Props:** `revenueByCategory: { name, value }[]`, optional `title`
- **Chart:** ECharts pie, 80% radius, tooltip shows `{b}: ₹{c} ({d}%)`
- **Reactive update:** `watch(revenueByCategory)` calls `chartRef.setOption({ series: [{ data: newData }] })` directly
- **Bug:** `console.log(props.revenueByCategory)` fires on every render
- Used in: `apps/erp/pages/reports/profit.vue`, `apps/erp/pages/reports/online.vue`, `apps/erp/pages/dashboard/index.vue`

### `billsOverTimeChart.vue`
Line chart of bill value over time (monthly).
- **Data:** `useCompanyDashboard().billsOverTime` — `{ month, total }[]`
- **Chart:** ECharts smooth line, green color, `₹{value}` y-axis

### `taxCollectedChart.vue`
Line chart of tax collected per month.
- **Data:** `useCompanyDashboard().taxByMonth` — `{ month, total }[]`
- **Chart:** ECharts smooth line, green

### `RecentBill.vue`
List of recent bills (last N transactions).
- **Data:** `useCompanyDashboard().recentTransactions` — `Bill[]`
- **Displays:** Bill ID (first 6 chars), date, grandTotal in indigo

### `TopProducts.vue`
Horizontal bar chart of top-selling products/variants.
- **Props:** `topProducts: { name, total }[]`, optional `title`
- **Chart:** ECharts horizontal bar, green bars, `name: units sold` tooltip
- Used in: `apps/erp/pages/dashboard/index.vue` (passed data from parent)

### `UNpaidBillSummary.vue`
Summary of unpaid bills — total amount + list of recent unpaid bills.
- **Data:** `useCompanyDashboard().totalUnpaid`, `.recentUnpaidBills`
- **Displays:** total in red, list of bill ID + grandTotal

### Removed legacy revenue chart
`DashboardRevenueChart.vue` was unused and has been removed; monthly revenue
continues to render through `DashboardRevenueEChart.vue`.

---

## Category Components

### `apps/erp/features/products/shared/components/AddCategoryCreate.vue`
Category fields form — used by `apps/erp/pages/products/categories/add.vue` and `apps/erp/pages/products/categories/edit/[id].vue`.
- **Emits:** `update(fields)` reactively on every field change (parent handles actual save)
- **Fields:** name (required, min 2), HSN code, taxType (FIXED/VARIABLE), fixedTax / threshold+below+above taxes, shortCut, margin %, targetAudience, image
- **HSN auto-fill:** watches `hsn` field → looks up `/hsncode.json` static file → auto-fills taxType + tax values when an HSN match is found
- **Target audience:** populated from `session.category[]`; falls back to `['Men', 'Women', 'Girl', 'Boy']`
- **Image:** file input → FileReader preview; existing image shown from S3 URL
- **Validation:** vee-validate + Zod schema
- **Bug:** `console.log('Available Audiences:', ...)` at module scope — fires on every component mount

### `apps/erp/features/products/categories/shared/components/AddCategoryLive.vue` / `apps/erp/features/products/categories/shared/components/AddCategorySubcategory.vue`
Not read — assumed similar to `apps/erp/features/products/shared/components/AddProductLive.vue` (status toggle) and subcategory list editor based on component names.

---

### `apps/erp/features/products/shared/components/BarcodeComponent.vue`
When a company product-label default is active, `apps/erp/features/products/shared/components/PrintTemplateLabels.vue` renders the actual label payload with the same canvas renderer used by printing/PDF. Otherwise the legacy product label grid below is shown. Used by product add and purchase pages.
Displays a grid of barcode labels with product info. Used for barcode preview/display (not print).
- **Props:** `barcodes: BarcodeItem[]` — `{ barcode, productName, variantName, sprice, color?, size? }`
- **Library:** `jsbarcode` — CODE128 format, SVG output, width=2, height=50
- **Each legacy label:** barcode SVG + product name + variant name + color/size + price displayed as `₹`.
- Barcodes regenerated on `watch(barcodes, ..., { deep: true })`

The unused browser auto-print barcode component was removed. Product labels print through `usePrint()` and the assigned WebUSB device on web, or the selected Bluetooth printer in the native app.

---
