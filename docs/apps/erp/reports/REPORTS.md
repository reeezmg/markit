Storetools internal app documentation. Source paths in backticks are relative to `storetools/`, unless stated otherwise. Start with [this app guide](<../README.md>); shared identity, company scope and settings are in [shared features](<../../../shared/README.md>).

## Reports Pages

Daily, Summary, Profit, Accounts, GST, Online Sales and Staff Activity each use
a branch report-view grant. Report exports also require the export grant.
Combined reports use only branches with the selected view grant. A combined
export requires export access for all branches included in its report.

`apps/erp/pages/reports/daily.vue` renders the standard report from
`apps/erp/features/reports/daily/components/ReportsStandardDailyReport.vue`. Reports use
custom API routes rather than direct ZenStack queries; dates default to today
(start/end of day), and date-range reports use `UDateRangePicker`.

Head-office admins can choose a company for Daily, Summary, GST and Users in the report shell. These reports retain single-company document/tax/staff semantics; requests and exports use that company's header and settings. The shell remounts the child when its company changes, discarding prior-company results and tab caches. Accounts, Profit and Online retain independent table filters with authorized combined-company reads. Dashboard also has a single-company selector; its queries, settings and Daily/Billing links retain the selected company. Local selectors never change the sidebar/auth company.

Dashboard low-stock quantities sum the selected company's `Item.qty` rows by `variantId`; `Variant` has no quantity column. Sales entries with a missing variant use an unknown-product label, and invalid bill dates are skipped by category totals. Category totals remain a computed value rather than an initial snapshot. Queries project only fields used by dashboard calculations and cards; they do not download entire product, expense, customer, address and nested bill-entry records.

`npm run test:branches` checks shared scope behavior, every page's Vue template/script syntax, model ownership boundaries and real Vue company controls in Chrome using fixture data. `tests/branch-reports/page-audit.json` records all 146 page files and their scope mechanism; compilation is not a live authenticated CRUD walkthrough. `tests/report-pages.integration.test.ts` separately exercises report APIs/exports in a read-only database transaction. Schema-writing integration suites remain excluded.

### Accounting basis (verified 2026-09-30)

`apps/erp/server/features/reports/shared/report-accounting.ts` is the shared financial reader for Accounts, Profit, Daily, Summary and their financial exports. It reads published, non-deleted `accountant_v2_manual_journals` / lines, including reversal entries and historical lines on inactive accounts. Amounts use each journal's exchange rate, rounded per line. Opening is before the start instant; activity is inside the selected inclusive range. ISO SQL parameters preserve timestamp boundaries. Explicit company scope is required; combined reports reject different base currencies.

Financial totals include all CASH/BANK accounts, receivables, payables, stock, accrual income/expenses and COGS. Receiving an outstanding invoice does not record sales again. Cash/bank transfers cancel from combined money movement. The balance sheet includes retained income/expense balances. `accountingMoneyActivity` supplies standalone Receive/Pay and transfer detail, including imported transaction links and reversals. It also returns separate cash/bank investment movements from published INVESTOR, LEGACY_INVESTOR and INVESTOR_REVERSAL journals, using reversal-parent classification where present; these do not enter standalone Receive/Pay totals.

Financial reports cover posted history only. They do not import missing source history on read. Financial pages use `apps/erp/features/reports/shared/components/ReportsBasis.vue`; Daily has an inline explanation distinguishing source activity from posted fund movement. Operational bill/item, stock quantity, payroll and online-sales detail remains source-based. Do not add those source totals to posted financial totals.

`npm run test:reports` includes older fixtures that create database schemas and must not be run under the current no-schema-change policy. Safe verification uses `npx tsc -p tests/tsconfig.reports.json`, `npm run test:bill-receipts:readonly`, and `npx tsx tests/report-pages.integration.test.ts` (read-only API/export checks). The API checks compare Accounts, Profit, Daily and Summary and generate GST/Daily Excel and Profit/Daily/Summary PDF files in memory.

### Report query structure and performance (2026-09-30)

`apps/erp/server/features/reports/shared/report-query.ts` batches authored SELECT sections with shared bound parameters into a single statement. It returns JSON rows; public loaders normalize amounts and dates. There is no cross-request result cache. Company authorization remains in each route before the loader runs.

`report-accounting.ts` retrieves company/currency, account balances, money flow and daily P&L in one statement. Tax comparisons use a targeted tax-role/posted-line query instead of calculating the entire financial report. `report-daily.ts` owns Daily data and the common PDF/Excel export loader; paid expense, salary and purchase-payment queries are shared. `report-daily-money.ts` supplies Daily source activity, using current tables only. Rendering no longer holds a database connection. Obsolete company-opening calculations and GET-time schema alterations are removed; cleanup original-value columns belong to the schema.

**Query-plan fixes (2026-12-01):** `accountingMoneyActivity` materializes the authorized company's `transaction-history-import` / `imported` audit subset once, then retains the journal-ID and company join. This prevents repeated searches of the full company audit history per journal line. It preserves native/imported movements, reversal-parent classification and the existing join multiplicity. `accountingReport` shares a materialized set of published, non-deleted company journals through the end date across account balances, cash flow and P&L. It deliberately includes pre-start history for opening balances; it does not restrict this set to the selected month. Daily category/brand queries share a materialized `daily_item_sales` source, so the entries/bills join runs once per loader. Cleanup originals are applied in that shared source. `billSalesSql` projects only the fields its split/regular sales sections use. These are application SELECT changes; query counts, response fields and accounting definitions are preserved, with no database schema/index/statistics changes.

`reportSummary.ts` batches its source sections, uses one filtered bill set for sales/payment totals, and does not run the superseded source-tax calculation. Its financial, money and outward-tax readers run alongside the source batch. Online totals/categories/count run in one statement. GSTR-2B reads distributor names with the source rows rather than making a separate name-lookup request.

Measured report-data SQL statements per request (authorization queries excluded):

| Report | Before | After |
|---|---:|---:|
| Accounts | 4 | 1 |
| Profit | 5 | 2 |
| Daily | 18 | 3 |
| Summary | 14 | 4 |
| Online | 3 | 1 |
| GSTR-1 | 6 | 2 |
| GSTR-2B | 8 | 2 |
| GSTR-3B | 7 | 3 |

Daily PDF and Excel each use three report-data queries: source money activity, period fund movement, and one batched sales/expense/salary/purchase/daily-totals/expense-category/customer-dues query. Downloads do not execute product category/brand aggregation, individual invoice/expense/salary detail or cash/bank opening/closing calculations. Daily Sales has date and total sales; Daily Expenses has date, paid expenses, salary and combined total expense. SQL groups UTC-stored timestamps into Asia/Kolkata calendar dates, orders them ascending and returns only dates with activity. Split sales use their tender amounts, matching the summary; cleanup originals, fallback values, company and inclusive range filters are preserved. Both tables end with period totals. Expense-category totals are also grouped in SQL with their existing status scope. These are round-trip reductions, not fixed latency guarantees. The read-only report integration suite enforces query budgets, checks export amounts and exercises empty ranges and both cleanup modes. Optional `REPORT_BASELINE=write` / `REPORT_BASELINE=check` baselines are local `.cache/report-baseline.json` files; use unchanged data when comparing. Run the report TypeScript check separately; the older combined `npm run test:reports` command includes prohibited schema-writing fixtures.

**Daily incremental loading (updated 2026-12-01):** The screen starts seven authorized requests concurrently to `/api/report/report?block=sales|expenses|transfers|transactions|investments|movement|items`. Each block runs one report-data SQL statement; the query budgets above describe the unchanged complete endpoint, not these seven separate requests. Blocks merge into the current report as they finish, with independent skeleton/error states. Other transactions waits for sales, expenses, transfers, transactions and investments because its total combines them. Transaction detail tables have individual block dependencies and render independently when opened; a slow Receive/Pay query does not hide completed transfers, investments, purchase payments or credit repayments. Salary detail additionally waits for the lazy details block. A failed block leaves successful results visible and disables export/print until all initial blocks are ready. Date/company/cleanup changes clear old values, abort requests, and reject late responses using a request version. There is no cross-request result cache or arbitrary date-chunk fan-out; concurrent requests can observe different committed snapshots during live writes.

The three money-detail blocks use `dailyMoneyActivity` in `report-daily-money.ts`, selecting only the requested source kind (`transfer`, `money`, `investment`). Each response exposes only its own totals/display fields so parallel merges cannot overwrite another block. The combined `money` block and complete Daily/PDF/Excel use the same source reader, batching all three kinds in one statement. The posted `accountingMoneyActivity` helper remains available to other financial readers. Its materialized journal selection and audit handling are unchanged. Receive/Pay requires the source-table migration described below.

**Daily source activity (2026-12-01):** All three money-detail sections use current records only, including history already migrated into those tables. Transfers read non-deleted `accountant_v2_account_transfers` with source date, amount, exchange rate and account legs. Investments read paid `CAPITAL_IN`, `CAPITAL_OUT`, `PROFIT_PAY`, `LOAN_IN` and `LOAN_OUT` events from `accountant_v2_investor_events`, including reversals resolved through original event metadata. Share-trade wrappers and noncash profit allocations are excluded; separate payment events count the actual payments once. Managed loan events use the loan's bank mapping and investor principal amounts. Pending imported events are excluded. Missing investment account/mode metadata appears as Unassigned in details, totals and exports. Date-only investor events compare against timestamp-typed boundaries. The report never reads `account_transfers`, `investments`, `money_transactions` or `bank_accounts`; unmigrated archive rows are excluded.

**Receive/Pay source-table rollout (applied with explicit approval, 2026-12-01):** Receive/Pay reads `accountant_v2_money_sources` directly, joined only to current accounting accounts for names/types. It filters company/date, PUBLISHED status and non-deleted sources, then sums source amounts with their exchange rate and direction. Separate source rows retain dated reversals; native and migrated current records are included once. The reader does not scan journals, journal lines, import audit or archive tables. The migration/backfill and atomic journal/line/audit synchronization are documented in [ARCH-pages-accounts.md](<../../finance/reference/WORKFLOWS.md>). Installation copied six documents across two companies without modifying journals/lines. The fixture test works without the table using a SELECT-only source CTE; the read-only backfill test also verifies the installed documents and matching totals/account breakdowns for all-time, November and empty ranges, including City Center.

The initial `movement` block uses `report-fund-movement.ts` for CASH/BANK debit, credit and net movement only. Historical eligible journal IDs are used solely to retain the same cash/bank account list as the full financial report, including inactive and zero-period accounts. Amount aggregation is limited to the selected period; opening, closing, receivables and P&L fields are absent rather than reported as zero. Its response contains basis, currency, balances and only account ID/company/name/type/debit/credit/movement fields; account code remains internal for sorting. Browser printing loads `block=print` (credit bills and expense detail in one SQL) concurrently with missing salary detail and uses already-loaded period movement. It never requests full balances. The former standalone `report/expenses` route was removed after migrating its only caller. PDF/Excel use period fund movement with a targeted receivable sum for separate customer dues. The complete no-block API and compatibility `balances` block retain their full financial contracts.

`node --import tsx scripts/benchmark-daily-report.ts` measures City Center for November 1-30, 2026 in Asia/Calcutta, using normal cleanup visibility. It runs each block individually, repeats the seven initial blocks concurrently three times, then measures the complete and export-data loaders. All SELECTs execute in read-only transactions with a 60-second statement timeout. Timings include connection/pool and read-only transaction overhead; they exclude HTTP authorization, browser rendering and PDF/Excel file formatting. Only timings, response sizes and company identity are saved to `output/daily-report-benchmark-city-center-2026-11.json`; no transaction records are written to the artifact.

After the approved source-table installation, `output/daily-report-benchmark-city-center-2026-11-money-source.json` recorded Receive/Pay at 408 ms individually; seven concurrent initial blocks took 1843, 584 and 570 ms. The complete loader took 1819 ms and export data took 902 ms, with no errors. City Center had zero published Receive/Pay documents in that month, so this is an empty-section timing; populated Receive/Pay parity was verified separately across the six installed documents. Live read-only checks passed block/full/export parity for November and short/year/empty ranges in both cleanup modes, plus report API consistency and Excel/PDF generation across connected companies.

Set `REPORT_BENCHMARK_OUTPUT` to preserve a separate before/after artifact. `scripts/audit-daily-query-plans.ts` runs read-only EXPLAIN ANALYZE for all Daily blocks and the shared export loader, saving plans to `output/daily-query-plans-city-center-2026-11.json`. `tests/report-query-optimizations.readonly.test.ts` compares the optimized accounting and item queries with the previous joins in the same repeatable-read snapshot, including combined-company scope, opening history, empty periods and both cleanup modes. `tests/report-investments.readonly.test.ts` additionally compares the former audit join with the materialized query using SELECT-only imported/reversal/foreign-company fixtures.

`report-daily-blocks.ts` shares named SQL sections and normalizers with the complete Daily/export loader; numeric array positions and the superseded all-purpose `dailyActivity` loader were removed. Expenses returns grouped salary totals and `salaryByPaymentMethod`. Opening Transaction details requests `block=details` for salary ID/date/name/method/amount only, without credit-bill queries, phone, type or note fields. The complete no-block response retains salary notes; PDF/Excel fetch salary totals only. Print-only credit bills omit unused account phone data; expense detail omits unused creation dates. An open details section reloads with the selected period. Screen collections use one `totalCollections` and `collectionsByPaymentMethod` definition; no-block compatibility aliases are derived from these results. Daily item responses omit the unused `revenueByCategory` duplicate. Daily money queries omit party grouping/metadata and normalize account movements only; the separate posted helper still supplies party totals to financial callers. Investor CTEs project only the fields consumed by subsequent sections. The compatibility balances block skips unused cash-flow/daily P&L calculations, exposing only financial basis/currency/companies/window/accounts/balances. Complete financial reports retain all account types and calculations.

Journal readers filter journal lines directly by the authorized company IDs as well as retaining company equality on every join, allowing existing company indexes to reduce work before joins. Money activity aggregates already FX-rounded lines by account/kind/party/side in SQL instead of returning every journal line. Shared invoice/receipt totals use a single conditional aggregate per source rather than repeatedly scanning their intermediate rows. Posted-accounting, receipt reversals, inclusive dates and cleanup definitions are unchanged.

Safe targeted checks: `node --import tsx --test tests/daily-report-loading.test.ts`, `node --import tsx tests/report-daily-blocks.readonly.test.ts`, `node --import tsx tests/report-investments.readonly.test.ts`, `node --import tsx tests/bill-receipts.readonly.test.ts`, and the report TypeScript check above. The investment CTE fixtures compare each filtered money kind with the combined query and check exclusion of other kinds. The block test compares complete versus partial responses for short, year-long and empty ranges in both cleanup modes, and grouped versus per-line movement accumulation, inside a repeatable-read read-only transaction. Its final benchmark starts the seven screen blocks concurrently with separate read-only transactions; `REPORT_COMPANY_ID` selects a company, otherwise it prefers a City Center name. `REPORT_BENCHMARK_ONLY=1` skips parity comparisons. These loader timings exclude HTTP authorization and browser rendering and are measurements, not a universal five-second guarantee.

### Precedence filter — all report APIs
Source report APIs listed below read `cleanup` from `useAuthSession(event).data.cleanup`. When `cleanup = false` (normal users), soft-deleted bills (`precedence IS NOT TRUE`) are excluded from all aggregations and bill lists. When `cleanup = true` (cleanup admin), most report APIs include all bills regardless of `precedence`. Daily report APIs additionally accept a cleanup-only `showCleanedValues=true` query flag that switches cleanup admins back to current cleaned values and excludes `precedence=true` rows. The SQL pattern used is: `AND ($N = true OR b.precedence IS NOT TRUE)`.

Bill-query APIs that implement this filter include `report-profit.ts` bill detail, `report/online.get.ts`, `report/onlinebills.get.ts`, `report/generate-sales.pdf.get.ts`, `report/report.get.ts`, and `billSale/findManyBills.post.ts`. `accounts/cashledger.get.ts` and `accounts/primaryledger.get.ts` read persisted ledger rows through `accountLedgerRowsForApi`; they do not apply a bill `precedence` filter during ledger reads.

For daily sales reports and sales exports, cleanup admins see preserved cleanup originals where available while the page toggle is off: `bills.original_grand_total` for bill totals and `entries.original_value` for entry/category/brand revenue on the screen. Downloads aggregate daily bill sales rather than selecting invoice subtotals. When an original value is missing or `0`, report SQL falls back to the current visible value. Turning `Cleaned values` on passes `showCleanedValues=true`, uses current bill/entry values, and filters out `precedence=true` rows.

---

### `apps/erp/pages/reports/daily.vue` — Daily Report
**API:** `GET /api/report/report` with `{ companyId, startDate, endDate, block? }`. Omitting `block` returns the complete report; allowed blocks and loading behavior are documented above. Invalid blocks return 400 after company authorization.

When the logged-in session has `cleanup = true`, the page renders a cleanup-only `Cleaned values` toggle. Off uses original cleanup values for sales totals and entry revenue where available and includes `precedence=true` bills. On passes `showCleanedValues=true` to `/api/report/report`, `/api/report/generate-sales.pdf`, and `/api/report/generate-sales.excel`, which use current bill/entry values and exclude `precedence=true` bills. Normal users continue to see current visible bill and entry values and never render the toggle.

**Layout order:** Four summary cards in one desktop row (two columns on small screens, stacked on mobile): Sales, Expense, Other transactions, Final balance. Sales includes credit and shows collections as a compact note. Expense excludes salary on this screen; salary is counted once under Other transactions, alongside credit repayments, purchase payments, transfers in/out, standalone Receive/Pay and Investments in/out. Other transactions and Final balance show only Payment method and Amount. Other transactions groups Cash and Bank; Final balance lists Cash and each bank by its actual account name, with a link to its ledger. Other transactions combines credit repayments, salary, purchases, transfers, Receive/Pay and investments into net cash/bank movement; UPI/Card/Cheque are grouped under Bank, while internal transfers cancel across the two rows. Receipt repayment methods use `collectionsByPaymentMethod`, so paid invoice portions are not counted again. Final balance shows posted net cash/bank movement within the selected dates (`balances.total.delta`, cash `delta`, and each bank account `movement`), excluding opening balances. Opening/closing/dues rows are omitted from this card. Source activity cards are not a reconciliation formula for posted balances. Transaction details is collapsed below the cards and includes salary entries, purchase-payment methods, transfers, Receive/Pay, investments, credit repayments and collections in explicit desktop rows: Purchase payments / Salary payments / Investments; Credit repayments / Collections; Account transfers / Receive/Pay. Each row stacks on mobile. Receive/Pay and investment details list each cash/bank account separately using `transactionsDisplay` and `investmentsDisplay`; the money-activity query returns these alongside existing totals. Summary cards use 8px gaps and 12px body padding. Tables allocate column widths from content, wrap labels, and use 8px vertical/6px horizontal cell padding; amounts stay intact on one line. Scrolling uses overflow-auto only after the minimum readable content exceeds the available width. The per-account fund movement table and category/brand sales follow.

`report-bill-sales.ts` defines invoice-date sales and collection-date money separately. Sales totals include PAID and PENDING non-Markit bills and the full original Credit portions of Split bills. Pending credit bills also appear in category/brand sales. Sales-by-method represents original invoice tender, not current dues; paying the bill does not move old Credit sales into Cash/UPI.

Collections mean money collected against credit only, excluding direct Cash/UPI/Card/Bank/Cheque sales and upfront paid portions of Split bills. Daily calls `billSalesSql` with source receipts enabled: non-deleted `payments` with status `POS_CREDIT_RECEIPT` or `POS_CREDIT_REVERSED` contribute their source amount on `payment_date`, without requiring the original journal. Reversal dates are not stored on the payment, so a published `ERP_CREDIT_RECEIPT_REVERSAL` journal supplies that date for the negative source amount. Reversing a receipt does not erase its earlier collection. Other callers retain the default posted-receipt query and compatibility aliases, without duplicate SQL aggregates. Daily blocks/downloads use `totalCollections` and `collectionsByPaymentMethod` for net credit repayments; the complete endpoint derives its older credit collection aliases. Receipt collections never increase sales. Source cleanup visibility applies to linked bills. Posted cash/bank movement continues to include all actual posted money movements.

Screen, PDF and Excel share the daily loader and the same sales/collection definitions. Invoice detail exports include pending credit invoices. Invoice totals include tax; posted P&L sales exclude output tax. The fund table reads all published journals, including receipts and reversals, once. It excludes receivables; closing customer dues appear separately from available funds. The daily screen no longer has a Sales minus expenses card.

`apps/erp/features/reports/daily/components/ReportsDailyTable.vue` supplies numeric alignment, signed amounts, sticky headings and contained scrolling. Date presets, loading/error/retry states, explicit refresh and stale-request cancellation remain. Optional `from`/`to` query dates initialize the range.

Source verification: `node --import tsx tests/report-daily-sources.readonly.test.ts` executes Daily production SQL against SELECT-only CTE fixtures in a read-only transaction. It verifies legacy archives are never queried, unmigrated archives are ignored, and migrated current records count once despite duplicate audit links. It also covers source records without original journals, paid versus pending/share-wrapper events, source/loan reversals, FX, unknown accounts, date/company/status boundaries and receipt reversal dates. `tests/report-investments.readonly.test.ts` separately verifies the posted money helper.

**Export options:**
- PDF: `GET /api/report/generate-sales.pdf` → downloads blob
- Excel: `GET /api/report/generate-sales.excel` → downloads workbook blob
- Print: `usePrint()` composable

Daily report PDF/Excel/print exports show selected-period cash/bank movement only, without opening/closing rows or columns. PDF/Excel also list individual cash/bank debit, credit and net movement and retain separate customer dues. Excel preserves the period-movement Summary rows and adds a Cash and bank movement sheet. The thermal report ignores legacy `moneyPosition` opening/closing values. PDF/Excel include Daily Sales and Daily Expenses tables in place of individual invoices, expenses and salary payments, plus a separate Investments cash/bank in/out/net section next to Receive/Pay. Daily Expenses separates paid expenses and salary before combining them into total expense; cash/bank movement comes from posted journals. `tests/daily-export-totals.readonly.test.ts` checks SQL-only fixtures for split tenders, cleanup originals/fallbacks, India midnight boundaries, salary-only days and scope/status filtering, then compares live City Center daily totals with the period summaries and checks an empty range. `tests/report-pages.integration.test.ts` checks the generated workbook tables, numeric cells, totals and PDF section names.



---

### `apps/erp/pages/reports/profit.vue` — Profit Report
**API:** `GET /api/report/profit` with `{ companyId, startDate, endDate }`

**Summary cards:** Posted sales income excluding tax, COGS, gross profit, other income, expenses and net profit. Salary expense contributes when posted, not merely when paid.

`apps/erp/server/features/reports/profit/report-profit.ts` adds source bill/category detail for linked posted ERP journals. Invoice income is allocated over signed, tax-exclusive source item weights; COGS uses saved posting costs, with residual cents reconciled to journal totals. Manual or other income postings can contribute to headline totals without appearing in bill detail. The PDF uses the shared accounting headline. The page supports authorized table company scope.

**Tables:**
- Bill table — each row expandable to show per-entry breakdown with COGS columns
- Category profit table — revenue, COGS, profit per category

**Chart:** `CategoryRevenuePie` component

**Export:** PDF via `GET /api/report/generate-profit.pdf` → blob download

---

### `apps/erp/pages/reports/accounts.vue` — Accounts / Financial Report
**API:** `GET /api/report/account` with `{ companyId, startDate, endDate }`

**Balance cards:** Cash, all banks, receivables, payables, stock and net assets.

**Sections:** Posted P&L, combined cash/bank opening/receipts/payments/closing, and account opening/debit/credit/closing balances with Dr/Cr signs. Account links open Chart of Accounts with `entryCompany` and `account` query selections. The page supports authorized table company scope. Net assets is assets minus liabilities, not a sum of cash, investment and profit.

---

### `apps/erp/pages/reports/online.vue` — Online (Markit) Sales Report
**API:** `GET /api/report/online` with `{ companyId, startDate, endDate }` — returns only bills originating from the Markit marketplace

**KPI cards:** Revenue, Cash Received, Bill Count, Commission (rate × revenue pulled from auth session `commissionRate`)

**Tables:** Category sales breakdown + category revenue pie chart

**Export options:**
- CSV: client-side `exportToCSV()` (no server needed)
- PDF: client-side `generateSalesReportPDF()` using jsPDF/autoTable
- Print: `usePrint()` composable

**Pull-to-refresh:** same `pulltorefreshjs` pattern as sales.vue

**Bugs:** Multiple `console.log(res)` after data fetch — logs full API response

---

### `apps/erp/pages/reports/users.vue` — Users / Staff Activity Report
**Data source:** `GET /api/user/report` with `{ startDate, endDate }`

**Components:** `UsersReportTable` + `UsersReportChart`

**Expanded row rendering (`UsersReportTable`):**
- Return entries are rendered in red for category/rate/qty/value cells
- Category is normalized to a flat `categoryName` field for the expanded table
- Staff rows render Code, Count, Sales, Commission, Salary earned, Salary paid, Present, Absent, and Half-day counts.
- Sales still use the shared net-sales calculation from `apps/payroll/server/features/users/shared/user-sales.ts`.
- Commission/salary earned are summed from `payroll_cycle_lines` whose cycle period is fully inside the selected range. Salary paid is summed from `salary_payments.payment_date` inside the selected range. Attendance counts come from payroll line present/absent/half-day totals when available, otherwise from `attendances.status` rows in the selected range.

**Date range:** defaults to today; `finalStart` / `finalEnd` computed from picker

**Bugs:** none currently documented for this page.

---

### `apps/erp/pages/reports/gst.vue` — GST Returns (GSTR-1 / GSTR-3B / GSTR-2B)
Tabbed page: client is a thin wrapper that lazy-fetches each report via `$fetch` per tab and offers an Excel download button.

**Endpoints:** `/api/report/gstr1`, `/api/report/gstr3b`, `/api/report/gstr2b` (+ matching `generate-gstr*.excel`).

**ITC sources (GSTR-2B + GSTR-3B Table 4):**
- Positive `purchase_orders` are joined directly to `products → variants → items`, once per PO regardless of payment method, using the PO date and supplier. Per-item tax breakdown remains `taxable_value = i.initial_qty * v.p_price`, `tax_amount = taxable_value * v.tax / 100`; rate buckets group by `v.tax`. Every item/product join is company-scoped.
- Standalone product credits (`purchase_order_id IS NULL`, `money_transaction_id IS NULL`) remain included where described below. AMOUNT-type credits are excluded from inward goods supplies. Removed PO-linked credits are not required by these reports.
- Manual product credits (no PO):
  - **GSTR-2B:** included as flat 0%-tax taxable rows (so the totals reflect them).
  - **GSTR-3B Table 4:** excluded (the SQL keeps the legacy `v.tax > 0` filter — zero-rated items don't generate ITC).
- Aggregation done in JS (TypeScript Maps for rate / distributor buckets), so the same logic powers both the JSON response and the Excel sheets.

**Outward calculation:** `apps/erp/server/features/reports/gst/report-gst-source.ts` supplies GSTR-1, GSTR-3B outward values and Summary source tax. It allocates each inclusive invoice total once across signed entries, extracts included tax after discounts, and includes returns and zero-rated rows. Unallocatable invoice values are reported explicitly. Existing equal CGST/SGST presentation is retained.

`apps/erp/features/reports/gst/components/ReportsTaxComparison.vue` compares source tax with posted mapped tax-account movements. Input comparisons include recoverable expense postings and adjustments; they do not establish tax-recovery eligibility. Inward purchase tax retains the legacy calculation described above, including its reliance on product/variant data. `report-gst-excel.ts` exports the same JSON data and comparison instead of duplicating queries. Changing the date range invalidates all three tab caches.

**GSTR-1 (outward):** sources `bills + entries`, filtered to `b.deleted=false`, `b.payment_status IN (PAID,PENDING)`, `b.is_markit=false`. Returns kpi + rate-wise + HSN summary.

---

## Dashboard

### `apps/erp/pages/dashboard/index.vue` — Main Dashboard
Store overview page. It calls `useCompanyDashboard()` for revenue, expenses, sales/stock data and refresh, computes displayed profit as revenue minus expenses, and renders KPI cards, charts and recent activity directly in this page. The header links to daily reports and new POS billing. It is not the old thin wrapper that only rendered `DashboardCards` and separate chart components.

`apps/erp/pages/dashboard.vue` provides the form company scope and remounts the dashboard child on a company change. `lib/api/useDashboardData.ts` consumes this inherited scope instead of the sidebar session snapshot.

---

### `apps/erp/pages/reports/summary.vue` â€” Business Summary
**API:** `GET /api/report/summary` with `{ from, to }` and `GET /api/report/generate-summary.pdf` for the PDF export.

**Layout:** full-height `min-h-screen` slate background so the page background fills the viewport.

**KPI cards:** Opening Balance, Total Sales, Invoice tax, Net Profit, Total Expense, Closing Balance.
- Tax card is labeled `Invoice tax` and uses `summary.sales.tax` from the summary API.
- Net Profit and Total Expense use posted accrual P&L. Opening/closing balances and cash-flow receipts/payments use the shared financial reader; standalone transaction detail uses `accountingMoneyActivity`.
- Supplier dues use posted distributor-linked payable lines through the selected end date. Sales/payment/category, pending bill, investment and current stock detail retain source data.
- Trend and forecast use posted daily financial activity, with zero-activity calendar days included. Forecast is a simple trend estimate, not a reconciled balance.

**Sales breakdown:** payment-method table plus top-category table.

**Distributors section:** PDF export now renders `We Owe` and `Owed To Us` as two aligned side-by-side lists with their totals above the tables.

**Pending Credit Bills card:**
- Shows a compact summary strip with the open bill count and current pending amount. Credit and Split-with-credit bills subtract active receipt amounts; original paid split portions are excluded.
- Table columns: Invoice #, Date, Client, Phone, Amount.

**PDF export:** mirrors the page wording and includes a `Pending Credit Bills` section with open count + total pending amount.

---

## Client and staff pages

The maintained client/CRM guide is [ARCH-pages-client.md](<../../crm/clients-and-leads/CLIENTS.md>); staff, attendance and payroll are in [ARCH-pages-users.md](<../../payroll/README.md>). These domains are not part of the reports page guide.

## Sales History Pages

### `apps/erp/pages/saleshistory/index.vue` — Sales History / Audit Trail
Head-office lists use scoped Bill hooks, a local company filter and company labels. Restore submits the row's owning company. The detail page resolves BillHistory's bill owner through `/api/organization/context` before loading category/account options. Generic model reads constrain BillHistory through its optional `bill` relation; orphan history cannot match company scope, and generic history mutations are rejected.
**Data model:** Bills that have at least one `BillHistory` record — `useFindManyBill({ where: { billHistories: { some: {} } } })`
- Includes deleted bills (history preserved even after deletion)
- **Soft-deleted bill filtering:** when `cleanup = false` (session), adds `{ precedence: { not: true } }` to the `AND` filter — excludes soft-deleted bills from the list. When `cleanup = true`, no filter added (all bills visible including soft-deleted).
- `include: { billHistories: ... }` — when `cleanup = false`, history records filtered to `{ where: { precedence: { not: true } } }`; when `cleanup = true`, `billHistories: true` (all records).
- **Soft-deleted row highlighting:** `styledBills` computed adds `class: 'bg-red-50 text-red-600'` when `row.precedence === true`; `:rows` is bound to `styledBills`.

**BillHistory records:** Each `BillHistory` has:
- `data` — JSON snapshot of bill state at time of operation
- `operation` — type of operation (`CREATE`, `UPDATE`, `DELETE`)
- `createdAt` — when the history was recorded

**Expandable rows:** clicking a bill row expands to show its `billHistories` list with operation type + timestamp + JSON preview

**Restore deleted bill:** `restoreBill(billId)` calls `POST /api/billSale/restoreBill`; it does not use the old `UpdateBill({ deleted: false })` mutation.

**Filter:** by `updatedAt` date range (not `createdAt` — filters when the bill was last modified)

**Default sort:** `updatedAt` descending — most recently changed bills first

---

Shared notification UI: [Notification center](<../../../shared/notifications/NOTIFICATIONS.md>).
