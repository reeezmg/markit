# Storetools App Builder Guide

Use this playbook to build a new Storetools app or change an existing one. A Storetools app is an internal Nuxt layer under `storetools/apps/<app>/` that shares the host, session, branch scope and database infrastructure. Run the applicable stages in order. For an existing app, start with its current route and carry the change through the affected UI, server, Settings and branch records. The repository's [AGENTS.md](../../AGENTS.md) governs what can be changed in a live database.

## Start here

| If the request is about | Start with | Work to account for |
|---|---|---|
| A new app with its own sidebar section | The requested workflow, then an existing layer with similar pages and access | Layer registration, pages and server routes, app manifest, permissions, sidebar, design recipes, branch setup and app documentation |
| A new page or action in an existing app | The app README, owning topic, current route and handler | Existing contracts plus any affected navigation, record data, grants, account mappings and saved settings |
| A visual or usability change | The existing page and the matching Rentals design recipe | Page structure, responsive layout, keyboard behavior and existing action/permission behavior |
| Enabling an app or configuring a branch | The registered manifest and the branch's current settings | Apply the authorized sidebar, Staff access and Finance changes through the existing workflows |

### Skills to use

| Stage | Skill | What it gives you |
|---|---|---|
| Understand the request and find the owner | [markit-architecture-assistant](../../../.agents/skills/markit-architecture-assistant/SKILL.md), then [read-markit-docs](../../.agents/skills/read-markit-docs/SKILL.md) | Read the repository index, Storetools index and owning topic. Identify the actual page, logic, endpoint and data owner. |
| Plan and implement the change | [write-storetools-code](../../.agents/skills/write-storetools-code/SKILL.md) | Choose the relevant table, form, controls, preferences or backend recipe. Compare the working reference before implementing. |
| Establish or change a reusable design convention | [update-storetools-design-docs](../../.agents/skills/update-storetools-design-docs/SKILL.md), when applicable | Record shared layout, control behavior, responsive states and acceptance checks in the appropriate standard. |
| Finish and update the docs | [update-markit-docs](../../.agents/skills/update-markit-docs/SKILL.md) | Update the owning workflow and affected links. Regenerate inventories when source relationships change. |
| Correct architecture guidance based on source evidence | [update-arch](../../../.agents/skills/update-arch/SKILL.md), when applicable | Correct the owning request flow, boundaries or technical contract and follow the Storetools documentation workflow. |

## 1. Define the workflow and its scope

Start at the [repository index](../../../docs/ARCH-INDEX.md), then the [Storetools master index](../ARCH-INDEX.md). Use the owning app README and relevant topic. Inspect the actual source behind the route, any shared helpers and the server operation. Use generated page inventories to locate code, then use the implementation to confirm behavior.

For an app build or a cross-cutting change, fill in the relevant parts of this worksheet before coding. A small edit can carry just the affected items in working notes.

```text
Outcome the user needs:
Owning app and affected routes:
Normal flow from sidebar or existing entry point to saved result:
Read scope and exact company/branch that owns writes:
Staff roles, page access and distinct action grants:
Existing components, models, services and handlers to reuse:
Needed sidebar choices, staff assignments and Finance account mappings:
Authorized branch records to change, if applicable:
Checks for success, denial, retry and existing records:
```

- For each state-changing operation, identify what is committed, which existing records or balances are affected, what happens after a failed or repeated request, and what the user sees on success. For billing or accounting, include the source posting and reversal behavior when relevant.
- Use the authorized branch context and the source record's owner where the current flow requires them. Clarify a missing target or accounting choice when different answers materially change which records would be written. Continue independent code and verification work while that decision is pending.

## 2. Register the layer and routes

1. For a new app, add `apps/<app>/nuxt.config.ts` and extend it in the host `nuxt.config.ts`. Reuse the shared layer configuration. An existing app keeps its layer and URLs. [Host layer registration](../../nuxt.config.ts) · [Layer helper](../../config/app-layer.ts)
2. Put route entries in the app's `pages/`, UI and logic in the relevant `features/<section>/<page>/`, endpoints in `server/api/`, and server-only implementation in `server/features/`. Use unique component names and the existing shared host shell, auth, printing and branch components when they fit. [Source ownership and auto-imports](../architecture/ORGANIZATION.md)
3. Give each sidebar destination its own page and URL. Link the sidebar to the table when the main screen is a list. Put the primary **New** action on that table, with its own create route. Use in-page tabs for views within the current page, and the shared sidebar for app destinations. Keep the topbar for the page title, branch context and page actions. [Navigation standard](../standards/CONTROLS.md#app-navigation)

The new layer entry uses the same source pattern as Rentals. [Rentals layer config](../../apps/rentals/nuxt.config.ts)

```ts
import { appLayer } from '../../config/app-layer'

export default defineNuxtConfig(appLayer(import.meta.url))
```

```text
apps/<app>/
  nuxt.config.ts
  settings.manifest.ts
  pages/<section>.vue
  pages/<section>/index.vue
  pages/<section>/new.vue
  features/<section>/index/components/
  features/<section>/new/components/
  server/api/<resource>/
  server/features/<section>/
```

Use only the folders, shell and routes the feature needs. Each file under `pages/` maps through Nuxt routing, independently of the app folder's name. Shared host features stay in their owning host directories. [Layer layout](../../apps/README.md#inside-a-layer)

## 3. Implement the UI, API and branch scope

### Build the user flow

| Screen | Match the reference | Verify it works |
|---|---|---|
| Table or list-to-detail | `/rentals`. Heading with primary action, underlined status tabs, applicable summaries, date and search before the compact actions row, then the table and pagination. Keep the top controls visible when the compact list and detail panel open. [Table recipe](../standards/TABLES.md#table-page) | Filters apply before pagination, totals use their documented scope, and saved table state restores within the correct branch and user. Row selection, detail tabs and close/focus work. |
| Create, edit or checkout | `/rentals/new`. Follow the field and card order, searchable pickers, keyboard input grid where needed, Notes on the left, totals on the right, and the left-aligned submit or payment action below. [Form recipe](../standards/FORMS.md#page-and-card-order) | Lookup focus and selection work. The form stays usable at narrow widths, preserves edits on a failed save and performs the requested post-save action only after success. |
| Branch preferences | Open the Preference drawer from the owning table. Keep its branch heading, form sections, and Cancel/Save footer. Use applicable sections for account defaults, notes and terms. [Drawer recipe](../standards/TABLES.md#preference-drawer) | Cancel discards the draft. Save updates the selected branch and new forms use its defaults. Existing saved documents retain their original values. |

Reuse the reference's interaction and layout with the owning app's data and permissions. Include ready, loading, empty, failed and denied states where relevant. Follow the [control recipes](../standards/CONTROLS.md) for option pickers and buttons.

### Carry the same scope through every layer

1. Use the existing shared company scope for the page, branch selector and data requests. For an existing branch-owned record, determine its owner before saving. In Rentals the shell uses `useCompanyScope('form')` and remounts the workspace when the selected company changes. [Rentals shell](../../apps/rentals/pages/rentals.vue) · [Company scope composable](../../composables/useCompanyScope.ts)
2. On the server, resolve the authenticated request's authorized company and then check the grant for the requested operation. A URL or request header can suggest the company but the server verifies access independently. `requireRequestCompanyId` is one current example. Keep cache/query keys and saved per-user view state scoped appropriately. [Company request scope](../../server/utils/companyRequestScope.ts) · [Rentals route authorization](../../apps/rentals/server/features/rental-route.ts)
3. Reuse the owning API, business writer, account validator and posting service. Apply input validation before writes, recheck record/account ownership on the server, and preserve the workflow's transaction, uniqueness, locking and retry behavior where applicable. Verify a failed write leaves the form and persisted state recoverable. [Backend guide](../standards/BACKEND.md)
4. Use the existing data model where it supports the feature. If a schema or posting-function change is needed, record it in `schema.zmodel` first and prepare the local changes using the repository's database instructions. Applying a migration or database function requires separate explicit authorization. [Database instructions](../../AGENTS.md#database-changes-user-instruction-2026-10-06)

## 4. Register staff access and sidebar settings

Map each affected page and operation before wiring the menus. A visible link, a permitted page, and a permitted mutation each have a corresponding check. A list route can own several child routes without putting all of them in the sidebar.

| Example from Rentals | Entry point and action |
|---|---|
| Rentals table | `/rentals` is a sidebar destination. Sales view or Activity view opens the combined page. |
| Create and collect payment | **New rental** opens `/rentals/new`. Page access and checkout use `rentals.sales.view` and `rentals.sales.checkout`. |
| Check in or refund | Activity view and the specific return or refund grant authorize the operation. Refunding during a check-in requires the refund grant as well. |
| Edit branch defaults | **Preference** opens from the Rentals table for users with Sales view and the preference edit grant. The save handler checks those same requirements. |

[Rentals permission catalog](../../apps/rentals/utils/rental-permissions.ts) · [Rental request enforcement](../../apps/rentals/server/features/rental-route.ts)

1. **Define stable permission keys.** Keep the owning app's labels, page grants and operation grants together. Give independently controlled actions their own keys. Preserve saved keys during edits and choose intentional role defaults for new permissions. A saved custom profile uses its explicit grants.
2. **Fill in `settings.manifest.ts`.** `staff` provides the app label, permission labels and groups, role defaults, and optional preset templates. Put each action in one group and limit presets and role defaults to known keys. `sidebar` provides section metadata and matching, visibility defaults and the app's menu function. Return configurable links to Sidebar Settings in catalog mode. In the live menu, use resolved staff grants and existing plan or role checks. [Manifest contract](../../utils/app-settings-contract.ts) · [Rentals working manifest](../../apps/rentals/settings.manifest.ts)
3. **Connect the shared registry.** Register a new app manifest once in the shared registry. When changing an existing app, update its owning manifest and link catalog. Main Settings renders from them. Verify the page and the API independently enforce the permissions represented there. [App registry](../../utils/app-settings.ts) · [Main Settings storage and rendering](../shared/settings/SETTINGS.md#staff-access)

## 5. Apply required branch data changes

Code registration makes a page or action available for configuration. When the user asks for an app to work in a particular branch and the task authorizes live setup, make the required record changes as part of the task. Verify the company and branch IDs before each write and keep a pre-change snapshot of the affected values. Use the existing scoped workflows and check what is already configured before creating or updating records.

| Area | Read first | Apply through the existing workflow | Verify after save |
|---|---|---|---|
| Sidebar | Current section, hidden pages and revision for the branch. | Save only the requested visibility changes in Main Settings or through the scoped Sidebar API. | Reload the branch settings. Check the live sidebar with a staff member who has the corresponding view grant. [Sidebar save handler](../../server/api/settings/sidebar-navigation.put.ts) |
| Staff access | Existing profiles, assignments, inherited defaults and the other staff using a shared profile. | Update the requested grants or assignments. Use a dedicated profile or individual assignment when only a subset of staff is in scope. Save through Main Settings or its scoped API. | Reload the affected assignment, check allowed and denied actions, and confirm that unrelated staff and branches keep their existing grants. [Staff access save handler](../../apps/erp/server/api/erp-sales-access/index.put.ts) |
| Accounts and mappings | Existing accounts and their business purpose, type, category, currency, active status and current mappings. | Reuse an eligible account for the same purpose, or create or edit the required account through Finance → Chart of accounts or the native `/api/accountant/accounting-accounts` operations. Save the resulting IDs in the owning app's account settings. | Reload account and mapping data. Confirm a new form and the relevant operation resolve the intended IDs. [Finance account actions](../../apps/finance/server/features/accountant/shared/accounts.ts#L506) · [Rental account settings](../../apps/rentals/server/features/rental-preferences.ts) |
| Account retirement or removal | Current mappings, sub-accounts, balances and journal references. | For authorized retirement, update the in-scope mappings to eligible replacements and mark the old account inactive. Use Finance's remove action for explicitly authorized removal that passes its checks. The handler soft-deletes eligible accounts and rejects system accounts, accounts with journal entries, and accounts with sub-accounts. | Verify current forms use the replacement and historical records still reference their original accounts. [Account removal checks](../../apps/finance/server/features/accountant/shared/accounts.ts#L644) |

Use the existing revision and audit paths. Preserve unrelated records, avoid duplicate writes on retry, and read back the values after each operation. When the branch or record authorization is missing, complete the independent code and verification work and report the exact deferred setup. Record and schema changes follow the [repository database instructions](../../AGENTS.md#database-changes-user-instruction-2026-10-06).

### Worked example for Rentals checkout

1. Confirm the branch and who can create a booking, check in items, refund deposits and edit defaults. Choose the Rental table and billing form as the entry points.
2. Confirm the Rentals section and table link are visible for the branch. Assign the requested checkout and activity grants without adding the refund grant to staff who only check in dresses.
3. Check the branch's active receiving accounts for the payment methods in use, its rental income account, and any deposit and output tax accounts required by its workflow. Use distinct accounts for refundable deposits and output tax. Save only the relevant mappings in the Rentals Preference drawer.
4. Reopen Checkout in the same branch and check that the accounts prefill, that staff without checkout access cannot open or submit it, and that a receipt shows the selected branch. Run any test checkout in an authorized fixture environment. Verify the amount paid and the refundable deposit in their intended accounting roles.

[Rentals workflow](rentals/workflow/RENTALS.md) · [Account kinds and mappings](../../apps/rentals/utils/rental-preferences.ts) · [Checkout notes, totals and receipt behavior](rentals/workflow/RENTALS.md#checkout)

## 6. Verify the change and finish

### Completion checklist

- [ ] The requested workflow works through its real entry point in the correct app and company scope. Existing callers, URLs and saved records still behave as intended.
- [ ] List and form layouts match the chosen Rentals reference where applicable. Check desktop and narrow widths, input focus, loading, empty and error states, and success and retry behavior.
- [ ] Sidebar visibility, page and action permissions, and server enforcement agree. Exercise an allowed staff member, a restricted staff member and a different company or branch. Test direct route or API access as well as visible actions.
- [ ] Required branch settings and account mappings are applied where authorized, persisted after reload, and visible to the right staff. If a step requires a branch choice, access or authorization, identify that specific pending step.
- [ ] The owning business documentation covers the changed workflow and relevant scope. Update the app README or master index for a new app, and the app architecture topic when request boundaries change. Use the shared standards for reusable design changes.
- [ ] The relevant checks ran. Record what was exercised, what failed and what could not be verified.

### Choose checks for the files you touched

Run from `storetools/`. Use existing targeted tests for the feature in addition to the checks below when applicable. Keep database-writing fixtures within the repository's database instructions.

| Change | Checks |
|---|---|
| Layer registration, route, API or source relationships | Run `npm run docs:pages`, then `npm run docs:pages:check`. Run `npm run test:page-organization` for layer, route, component or auto-import ownership changes. |
| Sidebar, manifest or staff access | Run `npm run test:sidebar-navigation` for sidebar behavior and browser coverage. Run `node --import tsx --test tests/staff-app-permissions.test.ts tests/erp-sales-access.test.ts` for grant resolution and enforcement. |
| Table, form or preference behavior | Run the owning feature's tests and exercise the [table](../standards/TABLES.md#table-acceptance-checks) or [form](../standards/FORMS.md#form-acceptance-checks) states that changed. |
| Accounting or other persisted branch changes | Use the owning feature's validation and tests, then read back the authorized records and verify the affected UI or transaction flow in the intended scope. |
| Guide-only changes | Check affected paths, headings and examples. Apply the docs skill's validation rules to any affected source inventory. |

In the handoff, give the user the route or workflow, the important code and documentation links, the branch data changes actually applied, and the checks with their outcomes. Distinguish verified behavior from setup still awaiting access or authorization.
