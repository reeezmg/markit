# Legacy Accounts

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

## Current archive boundary

[rejectLegacyAccountingWrite](<../../../../server/utils/legacy-accounting.ts>) authenticates company scope and returns HTTP 410. The [primary-bank](<../../../../apps/finance/server/api/accounts/primary-bank.put.ts>) and [opening-balances](<../../../../apps/finance/server/api/accounts/opening-balances.put.ts>) PUT handlers use that guard. Older form/write descriptions below are historical implementation context, not working mutation contracts. Use the native Accountant resource for new financial entries.

## Existing accounts area

**Files:**
- `apps/finance/pages/accounts/cash.vue` — Cash ledger (date-filtered, PDF export)
- `apps/finance/pages/accounts/bank/index.vue` — Bank accounts list (primary + secondary)
- `apps/finance/pages/accounts/bank/[id].vue` — Bank ledger for a specific bank account
- `apps/finance/pages/accounts/tax.vue` — Tax account, bill-wise tax collected from bill entries
- `apps/finance/pages/accounts/investment.vue` — Capital investments / withdrawals
- `apps/finance/pages/accounts/transfer.vue` — Account transfers (cash ↔ bank ↔ investment)
- `apps/finance/pages/accounts/transaction.vue` — Money transactions (give/receive)
- `apps/finance/features/accounts/shared/components/AccountsList.vue` — MoneyTransaction list with filters
- `apps/finance/features/accounts/bank/shared/components/BankForm.vue` — BankAccount add/edit form
- `apps/finance/features/accounts/investment/shared/components/InvestmentForm.vue` — Investment add/edit form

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

**Credit account:** `apps/finance/pages/accounts/credit.vue` reads frozen persisted CREDIT rows.
New bill credit, settlement, staff credit and payroll changes post through native
ERP/Staff Accounting and no longer append or rebuild old credit rows.

**Computed tax account:** `apps/finance/pages/accounts/tax.vue` fetches `GET /api/accounts/taxledger`, which groups bill entries by bill and computes taxable value/tax using the same tax-inclusive formula as GSTR-1 (`entries.value`, `entries.tax`, `bills.created_at`, and `session.isTaxIncluded`). This page is derived from `entries`/`bills`; it does not write rows to `account_ledger_entries`.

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

#### `apps/finance/pages/accounts/cash.vue` — Cash Ledger
- Fetches via `GET /api/accounts/cashledger?from=&to=` using Nuxt `useFetch`
- Shows: Opening Balance, Total Cash In (sum of period credits, excluding the synthetic OPENING row), Total Expenses (sum of EXPENSE debits only; other cash debits still appear in the ledger)
- Ledger table: Date, Source, Description, Debit, Credit, Balance
- Footer: Closing Balance
- PDF download: `GET /api/accounts/cash-ledger.pdf`
- Date picker with preset ranges (7d, 14d, 30d, 3m, 6m, 1y)
- **Soft-deleted row highlighting:** `styledLedger` computed adds `class: 'bg-red-50 text-red-600'` when `row.precedence === true`; `:rows` is bound to `styledLedger`. Current persisted-ledger rows from `accountLedgerRowsForApi` do not return `precedence`, so this class is inactive unless an API adds that field.

---

#### `apps/finance/pages/accounts/bank/index.vue` — Bank Accounts List
- Lists primary bank (synthetic row from `useFindUniqueCompany`) + secondary banks (`useFindManyBankAccount`) merged
- Primary row has an `isPrimary: true` badge.
- Details is the only row action. Add/Edit/Delete controls and form modals are removed; the old mutation endpoints return 410.
- The page links to native Accountant chart/account management.
- Click "Details" → primary opens `/accounts/bank/primary`, secondary opens `/accounts/bank/{id}`

---

#### `apps/finance/pages/accounts/bank/[id].vue` — Bank Ledger
- Route param `id = 'primary'` → fetches `GET /api/accounts/primaryledger`
- Route param `id = '{bankId}'` → fetches `GET /api/accounts/secondaryledger?bankId={id}`
- Same UI as cash ledger (date range, table, running balance, closing balance)
- PDF download: `GET /api/accounts/bank-ledger.pdf`
- **Soft-deleted row highlighting:** same `styledLedger` pattern as `cash.vue` — `class: 'bg-red-50 text-red-600'` when `row.precedence === true`. Applied on `primaryledger` API; `secondaryledger` is not affected (secondary bank rows don't come from `bills`).

---

#### `apps/finance/pages/accounts/investment.vue` — Investments
Read-only history through `useFindManyInvestment`. Mutation controls are removed; the old APIs return 410. New capital, shares and payouts use native Investments.
- `useFindManyInvestment` with `include: { user: true }`, ordered by `createdAt desc`
- Fields: `direction` (IN = invested, OUT = withdrawn), `amount`, `paymentMode`, `status`, `note`, `createdAt`, `CompanyUser`
- `CompanyUser` connected via compound key `companyId_userId`

---

#### `apps/finance/pages/accounts/transfer.vue` — Account Transfers
Read-only original transfers. The old mutation APIs return 410; new transfers use `/accountant/account-transfers`.
- `useFindManyAccountTransfer` ordered by `createdAt desc`
- Fields: `fromType` (CASH/BANK/INVESTMENT), `toType`, `amount`, `note`, `fromAccountId?`, `toAccountId?`
- `fromAccountId / toAccountId = null` → refers to the primary account of that type
- `fromAccountId / toAccountId = {id}` → refers to a specific `BankAccount`
- Display label: if type != 'BANK' → show type name; if BANK + id exists → `BANK (bankName)`; if BANK + null → `BANK (Primary)`
- Historical bank labels remain; no legacy transfer form is exposed.

---

#### `apps/finance/pages/accounts/transaction.vue` + `apps/finance/features/accounts/shared/components/AccountsList.vue` — Money Transactions
The page reads original MoneyTransaction records and links to `/accountant/money`. Its legacy mutation APIs return 410. The unused filtered list component has also lost its old bulk-status write control.
- Optional `accountId` field: links to a specific BankAccount (if paymentMode is BANK)
- No explicit `companyUser` link on MoneyTransaction — only `companyId`

---

## Other finance views

### `apps/finance/pages/accounts/tax.vue`

Read-only tax account for a selected date range. It calls `/api/accounts/taxledger` and presents tax totals, bill-level ledger rows and a rate summary. Values are derived from bill entries rather than edited on this page; changing a bill is done in the sales editor.

### `apps/finance/pages/accounts/credit.vue`

Credit-account ledger for the selected date range. Calls `/api/accounts/creditledger`, showing opening, movement and closing balance from persisted CREDIT ledger entries. It is a financial account view, not the staff-specific credit register at `apps/payroll/pages/users/credit-bills.vue`.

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

`apps/finance/features/accountant/[view]/components/AccountantAccountTransfersPage.vue` presents `/accountant/account-transfers`
as a Sales-style table with date, transfer number, source/destination accounts,
amount, reference, description and row actions. Search filters transfer numbers,
references, account names and descriptions locally; pagination offers 10/25/50/100
rows and resets when search or page size changes. Transfer numbers and Details
open a dialog with the full description and `SalesJournalEntries`. Native rows
retain Edit/Delete actions; imported rows expose Details only. The existing
create/edit form and company-scoped Accountant API remain in use.
Both account selectors show all eligible accounts. Choosing the account already
selected on the opposite side swaps the two values. When the current field is
empty, this moves the account and clears the opposite field. Saving requires two
different accounts.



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
