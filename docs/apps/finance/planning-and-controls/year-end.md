# Year End

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

### Financial year closing

`/accountant/year-end-closing` is a dedicated Finance view selected by
`apps/finance/pages/accountant/[view].vue`. Its component is
`apps/finance/features/accountant/[view]/components/AccountantYearEndPage.vue`;
`apps/finance/server/features/accountant/shared/financial-years.ts` owns the
`/api/accountant/financial-years` router. The shell supplies authorized company
selection. Settings > Numbering links here with `entryCompany`.

The workflow is Prepare -> Save checklist progress -> Review and approve -> Close
and lock. Preparation uses `AccountantPreference.fyStartMonth` (April by default),
creates no financial entries and may happen before year end. The first prepared
record freezes fiscal-start changes through the preferences API. Overlapping
windows and insertion of an earlier year behind a closed year are rejected.

Checks read the same posted journals as the existing `accountingReport` helper.
The final day includes 23:59:59.999. Draft journals on/before year end, invalid or
unbalanced published journals, statement differences, an unfinished year, and
earlier prepared years awaiting close block review/finalization. Completeness of
source entries, bank reconciliation, party balances, stock and adjustments are
explicit accountant checklist confirmations, not automatic verification against
external statements or statutory filings. Outstanding unpaid invoices may remain.

Review hashes include journal identities, line amounts/accounts/timestamps,
statements and approval policy. Changes to prior-year books invalidate approvals;
new-year entries do not. Review needs at least one distinct approver, or two with
MULTI_LEVEL. SIMPLE/MULTI_LEVEL respect the self-approval preference relative to
the preparer. Authorized admins/managers/accountants can prepare, save checks and
review; only admin/manager can close. Changing saved review notes clears earlier
approvals. Optimistic revision checks reject stale updates; successful close and
prepare retries do not duplicate records or locks.

Close saves statements, trial totals, actor/date, checklist and approvals, then
creates an ALL transaction lock through the complete final day in the same
existing company-serialized Accountant transaction. Records are append-only
`AccountantAudit` events (`resource=financial-year`, `resourceId=YYYY-MM`, JSON
revision/state/snapshot). This uses existing models and needs no schema migration.
Generic transaction-lock superseding/unlock actions cannot release these locks.
An admin may reopen the latest closed year with a reason, releasing only its own
closing lock and clearing checklist/approvals. Later closed years must reopen
first; independent transaction locks remain. Historical closing snapshots remain
in the audit events. The screen exports the review and audit as JSON.

Balances and accumulated results continue dynamically from existing date-based
reports; no duplicate opening or closing journals are generated. Existing bills,
counters, stock, unpaid documents, `Company.closingDate`, and CRM records are not
changed by closing. Locks guard the native books and connected source postings;
the checklist does not certify completeness of disconnected/historical sources.

`npm run test:financial-year` runs focused Vue/TypeScript checks, in-memory tests
against the real routers and a browser interaction fixture. It never connects to
or changes a database. The browser uses a fixture API and lightweight UI adapters;
it does not establish deployed-build or live database behavior.
