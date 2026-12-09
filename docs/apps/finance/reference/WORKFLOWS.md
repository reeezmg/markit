# Finance workflows

Read [Finance architecture](<../ARCHITECTURE.md>) first. Native Accountant, historical Accounts, source posting and data adoption are distinct entry points.

| Work | Detailed guide |
|---|---|
| Accountant views, chart, journals and native models | [Native accounting](<native-accounting.md>) |
| Source correction rules | [Source corrections](<source-corrections.md>) |
| Financial year closing | [Year end](<../planning-and-controls/year-end.md>) |
| Receive / Pay money | [Money](<../accounts/money.md>) |
| Ecommerce posting | [Ecommerce accounting](<../accounts/ecommerce-accounting.md>) |
| Investor and ownership flows | [Investors](<../investments/investors.md>) |
| Stock accounting | [Stock control](<../accounts/stock-control.md>) |
| Posting and control rules | [Posting controls](<../journals/posting-controls.md>) |
| Historical account views, archive behavior and old hydration notes | [Legacy Accounts](<legacy-accounts.md>) |
| Bank statement review / execution | [Statements](<../statements/STATEMENTS.md>), [processing](<../statements/PROCESSING.md>) |
| Operator adoption/import history | [Adoption](<adoption.md>), [legacy import](<legacy-import.md>), [verification](<verification.md>) |

Historical Accounts write handlers using `rejectLegacyAccountingWrite` return 410. Do not implement new money movements through those routes because a historical subsection describes their previous write behavior. Use the current native handler and inspect its resource-level authorization.

For an accounting change, follow `/accountant/[view]` to its selected component and `/api/accountant/[...path]` to its selected resource router. One dynamic route/handler covers many operations. Static file counts are not a complete API or permission contract. No adoption or migration approval is implied by the operator reference notes.
