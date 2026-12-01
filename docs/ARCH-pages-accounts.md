### Accounts (`/accounts`)

## Independent Accountant area (`/accountant`)

ERP retainers (local implementation, 2026-10-30) use this chart and published system
journals: collect Dr cash/bank Cr selected OTHER_CURRENT_LIABILITY; apply Dr liability
Cr the invoice's frozen receivable; refund Dr liability Cr cash/bank. Removing an
application adds the exact opposite journal linked to the original and reopens the
normal invoice receipt. Requests alone post nothing. All cash/bank/liability accounts
must be active and match the owning company/currency, and financial dates respect
transaction locks. These journals remain source-managed and cannot be manually edited,
deleted or reversed through the generic journal UI. See `ARCH-pages-erp.md` for the
advance subledger and the prepared, unapplied invoice-program migration.

### Source correction policy (prepared locally, 2026-10-22)

`schema.zmodel` documents the `AccountantManualJournal` source-edit contract.
Local migration `20261022180000_source_posting_edits` changes ERP bills/expenses,
supplier, staff, ecommerce and unassigned-purchase synchronizers to reuse the
current journal ID/number. Edits withdraw its old lines and upsert the corrected
header/lines in the source transaction, without automatic opposite/replacement
journals. Deleted, zero or unposted sources withdraw their current posting and
retain the projection pointer so restoration can reuse the journal. Locks on old
and new dates, company scope, account validation, signature idempotency, existing
mapping logic and source exclusions remain. ERP notes/currency enter its posting
signature so note-only edits refresh the journal too.

This is local implementation, not evidence of installation in any database.
Until separately authorized deployment, installed functions retain their previous
behavior. The migration transforms installed function bodies and rejects unknown
layouts, preserving account-selection/history patches. Optional ecommerce and
purchase functions are patched when present. The ecommerce installer reapplies
the idempotent patch after installing its functions; the purchase-authority SQL
already implements the new policy. Existing historical reversal pairs and explicit
financial/manual reversals are preserved. No new audit subsystem or fields are
introduced; existing projection/audit metadata remains.

`npm run test:source-posting-edits` checks the migration's actual text transforms
offline in an embedded PostgreSQL engine. It executes no DDL, creates no application
tables/functions/schemas, and contacts no database service. It covers the five
function families, older ERP definitions, identity/pointer reuse, tenant guards,
retained locks/custom logic, repeat application and unknown-layout rejection.
It does not establish live source-write/balance integration; that verification
remains pending authorized database deployment.

Accountant preferences GET reads saved preferences or returns schema defaults without persisting them. Investor profit settings GET reads configured/default existing accounts and returns a null account ID when none exists; it does not provision accounts. Explicit investment actions retain their existing provisioning behavior. Null investor account maps are ignored when excluding dedicated accounts.

The main ERP sidebar has an **Account** group. It renders the Accounts, Journals,
Planning and controls, Fixed assets and Setup headings and page links from
`utils/accountant-navigation.ts` through `components/Accountant/SidebarNavigation.vue`.
The group opens on accounting routes; the collapsed sidebar shows the same grouped
links in a scrollable popover. Each subheading is a keyboard-accessible dropdown;
the section containing the current page opens automatically, and other sections
start collapsed. It is available to admin, manager and accountant
roles across plans. Legacy Accounts is hidden from navigation; its history routes remain.
The previous `/accounts` pages are read-only history. Operational sources no longer
write, delete, move or recalculate `account_ledger_entries`.
The Legacy Accounts shell now supplies a local company selector for head-office
admins. Its bank, cash, tax, credit, investment, transaction and transfer children
inherit that scope. Ledger readers/PDF endpoints authorize the requested company;
Nuxt data keys include the selected company so archive snapshots do not cross over.
Links from these archive pages to Accountant or Investments retain `entryCompany`.
Tax-history bill links use the existing `/erp/edit/:id` route, whose form resolves
the saved bill owner, rather than the absent `/erp/sales/:id` path.
Sales and expenses connect through ERP Accounting settings. Salary and staff credit
connect through Staff Accounting for new activity; bank statement posting remains independent. See `ARCH-pages-erp.md` for rollout rules.
Distributors are connected through Settings → Account → Purchase. Company account
configuration and transaction-form defaults are centralized on `/settings/account`;
see `ARCH-pages-settings.md` for the groups and default precedence.
`server/utils/accountant/company-account-defaults.ts` provisions 41 standard
accounts and default selections for each company. It combines the 18 core chart
accounts with bank, salary, investment, Receive / Pay clearing, fixed-asset and
ecommerce accounts. Account IDs belong to that company; investor and supplier
purpose accounts are shared within the company, with optional party overrides.
Registration and branch creation call this helper in their creation transaction.
It reuses existing standard accounts and primary banks, preserves valid custom
selections and integration activation flags, and fills missing selections for
ERP, staff, ecommerce, purchases, investments, loans, Receive / Pay, transfers and assets.
Loan defaults include current liability, interest expense and fees expense, in addition
to receiving Cash/Bank and long-term liability. New-company setup and on-demand
investment initialization share standard account codes.
Profit distribution has a separate shared equity default. New integration settings
remain disabled until explicitly enabled. Provisioning does not post journals or
replay source history. New accounts use the company currency; a newly created
Primary Bank carries existing company bank details when available.

On 2026-10-21 the authorized test branch had no chart accounts and both ERP and
staff integrations disabled. `scripts/activate-branch-accounting-test.ts` provisioned
38 standard accounts and activated both integrations through `enableErpAccounting`
and `enableUserAccounting`. It ran a rollback preview before applying, backed up
the branch configuration/source snapshots, and verified unchanged existing financial
records, stock and head-office books. Existing source rows were preserved; newly
created historical baselines are excluded and have no journal. No history or opening
balances were imported. This is a test-database configuration change, not an automatic
change to the disabled-by-default policy for future companies.

Follow-up verification passed with ERP/staff enabled in both offices: 16 billing/
collection scenarios, expense create/edit/status/delete for both roles, staff
salary/credit/repayment/payroll-credit settlements, and 26 purchase lifecycle checks
per office. Branch purchase fixtures use an owned, zero-history connected supplier;
the branch has no existing suppliers. All scenario transaction effects roll back.
`tests/branch-accounting-locks.integration.test.ts` verifies that a locked period
rejects the whole expense save, preserving source rows, numbering and journals.
`scripts/verify-branch-accounting-readonly.mjs` found no existing ERP/staff source-line
mismatches, unbalanced/empty published journals, or cross-company journal/account
lines. Results are in `tests/branch-reports/accounting-final-summary.txt` and the
linked activation, suite, lock and read-only reports. This verifies the covered
new-transaction flows; it does not adopt historical branch balances.
`scripts/provision-all-company-account-defaults.ts` backfills existing companies
using the same helper, with preview rollback by default and explicit `--apply`.
The script backs up chart/configuration data before each company update and verifies
unchanged existing accounts, financial-row hashes, activation flags and idempotence.
It performs data writes only; it does not create or alter database schemas.
GET/HEAD Accountant requests carry a read-only context. Core, ERP, staff and
ecommerce setup loaders do not provision accounts in that context, and staff
GET requests do not lock the company row for update. Account provisioning remains
part of registration, branch creation and authorized mutation contexts.
Connected distributor purchases, credits, payments, returns and opening dues post
balanced journals in the same database transaction as the source write. Existing
history can be imported idempotently without replaying stock quantity changes.

Legacy posting disconnection (2026-10-06): billing, sale edits/status/deletion/restore,
expenses, purchase settlements, supplier credits/payments, payroll and staff credit
retain their source writes and new Accountant triggers. They have no runtime legacy
ledger dependency. Bill creation uses the distinct source-only
`create_bill_source_plpgsql` function. Expense creation reserves its counter and
inserts the full source/tax recovery in one transactional CTE without runtime DDL.
Company transfers exclude AccountLedgerEntry and legacy Investment/AccountTransfer
from graph traversal. Original archive rows stay in their original company while
native source journals synchronize in the destination/source company. Before the
source-edit migration, correction uses reversal/repost; afterward it replaces the
current posting. When old investments reference a transferred
staff member, the original CompanyUser link is retained inactive/deleted for history;
the destination gets the active membership. Staff operational sources still move.

The 15 legacy bank/opening, investment, standalone Receive/Pay and transfer mutation
endpoints return scoped HTTP 410 directing users to Accountant. Expense and recurring
expense APIs under the same `/api/accounts` prefix remain operational. Generated
CRUD for AccountLedgerEntry, MoneyTransaction, AccountTransfer, Investment, BankAccount
and CashAccount is denied in `schema.zmodel`; `organizationModelScope.ts` additionally
rejects direct/nested archive mutations. Source salary/supplier SQL still maintains
linked MoneyTransaction records needed by new postings. Salary and supplier credit
forms select active native BANK accounts; operational code never queries old
`bank_accounts`. Historical source IDs and saved `bank:<id>` snapshots are resolved
to native accounts when editing. No historical archive rows are deleted.

Legacy ledger GETs read persisted history without schema-ensure DDL. Old bank and
investment pages expose reads; Store settings displays legacy openings disabled and
links to native opening balances. Old bank history no longer launches statement
upload/execution. Legacy statement TRANSFER, TRANSACTION and INVESTMENT execution
and re-execution deletion are rejected. Expense/supplier statement source creation
remains available and does not write the archive. `statement-execution.ts` commits
source creation and row marking together, locks rows for retry safety and retains
prior receipts until replacement succeeds. Execution selects native BANK accounts;
`statementAmount` handles zero-debit deposits. Batch completion tracks remaining
rows so retries resume unfinished work. ISO date parsing remains a known limitation.

Tests: `tests/legacy-accounting-disconnect.test.ts` checks source dependencies, all
15 retired routes, direct/nested generated guards, statement rejection and Vue
compilation. The three actual ERP/supplier/staff API suites verify new postings and
fingerprint the whole legacy ledger after every operation inside an outer rollback.
`tests/legacy-company-transfer.integration.test.ts` verifies archive preservation
and native reversal/destination posting during a real source transfer.

`scripts/review-erp-accounting-workflows.mjs` reruns the maintained accounting
workflow, actual API, settings and archive checks sequentially. Set
`ACCOUNTING_REVIEW_DIR` to a new run directory to preserve prior fingerprints and
reports. Database-writing suites use disposable schemas or an outer rollback;
the runner uses Neon's direct endpoint for child suites so temporary-schema Prisma
sessions do not leave a test `search_path` on shared application pooler connections.
The standalone investor suite also selects the direct endpoint.
the three old committing company-page suites are excluded. It records public
source/financial table hashes and schema names before/after and exits nonzero on
failed/incomplete suites or persistent differences. Some focused probes deliberately
reproduce known defects: successful probe execution is not a product pass.
Raw rollback suites select the configured schema before their first source/archive
query because pooled sessions can retain a deleted fixture schema. The offline
archive-helper test also rolls back its warm-up DDL on a controlled connection.
`--resume --retry-failed --only=<comma-separated-suite-paths>` reruns selected
failures against the original baseline and archives each prior attempt's log.
`scripts/summarize-sidebar-accounting-recheck.mjs` combines their evidence with
the suite logs and focused Accountant/report type-check logs. Vue handler mocks
and injected API authentication do not establish browser or deployed-build behavior.

`pages/accountant.vue` owns the company selector above the page content. Accounting
navigation lives in the main layout, with no second sidebar or legacy-account link
inside the accounting page. `pages/accountant/[view].vue` chooses the chart,
journal list, transfers, directory, or management component under
`components/Accountant/`. Separate add/edit journal routes use the journal editor.
`composables/useAccountantApi.ts` sends requests to `/api/accountant` with the
selected company's authorized request headers. Changing company remounts the
child page; query-cache keys include the company ID.

Available views cover chart/account details, five-level sub-accounts, account
transactions, transfers, opening balances, bulk account status/watchlist updates,
manual journals, amount/percentage journal templates, recurring profiles,
reversals, credit entries, fiscal year-end adjustments, budgets and actuals,
transaction locks, currency adjustments, fixed assets/categories/depreciation/
disposal, contacts/projects, client engagements, and preferences.

Subaccount relationship and review (2026-10-23):
`AccountantAccountingAccount.parentId` links an account to another account of the
same model; journal lines still reference the individual account ID. The chart form
offers active parents of the same exact account type, and `accounts.ts` validates
company-scoped parent ownership, active status, matching type, self/circular links
and the new node's ancestor depth. BANK, CREDIT_CARD and ACCOUNTS_RECEIVABLE are
not supported subaccount types. A child does not inherit or move its parent's
transactions or opening entries. `account-ledger.ts` reads one account only;
full-list balances in `accounts.ts` and account-detail balances in `management.ts`
also group by individual account ID without aggregating descendants. Parent-ledger
PDF/Excel exports consequently contain direct postings only, not a group statement.

Verified hierarchy gaps: moving an existing account checks its proposed ancestor
chain but not the height of its descendants, so a valid moved parent can push its
children beyond five levels. Type edits protect the edited account's own posted
lines but do not validate existing children's types; when parentId is omitted,
the retained parent's type is not revalidated either. The chart's `addDepth` sorts
by parent ID and name rather than traversing a tree, so grandchildren can precede
their parent and root. Its parent picker excludes the edited account but still
offers descendants (the API rejects the resulting circular link). These are
review findings, not implemented fixes. In-memory checks reproduced excessive
subtree depth and child-before-parent ordering without database writes.

### Ecommerce connection

`/accountant/ecommerce` (`components/Accountant/EcommercePage.vue`) connects new
ecommerce activity per company through `server/utils/accountant/ecommerce.ts`.
The `/api/accountant/ecommerce` router uses existing admin/manager/accountant
authorization, tenant scope and company transaction locks. Install migrations
`20261001120000_document_status_history` and `20261001130000_ecommerce_accounting`
with `node scripts/apply-ecommerce-accounting.mjs --apply`, then choose accounts
and activate in the page. Preview without `--apply` is read-only. The standalone
installer requires existing Accountant/ERP/party-link migrations, does not enable
companies and does not apply unrelated pending migrations.

Activation explicitly excludes existing orders: no fabricated payment dates or
silent historical import. Those orders show "History review required"; no history
import action is exposed. New storefront and seller-created orders use their linked
bill as financial truth. Deferred database triggers cover bill, entry and order
changes, including customer API raw SQL. ERP routes eligible ecommerce bills here
once; ordinary POS/expense and historical ERP posting paths remain unchanged.
Stock control flushes the ERP-prefixed constraints before comparing item quantities.

| Activity | Posting |
|---|---|
| Order/invoice | Dr receivable; Cr merchandise, delivery income, COD-charge income and output tax; Dr COGS / Cr stock at snapshotted entry cost |
| Discounts | Reduce merchandise consideration. Inclusive stored tax scales across discounted merchandise, never delivery/COD fees; exclusive tax already charged on top is retained |
| Redeemed rewards | Dr loyalty expense; only remaining money due enters receivables. Issuing unused reward points does not post money |
| First PAID bill | Dr courier COD clearing or gateway clearing / Cr receivable, using observed `paidAt`. Explicit cash uses cash; delivery is not bank settlement |
| Additional receipt | Dr collection account / Cr remaining receivable; full settlement synchronizes pending bill/order/checkout status without double collection |
| Bank settlement | Dr selected bank net of fees; Dr courier/gateway expense and supplied recoverable tax / Cr order clearing |
| Confirmed cost | Dr expense and supplied recoverable tax / Cr selected cash, bank, clearing or unpaid expenses. Quotes/waybills alone do not post cost |
| Payment of a recorded unpaid cost | Dr unpaid expenses / Cr actual funding; capped by the order's unpaid cost balance, with no second expense |
| Extra customer charge | Supplementary Dr receivable / Cr income and output tax. Does not rewrite the original storefront invoice total |
| Cancellation | Reverse sale/tax/receivable/COGS source posting; existing cancellation workflow restores quantities. Collected money remains an asset and becomes refund payable, not an automatic bank refund |
| Received return | Credit proportional merchandise/tax/rewards and optional original delivery/COD fees; restore received quantities and original-cost stock/COGS; create refund payable where needed |
| Completed refund | Dr refund payable / Cr actual funding account on the supplied date. Does not invoke a gateway refund API |

Received returns restore available quantity and reduce sold quantity equally; the sold counter is not independently clamped, preserving the stock formula.

Return accounting accepts delivered/returned orders. Request approval, a policy fee,
reverse shipment or exchange waybill alone is not received stock, earned income, a
refund or a replacement sale. Exchanges use actual received returns and replacement
sales/extra charges. Returns remove any still-awarded bill points and cumulatively
restore whole redeemed points; fractional reward allocation stays in metadata until
it reaches a whole point. Rewards are never refunded as cash.

Activities require an actual date, reference and payload-checked UUID. Replays reuse
the journal; changed payloads fail. Per-order balances cap settlements/receipts/refunds
and clearing deductions. Invalid types, foreign accounts/items, excess quantities,
dates before the latest order posting and accounting locks roll back everything.
Once a financial return exists, edits/cancellation of the original invoice are blocked
to prevent double credit/restock; further received returns remain available.

Ecommerce-prefixed `accountant_v2_erp_sources` snapshots link balanced `ECOMMERCE` /
`ECOMMERCE_REVERSAL` journals with customer/order dimensions. Source corrections
update postings at the source date under existing locks after the source-edit
migration (installed older functions reverse/repost). Collections are retained
separately; refund-payable changes append dated adjustments. Journal links use the
existing viewer. Manual activities have no edit/delete endpoint, and their system
journals remain protected from generic edits. `npm run test:ecommerce-accounting`
covers PostgreSQL posting, API handlers, returns, scope, idempotency, locks and stock
control in an isolated schema which is rolled back. It also calls the production
`createEcommOrder` and `cancelEcommOrder` writers: COD creation through receipt,
bank settlement, delivery, received return and refund; and prepaid creation through
cancellation and refund. These checks verify fee/tax allocation, stock restoration,
collection deduplication, retained paid dates and balanced journals. This is backend
integration coverage; browser authentication and external carrier/payment-provider
calls are outside this test harness.

### Production adoption runner

`scripts/production-accounting/` owns schema installers, ERP setup, distributor,
cash/bank and ERP history imports, stock control and their shared helpers. Previous
script paths remain compatibility entry points. `run.mjs --config=<file>` performs
read-only preflight; `--apply` runs schema -> setup -> distributor -> cash/bank -> ERP
history -> transactions -> transfers -> staff setup -> stock -> verification. `plan.mjs` lists the canonical migrations under
`prisma/migrations`; source business logic remains in `server/utils/accountant`.
The folder runs within the deployed repository, not standalone.

Preflight lists missing tracked migrations; it does not verify that untracked tables
can be adopted. `apply-accountant-v2.mjs` rejects existing Accountant tables without
a matching completed migration record. Other installers also require matching
migration checksums. A schema created outside these migrations requires explicit
reconciliation before the standard schema stage can run.

Explicit production company IDs and cutoff are required. Per-run reports and stage
hashes support resume; earlier stages may already be committed when a later stage
fails. Cash import is not replayed after native ERP supersession. No development
review approvals or excluded source IDs are packaged. Final read-only verification
requires history coverage, native source lines, supplier dues, balanced journals,
current product Stock and cash-import balance plus ERP movement agreement. Detailed
usage and transaction boundaries: `scripts/production-accounting/README.md`.

The explicitly authorized purchase-order repair
`scripts/production-accounting/repair-purchase-order-accounting.mjs` changes only
PO IDs selected from a saved source audit, plus positive POs whose posted supplier
differs from the header in those selected companies. It adds `purchase-order-header-authority`
audit markers and a wrapper around the installed distributor event projection:
approved purchase amounts, GST, dates and suppliers follow PO headers; unapproved
sources keep normal credit precedence and existing exclusions. Native distributor
sync updates current mapped purchase postings after the source-edit migration;
installed older functions reverse/repost. POs with no header/credit supplier use the
existing company Accounts Payable, ERP Stock and Input GST accounts, with null
supplier/contact IDs and source-owned `PURCHASE_ORDER_SOURCE` journals linked through
`purchase-order-source-state` audit revisions. Deferred PO/credit triggers maintain
approved authority on edits, supplier assignment and deletion. Physical quantities,
old sources, credits and payments remain unchanged; stock control retains source
inventory valuation using Inventory Adjustments. Future distributor-view changes
must preserve the authority wrapper. Preview rolls back; apply requires an exclusive
backup and verifies PO/tax totals, supplier balances, stock, source hashes, unchanged
cash/bank and repeat synchronization. Usage and scope:
`scripts/production-accounting/DISTRIBUTOR-ACCOUNTING.md`.

Staff posting settings, source mappings and user-ledger journal links are documented
in `ARCH-pages-users.md` under Staff accounting connection. Activation excludes old
staff sources; it does not import salary history.

### Current stock control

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

### Legacy Cash / Primary Bank history import

`scripts/production-accounting/clean-originals-reversal-pairs.mjs` is the
company-scoped data cleanup for ORIGINALS CLOTHING. It selects cancelling ERP
history, transfer-history and ERP-correction pairs only when an active current
replacement is linked through the source projection/import provenance, or the
source projection explicitly records an empty/withdrawn posting. Supplier deletion
corrections are eligible only with a DELETED source signature and no current journal.
It removes
the original/reversal journals and cascaded lines, preserving the replacement.
Each pair must cancel on the same posting date/currency/rate and every account,
contact, project, supplier and source-party dimension. Referenced pairs, overlapping
chains and locked dates are rejected. It requires explicit environment/output
paths plus an expected endpoint hostname and native primary-bank ID, defaults to
rollback preview, and needs task-specific authorization for
`--apply`. It writes and reads back an exclusive backup before deletion, checks
unchanged account movements at each exact posting timestamp, current sources,
retained accounting rows and posting-function definitions, and records one existing
audit-log receipt on apply. It runs no schema changes or source resynchronization.
This removes existing correction pairs only; the separately prepared source-edit
migration still controls whether future edits create new reversals.

`scripts/production-accounting/remove-originals-nine-payments.mjs` is a narrowly
scoped, user-authorized correction for nine ORIGINALS CLOTHING supplier postings
totalling INR 249242. It keeps old payments and linked expenses, writes
`authorized-distributor-exclusion` audit records, and filters those exact
company/distributor/source keys from `accountant_v2_distributor_events`. Normal
distributor sync then posts balanced reversals and marks the source deleted in
the new accounting projection. Repeat sync is checked for zero changes. Future
redefinitions of this view must retain the audit exclusion filter. Apply requires
an exclusive backup containing source/journal/expense rows and the previous view
definition; preview rolls back. The subsequently authorized
`purge-originals-nine-journals.mjs` physically deletes these nine journals and
their nine reversals after exclusive backup and per-account zero-net checks.
Exclusions and old sources remain; repeat sync and Primary Bank balance are checked
before commit. The original/reversal rows are preserved in the purge backup.

`scripts/production-accounting/delete-originals-three-cash-postings.mjs` handles
the separately authorized hard deletion of three ORIGINALS cash supplier journals
totalling INR 27440. It backs up the exact source, projection, journals and lines,
adds the same audit exclusions, removes projection pointers and physically deletes
the journals (lines cascade). Old payments and linked expenses remain. Preview
rolls back; apply checks the cash increase, exactly three fewer journals, no leftover
lines, and zero changes on supplier sync, without creating reversals.

`scripts/import-legacy-cash-bank.mjs` reads the same `account_ledger_entries`
(CASH/PRIMARY_BANK, null account_id) as the old pages. Preview is read-only; explicit
`--apply` commits all selected companies together only after reconciliation. Targets
default to Cash code 1001 and the primary BANK account, with explicit-ID overrides.
It flips old money-in CREDIT into an asset DEBIT, preserves dates and source IDs,
combines matching cash/bank transfer legs and imports missing movements as immutable
LEGACY_CASH_BANK_HISTORY journals. Store settings `cash`/`bank` and their opening
dates must agree with old opening rows; these become normal OPENING_BALANCE journals
plus account-opening records, offset to code 2220 and reused on repeats. Other missing counterpart amounts require an explicitly
selected equity/liability migration offset account. This migrates these two ledgers,
not complete historical revenue/expense/tax/party subledgers.

ERP/distributor source-journal links identify already-posted movements; mismatching
amounts/dates/accounts or duplicate source aliases block the import. Native entries
are not edited and source data is not repaired. The script checks old stored running
balances, projected totals, locks and repeat execution. Changed/deleted previously
imported sources are reported for review instead of silently rewritten. Treat this
as an immutable migration snapshot; it does not install live legacy-write syncing.
Run `npm run test:cash-bank-import` for planner + isolated PostgreSQL coverage.
Production usage and offset policy: `scripts/LEGACY-CASH-BANK-IMPORT.md`.

Explicit reviewed exceptions use `--review=<snapshot.json>`: exact conflict objects
may be accepted only while old and projected new balances match the reviewed account
IDs and amounts. Other validation remains active; reports retain accepted conflicts
and imported journal audits store the review hash. `--migration-clearing` creates or
reuses a deterministic company-owned equity clearing account transactionally for
historical counterparts. It does not change the Store settings opening offset.

When upgrading to full ERP history, `scripts/import-erp-history.mjs` supersedes
source-matched cash migration entries using audited equal/opposite
ERP_HISTORY_MIGRATION_REVERSAL journals and native ERP postings. Do not force the
original cash-only importer over this upgraded history; use the ERP importer and
its repeat checks. The original cash snapshot does not include later source-based
corrections or previously absent refunds.

### Investors and ownership

The main ERP sidebar has an **Investments** group backed by `utils/investments.ts`.
`pages/investments.vue` provides the authorized company selector and remounts its
child on company/route changes; it does not nest the Accountant sidebar. Separate
routes/components cover `/investments/overview`, `/investors`,
`/capital`, `/allocate`, `/payouts` and `/settings` (all under `/investments`).
Loans is now a separate finance sidebar entry at `/loans`, beside Investments.
Its own `pages/loans.vue` shell preserves the company selector and authorized roles;
old `/investments/loans` index, detail and history URLs redirect with query values
intact. Investor statement/overview links use the new loan routes.
Capital offers Receive/Return capital and shows contributed, returned and net
contributed capital (contributions minus returns, excluding profit), with separate
history and CSV export. The overview and investor statement retain separate
capital/profit/principal totals. Reversals remain in their original category.
Capital ledger filters affect its table/export; its cards remain company-wide.

`LoansPage.vue`, `LoanAccountPage.vue`, `LoanForm.vue` and `LoanPaymentModal.vue` implement borrowing
agreements through `/api/accountant/loans` (`server/utils/accountant/loans.ts`).
An agreement belongs to an existing active investor and snapshots base currency,
fixed-rate terms, account mappings and its repayment schedule. Saving loan
information records the receipt and opens the loan atomically, with no separate
validation or confirmation screen. This is available to admin/manager/accountant.
`/loans` contains only the loan table and its New loan/history actions;
it does not render totals, schedules or a selected loan's details. Opening a row
navigates to `/loans/:loanId`, where its schedule, yearly analysis,
accounting history, repayment and settlement actions live. The `loanId` parameter
avoids CompanyScope's reserved ERP `id` lookup. Repay loan links open that detail
route with `repay=1` to show its payment form. Older `?loan=` links redirect there.
Earlier unassigned movements are retained at `/loans/history`.
The Loans sidebar also exposes `/loans/repayments`, listing unpaid instalments
across open loans with due/upcoming/all filters and loan/lender search. Due rows
open the correct loan's repayment form with the selected company preserved.
`/loans/settings` manages the same five company defaults as Settings > Account >
Loans. Defaults are suggested for new loans; existing saved snapshots are preserved.
Older unposted DRAFT records can be completed by saving their information once;
this posts their original receipt and freezes their snapshot. Retries of either
new-loan creation or draft completion cannot duplicate the receipt. Posted loans
cannot be edited. The old manager-only validate/cancel endpoints remain API
compatibility operations for older drafts, but are absent from the new UI.
Raw loan creation explicitly supplies both timestamps because Prisma's
`@updatedAt` does not populate raw SQL inserts; edits/status changes set
`updated_at` explicitly as well. Saving freezes the agreement and
records the full receipt: debit selected Cash/Bank, credit the loan's selected
long-term loan liability (`OTHER_LIABILITY`). This is a new receipt, not adoption
of earlier loan history. Existing unassigned movements stay in a separate history
page and are never inferred into agreements.

`utils/loan-schedule.ts` computes equal-payment reducing-balance, equal-principal,
and interest-only/bullet schedules, with 0% support where instalments remain
positive. Monthly/quarterly/yearly nominal rates are annual rate times period/12;
the first due date must be one regular period after receipt. Month-end anchors
are clamped without drifting. Principal rounding residue goes to the last row.
Irregular dates, daily-rate contracts and lender rounding use a manual schedule or
CSV (`date,principal,interest`, ISO dates, plain decimal amounts). The server
independently validates increasing dates, exact principal total, positive totals,
nonnegative two-decimal amounts and configured limits. Manual scheduled interest
is authoritative; no rate-based reconciliation is inferred.

Each due instalment debits long-term principal and interest expense and credits
current loan liability for their total. A separate reclassification debits the
next twelve months' future principal to long-term liability and credits current
liability; its equal opposite posts the next day. This follows the Odoo-style
scheduled-entry/reclassification mechanism. Saving catches up through the UTC
current date. The authenticated daily `/api/cron/loans` job (Vercel: 01:30 UTC,
existing `CRON_SECRET`) and explicit Post due entries process only dates through
today, in the owning company-locked transaction. GETs do not post or provision
accounts. Locked dates or inactive accounts fail the whole per-loan transaction
and are returned by the cron for review; retries do not duplicate entries.

Repayments allocate separate principal/interest amounts to due instalments, allow
partial payments, and optionally debit fees expense. One bank credit clears their
total; interest already recognized by the scheduled entry is not expensed twice.
Each OPEN loan row has a Repay loan link to its dedicated detail page and payment
form. Incomplete/closed/cancelled rows do not offer repayment.
Only actual principal receipts/payments project into investor events, tagged with
`details.loanId`; generic investor repayments cannot use managed-loan balances,
and generic reversals reject these events. Loan payment reversals require
manager/admin, a reason and unlocked original/reversal dates, and preserve all
original journals. Reverse later live payments first. Paid loans close when their
principal and scheduled interest are fully cleared.

Manager/admin early settlement first posts due entries, unwinds any live principal
reclassification, then clears due current liability and future long-term principal
against bank. The lender's extra settlement interest and fees are separate inputs.
Future unearned schedule interest is permanently waived and future postings stop.
Settlements are final in this workflow; the regular-payment reversal action does
not reverse them. Posted receipts/agreements cannot be cancelled or deleted.
Automatic late interest, floating-rate resets, arbitrary partial prepayments,
refinancing, foreign-currency loans and historical loan adoption are not inferred.
The annual analysis/export preserves the original contractual schedule; overdue
and paid state use actual recorded payments. Existing investor overview principal
includes both managed agreements and earlier unassigned loan movements.

`AccountantLoan`/`AccountantLoanEvent` and migration
`20261102120000_loan_management` are prepared locally. Until separately installed,
Loans shows an installation-pending message and preserves earlier history. The
installer `scripts/production-accounting/apply-loan-management.mjs` without flags
prints an offline plan only; `--apply` requires a separate explicit instruction.
Offline tests use an in-memory database adapter and real Vue compilation, with no
DDL. `node tests/loan-queries.readonly.test.mjs` additionally checks both actual
event-reader SQL queries in PostgreSQL using a read-only transaction and random
company IDs. Their sort keys qualify the source table alias because the text date
projection and original date column share the output name `event_date`.
Investor accounts use `/investments/investors/:investorId`; the parameter deliberately
avoids `id`, which CompanyScope interprets as an ERP record lookup. Profile and
movement forms mount only when opened. `/accountant/investors` redirects to the
directory; the former all-in-one `Accountant/InvestorsPage.vue` was removed.
`DirectoryPage.vue` is a single searchable investor table with an as-of date,
ownership/profit shares, capital balance and profit due. It has no aggregate cards,
agreement panel or per-row edit actions. Clicking a row or the investor name opens
`/investments/investors/:investorId`; legacy `?investor=` directory links redirect
to that profile. The existing `InvestorAccountPage.vue` owns contact/status details,
notes and documents, current ownership/shares, capital contributed/returned/balance,
profit allocated/paid/due and outstanding investor loan principal. Its transaction
statement retains date filters, CSV export and existing reversal controls. Capital
movements and profit payments open the existing investor-prefilled forms from the
profile and refresh its balances/history after saving. Profit due represents posted
allocations less payments, not an estimate of unallocated earnings.

Agreement forms, the agreement panel and capital-commitment/dues UI have been
removed. Add/Edit investor is a full-screen modal with a scrollable body and fixed
save footer. In percentage mode it contains ownership %, profit-share % and an
effective date alongside the investor details. In share mode, new profiles start
with zero shares and Buy shares / Redeem shares on the profile records the units.
The profile shows dated read-only Ownership history and a statement of cash, units
and transaction prices. `/investments/ownership` remains a compatibility redirect
to the directory (or selected profile); there is no agreement workflow/sidebar.

The `investors` and `investor-profits` routers are registered in
`/api/accountant/[...path].ts`. POST investor accepts `userId` or
`newUser {name,email,phone}`, optional creation requestId, effectiveDate and,
in percentage mode, ownershipPercent/profitPercent. Profile, company membership,
identity, initial ownership snapshot and creation audit save atomically. Profile
PUT accepts dated percentage changes in percentage mode. Changes require manager/
admin, validate aggregate company percentages and cannot rewrite allocation-
protected periods or supersede a later ownership change. Missing percentage fields
on contact/account-only API edits preserve participation. Share-mode percentages
change through trades. Non-managers may create zero-participation profiles.
Request UUIDs are payload-checked in `AccountantAudit` (`investor-create`). Legacy
`initialAgreement` creation payloads and POST/PUT/DELETE term routes explicitly
reject with instructions to use profile percentages or share purchases/redemptions.
Existing historical term rows remain readable; rollout never deletes allocations,
agreements, imported holdings or journals. Selecting an existing membership never changes its role.
An existing email in the same company is reused; an identity outside that company
must first be added through Users. Fresh identities and memberships are created
atomically with role `investor`, an unusable random password hash (password-reset
flow for login), and the investor/accounts; failed profile creation rolls everything
back. Previously unlinked profiles can be linked when edited, but existing links
cannot be reassigned. Profile contact edits do not change the linked user's identity.
Native investor creation resolves active company accounts from the
Investments company defaults; explicit `capitalAccountId`, `profitAccountId` and
`loanAccountId` override those defaults for that investor. All three purposes receive
defaults. Missing standard accounts/default selections are provisioned as data in
the existing request transaction; valid company defaults are reused. Accounts can be shared by investors:
every journal line retains `sourceParties.investor`, while balances, profit-payment
limits and loan-repayment limits are calculated from that investor's events.
Events without the
required purpose account are rejected; receipts still debit the selected existing
Cash/Bank account and credit the mapped investor account. Legacy imports retain
their three-account creation contract, and existing profiles keep their mappings.
The profile modal offers account selections when adding or editing an investor.
`GET /investors/options` remains read-only. Investor/profile, movement and new-loan
forms explicitly POST `/account-settings/investment-defaults` before loading options.
This company-locked mutation fills missing investment/loan defaults and creates only
missing standard accounts, with account-creation and before/after settings audits.
It posts no journals and does not rewrite existing mappings. Inactive, wrong-type,
wrong-currency or deleted standard-code conflicts require correction in Account
settings. Loan forms preselect all five accounts from company loan defaults and
allow per-loan overrides, including long-term liability. No investor loan-account
mapping is required or changed. Investor profile forms show only equity and
profit-payable selections; historical loan mappings remain preserved internally.
Selecting Company default resolves the current default at save time; omitted
fields on an API edit preserve the existing mapping. Changing an account with a
nonzero balance for that investor/purpose is rejected until settlement or
reclassification; profile-only edits preserve all mappings. Mapping edits retain
before/after selections in the investor audit. Changing company defaults does not
rewrite existing investor mappings or journals.
Settings → Account → Investments also exposes an investor selector and override
editor. The same section configures
capital/loan cash-bank defaults, payout defaults and profit-distribution equity.
Investment settings GET/PUT `/investors/share-settings` returns
`{includeShares,totalShares}` in append-only company audit settings. Missing legacy
flags infer inclusion from a positive total. The company denominator is fixed while
current/future share holdings depend on it. Toggling controls preserves history.
Outstanding shares must be redeemed before changing that investor to percentage
holdings. Nonzero percentage holdings must be cleared in percentage mode before
switching that investor to share purchases; neither mode silently erases ownership.

Share transactions and cash settlement are separate operations. A new share
purchase/redemption still uses a transaction-specific pricePerShare: purchase units
are amount / price; redemption value is shareQuantity * price rounded to cents.
The form requires paymentStatus PAID, DUE or PARTIAL (paidAmount). Shares and
ownership/profit percentages change when the trade is saved, including unpaid
trades; only the confirmed payment changes capital/cash. No agreement or capital
commitment is involved. Legacy paid capital/share events stay readable and do not
become new dues automatically.

New noncash SHARE_BUY/SHARE_REDEEM events store full trade value, price, units,
initial payment confirmation and shareChange snapshots with null journal_id. If
paid in full or partly paid, the same transaction adds a separate linked published
CAPITAL_IN/OUT payment with details.settleTradeId. An invalid payment rolls back
the trade/ownership as well. A due-only trade creates no cash/receivable/payable
journal; its outstanding amount is tracked operationally in the investor module.
GET `:id/share-dues?asOf=` computes per-trade total, paid, remaining due and
PAID/PARTIAL/DUE/CANCELLED status from posted linked payments/reversals. Purchase
receivables and redemption payables stay separate; summary fields shareCapitalDue
and shareRedemptionDue expose them without automatic netting.

Profile Share payments & dues shows trade status, Receive payment and Pay redemption
due. Capital forms offer New share movement versus Settle share due; percentage
mode additionally offers ordinary capital-only entries. Settling selects the
original trade, prefills its balance and locks its original units/price. Capital
statements and balances include actual linked cash payments and their reversals,
not the noncash share-recording events. Profile statements retain both with clear
labels. Partial/full settlements refresh the same profile dues and cash data.

GET `:id/capital-preview` accepts dated kind/amount, transaction price/units and
paymentStatus/paidAmount for new trades, or settleTradeId and amount for a due
settlement. It returns total value, payment now, remaining due, before/after cash
and units, and previewHash. New trades require manager/admin and the matching hash;
existing authorized accountants can settle dues. Settlements reject wrong investor,
wrong direction, pre-trade dates, cancelled trades, share-change fields and amounts
above the date-specific balance. Chronological validation also rejects changes
that would overpay a later settlement. Hash/request checks and company locking
prevent stale previews and duplicate trade/payment saves.

Same-day ownership snapshots audit each revision. Decimal calculations retain up
to eight fractional unit digits and reconcile within one cent. Bank/account locks,
company share pool, allocation-protected periods and dependency guards remain.
Share events sort before cash payments with identical transaction timestamps.
Reversing a linked payment reopens the original due without changing holdings.
A share trade can be cancelled by reversing its ownership only after its payments
have been reversed, and only without dependent later ownership/allocation changes.
CSV/profile history distinguishes recorded shares from posted cash. Cash and stock
therefore remain consistent while purchases/redemptions may be paid at later dates.

The six cash/allocation movement types post published balanced system journals in company
base currency: CAPITAL_IN/OUT, PROFIT_ALLOCATE/PAY and LOAN_IN/OUT. The API uses the
existing transaction/company lock, role gate, active-account checks and date locks.
Request UUIDs are payload-checked for retries. The allocation page calculates
company profit from published, non-deleted INCOME/EXPENSE journal lines in the
selected period, converting each line to base currency with its journal exchange
rate and rounding to cents. Drafts/deleted lines are excluded. This is posted book
profit, so missing source accounting and closing/adjustment entries affect the
result; it is not a sales-only estimate. The user enters only the company amount
to share, which cannot exceed positive period profit. The preview lists every
active investor's saved percentage, allocation, unassigned/rounding amount and retained
profit. Missing ownership snapshots or changes inside the period block approval rather than
guessing entitlement; split the period at ownership changes.

Manager/admin approval posts all positive allocations in one company transaction.
The preview hash covers profits, participants, terms, funding account and amounts;
approval recomputes it and rejects changed inputs. Overlapping live allocations
anywhere in the company block another batch, including old individual allocations.
Amounts round down to cents so totals never exceed the chosen pool; unused shares
and rounding remain in the business. The canonical request and immutable result
are stored in AccountantAudit (`investor-profit-batch`, `approved`), while each
event retains `details.batchId`. Retries return the saved result. Batch history
shows original snapshots and counts later individual reversals. The legacy
per-investor event API remains compatible, but the UI uses company-wide allocation.
The allocation snapshot retains the applicable ownership; later changes cannot rewrite a period
already used for allocation. Profit/loan repayments and reversals must preserve
nonnegative payable/loan balances throughout the event history. Capital may become
negative; it is shown explicitly rather than silently clamped.

The pages provide company/as-of balances, investor profile/doc links, term history,
capital/profit/loan ledger balances, reasoned reversals and CSV statement export.
A system equity account (`INV-DISTRIBUTION`, Investor profit distributions) is
created/reused automatically. Settings can select another active company equity
account, excluding dedicated investor accounts; latest append-only AccountantAudit
`investor-profit-settings` / `configured` records own this configuration. The
allocation form never asks for an equity account. Payouts select cash/bank separately.
The profile/ownership/profit workflows need only the original investor installation;
the new agreement-based Loans workflow additionally needs its prepared loan migration.
Documents are HTTP/HTTPS references, not file uploads. Access is the same
admin/manager/accountant gate as Accountant; this is not an investor login portal.

`scripts/production-accounting/copy-old-account-history.ts --only=investments` imports legacy `investments`
atomically for an explicit company/cutoff, with dry-run rollback by default. It
uses explicit completed-row counterpart mappings when supplied, otherwise derives
Cash/primary Bank from the old payment mode; verified existing source
journals can be reclassified from their equity line without replaying cash. Pending
rows remain unposted. Profiles group by company/user, with no inferred ownership.
Source fingerprints and request/legacy IDs make repeats safe, and the migration's
trigger prevents imported legacy rows being updated/deleted. All old investment writes are now retired; the old page links to
Investors but retains its history. Install/import commands and limits are in
`scripts/production-accounting/INVESTORS.md`; this is a standalone adoption step.

### Receive / Pay money

`/accountant/money` uses `components/Accountant/MoneyPage.vue` and the
`/api/accountant/money` router in `server/utils/accountant/money.ts`.
Select Receive/Pay, date, cash/bank account, amount, optional reference/note and a
required company-linked client, user, distributor or contact. There is no purpose
account selector. Generic entries automatically use the company system equity
clearing account `MONEY-CLEARING` (Receive / Pay clearing), reused or created as a chart
record on first posting. References remain descriptive; these entries do not infer
sales, expense, capital, loan or invoice settlement. Receipts debit cash/bank and
credit clearing; payments do the reverse. Both rows retain the person link.
Receive / Pay is a standalone source document: this shared ledger is its permanent
balancing account, not a queue requiring later classification or source settlement.
The Receive / Pay list displays Cash/Bank, linked person and reference/note;
the internal clearing account remains visible in the accounting ledger.
Explicit-purpose payloads are accepted for compatibility with older callers, but
new forms send none. Cash/bank-to-cash/bank movements use Transfers.
Entries post immediately like transfers, in company base currency, without creating
legacy money transactions or marking source invoices/expenses paid. Existing paid
source documents should be handled on their source page to avoid a second posting.

**Receive/Pay source-table change (applied with explicit approval, 2026-12-01):**
`AccountantMoneySource` in `schema.zmodel` maps to `accountant_v2_money_sources`.
The source shares its journal ID and stores document/date/direction, money and
balancing account IDs, amount/currency/rate, reference/note, linked person snapshot,
status, reversal parent, import flag and audit dates. One published cash/bank leg
plus one equal opposite balancing leg is required. Unsupported published journal
shapes abort installation or posting; the report never drops extra legs silently.
Native and already-migrated current journals are copied; archive tables are not read.

`money-source.ts` supplies the source-based paginated list and calls the database
synchronizer on the request-local transaction. The page displays source fields
directly and offers edit/delete for native unreversed entries. PATCH preserves the
journal ID, number and balancing account, validates the original/new accounting
and banking dates, active company accounts and person, then replaces current lines
and synchronizes the source. DELETE withdraws journal and source through soft
deletion. Imported or reversed entries require a dated reversal/correction instead.
Foreign-currency entries retain their currency/rate and cannot use the base-currency
edit/delete form. Reverse creates a MONEY_REVERSAL and a separate dated source row;
the original remains included on its original date. Request UUIDs and audited
canonical payloads retain create retry safety. Journal, source and audit writes
commit or roll back together under `runAccountant`.

Migration `20261201120000_accountant_money_sources` installs deferred
journal/line/import-audit triggers, which also cover posting/import paths outside
the page. Ordinary non-money journals do not scan import audit history. It backfills
only qualifying current journals without editing or reposting financial entries.
`node scripts/apply-money-source.mjs` defaults to a READ ONLY preview. A separately
authorized `--apply` locks inputs, saves/verifies an exclusive backup under ignored
`.data/money-source/backups`, installs only this migration, verifies source values
and unchanged journals/lines, records the checksum and commits atomically. The approved
installation backfilled six documents across two companies and verified existing
journals/lines unchanged. No runtime GET creates tables.

Safe validation: `node scripts/validate-money-source.mjs` generates only an isolated
Prisma schema; `tests/money-source-backfill.readonly.test.ts` compares the installed
documents and SELECT-only projection with posted Receive/Pay totals/accounts for
all-time, November and empty ranges, including City Center. Transaction-adapter
`tests/money-linked-person.test.ts` covers create/edit/delete/reverse and rollback
on synchronization failure; `tests/money-page-source.test.ts` compiles/exercises the
Vue page with source fixtures. None of these tests creates database schemas.
Do not run the historical integration test under the no-schema-write rule: it
creates a disposable schema.

### Posting and controls

- The new `Accountant*` models map to `accountant_v2_*` tables. Generated
  ZenStack CRUD is denied; the authenticated Accountant API owns their writes.
- Access requires `admin`, `manager`, or `accountant`. Cross-company selection
  passes `useCompanyRequestSession`; all database delegates receive company
  predicates from `server/utils/accountant/context.ts`.
- A request-local Prisma transaction and company advisory lock cover validation,
  posting, numbering, and audit together. Numbering includes soft-deleted records.
- Journal lines use positive two-decimal amounts and equal debit/credit totals.
  Only published, non-deleted journals contribute to account balances. Draft
  edits replace lines and clear approvals. Published manual journals are reversed
  through a separate journal, not edited. System journals are controlled by their
  originating transfer, opening, recurring profile, adjustment, or asset action.
- SIMPLE approval needs one distinct approver; MULTI_LEVEL needs two. Approvers
  must be admins/managers; self approval follows the preference. Preferences are
  editable only by admins. Manual journals, recurring children, and year-end
  drafts expose approval/publish actions in the journal list. Reversals become
  drafts when approvals are enabled.
- The chart and account ledgers report company base currency using each journal's
  exchange rate; original journal lines retain entered amounts/currency. Exchange
  conversion must also balance after cent rounding. Ledger dates carry forward
  earlier opening/movement. The chart first requests `/accounting-accounts?view=directory`
  for account metadata only, skipping all journal totals and opening-balance reads.
  No account is opened automatically; clicking one (or using an account deep link)
  loads its ledger. TanStack Query caches directory and ledger requests for one minute,
  keyed by company, account, dates, filters, order and page. Accountant API mutations
  invalidate that company's cache; source writes using `useModelCache` also invalidate
  chart caches. Refresh explicitly refetches active queries.
  The transaction table uses the Sales page's `DatePicker` popover with presets and
  All dates, debounced reference/details search, source-type/debit/credit/amount filters,
  newest/oldest ordering and 10/20/50/100-row pagination (20 by default). Filter changes
  reset the page. Summary cards distinguish balance through the end date from totals
  for matching rows; running balances include earlier and hidden transactions.
  `server/utils/accountant/account-ledger.ts` computes balances and filters in SQL for
  one company/account and returns only the requested page. Window balances are computed
  before display filters; currency conversion rounds each line to cents. The lightweight
  directory omits balances; the existing full-list endpoint still supports period totals.
  The selected account's **Download** menu exports PDF or Excel (`.xlsx`) using
  `utils/account-ledger-export.client.ts`. It requests the same ledger endpoint with
  `export=all`: one SQL snapshot returns every matching row in the selected order,
  rather than the current page. The ordinary page-size limit remains 200. Exports
  use the current date/search/type/side/amount filters to select transactions but
  omit search/type/side/amount/order filter metadata from the files. Both formats
  retain the readable statement period and include company and
  account/bank information, base currency, opening balance before the period,
  closing balance through the end date, matching debit/credit totals, parties,
  source notes and running balances. Excel also includes journal numbers and
  original currency/amount/exchange rates as separate columns; its amounts remain
  numeric and source-note text is not interpreted as formulas. PDF uses a navy
  account header with a prominent period, compact account details and four balance/
  debit/credit summary cards, then a striped transaction table. It repeats table
  headings, account context, period and page numbering. Empty periods still export metadata.
  The read route returns `companyName`, `openingBalance`, `openingBalanceSide` and
  each row's `sourceNote`; `account.openingBalance` remains the configured opening
  entry, distinct from the report's opening balance before its date range.
  Transaction types use readable labels in the table, type selector and exports:
  `ERP_BILL` displays as Invoice and `ERP_EXPENSE` as Expense. Other ERP labels omit
  the internal ERP prefix; underlying source values remain unchanged for filtering.
  Chart ledger caches include a label-version key so accounts opened before this
  label update refetch their existing rows with the readable names.
  Ledger details read live bill/expense notes, native transfer descriptions and
  supplier payment/credit remarks with company-scoped joins. Other sources use
  their journal notes. Search includes notes. A reference identical to its line
  description is displayed only in the heading; identical detail/note text is
  likewise shown once. These are read/export changes without database writes or DDL.
  `node tests/accountant-ledger-download.test.mjs` exercises the real chart setup,
  full filtered downloads, partial-result errors and company-switch protection.
  `node --import tsx tests/accountant-ledger-export.test.ts` generates and reads
  Excel/PDF fixtures, checking all rows, literal notes, numeric amounts, empty
  periods and multiple PDF pages.
  Both account-list and ledger endpoints accept date-only `from`/`to` filters,
  include the entire end day and reject invalid or reversed ranges.
  `node tests/accountant-date-filter.test.mjs` verifies lazy loading, cache reuse,
  company isolation and table filtering. `node tests/accountant-ledger-query.test.mjs
  --read-only-sql` checks the real SQL against CTE fixtures in a read-only transaction;
  it creates no tables and changes no data or schema.
- Account-editor and opening-balance-screen writes share one `OPENING_BALANCE`
  journal per account. Opening values are entered in company base currency and
  offset against `Opening Balance Adjustments`. Used accounts cannot be deleted;
  they can be marked inactive.
- Locks apply to the new books only: ALL/ACCOUNTS guard accounting dates, and
  BANKING also guards transfers. Editing/removing a posted source checks its
  previous date as well. Unlocking records the actor and reason.
- Recurring generation is user-triggered using **Generate**, not a background
  scheduler. Month/year increments clamp to the original schedule day. Draft
  children are published from the journal list. Reversal dates are planning
  metadata; **Reverse now** performs the reversal.
- Budgets use the configured fiscal start month (default April). The UI's amount
  is per selected month/quarter/year; actuals follow the account's normal side.
- Fixed asset creation offers **Record purchase payment** with full-cost amount,
  Cash/Bank/UPI/Card/Cheque method, matching Cash/Bank account, payment date,
  reference, notes and optional company contact vendor. With this enabled, the
  request atomically registers the asset and posts `ASSET_ACQUISITION`, debiting
  the category's active FIXED_ASSET account. Same-day payment credits Cash/Bank;
  later payment credits selected ACCOUNTS_PAYABLE on purchase date and posts
  `ASSET_PURCHASE_PAYMENT` on payment date to debit payable and credit Cash/Bank.
  Dates cannot precede purchase; accounting/banking locks and tenant/account types
  are validated before creation. Both journals retain asset and optional vendor
  links. Existing purchase cash/bank/payable defaults prefill new forms. This option
  records a fully paid purchase, not partial payments or outstanding credit purchases.
  Register-only remains available for assets already recorded elsewhere and creates
  no acquisition/payment journal. Payment metadata and canonical request UUID are
  stored in existing AccountantAudit (`fixed-asset-purchase` / `created`); identical
  retries reuse the asset and changed-payload retries reject. The asset list shows
  recorded payment type/date/reference. No schema change is required.
  `tests/fixed-asset-purchase.test.ts` provides mocked purchase/link/lock/retry coverage.
  Depreciation posts once per successive month and
  cannot precede availability. Disposal cannot precede acquisition/depreciation.
- Currency revaluation uses entered foreign/base balances and rate. Draft
  adjustments have a Publish action; posting is journal-linked and respects the
  revalued account's normal side.
- Contacts/projects are separate directories for the new books. Client engagement
  service/access labels describe the engagement; they do not grant application login
  permissions to contacts.

### Setup and verification

`schema.zmodel` is authoritative; migration
`prisma/migrations/20260926120000_accountant_v2/migration.sql` only adds the new
tables, enums, indexes, and foreign keys. `npm run db:accountant` applies exactly
that migration atomically and records it in `_prisma_migrations`; it does not run
other pending migrations or copy old accounting data. It refuses partial/untracked
Accountant tables and verifies the checksum on subsequent runs. Generate the
Prisma client/policies with ZenStack and restart the dev server after schema changes.

`npm run test:accountant` compiles/renders the new Vue views and runs database
integration coverage against a randomly named, isolated schema. Integration tests
remove only their own test schema. They exercise tenancy, journals/approvals,
openings, transfers, recurring entries, budgets, assets, currency, locks, and
concurrent numbering.

## Existing accounts area

**Files:**
- `pages/accounts/cash.vue` — Cash ledger (date-filtered, PDF export)
- `pages/accounts/bank/index.vue` — Bank accounts list (primary + secondary)
- `pages/accounts/bank/[id].vue` — Bank ledger for a specific bank account
- `pages/accounts/tax.vue` — Tax account, bill-wise tax collected from bill entries
- `pages/accounts/investment.vue` — Capital investments / withdrawals
- `pages/accounts/transfer.vue` — Account transfers (cash ↔ bank ↔ investment)
- `pages/accounts/transaction.vue` — Money transactions (give/receive)
- `components/Accounts/Form.vue` — MoneyTransaction add/edit form
- `components/Accounts/List.vue` — MoneyTransaction list with filters
- `components/Bank/Form.vue` — BankAccount add/edit form
- `components/Investment/Form.vue` — Investment add/edit form
- `components/AccountTransfer/Form.vue` — AccountTransfer add/edit form

**Server API routes (ALL raw SQL via `pg` pool):**

| Route | Purpose |
|---|---|
| `GET /api/accounts/cashledger` | Cash ledger with running balance for date range |
| `GET /api/accounts/primaryledger` | Primary bank ledger (bank on `companies` table) |
| `GET /api/accounts/secondaryledger?bankId=` | Secondary bank ledger (from `bank_accounts`) |
| `GET /api/accounts/taxledger` | Computed tax account from `entries` joined to `bills` |
| `GET /api/accounts/cash-ledger.pdf` | PDF download of cash ledger |
| `GET /api/accounts/bank-ledger.pdf` | PDF download of bank ledger |
| `POST/PUT/DELETE /api/accounts/transactions` | Scoped 410; use Accountant Receive/Pay (includes retired bulk status) |
| `POST/PUT/DELETE /api/accounts/transfers` | Scoped 410; use Accountant transfers |
| `POST/PUT/DELETE /api/accounts/investments` | Scoped 410; use native Investments |
| `POST/PUT/DELETE /api/accounts/banks` | Scoped 410; legacy bank identities are read-only |
| `PUT /api/accounts/primary-bank`, `/opening-balances` | Scoped 410; use native account/opening management |
| `POST/PUT/DELETE /api/accounts/expenses` | Active source writes with deferred native ERP postings only |

**ZenStack hooks used:** historical investment, transfer and bank lists keep their
read hooks. The transaction page reads original MoneyTransaction source records;
linked staff/supplier source APIs may still maintain those records. Bank/investment
mutation controls and the old transaction-list bulk-status control are removed.

**Tables touched (all via raw SQL):** `companies`, `bills`, `expenses`, `money_transactions`, `account_transfers`, `bank_accounts`, `distributor_payments`, `distributors`, `distributor_companies`

**Persisted account ledger table:** `account_ledger_entries`

**Archive utilities:** historical row builders/schema/write helpers live only in
`scripts/lib/legacy-account-ledger.ts` for offline reconciliation tests. Runtime
`server/utils/account-ledger.ts` contains readers only, used by four historical
ledger GET routes. Source workflows cannot import the offline helper. Readers
perform no schema installation or financial writes. Unused legacy transaction
and transfer forms (`Accounts/Form.vue`, `AccountTransfer/Form.vue`) are removed.

**Credit account:** `pages/accounts/credit.vue` reads frozen persisted CREDIT rows.
New bill credit, settlement, staff credit and payroll changes post through native
ERP/Staff Accounting and no longer append or rebuild old credit rows.

**Computed tax account:** `pages/accounts/tax.vue` fetches `GET /api/accounts/taxledger`, which groups bill entries by bill and computes taxable value/tax using the same tax-inclusive formula as GSTR-1 (`entries.value`, `entries.tax`, `bills.created_at`, and `session.isTaxIncluded`). This page is derived from `entries`/`bills`; it does not write rows to `account_ledger_entries`.

---

#### Two-Tier Bank Architecture

The system has two distinct kinds of bank accounts:

| Type | Storage | Edit path |
|---|---|---|
| **Primary bank** | Fields directly on `companies` table (`bankName`, `accHolderName`, `accountNo`, `ifsc`, `gstin`, `upiId`, `bank` = opening balance, `openingBankDate`) | `PUT /api/accounts/primary-bank` |
| **Secondary banks** | `bank_accounts` table with `openingBalance` and `openingBalanceDate` | `POST/PUT/DELETE /api/accounts/banks` |

- `bank/index.vue` merges both into one list — primary is always shown as a synthetic row with `isPrimary: true`, using company bank fields when present and a `Primary Bank` fallback when blank
- Legacy banks expose Details only. Create/edit/delete APIs are retired (HTTP 410).
- Ledger routing: `/accounts/bank/primary` → `primaryledger`; `/accounts/bank/{id}` → `secondaryledger?bankId={id}`

---

#### Persisted Ledger Calculation (raw SQL, `pg` pool)

`account_ledger_entries` is the account ledger source of truth. Ledger APIs compute opening as the sum of persisted rows before `from`, fetch persisted rows between `from` and `to`, and return stored `balanceAfter` as the running balance. `CREDIT` increases account balance and `DEBIT` decreases it.

**Credit ledger row sources:**

| Source tag | Table | Debit | Credit |
|---|---|---|---|
| `BILL` | `bills` (paymentMethod=Credit) | 0 | grandTotal |
| `BILL` | `bills` (paymentMethod=Split, Credit portion) | 0 | split amount |
| `BILL` | bill payment-method change away from Credit | previous credit amount | 0 |
| `USER_CREDIT` | `user_ledger_entries` (`CREDIT_BILL_PAYMENT`) | amount | 0 |
| `USER_CREDIT` | `user_ledger_entries` (`USER_CREDIT_BILL`, non-bill source) | 0 | amount |

**Cash ledger opening balance:** `accountLedgerRowsForApi` sums signed `account_ledger_entries` before `from` for the company and CASH account. It does not recalculate the opening value by querying bills, expenses, transfers and transactions on each read. These rows are frozen historical data; operational source writes no longer rebuild them.

**Cash ledger row sources:**

| Source tag | Table | Debit | Credit |
|---|---|---|---|
| `OPENING` | — | 0 | openingBalance |
| `BILL` | `bills` (paymentMethod=Cash) | 0 | grandTotal |
| `BILL` | `bills` (paymentMethod=Split, Cash portion) | 0 | split amount |
| `EXPENSE` | `expenses` (paymentMode=CASH, status=PAID) | totalAmount | 0 |
| `DISTRIBUTOR_PAYMENT` | `distributor_payments` (paymentType=CASH) | amount | 0 |
| `MONEY_TRANSACTION` | `money_transactions` (CASH, PAID) | amount if GIVEN | amount if RECEIVED |
| `ACCOUNT_TRANSFER` | `account_transfers` (CASH involved) | amount if from_type=CASH | amount if to_type=CASH |

Salary payments and manual staff-credit rows flow into these account ledgers through `money_transactions`: salary payments are `EMPLOYEE/GIVEN/PAID`, manual `USER_CREDIT_BILL` rows are `EMPLOYEE/GIVEN/PAID`, and manual `CREDIT_BILL_PAYMENT` rows are `EMPLOYEE/RECEIVED/PAID`.

**Primary bank ledger:** Same structure but tracks `BANK`/`UPI`/`Card` payment modes (and split portions), `distributor_payments` (debit), `money_transactions` (bank mode), `account_transfers` (bank side).

`expenseLedgerRows` and `distributorPaymentLedgerRows` in `scripts/lib/legacy-account-ledger.ts`
build independent deductions. When a supplier payment and its linked paid expense
both have persisted rows, the old ledger can count the same payment twice. The
source uniqueness index distinguishes their source types and does not merge them.
The cash-history importer aliases linked expenses to native supplier journals and
reports mismatched legacy movements for review rather than posting the payment twice.

**Archive filtering:** the ledger APIs do not query or re-filter live bills. They read persisted rows; current bill status/payment changes do not alter history. New ERP marketplace exclusions belong to native source triggers.

**Opening dates:** the signed sum of persisted rows with `entry_date < from` determines opening, including any historical OPENING source rows. These readers do not add `companies.cash` or `companies.bank`, and do not apply a separate company opening-date guard.

**Zero-opening behavior:** the ledger reader does not special-case a `companies.cash` or `companies.bank` value of zero. Its opening balance is the signed sum of persisted account-ledger rows before `from`; a zero opening-source row does not erase prior posted movement.

---

#### `pages/accounts/cash.vue` — Cash Ledger
- Fetches via `GET /api/accounts/cashledger?from=&to=` using Nuxt `useFetch`
- Shows: Opening Balance, Total Cash In (sum of period credits, excluding the synthetic OPENING row), Total Expenses (sum of EXPENSE debits only; other cash debits still appear in the ledger)
- Ledger table: Date, Source, Description, Debit, Credit, Balance
- Footer: Closing Balance
- PDF download: `GET /api/accounts/cash-ledger.pdf`
- Date picker with preset ranges (7d, 14d, 30d, 3m, 6m, 1y)
- **Soft-deleted row highlighting:** `styledLedger` computed adds `class: 'bg-red-50 text-red-600'` when `row.precedence === true`; `:rows` is bound to `styledLedger`. Current persisted-ledger rows from `accountLedgerRowsForApi` do not return `precedence`, so this class is inactive unless an API adds that field.

---

#### `pages/accounts/bank/index.vue` — Bank Accounts List
- Lists primary bank (synthetic row from `useFindUniqueCompany`) + secondary banks (`useFindManyBankAccount`) merged
- Primary row has an `isPrimary: true` badge.
- Details is the only row action. Add/Edit/Delete controls and form modals are removed; the old mutation endpoints return 410.
- The page links to native Accountant chart/account management.
- Click "Details" → primary opens `/accounts/bank/primary`, secondary opens `/accounts/bank/{id}`

---

#### `pages/accounts/bank/[id].vue` — Bank Ledger
- Route param `id = 'primary'` → fetches `GET /api/accounts/primaryledger`
- Route param `id = '{bankId}'` → fetches `GET /api/accounts/secondaryledger?bankId={id}`
- Same UI as cash ledger (date range, table, running balance, closing balance)
- PDF download: `GET /api/accounts/bank-ledger.pdf`
- **Soft-deleted row highlighting:** same `styledLedger` pattern as `cash.vue` — `class: 'bg-red-50 text-red-600'` when `row.precedence === true`. Applied on `primaryledger` API; `secondaryledger` is not affected (secondary bank rows don't come from `bills`).

---

#### `pages/accounts/investment.vue` — Investments
Read-only history through `useFindManyInvestment`. Mutation controls are removed; the old APIs return 410. New capital, shares and payouts use native Investments.
- `useFindManyInvestment` with `include: { user: true }`, ordered by `createdAt desc`
- Fields: `direction` (IN = invested, OUT = withdrawn), `amount`, `paymentMode`, `status`, `note`, `createdAt`, `CompanyUser`
- `CompanyUser` connected via compound key `companyId_userId`

---

#### `pages/accounts/transfer.vue` — Account Transfers
Read-only original transfers. The old mutation APIs return 410; new transfers use `/accountant/account-transfers`.
- `useFindManyAccountTransfer` ordered by `createdAt desc`
- Fields: `fromType` (CASH/BANK/INVESTMENT), `toType`, `amount`, `note`, `fromAccountId?`, `toAccountId?`
- `fromAccountId / toAccountId = null` → refers to the primary account of that type
- `fromAccountId / toAccountId = {id}` → refers to a specific `BankAccount`
- Display label: if type != 'BANK' → show type name; if BANK + id exists → `BANK (bankName)`; if BANK + null → `BANK (Primary)`
- Historical bank labels remain; no legacy transfer form is exposed.

---

#### `pages/accounts/transaction.vue` + `components/Accounts/List.vue` — Money Transactions
The page reads original MoneyTransaction records and links to `/accountant/money`. Its legacy mutation APIs return 410. The unused filtered list component has also lost its old bulk-status write control.
- Optional `accountId` field: links to a specific BankAccount (if paymentMode is BANK)
- No explicit `companyUser` link on MoneyTransaction — only `companyId`

---
## Other finance views

### `pages/accounts/tax.vue`

Read-only tax account for a selected date range. It calls `/api/accounts/taxledger` and presents tax totals, bill-level ledger rows and a rate summary. Values are derived from bill entries rather than edited on this page; changing a bill is done in the sales editor.

### `pages/accounts/credit.vue`

Credit-account ledger for the selected date range. Calls `/api/accounts/creditledger`, showing opening, movement and closing balance from persisted CREDIT ledger entries. It is a financial account view, not the staff-specific credit register at `pages/users/credit-bills.vue`.

### Authorized old-account rebuild

`scripts/production-accounting/rebuild-source-accounts.mjs` is a separate,
task-scoped data-only rebuild for its three hard-coded company targets. Its default
preview uses a read-only transaction. Apply requires an exclusively created JSONL
backup, streamed with exact database JSON values and a SHA-256 digest before any
data changes. It locks source tables and company accounting writers, preserves
source/account-archive fingerprints, and uses existing ERP, supplier, purchase and
stock synchronizers; it installs no database objects.

The rebuild archives only matched published original/reversal pairs by setting
the existing journal `deleted_at`. Their stored lines and reversal links remain
available for history, while normal accounting readers exclude those journals.
Physical deletion is not used: the existing self-reversal foreign key has no
supporting `reversed_from_id` index in the inspected database, and adding an index
is outside this data-only operation. Selected pairs must share
date, currency and exchange rate and cancel by account and effective party identity.
Distributor identity may be recorded in `distributor_id` or the source-party
snapshot. Current journal links, other reversal references and locked dates block
archiving. Verified older investor/payment journals can be reclassified by their
existing source/event links without changing their amounts. Each company's rebuild
audit records the archived pairs, reclassified IDs and backup reference. A complete
backup from a rolled-back or interrupted run may be reused only after every
backed-up table's exact row hashes/counts match the locked live snapshot; the file's
checksum is recorded. When a completed failed-run report is supplied, its checksum
and additional source fingerprints must also match.

Before commit, current ERP/supplier lines must match expected source amounts,
repeat synchronization must produce no new ERP/supplier postings, pair removal
must preserve account balances, stock must need no further adjustment, original
sources/archives must remain unchanged, and published journals must balance. The
old cash import, ERP-history import and copy-old-account-history entrypoints reject
companies with a completed `source-accounting-rebuild` audit to prevent replaying
archived migration rows. This cleanup does not change live correction behavior:
later source edits follow the installed correction policy. Applying the separately
prepared source-edit migration changes future edits to replace current postings;
it does not remove old correction pairs.

`scripts/check-account-source-tally.mjs --report=<path>` checks the same three
companies in a repeatable-read, read-only transaction without invoking repair
functions. It compares current ERP/supplier/purchase lines, native and adopted
transfers, investments, old money movements and their bank/cash accounts, opening
balances and offsets, current inventory valuation and stock-adjustment evidence.
It also checks journal totals, tenant/account links, duplicate source identifiers,
reversal cancellation and active journals without source/audit links. Monetary
source tables absent from the current postings are counted separately in coverage;
this is not a claim that every possible business workflow has been exercised.
Recorded historical money-purpose classifications can supersede their migration
clearing account: the checker validates the source identity, amount, direction,
notes and current counterpart against the existing verified purpose evidence.
`verify-rebuild-sources.mjs --report=<path>` separately reevaluates ERP source
signatures under database-enforced read-only mode; a required write is reported
instead of applied. Both commands preserve prior reports when given a new path.

`production-accounting/copy-old-account-history.ts --reset` replaces all native and
imported transfers, standalone money postings and investor events for ORIGINALS
CLOTHING only. All deletions and recopy share one transaction; apply requires an
exclusive backup file before deletion. Profiles/terms and old sources remain.
Repeat checks, unchanged-source verification, date locks and balanced-journal
checks run before commit. Related retry/import audit metadata is included in the
backup and rebuilt. See `scripts/production-accounting/COPY-OLD-ACCOUNT-HISTORY.md`.
The previous three import CLI files were removed; the runner/npm commands now use
this entrypoint with `--only` for incremental adoption.

### Standalone old transaction adoption

`scripts/production-accounting/copy-old-account-history.ts --only=transactions` and its `lib` helper import
PAID standalone `money_transactions` or reuse source-matched verified cash-history
journals. All selected companies are one transaction; preview rolls back, repeat
execution is checked, changed/deleted imports fail. Salary/staff/distributor-owned
sources are skipped and pending rows are reported without money posting. Missing
purposes require explicit per-source mappings or the optional migration clearing
flag. It never guesses revenue/expense from party type. Exact details and production
commands: `scripts/production-accounting/TRANSACTIONS.md`.

An audit `transaction-history-import` links each old source ID/fingerprint to its
journal. Receive/Pay lists native entries, LEGACY_MONEY_RECEIVE/PAY entries and these
verified existing journal IDs. It derives direction from the cash/bank line. The
old Transactions route and sidebar show read-only original `money_transactions` at `/accounts/transaction`, with a link to `/accountant/money`; old PUT/DELETE
reject migrated standalone entries. Reversals use MONEY_REVERSAL and retain history.
Old source tables remain. This importer does not install generic live legacy-write
syncing: new standalone activity belongs in Receive/Pay money.


### Old transfer history adoption (2026-09-30)

`components/Accountant/AccountTransfersPage.vue` presents `/accountant/account-transfers`
as a Sales-style table with date, transfer number, source/destination accounts,
amount, reference, description and row actions. Search filters transfer numbers,
references, account names and descriptions locally; pagination offers 10/25/50/100
rows and resets when search or page size changes. Transfer numbers and Details
open a dialog with the full description and `SalesJournalEntries`. Native rows
retain Edit/Delete actions; imported rows expose Details only. The existing
create/edit form and company-scoped Accountant API remain in use.



`production-accounting/copy-old-account-history.ts --only=transfers` and `lib/import-transfers.mjs` create
`accountant_v2_account_transfers` and balanced ACCOUNT_TRANSFER journals from old
`account_transfers`. Verified LEGACY_CASH_BANK_HISTORY postings are preserved and
reversed through TRANSFER_HISTORY_MIGRATION_REVERSAL before replacement. Missing
named-bank legs use existing unambiguous bank mappings. Investment transfers preserve
the verified clearing counterpart unless explicitly mapped; no investor is inferred.

Import audits link source fingerprints, transfer IDs, new journals and reversals.
Runs are atomic across selected companies, preview rolls back, and repeat runs must
be no-ops. `--verify` reads and checks the imported links/lines without mutation. The
production runner includes `transfers` after `transactions`; cash import replay is
blocked after replacement. New-page imported rows hide Edit/Delete; the router and
old transfer PUT/DELETE also reject imported-history mutation. Native new transfers
retain their existing edit/delete workflow. The old `/accounts/transfer` page shows read-only original `account_transfers`, with named banks and a link to `/accountant/account-transfers` for current entries. Source
tables remain intact.



### Legacy bank hydration

The bank history page captures its auth context during setup and waits for both the current company and bank queries during SSR. Its primary-bank labels and row loading state therefore use the same snapshot as the hydrated client.
