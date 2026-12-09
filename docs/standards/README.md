# Storetools implementation standards

These guides describe defaults for new features and changes to existing pages. The app's business guides describe its current behavior. Use the relevant standard alongside the owning business guide and source.

| Task | Read |
|---|---|
| Table, filters, sorting, pagination, row expansion, detail tabs or preference drawer | [Tables and preferences](TABLES.md) |
| Add/edit screen, dynamic fields, editable line items, drafts or Save | [Form pages](FORMS.md) |
| Buttons, inputs, layout or feedback | [UI controls](CONTROLS.md) |
| API, concurrency, ZenStack, SQL or transactions | [Backend and data access](BACKEND.md) |

## Agent workflow

Before implementing a change, use [write-storetools-code](../../.agents/skills/write-storetools-code/SKILL.md) to select the relevant guide and check its example against the component or handler you are editing.

After a change, use [update-markit-docs](../../.agents/skills/update-markit-docs/SKILL.md) for the behavior of the affected screen. For example, if Sales starts remembering its status filter after a browser reload, update the Sales guide with the default, whose selection is restored and what Reset does. The [filter and preference checklist](TABLES.md#when-filter-or-preference-code-changes) covers existing saved values and changes to drawer permissions or save behavior.

Use [update-storetools-design-docs](../../.agents/skills/update-storetools-design-docs/SKILL.md) when the change establishes a convention for future screens. Record the convention at the company or Storetools scope described below.

## Company preferences

Apply these as defaults. An explicit company request can choose a different layout, such as expanding rows instead of opening a detail pane, changing the form sections or using another button style. For a durable convention in a company's own checkout, record the affected screens, decision and example in `docs/standards/COMPANY.md`. Use an app topic for a one-screen exception. Update shared standards when a convention is intended for all Storetools apps. Use existing company settings when a preference must vary at runtime in a shared deployment.

A design preference changes presentation or workflow within the authorized scope. Server authorization, company isolation, validation and financial rules still come from the owning implementation and repository instructions.
