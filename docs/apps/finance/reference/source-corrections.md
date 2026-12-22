# Source Corrections

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

### Source correction policy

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

The prepared `20261221130000_expense_posting_party` migration adds the saved
expense party to the native ERP journal writer. Imports and rebuilds carry the
staff, client or distributor tag on every line. Distributor expenses also save
the distributor ID in the line's dedicated field. The migration changes posting
functions without rewriting existing journals.

This is local implementation, not evidence of installation in any database.
Until separately authorized deployment, installed functions retain their previous
behavior. The migration transforms installed function bodies and rejects unknown
layouts, preserving account-selection/history patches. Optional ecommerce and
purchase functions are patched when present. The ecommerce installer reapplies
the idempotent patch after installing its functions; the purchase-authority SQL
already implements the new policy. This covers stock and cost-of-goods posting
lines carried by the edited sales, expense and purchase sources.

Native transfers keep the current journal on edit and withdraw it on removal.
Receive/Pay removals, customer receipt removals, retainer application removals,
investor movement corrections and loan repayment corrections also withdraw the
original posting under its accounting-period locks. Each source keeps its audit
or cancellation link. Actual payment refunds and other new source transactions
keep their own journals. Existing reversal journals remain readable. The manual
journal action creates a separate opposite journal when a user chooses to reverse
a posted manual entry.

Loan instalment processing carries forward the classified portion of principal.
It posts a net maturity movement with the instalment's interest and records an
event even when no new journal is needed. Early settlement clears the principal
from the accounts already carrying it. The runtime changes require the prepared
`20261213120000_source_correction_event_links` migration, which permits an event
with no journal for a retainer removal or a loan instalment with no ledger effect.
The new migration and the source posting function migration require separate
database application before the full workflow is live.

`npm run test:source-posting-edits` checks the migration's actual text transforms
using the existing `pg` client against an explicitly supplied
`SOURCE_POSTING_TEST_DATABASE_URL`; without that variable, the check is skipped.
It runs anonymous blocks and string operations in a read-only transaction that
is rolled back, executes no DDL and creates no application tables/functions/schemas.
It covers the five
function families, older ERP definitions, identity/pointer reuse, tenant guards,
retained locks/custom logic, repeat application and unknown-layout rejection.
It does not establish live source-write/balance integration; that verification
remains pending authorized database deployment.

Accountant preferences GET reads saved preferences or returns schema defaults without persisting them. Investor profit settings GET reads configured/default existing accounts and returns a null account ID when none exists; it does not provision accounts. Explicit investment actions retain their existing provisioning behavior. Null investor account maps are ignored when excluding dedicated accounts.

The **Finance** sidebar tab presents Accounts, Journals, Planning and controls,
Fixed assets and Setup as top-level groups alongside Investments and Loans.
`apps/finance/utils/accountant-navigation.ts` supplies their IDs, icons and page
links; `utils/sidebar-menu.ts` builds the role-gated groups and the default layout
uses standard sidebar accordions. The current page's Finance group opens
automatically. In collapsed mode each group has its own icon and scrollable
popover, with active state following child and nested routes. Accounting groups
remain available to admin, manager and accountant roles across plans. Existing
saved hidden-page URL keys still apply. Legacy Accounts is hidden from navigation;
its history routes remain.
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
connect through Staff Accounting for new activity; bank statement posting remains independent. See [ARCH-pages-erp.md](<../../erp/sales/WORKFLOWS.md>) for rollout rules.
Distributors are connected through Settings → Account → Purchase. Company account
configuration and transaction-form defaults are centralized on `/settings/account`;
see [SETTINGS.md](<../../../shared/settings/SETTINGS.md>) for the groups and default precedence.
`apps/finance/server/features/accountant/shared/company-account-defaults.ts` provisions 41 standard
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

`apps/finance/pages/accountant.vue` owns the company selector above the page content. Accounting
navigation lives in the main layout, with no second sidebar or legacy-account link
inside the accounting page. `apps/finance/pages/accountant/[view].vue` chooses the chart,
journal list, transfers, directory, or management component under
`apps/finance/features/accountant/[view]/components/`. Separate add/edit journal routes use
`apps/finance/features/accountant/manual-journals/shared/components/AccountantManualJournalEditorPage.vue`.
`apps/finance/composables/useAccountantApi.ts` sends requests to `/api/accountant` with the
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
