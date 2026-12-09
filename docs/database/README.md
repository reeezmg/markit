# Storetools Database Documentation

`storetools/schema.zmodel` is the authoritative declarative schema for the PostgreSQL database shared by Storetools and customer-facing services.

| File | Purpose |
|---|---|
| [`dbMeta.json`](<dbMeta.json>) | Every model, enum, effective field, mapping, default, attribute and relation |
| [`dbExplanations.json`](<dbExplanations.json>) | Editable model purpose and field explanations; new entries start blank |
| [`DB-CATALOG.md`](<DB-CATALOG.md>) | Generated human-readable model/field catalog |
| [`SCHEMA.md`](<SCHEMA.md>) | Business meaning, workflow ownership and cross-model explanations |
| [`WORKFLOWS.md`](<WORKFLOWS.md>) | Plain-language map of the main records and their lifecycle |

The generator parses all model and enum blocks, materializes inherited fields, and retains model/field attributes. It merges the editable explanations into both catalogs without overwriting existing wording. Newly discovered models and fields receive empty explanation strings in `dbExplanations.json`; fill those after checking their callers. The catalog's code-reference paths are search matches, not proof that a particular runtime branch executes.

Source references include the shared Storetools server and the server directories
of the six local app layers under `storetools/apps/`, plus the existing Express
and ecommerce API roots. Regeneration is local file generation, not a database operation.

```bash
node storetools/scripts/generate-db-meta.mjs
node storetools/scripts/check-db-meta.mjs
```

Database change workflow: change `schema.zmodel`, generate the normal migration, regenerate this catalog, fill new entries in `dbExplanations.json`, update `database/SCHEMA.md` and the owning topic, then run affected tests.

Preparing/generating local files does not authorize applying DDL to any database.
Database application requires a separate explicit instruction after updating the
authoritative zmodel. Do not run schema-creating integration tests during ordinary
feature validation. Invoice programs use an in-memory adapter and isolated browser
fixtures (`npm run test:invoice-programs`); their prepared migration is not applied
by build, generation or runtime APIs.

The prepared `20261128180000_application_row_timestamps` migration adds missing
audit dates without backfilling unknown history, preserves existing column types
and mappings, and maintains updated timestamps for raw SQL too. It is not applied.
Validate its preparation from Storetools with:

```bash
node scripts/prepare-row-timestamps.mjs --check
node scripts/validate-row-timestamps.mjs
node tests/row-timestamps.test.mjs
```

The validator writes an isolated `.data/timestamps/schema.prisma` and does not
replace active generated clients. Apply only after separate explicit approval,
then regenerate/deploy clients. Extra timestamp columns on implicit relationship
tables are SQL-owned; do not use `db push` to reconcile them. See `database/SCHEMA.md`.

For the new ecommerce Accountant connection, preview with
`node scripts/apply-ecommerce-accounting.mjs` from Storetools, then use `--apply`
to install only its status-history and ecommerce-accounting migrations. Existing
Accountant/ERP/party-link migrations are prerequisites. Choose the company and
activate under Accountant > Ecommerce accounting; this excludes existing orders.
No historical imports, live activation or gateway money movements occur on install.

Paid-date/status-history migration: from `storetools`, run
`node scripts/apply-document-status-history.mjs` to preview, then add `--apply`
to install only `20261001120000_document_status_history` against the configured database.
The runner uses a transaction and migration checksum; it does not run unrelated pending
migrations or backfill dates. Deploy this migration before the new history reader or
regenerated Prisma client. Run normal ZenStack generation after schema changes (stop
the local server first if Windows locks the Prisma engine DLL). `prisma db push`
alone cannot install the tracking triggers. Test with `npm run test:document-status`;
the database test uses an isolated schema and rolls everything back.

`ecommerce-api/api/app/tables.py` contains compatibility/startup DDL. Compare it
against `schema.zmodel` before changing either source. `ecomm_payment_intents`
is mirrored by `EcommPaymentIntent` in the zmodel. Any remaining API-created tables
without models are recorded under `unmodeledRuntimeTables` in `dbMeta.json`.
Newly discovered API-created tables and columns start with blank explanations too.
