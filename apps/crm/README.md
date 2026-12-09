# CRM

This Nuxt layer owns the CRM workspace and client directory. It retains `/crm`
and `/client` URLs, including the sidebar's existing `?from=crm` context.

- Route entries: `pages/crm*`, `pages/client*`.
- Page UI and logic: `features/crm/`, `features/client/`.
- Menu and role helpers: `utils/crm.ts`.
- API handlers: `server/api/crm/`, `server/api/clients/`, `server/api/cron/crm.get.ts`.
- Implementation helpers: `server/features/crm/`.
- The shared user menu can open the client directory without duplicating its route.

Read [the app contract](<../README.md>) and [the CRM topic](<../../docs/apps/crm/README.md>).

## Business documentation

Start with [the crm documentation](../../docs/apps/crm/README.md) and [its source flow](../../docs/apps/crm/ARCHITECTURE.md), then choose one task guide. The generated page index locates files; it does not explain all business rules or authorization.
