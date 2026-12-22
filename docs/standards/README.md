# Storetools implementation standards

These guides describe defaults for new features and changes to existing pages. The app's business guides describe its current behavior. Use the relevant standard alongside the owning business guide and source.

For the complete sequence from a requested workflow through branch setup and testing, use the [Storetools App Builder Guide](../apps/APP-BUILDER.md).

Rentals is the Storetools design reference. Use `/rentals` for the table, list-to-detail view and Preference drawer. Use `/rentals/new` for the form, searchable record picker, keyboard input table, notes, totals and left-aligned Save or Pay now action. Follow the reference layout with the owning app's data and actions. [Rentals table](../../apps/rentals/features/rentals/index/components/RentalSales.vue) · [Rental billing form](../../apps/rentals/features/rentals/new/components/RentalCheckout.vue)

| Task | Read |
|---|---|
| Table, filters, sorting, pagination, row expansion, detail tabs or preference drawer | [Tables and preferences](TABLES.md) |
| Add/edit screen, dynamic fields, editable line items, drafts or Save | [Form pages](FORMS.md) |
| Buttons, inputs, app navigation, layout or feedback | [UI controls](CONTROLS.md) |
| API, concurrency, ZenStack, SQL or transactions | [Backend and data access](BACKEND.md) |

## Start from a page recipe

| Page being built | Build from |
|---|---|
| Read-only or operational list | [Table layout and component settings](TABLES.md#layout-and-component-settings) and [list data and event rules](TABLES.md#list-data-and-event-rules) |
| Record browser with side detail | [Row interaction and split panel](TABLES.md#row-interaction) and [saved view state](TABLES.md#where-state-belongs) |
| Create, edit or checkout form | [Card order and field bindings](FORMS.md#page-and-card-order), [editable grid](FORMS.md#editable-input-table) and [submit and receipt actions](FORMS.md#save-and-receipt-actions) |
| Branch preferences from a table | [Drawer layout, fields and save behavior](TABLES.md#preference-drawer) |
| Searchable customer or item input | [Lookup state and menu anatomy](CONTROLS.md#lookup-state-and-menu-anatomy) |

Each recipe links to the implementation and specifies classes, component props, relevant states, and when to include conditional sections. Use the [table](TABLES.md#table-acceptance-checks) or [form](FORMS.md#form-acceptance-checks) acceptance checks for the segments you change. During visual verification, compare a desktop and a narrow phone layout, then exercise the related keyboard and error states.

## Agent workflow

Before implementing a change, use [write-storetools-code](../../.agents/skills/write-storetools-code/SKILL.md) to select the relevant guide and check its example against the component or handler you are editing.

After a change, use [update-markit-docs](../../.agents/skills/update-markit-docs/SKILL.md) for the behavior of the affected screen. For example, if Sales starts remembering its status filter after a browser reload, update the Sales guide with the default, whose selection is restored and what Reset does. The [filter and preference checklist](TABLES.md#when-filter-or-preference-code-changes) covers existing saved values and changes to drawer permissions or save behavior.

Use [update-storetools-design-docs](../../.agents/skills/update-storetools-design-docs/SKILL.md) when the change establishes a convention for future screens. Record the convention at the company or Storetools scope described below.

## Company preferences

Apply these as defaults. An explicit company request can choose a different layout, such as expanding rows instead of opening a detail pane, changing the form sections or using another button style. For a durable convention in a company's own checkout, record the affected screens, decision and example in `docs/standards/COMPANY.md`. Use an app topic for a one-screen exception. Update shared standards when a convention is intended for all Storetools apps. Use existing company settings when a preference must vary at runtime in a shared deployment.

A design preference changes presentation or workflow within the authorized scope. Server authorization, company isolation, validation and financial rules still come from the owning implementation and repository instructions.
