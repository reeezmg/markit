# Finance architecture

Finance contains the native Accountant workspace, investment/loan views, statement review and historical Accounts views. **Native Accountant writes and legacy Accounts reads are different contracts.**

## Trace an Accountant request

1. [Dynamic Accountant route](../../../apps/finance/pages/accountant/[view].vue) validates the requested view against [accountantSections](../../../apps/finance/utils/accountant-navigation.ts). It selects a specialized component for chart, journals, money, ecommerce, transfers, directories and year end; other valid views use `AccountantManagementPage`. `investors` redirects to `/investments/investors`.
2. The selected component calls `/api/accountant/...`. One catch-all file serves multiple resources and operations; its filename is not a complete endpoint list.
3. [API dispatcher](../../../apps/finance/server/api/accountant/[...path].ts) derives company/user/role from `useCompanyRequestSession`, performs `ACCOUNT/READ` RBAC and dispatches to the resource router. Resource-specific permission checks remain in those routers.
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

## Archive boundary

[rejectLegacyAccountingWrite](../../../server/utils/legacy-accounting.ts) authenticates company scope and returns HTTP 410. For example, [legacy transaction creation](../../../apps/finance/server/api/accounts/transactions.post.ts) uses this guard. Do not revive a historical write because an older table in a detailed guide describes its former behavior. Check the actual route; archive reads, native writes and special operational scripts must not be treated interchangeably.

Statements live under this app even when opened through shared AI chat. ERP source sales, Payroll payments and ecommerce order lifecycle remain owned by their source apps. Shared login/companies and authoritative schema stay outside Finance. Relevant verification sources include [tests/accountant-ledger-query.test.mjs](../../../tests/accountant-ledger-query.test.mjs) and [tests/accountant-money.integration.test.ts](../../../tests/accountant-money.integration.test.ts); the latter requires a separately authorized prepared environment. This review did not execute them.
