# Finance

This Nuxt layer owns accounts/accountant, investments, loans and bank statement
screens. It retains `/accountant`, `/accounts`, `/investments`, `/loans` and
`/statement` URLs and existing API paths.

- Route entries: `pages/`; page UI and logic: `features/`.
- Finance navigation component: `components/Accountant/SidebarNavigation.vue`.
- Finance composable and menu helpers: `composables/`, `utils/`.
- App state: `stores/`.
- API handlers: `server/api/`; implementation helpers: `server/features/`.
- Database/session clients and cross-domain ledger infrastructure remain shared.

Read [the app contract](<../README.md>) and [the accounting topic](<../../docs/apps/finance/reference/WORKFLOWS.md>).

## Business documentation

Start with [the finance documentation](../../docs/apps/finance/README.md) and [its source flow](../../docs/apps/finance/ARCHITECTURE.md), then choose one task guide. The generated page index locates files; it does not explain all business rules or authorization.
