# Payroll

Company staff operations: attendance, shifts, holidays, salary, final settlement, staff credit and staff ledgers. Shared account identity and membership creation remain host concerns.

For another app or an ambiguous feature, use [the app contents and keyword index](<../../ARCH-INDEX.md>).

## Browse like the sidebar

| Sidebar group | Documentation folder | Pages |
|---|---|---|
| Staff | [staff/](<staff/README.md>) | Staff list |
| Payroll | [payroll/](<payroll/README.md>) | Salary, Credit Bills, User Ledger |
| Attendance & shifts | [attendance-and-shifts/](<attendance-and-shifts/README.md>) | Attendance, Holiday, Shift |
| Settings | [App settings](../../../apps/payroll/pages/users/settings.vue) | Staff sales tracking |

The table follows the full admin menu with invoicing, after-sales and staff tracking enabled. Visibility varies with plan, role, workflow, head-office capability and saved preferences. Simplified menus can flatten or omit these groups. All apps here are internal Nuxt layers, not mobile apps or separate deployments.

## Start a change

1. Open the matching sidebar folder above.
2. Read the relevant topic and [the app request flow](ARCHITECTURE.md).
3. Follow the actual source entry and its handler. [PAGES.md](PAGES.md) is the generated route/API inventory, not a permission or runtime contract.

- [Technical, cross-group and historical references](reference/README.md)

## Ownership and maintenance

The labels and routes come from [buildSidebarMenu](../../../utils/sidebar-menu.ts); nested Sales and Finance links come from its imported catalogs. Keep folder names and this table aligned when navigation changes. Shared identity, companies, clients, login and settings remain under [shared features](<../../shared/README.md>). Sidebar shortcuts do not transfer implementation ownership.

Detailed guides retain prior operational history; dated migration or adoption notes do not authorize another run. Verify behavior against current code before editing.
