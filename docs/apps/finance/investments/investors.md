# Investors

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

### Investors and ownership

The **Finance** sidebar tab has an **Investments** group backed by `apps/finance/utils/investments.ts`.
`apps/finance/pages/investments.vue` provides the authorized company selector and remounts its
child on company/route changes; it does not nest the Accountant sidebar. Separate
routes/components cover `/investments/overview`, `/investors`,
`/capital`, `/allocate`, `/payouts` and `/settings` (all under `/investments`).
Loans is a separate entry in the Finance tab at `/loans`, beside Investments.
Its own `apps/finance/pages/loans.vue` shell preserves the company selector and authorized roles;
old `/investments/loans` index, detail and history URLs redirect with query values
intact. Investor statement/overview links use the new loan routes.
Capital offers Receive/Return capital and shows contributed, returned and net
contributed capital (contributions minus returns, excluding profit), with separate
history and CSV export. The overview and investor statement retain separate
capital/profit/principal totals. Reversals remain in their original category.
Capital ledger filters affect its table/export; its cards remain company-wide.

`LoansPage.vue`, `LoanAccountPage.vue`, `LoanForm.vue` and `LoanPaymentModal.vue` implement borrowing
agreements through `/api/accountant/loans` (`apps/finance/server/features/accountant/shared/loans.ts`).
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

`apps/finance/features/loans/shared/utils/loan-schedule.ts` computes equal-payment reducing-balance, equal-principal,
and interest-only/bullet schedules, with 0% support where instalments remain
positive. Monthly/quarterly/yearly nominal rates are annual rate times period/12;
the first due date must be one regular period after receipt. Month-end anchors
are clamped without drifting. Principal rounding residue goes to the last row.
Irregular dates, daily-rate contracts and lender rounding use a manual schedule or
CSV (`date,principal,interest`, ISO dates, plain decimal amounts). The server
independently validates increasing dates, exact principal total, positive totals,
nonnegative two-decimal amounts and configured limits. Manual scheduled interest
is authoritative; no rate-based reconciliation is inferred.

The first classification moves the next twelve months' principal from long-term
to current liability. Each due instalment posts the net movement needed for the
new twelve-month window together with its interest expense. An instalment that
has no ledger effect still records its scheduled event. Saving catches up through the UTC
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
and generic investor corrections reject these events. Removing a loan payment
requires manager/admin, a reason and unlocked original/correction dates. It
withdraws the payment's journal and reopens its allocations. Remove later live
payments first. Paid loans close when their
principal and scheduled interest are fully cleared.

Manager/admin early settlement first posts due entries, then clears principal
from the short- and long-term accounts already carrying it. The bank credit covers
the settlement, including separately entered lender interest and fees.
Future unearned schedule interest is waived while the settlement is active.
Use **Remove payment** in loan history to correct a regular repayment or an early
settlement. A removed settlement reopens the loan and restores principal and
scheduled interest. The reversal retains a link to the original payment record.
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
`GET /investors/options` remains read-only. Investor, capital movement and loan
forms load saved account defaults. Staff who can manage the relevant settings can
initialize defaults through `POST /account-settings/investment-defaults`. This
company-locked mutation fills missing investment/loan defaults and creates only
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
