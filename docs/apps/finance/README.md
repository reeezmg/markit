# Finance

Native accounting, money, journals, investments, loans, bank statements and historical account views. Native financial writes and archive reads must stay distinct.

For another app or an ambiguous feature, use [the app contents and keyword index](<../../ARCH-INDEX.md>).

## Browse like the sidebar

| Sidebar group | Documentation folder | Pages |
|---|---|---|
| Accounts | [accounts/](<accounts/README.md>) | Chart of accounts, Account details, Sub-accounts, Receive / Pay money, Account transactions, Transfers, Opening balances, Bulk updates, Ecommerce accounting |
| Party accounts | [party-accounts/](<party-accounts/README.md>) | Party statements |
| Journals | [journals/](<journals/README.md>) | Manual journals, Journal templates, Recurring journals, Reverse journals, Journal credits, Year-end adjustments |
| Planning and controls | [planning-and-controls/](<planning-and-controls/README.md>) | Year-end closing, Budgets, Budget versus actual, Transaction locking, Base-currency adjustments, Currency adjustments |
| Fixed assets | [fixed-assets/](<fixed-assets/README.md>) | Fixed assets, Asset categories, Depreciation, Asset disposal |
| Setup | [setup/](<setup/README.md>) | Contacts, Projects, Client engagements, Preferences |
| Investments | [investments/](<investments/README.md>) | Overview, Investors, Capital, Allocate profit, Profit payouts, Settings |
| Loans | [loans/](<loans/README.md>) | Loan accounts, Repayments, Settings, Earlier history |
| Settings | [App settings](../../../apps/finance/pages/accountant/settings.vue) | Account mappings and banking |

The table follows the full admin menu with invoicing, after-sales and staff tracking enabled. Visibility varies with plan, role, workflow, head-office capability and saved preferences. Simplified menus can flatten or omit these groups. All apps here are internal Nuxt layers, not mobile apps or separate deployments.

## Start a change

1. Open the matching sidebar folder above.
2. Read the relevant topic and [the app request flow](ARCHITECTURE.md).
3. Follow the actual source entry and its handler. [PAGES.md](PAGES.md) is the generated route/API inventory, not a permission or runtime contract.

- [Technical, cross-group and historical references](reference/README.md)
- [Statements: non-sidebar workflow](statements/README.md)

## Ownership and maintenance

The labels and routes come from [buildSidebarMenu](../../../utils/sidebar-menu.ts); nested Sales and Finance links come from its imported catalogs. Keep folder names and this table aligned when navigation changes. Shared identity, companies, clients, login and settings remain under [shared features](<../../shared/README.md>). Sidebar shortcuts do not transfer implementation ownership.

Detailed guides retain prior operational history; dated migration or adoption notes do not authorize another run. Verify behavior against current code before editing.
