# Shared Storetools features

This entry point stays outside `docs/apps/`. Shared host features and infrastructure serve all internal Storetools apps. A global menu link can open an app-owned route without changing its source ownership.

| Need | Read | Source entry |
|---|---|---|
| Login, registration, password recovery, OTP | [Auth pages](<auth/PAGES.md>), [sessions and auth APIs](<auth/AUTH.md>) | `pages/login.vue`, `pages/register.vue`, `auth/` |
| Users, identity and company membership | [Users](<identity/USERS.md>) | `auth/`, `server/utils/add-company-user.ts`; Payroll owns `/users` |
| Clients and shared directory access | [Clients](<identity/CLIENTS.md>) | CRM owns `/client`; shared user menu links to it |
| Companies, head offices, branches and company switching | [Companies](<companies/COMPANIES.md>) | `server/utils/organizationAccess.ts`, `server/api/organization/`, `auth/server/api/auth/switch-company.post.ts` |
| Global/profile/store/product/printer/numbering settings | [Settings](<settings/SETTINGS.md>) | `pages/settings/`, host settings features/APIs |
| Shared sidebar and user menu | [Sidebar](<../architecture/SIDEBAR.md>), [page shells](<../architecture/NAVIGATION.md>) | `utils/sidebar-navigation.ts`, shared shell/components |
| Notifications | [Notification center](<notifications/NOTIFICATIONS.md>) | `pages/notifications.vue`, `useNotifications` |
| Public/marketing pages and external storefront boundary | [Public pages](<public/PAGES.md>), [customer storefront boundary](<../apps/storefront/reference/CUSTOMER-STOREFRONT.md>) | host `pages/`; external storefront/API remain separate |
| Shared AI chat | [AI chat](<ai/CHAT.md>) | shared chat/MCP contracts; app-specific AI screens stay in their app docs |
| Shared UI, composables, stores and server APIs | [Components](<../architecture/COMPONENTS.md>), [composables](<../architecture/COMPOSABLES.md>), [internals](<../architecture/INTERNALS.md>), [APIs](<../architecture/API.md>) | host infrastructure; app-owned implementations stay in their layers |
| Data contracts and database catalog | [Database](<../database/README.md>), [schema](<../database/SCHEMA.md>), [patterns](<../architecture/PATTERNS.md>) | `schema.zmodel` is authoritative; no runtime schema installation |

Find exact host routes and shared/auth handlers in the [shared page/API index](<PAGES.md>).

For app business behavior, start with [internal apps](<../apps/README.md>). For an exact source file, use [shared routes](PAGES.md) or the owning app's `PAGES.md`. Keep explanations in one owning document and link to them instead of duplicating them per app.
