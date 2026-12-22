# Money

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

### Receive / Pay money

`/accountant/money` uses `apps/finance/features/accountant/[view]/components/AccountantMoneyPage.vue` and the
`/api/accountant/money` router in `apps/finance/server/features/accountant/shared/money.ts`.
Select Receive/Pay, date, cash/bank account, amount, optional reference/note and a
required company-linked party. Choose **Client**, **Investor**, **Distributor**,
**User** or **Other contact**. Search by name or the identifier shown with the
record, then select the match under **Received from** or **Pay to**. The company-scoped
`GET /api/accountant/money/people` returns the first 50 matches per type. Changing
type clears the selected party, while refining a search keeps an existing selection.
There is no purpose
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
synchronizer on the request-local transaction. The prepared
`20261221140000_money_source_investor_party` migration saves investor attribution on
the Receive / Pay document when it posts or synchronizes. The list can also read
the cash/bank journal line's `sourceParties.investor` snapshot for older documents. The page offers
edit/delete for native unreversed entries and restores their saved party when editing. PATCH preserves the
journal ID, number and balancing account, validates the original/new accounting
and banking dates, active company accounts and person, then replaces current lines
and synchronizes the source. The **Remove** action withdraws the original journal and
source through soft deletion, including eligible imported and foreign-currency entries.
`POST /:id/withdraw` serves Remove, and the older `POST /:id/reverse` URL accepts the
same correction. Native base-currency DELETE also withdraws. Previously posted
reversal pairs remain as history. Request UUIDs and audited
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
