# Markit agent workflow

These instructions apply to every task in this repository.

## Database changes (user instruction, 2026-10-06)

Never run scripts directly against Neon (or another database) to create/alter tables, columns, indexes, constraints, triggers or posting functions, run Prisma `db push`, or apply schema migrations. Start schema and posting-function changes in `C:/markit-v1/storetools/schema.zmodel`: change fields there, or document the owning model's behavior contract first when no fields change. Then prepare local migration/function definitions; local preparation is allowed and does not authorize application. Database application requires a separate explicit instruction after the authoritative source is updated. Database-writing tests must not create or alter database schemas. Direct data updates are allowed when the user authorizes the current task (clarified 2026-10-06); restrict them to requested records, back up existing data and verify results. Never manually edit generated `prisma/schema.prisma`. Read-only database inspection is allowed. Earlier production schema-migration permission is superseded.

1. Before investigating or changing code, load and follow `.agents/skills/read-markit-docs/SKILL.md`. Read only the documentation it routes to for the area being changed.
2. Keep tenant boundaries intact: seller/admin operations belong in Markit; browser storefront endpoints belong in `markit-custom-api`. Shared ecommerce data must remain scoped by `companyId`.
3. `schema.zmodel` in this repository is the only source of truth for database schema changes, including tables and fields used by `markit-custom-api` or any storefront. Apply every schema addition or update here first; never create an independent schema definition in another repository.
4. After changing code, configuration, schema, migrations, routes, behavior, or operational workflows, load and follow `.agents/skills/update-markit-docs/SKILL.md` before declaring the task complete. A documentation update may be unnecessary, but the skill's impact check is not optional.
5. Do not edit documentation merely to record internal refactors that do not alter a maintained contract. When documentation is affected, update it in the same change.
6. For table, form, preference, UI control and API implementation work, use `.agents/skills/write-storetools-code/SKILL.md` and read only the relevant guide under `docs/standards/`. Use `.agents/skills/update-storetools-design-docs/SKILL.md` when changing a shared standard or durable company convention. Record changes to filter and preference behavior in the owning feature guide.

## App terminology and documentation ownership

- Open the [Storetools App Builder Guide](docs/apps/APP-BUILDER.md) after the Storetools index. Use the full workflow for a new app. For an existing app, pick the relevant sections for route, UI or workflow changes, permission and sidebar registration, or branch setup. The guide routes to the relevant skills, design recipes and completion checks.
- Use the guide's [branch data procedure](docs/apps/APP-BUILDER.md#5-apply-required-branch-data-changes) for required Sidebar, Staff access and Finance account or mapping changes covered by the current task's authorization.

- "App", "new app" and "build an app" mean an internal Storetools Nuxt module under `apps/<app>/` unless the user explicitly requests mobile or a separate application. Do not scaffold Ionic, Capacitor or another standalone project by default.
- Start with `docs/ARCH-INDEX.md`, then only the owning `docs/apps/<app>/README.md` and matching topic. All six internal apps share the Storetools host; their folders do not create separate deployments, authentication systems or databases.
- Shared settings, clients, users, companies/branches, login, registration and infrastructure are indexed at `docs/shared/README.md`, outside app documentation folders. Shared menu shortcuts can open Payroll/CRM-owned screens; preserve their actual source ownership.
- Maintain app behavior in `docs/apps/<app>/`, shared behavior outside that tree, and generated source relationships through the existing page-doc generator. Use canonical app topics directly; top-level app forwarding files are removed. Add an app README and index entry when introducing an internal app.

## Page ownership and source navigation

- Use `docs/ARCH-INDEX.md` and the matching `apps/<app>/features/<section>/<page>/README.md` (or host `features/` guide) to find a page's route entry, UI, helpers, API references, and server dependencies. Read `docs/architecture/ORGANIZATION.md` and `apps/README.md` for directory ownership.
- ERP, Finance, Payroll, CRM, Storefront and Connect are local Nuxt layers under `apps/`. Keep each app's route entries and metadata in its `pages/`, HTTP routes in its `server/api/`, page UI/logic in its `features/`, and server helpers in its `server/features/`. Host/public/login/settings pages and genuinely cross-app infrastructure stay shared at the root; authentication stays in `auth/`. Preserve URLs and avoid duplicate route/component/export registrations across layers.
- Preserve established component auto-import names in feature component filenames. Client feature folders must not contain server-only implementation code.
- Regenerate the source map with `npm run docs:pages` after changing source relationships, then run `npm run docs:pages:check`. `npm run test:page-organization` checks the preserved route, component, auto-import, syntax and dependency contracts.

## Sidebar-aligned documentation

Storetools app docs follow the actual sidebar groups under `storetools/docs/apps/<app>/<group>/` (relative to repository root). Use `storetools/docs/ARCH-INDEX.md` as the single master, choose the app and matching group README, then read only the relevant topic. For ERP, Sales and Expense have first-class `sales/` and `expense/` folders alongside `coupons/`, Products and the other menu groups. App-wide technical references live in `reference/`; `ARCHITECTURE.md` and generated `PAGES.md` remain at the app root. Keep labels, routes and folder ownership aligned with `storetools/utils/sidebar-menu.ts` and its imported catalogs, accounting for role/plan visibility without duplicating guides.
