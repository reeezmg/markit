# Native Accounting

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

Storetools internal app documentation. Source paths in backticks are relative to `storetools/`, unless stated otherwise. Start with [this app guide](<../README.md>); shared identity, company scope and settings are in [shared features](<../../../shared/README.md>).

## Independent Accountant area (`/accountant`)

ERP retainers (local implementation, 2026-10-30) use this chart and published system
journals: collect Dr cash/bank Cr selected OTHER_CURRENT_LIABILITY; apply Dr liability
Cr the invoice's frozen receivable; refund Dr liability Cr cash/bank. Removing an
application adds the exact opposite journal linked to the original and reopens the
normal invoice receipt. Requests alone post nothing. All cash/bank/liability accounts
must be active and match the owning company/currency, and financial dates respect
transaction locks. These journals remain source-managed and cannot be manually edited,
deleted or reversed through the generic journal UI. See [ARCH-pages-erp.md](<../../erp/sales/WORKFLOWS.md>) for the
advance subledger and the prepared, unapplied invoice-program migration.
