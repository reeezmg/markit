# Finance Known Issues

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

## Bugs

| File | Bug |
|---|---|
| `statement/_helpers.ts` | ISO dates still parse as day-first substrings (deferred gap #6). Source/receipt atomicity, selected banks, positive credit when debit is zero, and partial batch retry are fixed locally. Old ledger writes and statement transfer/money/investment execution remain retired. |
| `accounts/primaryledger.get.ts` | `console.log({...openingBalance breakdown})` on every request |

## Consolidated Bug Index

|---|---|
| `apps/finance/pages/accounts/bank/index.vue` | **Resolved by retirement:** bank mutation forms/handlers are removed; bank history is read-only. |
| `apps/finance/server/api/accounts/banks*`, `primary-bank`, `opening-balances` | **Retired:** scoped 410; bank/opening writes use Accountant. |
| `apps/finance/pages/accounts/investment.vue`, legacy investment POST | **Retired:** legacy investment writes return 410; page is read-only and links to native Investments. |
| `apps/finance/server/api/statement/_helpers.ts` | ISO dates can parse into the wrong accounting period; gap #6 remains deferred. Bank selection, amounts, partial batches and atomic replay are fixed locally; see [CHAT.md](<../../../shared/ai/CHAT.md>). |
| `apps/finance/server/features/accountant/shared/accounts.ts` | Subaccount edits validate ancestor depth but not descendant height; moving a parent can push descendants past five levels. Type changes do not validate children or a retained parent when parentId is omitted. See [ARCH-pages-accounts.md](<WORKFLOWS.md>). |
| `apps/finance/features/accountant/[view]/components/AccountantChartOfAccountsPage.vue` | Subaccounts sort by parent ID/name rather than tree traversal, so children may precede parents. Parent picker offers descendants; API circular-link checks reject those saves. See [ARCH-pages-accounts.md](<WORKFLOWS.md>). |
