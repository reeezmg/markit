# Adoption

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

### Production adoption runner

`scripts/production-accounting/` owns schema installers, ERP setup, distributor,
cash/bank and ERP history imports, stock control and their shared helpers. Previous
script paths remain compatibility entry points. `run.mjs --config=<file>` performs
read-only preflight; `--apply` runs schema -> setup -> distributor -> cash/bank -> ERP
history -> transactions -> transfers -> staff setup -> stock -> verification. `plan.mjs` lists the canonical migrations under
`prisma/migrations`; source business logic lives in `apps/finance/server/features/accountant/shared/`.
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
in [ARCH-pages-users.md](<../../payroll/README.md>) under Staff accounting connection. Activation excludes old
staff sources; it does not import salary history.
