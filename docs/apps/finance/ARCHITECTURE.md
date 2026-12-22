# Finance architecture

Finance contains the native Accountant workspace, investment/loan views, statement review and historical Accounts views. **Native Accountant writes and legacy Accounts reads are different contracts.**

## Trace an Accountant request

1. [Dynamic Accountant route](../../../apps/finance/pages/accountant/[view].vue) validates the requested view against [accountantSections](../../../apps/finance/utils/accountant-navigation.ts). It selects a specialized component for chart, journals, money, ecommerce, transfers, directories and year end; other valid views use `AccountantManagementPage`. `investors` redirects to `/investments/investors`.
2. The selected component calls `/api/accountant/...`. One catch-all file serves multiple resources and operations; its filename is not a complete endpoint list.
3. The [API dispatcher](../../../apps/finance/server/api/accountant/[...path].ts) resolves the request company and the staff member's live branch role. Explicit Finance assignments use the [finance permission catalog](../../../apps/finance/utils/finance-permissions.ts) before dispatch. Existing role rules apply when Finance inherits access. Resource-specific checks still enforce administrator approval and business constraints.
4. [runAccountant and request context](../../../apps/finance/server/features/accountant/shared/context.ts) wrap the operation in an interactive transaction. Delegates use request-local context; scoped model arguments include the company, and applicable reads exclude deleted records. The dispatcher requests read-only work for GET/HEAD and logs mutation activity inside its work unit.

## Pick a task path

| Task | Read |
|---|---|
| Chart, journals, account model and view dispatch | [Native accounting](<reference/native-accounting.md>), dispatcher and its `accounts`/`journals` routers |
| Money receipts/payments | [Money](<accounts/money.md>), resource `money` in the dispatcher |
| Financial years and closing | [Year end](<planning-and-controls/year-end.md>), resource `financial-years` |
| ERP/ecommerce posting relationship | [Posting controls](<journals/posting-controls.md>), [ecommerce accounting](<accounts/ecommerce-accounting.md>), owning source app |
| Statements and AI-assisted classification/execution | [Statement review](<statements/STATEMENTS.md>), [statement processing](<statements/PROCESSING.md>) |
| Historical balances and archive screens | [Legacy Accounts](<reference/legacy-accounts.md>) |
| Data adoption/recovery operation | [Adoption](<reference/adoption.md>), [legacy import](<reference/legacy-import.md>); historical approvals do not authorize a new run |

## Staff access

Branch administrators set Finance permissions from [Settings > Staff access](../../shared/settings/SETTINGS.md#staff-access). Finance permissions cover accounts, journals, planning and controls, assets, setup, investments, loans, statements and historical accounts. Journal posting and reversal, statement posting, profit allocation and payout, and financial year closure have explicit grants. A branch profile can allow a clerk to prepare entries and assign posting to another staff member. Financial year finalization and reopening also use the roles required in the [financial-year router](../../../apps/finance/server/features/accountant/shared/financial-years.ts).

Account Settings loads the core account defaults for Finance settings viewers. The ERP, payroll, ecommerce and investment panels each use their own access grants. In Ecommerce Accounting, posting an order event uses the ecommerce posting grant. A journal editor can load an optional template when the staff member has template view access.

The [Finance middleware](../../../server/middleware/finance-access.ts) checks statement and legacy ledger endpoints. The [model route](../../../server/api/model/%5B...%5D.ts) also applies branch grants to statement batches and archive models. ERP credit and posting controls use their existing source permissions.

## Archive boundary

[rejectLegacyAccountingWrite](../../../server/utils/legacy-accounting.ts) authenticates company scope and returns HTTP 410. For example, [legacy transaction creation](../../../apps/finance/server/api/accounts/transactions.post.ts) uses this guard. Do not revive a historical write because an older table in a detailed guide describes its former behavior. Check the actual route; archive reads, native writes and special operational scripts must not be treated interchangeably.

Statements live under this app even when opened through shared AI chat. ERP source sales, Payroll payments and ecommerce order lifecycle remain owned by their source apps. Shared login/companies and authoritative schema stay outside Finance. Relevant verification sources include [tests/accountant-ledger-query.test.mjs](../../../tests/accountant-ledger-query.test.mjs) and [tests/accountant-money.integration.test.ts](../../../tests/accountant-money.integration.test.ts); the latter requires a separately authorized prepared environment. This review did not execute them.
