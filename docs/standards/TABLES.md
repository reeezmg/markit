# Tables, filters and preferences

Use the Sales page for list-to-detail interactions and the shared ERP document table for a reusable list. Match the screen's needs before selecting a pattern. [Sales page](../../apps/erp/pages/erp/sales.vue) · [ERP document table](../../apps/erp/features/erp/shared/components/ErpDocumentTable.vue)

## Table page

- Put the title and primary action above the list. Group search, filters and view controls together, with a clear reset action and active-filter summary when several filters can apply. Render loading, empty results and request failures separately.
- Use stable row and column keys. Include company identity in row keys when records span companies. Keep sorting, filtering and pagination in the same query contract. Apply search and filters before server pagination on large lists. Reset or clamp the page when criteria or totals change, and clear selections that no longer belong to the view.
- Separate filter draft from applied state when the user must click Apply. Cancel discards the draft. Debounce search where needed and prevent older results from replacing newer ones. Coordinate restoration, filter application and page resets to avoid duplicate requests.
- Make totals and exports clear about scope. If a total has different date or filter semantics from the list, label the distinction.

## Row interaction

| User need | Pattern |
|---|---|
| See a few fields or line items quickly | Expand below the row. Use a labelled toggle and load additional data only if needed. |
| Work through details, history or related activity | Select the row or its explicit detail link and render a dedicated right-side detail component. Keep the list context where space permits. On a narrow screen provide a clear way back. |
| Edit a record or complete a long workflow | Open the owning form route with the selected record and authorized company context. |

Sales includes an expansion slot and a selection flow that switches to a compact list beside `SalesDetailPanel`. Its Bill and History tabs load separately. Use a predictable default tab, accessible tab names and keyboard navigation, and loading and retry states for each tab. Reset detail state on record or company change. Nested controls such as checkboxes, edit buttons and menus should keep their own actions. [Sales detail panel](../../apps/erp/features/erp/sales/components/SalesDetailPanel.vue)

## Where state belongs

| State | Default location |
|---|---|
| Shareable view or search | Validated route query values when deep links are needed |
| Personal filters, sort, columns or page size | Component or Pinia state for the session. Use versioned browser storage when persistence across reloads is wanted. |
| Current page, selected rows or open detail | Transient state by default. Restore a page only when the saved query and current results still support it. |
| Company defaults, workflow switches or document presentation | Existing authorized company preference API and a Preference drawer. |

For browser persistence, store only the required settings. Use a screen/view-specific, versioned key and include company or user scope when settings differ across them. Read after mount for SSR, validate types and allowed values against the current controls, and fall back for missing, old or unavailable storage. An explicit URL value takes precedence for that field. When scope changes, restore the new scope before saving to its key. Store IDs or display settings only where needed and avoid duplicating records or credentials. The ERP document table demonstrates browser-local column keys. Sales restores table state from Pinia. [Sales table store](../../apps/erp/stores/salesTableStore.ts)

## Preference drawer

Use a drawer when a screen has enough configurable defaults to warrant a dedicated editor. Show the company and distinguish personal display choices from shared defaults. Load into a draft, expose the permitted controls, and provide Cancel and Save with clear loading and error states. Preserve the draft on failure. After a successful save, reload the affected data and apply updated defaults to the views or new documents they govern. For existing records, respect saved values and snapshots. The server validates and authorizes company preference writes. [Quote preference drawer](../../apps/erp/features/erp/shared/components/QuotesPreferences.vue) · [Preference write handler](../../apps/erp/server/api/quotes/preferences.put.ts)

## When filter or preference code changes

Update the owning screen guide in the same change when any observable behavior changes. Update this standard only for a reusable rule. Record the applicable details below.

| Change | Record in the owning guide |
|---|---|
| Filter added, removed or redefined | Label, allowed values, defaults, page reset, query or API mapping, and impact on results, totals and exports |
| Filter or column persistence changes | Storage location, key/version, company/user scope, URL precedence, restore/reset order and what happens to old saved values |
| Preference drawer or API changes | Fields, personal/company scope, defaults, source of truth, allowed roles, save/reload behavior, and which existing or new documents are affected |

Retain valid settings where feasible. When a version changes, migrate supported values or document the reset and safe fallback. Check Apply/Cancel/Reset, reload and deep links, old or invalid settings, switching companies, failed saves and late responses as applicable. A CSS-only adjustment or internal refactor needs a doc update only if it changes an established convention or visible behavior.
