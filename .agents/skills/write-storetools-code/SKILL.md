---
name: write-storetools-code
description: Apply the Storetools table, form and preference patterns from Rentals when building internal pages, and follow Storetools standards for controls, APIs and data access.
---

# Write Storetools code

Paths are relative to `storetools/`. Follow `AGENTS.md` and use `read-markit-docs` to locate the owning app or shared topic and source. Reuse findings already checked in this task.

Open the [page recipe index](../../../docs/standards/README.md#start-from-a-page-recipe) and load the sections that match the requested change. Use the named source component to verify props or behavior when adapting a recipe. Check `docs/standards/COMPANY.md` if present and the owning topic for a relevant local convention.

For app work, use the [App Builder Guide](../../../docs/apps/APP-BUILDER.md) to carry the change through its route, API, permissions, authorized branch setup and verification.

| Work | Read and compare |
|---|---|
| Table, filters, saved view or details panel | [Table guide](../../../docs/standards/TABLES.md) and [Rentals table](../../../apps/rentals/features/rentals/index/components/RentalSales.vue). Follow heading and create button, underlined status tabs, summary cards, one card with two toolbar rows, then the table and count/pagination footer. Keep the top controls visible when the detail panel opens. |
| Create, edit or checkout form | [Form guide](../../../docs/standards/FORMS.md) and [Rental checkout](../../../apps/rentals/features/rentals/new/components/RentalCheckout.vue). Match the card order, scan and keyboard entry grid, wide Notes card on the left, totals on the right, and the left-aligned submit or split action below. |
| Customer, item or other record lookup | [Searchable record picker](../../../docs/standards/CONTROLS.md#searchable-record-picker) and [Rental billing search](../../../apps/rentals/features/rentals/new/components/RentalBillingSearch.vue). Match the type-to-search menu, secondary detail, status feedback, focus and keyboard behavior. |
| Branch or document defaults | [Preference drawer standard](../../../docs/standards/TABLES.md#preference-drawer) and [Rental preferences drawer](../../../apps/rentals/features/rentals/index/components/RentalPreferencesDrawer.vue). Open it from the table's action row, and match the branch header, scrollable sections and save/cancel footer. |
| New app or changed route, menu, protected action or accounting workflow | [Staff access and sidebar registration](../../../docs/apps/APP-BUILDER.md#4-register-staff-access-and-sidebar-settings) and [branch data changes](../../../docs/apps/APP-BUILDER.md#5-apply-required-branch-data-changes). Update the app manifest and server grants, and apply and verify only the branch changes authorized by the task. |
| Data contract, endpoint or query | [Backend guide](../../../docs/standards/BACKEND.md) and the owning app handler. |

## Build and verify

1. Identify the owning route, data source, scope, operations and permissions. Pick the relevant page recipe and identify which conditional sections apply.
2. Assemble the page in the recipe's order. Use its component props, Tailwind classes, alignments and breakpoints. Reuse compatible components, helpers and endpoints. Use the owning feature's labels and data contract and follow explicit company design requests.
3. Wire inputs to the recipe's state and events. Implement loading, empty, error and pending states alongside the successful path. Keep table settings, drafts and saved branch preferences in their documented scopes. Preserve server authorization and business rules.
4. Check the affected [table](../../../docs/standards/TABLES.md#table-acceptance-checks) or [form](../../../docs/standards/FORMS.md#form-acceptance-checks) states. Compare desktop and narrow widths for layout changes, and exercise the relevant keyboard, error and reload paths. State any checks the environment prevented.
5. For visible filter, preference, form or API changes, update the owning topic with `update-markit-docs`. Use `update-storetools-design-docs` for reusable defaults or durable company conventions.
