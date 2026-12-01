Applied with explicit user approval on 2026-12-01. Six current documents across two
companies were backfilled; the installer verified existing journals/lines unchanged
and saved their backup under ignored `.data/money-source/backups`. Read-only checks
verified installed document fields and matching journal-based report totals/account
breakdowns for all-time, November and empty ranges, including City Center.

`schema.zmodel` owns the `AccountantMoneySource` fields and synchronization contract.
The migration adds one journal-linked source table, two indexes and deferred
journal/line/import-audit synchronization. It backfills qualifying current journals
without modifying their amounts, lines or accounting history. No archive tables
are read. Original receipts/payments and dated reversals remain separate documents.
Deleted/unposted sources are excluded by the report; native edits preserve journal
identity and replace the current posting rather than adding correction reversals.

Run from Storetools:

```
node scripts/validate-money-source.mjs
node scripts/apply-money-source.mjs
node --import tsx tests/money-source-backfill.readonly.test.ts
node --import tsx tests/money-linked-person.test.ts
node --import tsx --test tests/money-page-source.test.ts
node --import tsx tests/report-daily-sources.readonly.test.ts
```

The default installer command is READ ONLY and previews only this migration.
The initial preview found six posted documents across two companies, all with one
cash/bank and one balancing line; source-only report projections matched existing
posted Receive/Pay totals and accounts. Preview again immediately before applying.

After a separate explicit approval under AGENTS.md, the installer supports
`node scripts/apply-money-source.mjs --apply`. It locks financial inputs, writes and
reads back an exclusive journal/line/import backup under ignored
`.data/money-source/backups`, applies only this migration, verifies every backfilled
amount/account/date/currency/rate, proves existing journals/lines unchanged, records
the migration checksum and commits atomically. Unsupported shapes abort the entire
transaction. A repeat checks the installed checksum rather than reapplying DDL.

Apply **before deploying** the source-based Money page and Daily readers. No runtime
request creates schema objects. Active generated Prisma files were not changed;
offline validation generates only `.data/money-source/schema.prisma`. Normal live
API/export integration checks require installation first; source fixtures and the
backfill test validate reads without installing any database schema. When the table
is installed, the backfill test also checks its real rows and report results.
