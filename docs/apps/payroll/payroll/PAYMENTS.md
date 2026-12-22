### Salary (`/users/salary`)

Native bank selection (2026-10-06): salary and payroll forms use
`useSalaryPaymentAccounts` and manager-scoped `GET /api/salary/payment-options`.
Options are active company-native BANK accounts. The composable waits for its initial server read and serializes bank options and errors per company through Nuxt state. Client setup retains that snapshot; mounted refresh and company changes preserve the existing stale-response guard. `bankAccountId` in payout/edit,
cycle clearing and final settlement requests means a native account ID; omitted
choices use Staff Accounting defaults or the existing source snapshot.
`selectStaffPaymentAccount` snapshots that choice in the source transaction before
deferred posting and rejects foreign, inactive or wrong-type accounts. New salary
and linked money rows leave legacy bank scalars null. Editing historical payments
resolves their saved `bank:<id>` native mapping before clearing the old scalar.
Linked MoneyTransaction source documents remain for native staff projections;
they do not write the old financial ledger.

**Files:**
- `apps/payroll/pages/users/salary.vue` — salary pay/adjustments/payroll cycle page; salary settings live in Users row actions
- `apps/payroll/pages/users/salary/cycle/[id].vue` — payroll cycle detail and per-line payout page with previous due/carry-forward, salary paid, credit cut, and outstanding columns
- `apps/payroll/pages/users/credit-bills.vue` — two-tab staff credit page: filtered user credit ledger + credit bill source list
- `apps/payroll/pages/users/ledger.vue` — per-user source ledger with running balance and double-entry journal links
- `apps/payroll/server/api/salary/payroll/run.post.ts` — creates or recalculates payroll cycle lines
- `apps/payroll/server/api/salary/payroll/cycle/[id].delete.ts` — deletes a payroll cycle and removes/recalculates linked payroll ledger rows
- `apps/payroll/server/api/salary/pay-with-credit.post.ts` — records salary payout and optional payroll credit cut in one transaction
- `apps/payroll/server/api/salary/payment/[id].put.ts` / `[id].delete.ts` — edits/deletes a salary payment, linked money transaction, and linked ledger row
- `apps/payroll/server/api/users/ledger.get.ts` — raw SQL complete user ledger API
- `apps/payroll/server/api/users/credit-ledger.get.ts` / `credit-ledger.post.ts` — raw SQL credit-only filtered ledger API
- `apps/payroll/server/api/users/credit-ledger/[id].put.ts` / `[id].delete.ts` — edits/deletes manual credit/payment ledger rows only
- `apps/payroll/server/api/users/credit-bills.get.ts` — raw SQL grouped staff-credit bill list
- `apps/payroll/server/features/users/shared/payroll.ts` — pure payroll calculation helpers
- `apps/payroll/server/features/users/shared/user-ledger.ts` — raw SQL helper for user ledger writes and `balanceAfter` recalculation

**Config sources:** `SalaryConfig` (`salary_configs`) keyed by `companyId + userId` stores the per-user salary base and commission config (`period`, `amount`, `commissionPercentage`, `effectiveFrom`, `rateHistory`). Immutable rate versions drive historical payroll; scalar fields represent the latest configured rate. `SalaryPeriod` supports `MONTHLY`, `WEEKLY`, `DAILY`, and `HOURLY`. `Shift` (`shifts`) stores reusable workday selection plus payroll policy (overtime mode/rate/thresholds, leave cuts, late-entry fine, early-exit fine) so one shift policy is reused by every assigned user.
- Salary settings open from `/users` > each staff row Actions > Salary settings (admin/manager/accountant UI). The selected company and staff are fixed; existing settings are reloaded before editing. Settings can be prepared before assigning a shift, but payroll still requires an overlapping assignment. The Salary page no longer has a Settings tab.
- Salary settings fields include salary period, amount, and commission percentage, plus an effective date and saved rate history, with server-side non-negative amount / 0-100 commission validation; overtime/leave/fine controls are edited from `/users/shift`.
- Payroll runs include only users with an overlapping `ShiftAssignment` and a `SalaryConfig`.

**Payroll calculation:**
- `computeUserLine()` calculates `netPay = periodSalary - leaveDeduction - lateEntryFine - earlyExitFine + overtimeAmount + commissionAmount + adjustmentTotal`.
- Base salary is period-based: monthly splits the selected period by calendar month and sums `monthlySalary * daysInThatMonthSlice / daysInThatCalendarMonth`, weekly prorates by `selectedDays / 7`, daily multiplies by expected shift-covered days, and hourly multiplies by expected shift hours.
- Leave cuts, overtime amount, late-entry fine, and early-exit fine are read from the resolved shift for each expected day (`attendance.shift` if present, otherwise the active `ShiftAssignment.shift`).
- Half-day leave cut uses half of the resolved shift hours times the shift `leaveCutPerHour` when that per-hour cut is configured; otherwise it falls back to the shift `leaveCutHalfDay`.
- Late-entry fine is charged when first check-in is later than shift start by more than the shift's `lateEntryGraceMinutes`.
- Early-exit fine is charged when last checkout is earlier than shift end by more than the shift's `earlyExitGraceMinutes`.
- Existing per-hour leave cut still applies to short worked hours, so a late/early day can have both a per-hour cut and the configured shift fine.
- Commission is calculated during payroll runs from the user's `entries` whose parent bill `createdAt` falls within the cycle period. It uses the same shared net-sales logic as `GET /api/user/report`: bill-level discount is prorated across non-return entries and returns count as negative sales. Each sale uses the commission percentage effective on its bill date; the results are summed.
- Salary dues from `GET /api/salary/dues` read the latest `user_ledger_entries.balance_after`. Positive balance means the company owes the user; negative balance means the user owes the company.
- `/users/salary` create/edit cycle modal takes only pay period start/end and payment date; stored cycle `month`/`year` are derived from `periodStart`.

### Salary safeguards

- Salary mutation APIs enforce admin/manager/accountant and authorized company ownership. Generated writes to SalaryConfig, SalaryPayment, PayrollCycle, PayrollCycleLine and PayrollAdjustment are denied. Settings use `/api/salary/config`; adjustments use `/api/salary/adjustment`, with only pending adjustments cancellable/deletable.
- Public payment inputs reject `ledgerAmount`, `cycleId` and `cycleLineId`; payment and edit routes validate positive money, real dates and supported payment modes. Internal settlement inputs remain separate and verify cycle/user ownership.
- Payroll calculation, cycle/line persistence and ledger posting share one serializable Prisma transaction via `apps/payroll/server/features/users/shared/payroll-transaction.ts`. Clear-cycle payouts also commit together. Company row locks serialize salary writes. Reruns retain line IDs and already processed adjustments belonging to the cycle; removing a settled staff line requires reversing its settlements first. Negative net pay posts a debit accrual.
- `apps/payroll/server/features/users/shared/salary-history.ts` resolves daily base salary and sale-date commission rates. Rate changes must start today or later, after the previous version and after the latest saved payroll period for that staff member. Attendance/leave allowances are evaluated once over the full period. Legacy configs use their current rate as a baseline; rates overwritten before history existed cannot be recovered.
- Editing a salary payout preserves only that payout's embedded credit deduction, rather than adding the entire cycle's cumulative credit cut. Deleting its cash payment moves any attached credit deduction into the separate payroll salary-settlement row so the non-cash credit reduction and staff balance remain consistent. Moving an embedded-credit payout to another staff member is rejected until reversed.
- Cycle deletion requires confirmation. It removes cycle accruals and internal credit settlements, preserves actual cash payments, clears their cycle links, restores their ledger debit to the actual cash amount and recalculates balances.
- Rollout: additive `prisma/migrations/20260930120000_salary_rate_history/migration.sql`, followed by regenerated Prisma/ZenStack artifacts. Tests: `tests/salary-safety.test.ts` covers input/role checks, effective rates and mocked transaction rollback/rerun stability.

### Staff accounting connection

`apps/finance/server/features/accountant/shared/users.ts` owns `/api/accountant/users` settings and activation.
Settings → Account → Salary & staff credit replaces the Accounting buttons on
Salary, Credit and User Ledger. Choices include Salary Expense (5200), Salary
Payable (2260), staff receivable (initially the ERP receivable), Cash, Primary Bank,
opening/balance offset (2220), and mappings for named payment banks. Existing mappings
are retained; new staff sources freeze their account choices. Settings and source
writes use company-owned accounts; activation locks the company before the Accountant
advisory lock through `runAccountant`'s optional `lockCompany` argument.

Migrations `20260930130000_user_accounting` and
`20260930131000_user_credit_cut_baseline` install deferred triggers on
`user_ledger_entries`, `salary_payments` and `money_transactions`. Installed original
functions reverse/repost edits and reverse deletes. The locally prepared
`20261022180000_source_posting_edits` migration instead updates the current journal,
withdraws its posting on deletion, and retains its pointer for restoration, without
automatic reversals. See [ARCH-pages-accounts.md](<../../finance/reference/WORKFLOWS.md>) for implementation/deployment and
offline-test boundaries. Period locks reject the whole
source transaction. All lines snapshot the staff member in `source_parties.user`.
Generated UserLedgerEntry writes are denied; dedicated source APIs remain owners.

Posting rules:
- Payroll accrual: debit Salary Expense / credit Salary Payable; negative net pay
  reverses the sides. Existing advances use the salary payout model and reduce the
  same payable, potentially leaving a debit balance.
- Salary payout: debit Salary Payable / credit the selected Cash or Bank. It uses
  `salary_payments.amount`, never an inflated operational ledger amount containing a
  credit deduction.
- Manual staff credit: debit receivable / credit Cash or Bank; repayments reverse it.
- Payroll credit deduction: debit Salary Payable / credit receivable, without cash.
  The separate operational salary-settlement row does not post a second journal.
- Staff-credit bills reuse their existing ERP bill journals; no duplicate sales entry.
- Staff OPENING/ADJUSTMENT ledger rows use the selected balance offset and payable.

Activation is **new activity only**. Existing logical sources are excluded even if a
payroll rerun recreates their ledger IDs. Existing cumulative payroll-credit cuts
retain a baseline; only later additions post, and reversal cancels only that new
portion. This does not import historic salary expense/payable or change old balances.
Production tooling includes `connect-user-accounting.ts` and a `staff-setup` runner
stage. `verify-user-accounting.mjs` checks unchanged sync and expected journal lines.

`GET /api/users/ledger` retains operational staff totals/running balances and adds
accounting status, account names, debit/credit amounts and current journal links.
Bill rows link to ERP; internal payroll settlement rows link to their deduction
journal. Earlier unposted rows show Before connection. The operational balance can
include earlier activity that was never imported into the new books. Journal links
carry `entryCompany` so branch ownership is retained.

Coverage: `tests/user-accounting.integration.test.ts` exercises PostgreSQL posting,
exclusions, old-cycle additional deductions, named banks, scope/locks/reversals and the
ledger read API. `tests/user-accounting-api.integration.test.ts` exercises actual
salary and manual credit write APIs against installed triggers in a rolled-back
transaction. Browser interaction is not included in these tests.

### User Credit (`/users/credit-bills`)

- The Credit/Bills tabs use numeric Nuxt UI selection. Read failures clear stale rows, show a retry message and suppress totals. Display totals follow search/company filters; bill credit is original purchase credit, not outstanding debt, and negative credit due means repayments exceed credit.
- Manual writes require admin/manager/accountant. `apps/payroll/server/features/users/shared/user-credit-input.ts` accepts only CREDIT/PAYMENT, finite positive amounts up to 999999999 with at most two decimals, CASH/BANK, a real YYYY-MM-DD transaction date in 2000-2100, and an optional note up to 1000 characters. The server derives direction, MANUAL source and null source ID; caller overrides are rejected. Dates are stored at UTC midnight; an edit retaining the same UTC date preserves the existing timestamp and ledger order.
- Editing locks the company, staff member and movement type. Record staff repayments as a separate movement and use **Remove repayment** to restore the staff credit balance. Only company-owned manual movements support those corrections. Bill and payroll movements use their source actions.
- Forms explain actual money given/received and the cash/primary-bank effects; these are not non-cash balance adjustments. Delete requires confirmation identifying staff, amount, date and cash/bank effect. Transactions update/delete the staff ledger and linked money source atomically with native Staff Accounting postings. Legacy account-ledger writes are disconnected; staff operational balances remain active.

- The first tab is a filtered view of `user_ledger_entries` showing only credit-related rows. `USER_CREDIT_BILL` adds staff credit due; `CREDIT_BILL_PAYMENT` reduces staff credit due. Manual credit/payment rows are created from the page via `POST /api/users/credit-ledger`.
- Manual user credit rows mirror cash movement into `money_transactions` using the ledger row id as the transaction id: `USER_CREDIT_BILL` creates an `EMPLOYEE/GIVEN/PAID` transaction, while `CREDIT_BILL_PAYMENT` creates an `EMPLOYEE/RECEIVED/PAID` transaction. Editing/deleting a manual credit row updates/deletes that paired money transaction, so Cash/Primary Bank ledgers and report balances stay in sync.
- Bill-credit rows are created/updated by `apps/erp/server/api/bill/create.post.ts` and `apps/erp/server/api/bill/update.post.ts` when `bills.credit_user_id` is set. Split bills use only the `Credit` split amount; non-split staff credit uses `grand_total`. These same rows also appear in the complete User Ledger page.
- The second tab lists bills where `bills.credit_user_id = company_users.user_id` as the source/detail view. It shows invoice, date, entries count, credit amount, bill payment status, and edit action.
- Payroll cycle detail (`/users/salary/cycle/[id]`) shows previous due/carry-forward, net pay, salary already paid, credit cut, and outstanding. Previous due is the ledger balance strictly before the cycle `periodStart`; salary, leave/fine/overtime/commission/adjustment, salary paid, and payroll credit cuts are current-cycle values. Outstanding is `previous due + net pay - salary paid - credit cut`, so partial unpaid or overpaid balances carry into the next cycle and are shown as a separate column. The pay modal defaults to cutting 100% of available user credit, capped by the positive line outstanding, and can be changed by percentage or amount.
- Payroll credit cuts create/update a `CREDIT_BILL_PAYMENT` ledger row with `sourceType = PAYROLL` and `sourceId = cycleLineId`; this reduces future user credit due.
- Manual credit/payment rows can be edited or deleted from the credit page; source-generated rows are edited/deleted through their owning source (bill edit/delete/restore, salary payment edit/delete, or payroll-cycle rerun/delete) so no orphaned credit rows remain.
- Payroll cycle lines persist `lateEntryFine` and `earlyExitFine` separately so the cycle detail table can show them.

### User Ledger (`/users/ledger`)

- Shows the complete `user_ledger_entries` source ledger grouped by staff user with Credit, Debit, and running Balance columns.
- Ledger entry types are `OPENING`, `PAYROLL_ACCRUAL`, `SALARY_PAYMENT`, `USER_CREDIT_BILL`, `CREDIT_BILL_PAYMENT`, and `ADJUSTMENT`; directions are `DEBIT` or `CREDIT`.
- Balance semantics: `CREDIT` increases the amount owed to the user; `DEBIT` reduces it. `balanceAfter` is recalculated per user after each source-linked write.
- Payroll runs create/recalculate `PAYROLL_ACCRUAL` credit rows for positive net pay and debit rows for negative net pay. Salary payments create `SALARY_PAYMENT` debit rows. User credit bills create `USER_CREDIT_BILL` debit rows, and credit reductions/payroll cuts create `CREDIT_BILL_PAYMENT` credit rows.
- Edit/delete behavior: payroll reruns retain existing staff line IDs and atomically replace accruals with cycle/line changes. Settled staff lines cannot be removed until settlements are reversed. Deleting a cycle removes its accrual and internal payroll settlements, while preserving actual payments with cleared cycle links and corrected cash-only ledger debits; affected balances are recalculated. Editing/deleting a salary payment updates/removes its `SALARY_PAYMENT` ledger row and linked `money_transactions` row. Bill edits update or remove `USER_CREDIT_BILL` rows; soft-deleting a staff-credit bill removes that row, and restoring the bill recreates it.

---
### `apps/payroll/pages/users/salary.vue`

Salary operations hub. Lists staff with shift assignments, dues, payroll cycles, adjustments and payment history. Salary configuration is edited from the Users action menu. Staff can run payroll, edit salary settings/adjustments, and pay or amend salary through `/api/salary/*`; only eligible shift-assigned staff appear in salary settings.

### `apps/payroll/pages/users/salary/cycle/[id].vue`

One payroll cycle's line-by-line settlement. Shows previous due, accrued pay, paid amount, credit cut and outstanding for each user. Supports partial payment with an optional staff-credit cut through `/api/salary/pay-with-credit`, plus a cycle-wide clear action through `/api/salary/clear-cycle`. Confirming a payout changes financial ledgers; opening the cycle does not.

### `apps/payroll/pages/users/credit-bills.vue`

Staff-credit workspace with a credit-ledger tab and source-bills tab. Loads `/api/users/credit-ledger` and `/api/users/credit-bills`; lets staff add/edit/delete manual credit or repayment rows. Generated bill-credit rows are managed at the bill, not manually here.

### `apps/payroll/pages/users/ledger.vue`

Read-only complete per-staff financial ledger from `/api/users/ledger`. Shows credit, debit and running balance, including payroll accruals, salary payments and staff-credit movements. This is broader than the filtered staff-credit page.


