---
name: read-markit-docs
description: Find and read the minimum relevant Storetools documentation before investigating, explaining or changing its code, configuration or architecture.
---

# Read Storetools documentation

Paths below are relative to `storetools/` unless explicitly labelled repository-relative. Follow applicable `AGENTS.md` instructions: the repository entry point is `../docs/ARCH-INDEX.md`, and the Storetools master is `docs/ARCH-INDEX.md`. Reuse material already read in this task unless it changed or the context was lost.

## Find the owner, then the topic

1. Use **`docs/ARCH-INDEX.md` as the Storetools master index**. Search its work-area/keyword entries; read the matching section instead of dumping the whole file. Do not require a second global index when this one already identifies the topic.
2. For app work, follow the relevant `docs/apps/<app>/<group>/README.md` to one detailed guide. Use the app README if the group is unclear, and `ARCHITECTURE.md` if request flow or ownership is unclear. These are navigation choices, not a mandatory sequence of documents to load.
3. Follow that guide's source entries. Trace the actual page, feature logic, selected handler and business writer only as far as needed to answer or change the requested behavior.

App means an internal Nuxt module in `apps/<app>/`, not a mobile app or separate deployment. Documentation groups mirror the sidebar; source directories may use different names.

| Need | Narrow starting point after the master index |
|---|---|
| Build or change a Storetools app | [App Builder Guide](../../../docs/apps/APP-BUILDER.md), then the owning app topic for the specific workflow |
| POS, sale, quote, invoice, receipt | `docs/apps/erp/sales/README.md` |
| Daily or recurring expense | `docs/apps/erp/expense/README.md` |
| Other app workflow | Owning app/group README linked by the master index |
| Login, settings, company, shared identity/client entry point | `docs/shared/README.md`, then its matching topic |
| Known URL or unknown source location | Search the owning app's `PAGES.md` or `docs/shared/PAGES.md`; if the owner is unknown, use scoped `rg --glob PAGES.md` across `docs/apps` and `docs/shared`. Open only the matching generated feature guide |
| Storefront editor runtime / customer boundary | `docs/apps/storefront/storefront-editor/RUNTIME.md` / `docs/apps/storefront/reference/CUSTOMER-STOREFRONT.md` |
| Setup / shipping operations | Relevant section of `README.md` / `server/utils/shipping/README.md` |
| Database meaning or persistence | Matching section of `docs/database/SCHEMA.md` and relevant models in `schema.zmodel`; use `docs/database/README.md` only for catalog/generation work |

## Current documentation layout

- `docs/apps/<app>/<group>/`: sidebar-aligned business guides and local contents.
- `docs/shared/`: host auth, identity, companies, settings, notifications, AI and public features.
- `docs/architecture/`: cross-app structure, navigation and technical contracts.
- `docs/database/`: schema meaning, workflows and model/field catalogs.
- `docs/standards/`: implementation defaults for tables, filters, preferences, forms, UI controls and APIs. Use `write-storetools-code` to select the relevant guide.
- `docs/generated/page-map.json`: machine-readable source relationships, for selected queries only.

Route inventories belong to `docs/apps/<app>/PAGES.md` and `docs/shared/PAGES.md`. There is no separate global page table; the master index routes to the appropriate owner.

## Spend context on evidence

- Use scoped `rg -n` for keywords/headings and `rg --files` for filenames. Read the surrounding section or function; include its caller/guards when they affect behavior. Expand beyond a snippet when necessary.
- Avoid loading entire API catalogs, schema files, `docs/generated/page-map.json`, `docs/database/dbMeta.json`, all app guides or all migrations. Select the needed records/models/functions. Inspect generated Prisma output or a migration only to resolve a concrete contract question; never edit generated schema manually.
- Generated dependency maps identify candidates, not executed branches or authorization. Verify company scope and permissions in the selected handler. Menu visibility does not establish access.
- Follow a cross-app or external-service dependency when the task relies on its contract. An incidental import does not require reading that domain's entire documentation.
- Stop expanding when the requested flow, owner and relevant constraints are understood. Keep a compact working note of checked paths, findings and unresolved questions instead of rereading their full contents.

## Handle drift

Trust current implementation over stale prose. Correct verified documentation errors in the reached scope using `update-markit-docs`; report unresolved uncertainty rather than guessing. Documentation drift does not authorize changing working code, schema application, deployment or unrelated repositories. Shared ecommerce data remains company-scoped, and schema authority remains `schema.zmodel`.
