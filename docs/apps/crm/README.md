# CRM

Client/lead relationships, deals, pipelines, tasks, campaigns and reporting. It reuses the client directory also opened by the shared user menu.

For another app or an ambiguous feature, use [the app contents and keyword index](<../../ARCH-INDEX.md>).

## Browse like the sidebar

| Sidebar group | Documentation folder | Pages |
|---|---|---|
| Overview | [overview/](<overview/README.md>) | Overview |
| Clients / leads | [clients-and-leads/](<clients-and-leads/README.md>) | Clients / leads |
| Deals and pipeline | [deals-and-pipeline/](<deals-and-pipeline/README.md>) | Deals and pipeline |
| Sales funnel | [sales-funnel/](<sales-funnel/README.md>) | Sales funnel |
| Tasks and activities | [tasks-and-activities/](<tasks-and-activities/README.md>) | Tasks and activities |
| Calendar | [calendar/](<calendar/README.md>) | Calendar |
| Segments | [segments/](<segments/README.md>) | Segments |
| Reports | [reports/](<reports/README.md>) | Reports |
| CRM settings | [crm-settings/](<crm-settings/README.md>) | CRM settings |

The table follows the full admin menu with invoicing, after-sales and staff tracking enabled. Visibility varies with plan, role, workflow, head-office capability and saved preferences. Simplified menus can flatten or omit these groups. All apps here are internal Nuxt layers, not mobile apps or separate deployments.

## Start a change

1. Open the matching sidebar folder above.
2. Read the relevant topic and [the app request flow](ARCHITECTURE.md).
3. Follow the actual source entry and its handler. [PAGES.md](PAGES.md) is the generated route/API inventory, not a permission or runtime contract.

- [Technical, cross-group and historical references](reference/README.md)

## Ownership and maintenance

The labels and routes come from [buildSidebarMenu](../../../utils/sidebar-menu.ts); nested Sales and Finance links come from its imported catalogs. Keep folder names and this table aligned when navigation changes. Shared identity, companies, clients, login and settings remain under [shared features](<../../shared/README.md>). Sidebar shortcuts do not transfer implementation ownership.

Detailed guides retain prior operational history; dated migration or adoption notes do not authorize another run. Verify behavior against current code before editing.
