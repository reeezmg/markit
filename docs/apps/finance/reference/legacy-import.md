# Legacy Import

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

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
