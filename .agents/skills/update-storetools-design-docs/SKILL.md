---
name: update-storetools-design-docs
description: Maintain Storetools frontend and backend standards or durable company design conventions. Route screen-specific filter, preference and form changes to the owning app documentation.
---

# Update Storetools design docs

Open [the standards index](../../../docs/standards/README.md) and the affected guide. Reuse the task's source findings. Verify behavior against the relevant component, storage helper or handler. Keep proposed conventions distinguishable from behavior already implemented.

The shared visual references are `/rentals` for tables and preference drawers and `/rentals/new` for forms. Use the links in [the table guide](../../../docs/standards/TABLES.md) and [the form guide](../../../docs/standards/FORMS.md) to compare the live implementation, then record the expected section order, placement and interactions in the owning standard. Use short, sourced Vue examples for layout or control behavior that needs precise markup and keep the implementation skill pointed to those same references.

For each reusable recipe, record the component and its placement, exact styling or props where they establish the reference design, behavior at desktop and narrow widths, relevant state transitions, and observable acceptance checks. Keep domain rules in the owning app guide and link them when needed. Validate local links, heading anchors and Vue template snippets when they change.

| Scope | Update |
|---|---|
| Reusable Storetools default | The affected guide under `docs/standards/` |
| Durable company-specific convention | `docs/standards/COMPANY.md` in the company checkout, with the scope, decision and applicable example |
| One screen's behavior | Its owning app or shared topic using `update-markit-docs` |

For changes to filters or preferences, use the [change checklist](../../../docs/standards/TABLES.md#when-filter-or-preference-code-changes). Capture defaults, scope, restore or reload behavior and how existing saved values are handled. Record roles and effects on saved documents when applicable. Add a link in the nearest contents page if a topic moves or is added. Update skills only if the routing changes. Check affected links and cite the implementation behind current behavior claims.
