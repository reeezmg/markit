# Posting Controls

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

### Posting and controls

- The new `Accountant*` models map to `accountant_v2_*` tables. Generated
  ZenStack CRUD is denied; the authenticated Accountant API owns their writes.
- Access requires `admin`, `manager`, or `accountant`. Cross-company selection
  passes `useCompanyRequestSession`; all database delegates receive company
  predicates from `apps/finance/server/features/accountant/shared/context.ts`.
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
  `apps/finance/server/features/accountant/shared/account-ledger.ts` computes balances and filters in SQL for
  one company/account and returns only the requested page. Window balances are computed
  before display filters; currency conversion rounds each line to cents. The lightweight
  directory omits balances; the existing full-list endpoint still supports period totals.
  The selected account's **Download** menu exports PDF or Excel (`.xlsx`) using
  `apps/finance/features/accountant/[view]/utils/account-ledger-export.client.ts`. It requests the same ledger endpoint with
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
