# Verification

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

### Setup and verification

`schema.zmodel` is authoritative; migration
`prisma/migrations/20260926120000_accountant_v2/migration.sql` only adds the new
tables, enums, indexes, and foreign keys. `npm run db:accountant` applies exactly
that migration atomically and records it in `_prisma_migrations`; it does not run
other pending migrations or copy old accounting data. It refuses partial/untracked
Accountant tables and verifies the checksum on subsequent runs. Generate the
Prisma client/policies with ZenStack and restart the dev server after schema changes.

The legacy `npm run test:accountant` command includes an integration script that
creates and removes an isolated database schema. That integration is incompatible
with the current no-DDL instruction and must not be run under that policy.
`node --import tsx tests/accountant-v2-pages.test.ts` compiles/renders the current
Finance Vue views using paths from the generated page map. `npm run test:financial-year`
adds type checks, router workflow checks and browser interaction coverage without
a database connection or schema writes.
