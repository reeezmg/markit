# Stock Control

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

### Current stock control

Prepared branch stock transfers (`/products/transfers`) reconcile enabled stock
control before movement, then post a `BRANCH_STOCK_TRANSFER` journal in each enabled
company: source Stock credit / interbranch receivable debit, destination Stock debit
/ interbranch payable credit. Clearing accounts are company/peer-specific current
asset or liability accounts. Current-date locks, active account validation, same
currency and matched unit costs apply. These journals explain the quantity movement
before deferred stock control runs, avoiding a transfer-related inventory expense
adjustment. Disabled stock-control companies get no journals. The stock document,
catalog copies, counters and journals share one serializable transaction; retries
reuse the saved document. The prepared migration and posting functions are not
applied. See [ARCH-pages-products.md](<../../erp/products/PRODUCTS.md>) and the authoritative StockTransfer contract.

`prisma/migrations/20260929110000_stock_control/migration.sql` installs opt-in
company stock control. `scripts/reconcile-stock-accounting.mjs` enables it and
reconciles each Stock account to current item quantity times variant purchase price.
Products with an already-posted PO use its saved stock account; other products,
including those without a PO, use `accountant_v2_stock_control.stock_account_id`.
That account is independently stored; changing Settings → Account → Billing's
Stock mapping does not change it. A differing sale mapping is offset by stock
reconciliation, which retains inventory in the control/product-mapped accounts.
Native source
postings are flushed before comparison so purchases and sales are not added twice.
The first difference posts to **Opening Inventory** (equity); later differences
post to **Inventory Adjustments** (expense). Entries use the reconciliation date,
respect date locks, and do not restate historical inventory balances. This is
current-cost valuation, not FIFO. Billing sales discounts do not reduce stock cost;
purchase discounts affect this valuation only if reflected in variant purchase price.

Deferred product/variant/item and journal triggers keep the control active after
source changes, including deletes. Product quantities are authoritative: manual
Stock postings are also reconciled back to that source value. Source records and
existing journals are preserved. Company snapshots and journal audit evidence keep
product, PO, item quantity and unit cost; journal details expose product/PO links.
Production commands and repeat behavior: `scripts/STOCK-ACCOUNTING.md`.

`scripts/reconcile-originals-stock-rows.mjs` is the company-scoped stock-row
correction for ORIGINALS CLOTHING.
An explicitly authorized company can be selected instead by providing all three
options: `--company-id=<uuid>`, `--company-name=<exact name>` and
`--report-prefix=<lowercase filename prefix>`. The database company name must match
before either preview or apply proceeds; the prefix names its separate backups and
reports. Omitting these options retains the original company default.
Its default preview is read-only and tallies
every item against `initial_qty - sold_qty - supplier-return quantity`, alongside
new Stock-account valuation, all published journal balances, ERP source lines and
supplier postings/payables. `--apply` backs up company items and accounting rows
under `artifacts/stock-reconciliation`, changes only mismatching current quantities,
then calls the already-installed stock synchronizer once. It preserves initial/sold
counters, source documents, old ledgers, existing journals and unrelated account
balances, and verifies repeat synchronization posts nothing. JSON and CSV reports
include every stock row and new account; sold-counter differences from active bill
history are reported separately without changing those counters. No schemas are
created or changed by this command.
