# Tables, filters and preferences

Use `/rentals` as the Storetools table design reference. Match its section order, alignment, spacing, controls, and list-to-detail behavior. Use the owning app's statuses, totals, permissions and actions. [Rentals table source](../../apps/rentals/features/rentals/index/components/RentalSales.vue) · [Rentals workflow](../apps/rentals/workflow/RENTALS.md#rental-sales-and-receipts)

## Table page

1. **Page heading.** Put the title on the left and the primary **New** or **Add** button, with a plus icon, on the right. Link the sidebar to the table and the primary button to the standalone form. Keep app navigation in the sidebar. [App navigation](CONTROLS.md#app-navigation)
2. **Status tabs.** Use the Rentals underlined tab links for meaningful views of the same table. Place them directly below the heading on a single bottom border. Give the active tab the primary-colored underline and `aria-current="page"`. Preserve company scope in the URL when changing tabs.
3. **Summary cards.** Place them between the tabs and table when the workflow has meaningful totals. Use the Rentals grid of two columns on mobile and five across for a five-card summary on larger screens. Put the small icon and uppercase label above the amount. Apply the primary border, tinted background and ring to an active filter card. Return totals over the intended filtered scope across pages and label each amount according to what it measures.
4. **First row in the table card.** Put the date filter first, search next, and any secondary aggregate at the far right. Follow Rentals with an **All dates / Date range** selector and one calendar button in range mode. That button opens one `DatePicker` for both dates and displays the selected range. Keep dates outside **Filters**, including when the toolbar wraps. Use search with a magnifying-glass icon, debounced input and no separate submit button. Show an aggregate breakdown in a popover when it helps explain the figure.
5. **Second row in the same card.** Put **Rows per page** with a compact `USelect` on the left. Put **Preference**, **Columns**, **Download**, **Filters**, and **Reset** on the right in that order, using gray `size="xs"` buttons and the reference icons. Include each action when supported and permitted. Keep the two rows distinct under a horizontal divider.
6. **Table and footer.** Use a `UTable` inside the same card with sortable headers, a primary-colored record link, and a trailing ellipsis menu. Use selection checkboxes when a real bulk action uses them. Distinguish loading, empty results and failures with a retry action. Put **Showing X to Y of Z results** on the left of the footer and rounded numeric `UPagination` on the right. Use the server's exact filtered count. Begin new table settings at five rows per page and preserve a valid saved choice.

### Layout and component settings

| Area | Rentals classes and control contract |
|---|---|
| Page and heading | Within the app shell's centered content, use a `<section>` with `space-y-4 pb-24`. Heading row `flex flex-wrap items-center justify-between gap-3`, title `text-xl font-semibold`, `UButton` with `i-heroicons-plus` and a scoped `:to`. |
| Status navigation | `flex flex-wrap gap-1 border-b border-gray-200 dark:border-gray-700`. Each `NuxtLink` uses `border-b-2 px-4 py-3 text-sm font-medium transition-colors`. Active `border-primary-500 text-primary-600 dark:text-primary-400`. Inactive `border-transparent` with muted theme text. |
| Summary cards | Parent `grid grid-cols-2 gap-3 sm:grid-cols-5`. Card `min-w-0 rounded-lg border px-4 py-3 text-left`. Icon `size-4 shrink-0`. Label `text-xs font-medium uppercase tracking-wide`, value `truncate text-base font-semibold`. A card that filters is a `type="button"` with `aria-pressed`. A display-only metric uses equivalent text layout. |
| Date and search row | Header inner `flex flex-wrap items-center justify-between gap-3`. Left group `flex w-full flex-wrap items-center gap-3 sm:w-auto`. Date mode `USelect` with `w-32`. Range `UPopover` with `bottom-start`, calendar icon `i-heroicons-calendar-days-20-solid`. Search `UInput` with `w-full sm:w-52`, `i-heroicons-magnifying-glass-20-solid`, a visible hint in the placeholder and its own accessible name. Optional right-side aggregate `ml-auto` with `bottom-end` popover. |
| Compact actions row | `flex flex-wrap items-center justify-between gap-2 px-4 py-3`. Page-size label and select use `gap-1.5`, select `w-20` and `size="xs"`. Action group `flex flex-wrap items-center gap-1.5`. Keep existing theme defaults for border, surface and focus. |
| Data rows | `UTable` with `by="id"` for unique IDs, `sort-mode="manual"` and scoped `#<key>-data` slots. Narrow details and action columns use `w-12`. Amount cells align right with `tabular-nums`; secondary text uses `text-xs text-gray-500`. Use an accessible name for both icon-only entry points. |
| Footer | `flex flex-wrap items-center justify-between gap-2`. Use `aria-live="polite"` for the result text, `UPagination v-model="page"` with numeric `page-count` and `total`. Pagination theme `wrapper: 'flex items-center gap-1'`, `rounded: '!rounded-full min-w-[32px] justify-center'`, `default.activeButton.variant: 'outline'`. |

| Action | Icon and event |
|---|---|
| Preference | `i-heroicons-cog-6-tooth`. Button opens the branch drawer only for eligible users. |
| Columns | `i-heroicons-view-columns`. `USelectMenu multiple value-attribute="value"` binds an array of stable column keys. Required columns, including the record link, stay visible. Hiding a sorted optional column clears its sort. |
| Download | `i-heroicons-arrow-down-tray` with `trailing`. `UDropdown` contains Excel and PDF actions. Reflect in-flight status and disable when no results are available. |
| Filters | `i-heroicons-funnel`. Button opens a `UModal` with a draft filter value. Use the applied value in the button label when one is active. |
| Reset | `i-heroicons-arrow-path`. Disable in the default state. Restore default view, dates, search, filters, sort, visible columns and pagination in one action. |

The card example includes both toolbar rows and the table/footer visibility rules. Bind `dateMode` to `all` or `range`, `dateRange` to `{ start: Date, end: Date }`, and `dateModes` to the two labelled options. Bind `pageSize` to a select value and `pageSizes` to matching options. The action component stands for the second-row actions above. [Card and toolbar implementation](../../apps/rentals/features/rentals/index/components/RentalSales.vue#L242)

```vue
<UCard class="w-full" :ui="{
  divide: 'divide-y divide-gray-200 dark:divide-gray-700',
  header: { padding: 'px-4 py-5 sm:px-6' },
  body: { padding: '', base: 'divide-y divide-gray-200 dark:divide-gray-700' },
  footer: { padding: 'p-4' },
}">
  <template #header>
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex w-full flex-wrap items-center gap-3 sm:w-auto">
        <USelect v-model="dateMode" :options="dateModes" aria-label="Issue date filter" class="w-32" />
        <UPopover v-if="dateMode === 'range'" :popper="{ placement: 'bottom-start' }">
          <UButton type="button" icon="i-heroicons-calendar-days-20-solid">{{ dateLabel }}</UButton>
          <template #panel="{ close }"><DatePicker v-model="dateRange" @close="close" /></template>
        </UPopover>
        <UInput id="record-list-search" v-model="search" icon="i-heroicons-magnifying-glass-20-solid"
          aria-label="Search records" placeholder="Search records" maxlength="128"
          class="w-full sm:w-52" @keydown.enter.prevent="applySearch" />
      </div>
      <!-- Optional aggregate popover with ml-auto. -->
    </div>
  </template>
  <div class="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
    <div class="flex items-center gap-1.5">
      <span class="text-sm">Rows per page:</span>
      <USelect v-model="pageSize" :options="pageSizes" aria-label="Rows per page" class="w-20" size="xs" />
    </div>
    <TableActions class="flex flex-wrap items-center gap-1.5" />
  </div>
  <div v-if="!selectedRecord" class="min-w-0">
    <div v-if="error && !loading" class="space-y-3 p-4">
      <UAlert color="red" title="Could not load records" :description="errorMessage" />
      <UButton color="gray" @click="refresh()">Retry</UButton>
    </div>
    <UTable v-else v-model:sort="sort" sort-mode="manual" by="id"
      :rows="rows" :columns="columns" :loading="loading" :empty-state="emptyState" @select="openRecord" />
  </div>
  <template v-if="!selectedRecord && !error" #footer>
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p class="text-sm" aria-live="polite">
        {{ loading ? 'Loading records…' : `Showing ${pageFrom} to ${pageTo} of ${total} results` }}
      </p>
      <UPagination v-if="total" v-model="page" :page-count="Number(pageSize)" :total="total" :ui="paginationUi" />
    </div>
  </template>
</UCard>
```

### List data and event rules

| Interaction | State and request behavior |
|---|---|
| Initial load and dates | Default to All dates. Switching to Date range seeds both dates with the current branch-local day. Store the committed range as two `YYYY-MM-DD` strings and apply only when both ends are present. Apply the server's date interpretation consistently. Rentals includes both days in IST. Return to All dates by clearing both values. |
| Search | Keep the input text separate from the applied query. Trim and apply after 250 ms, or immediately on Enter. Cancel pending debounce work when the input changes and prevent late requests from superseding newer results. |
| Status and row inputs | Validate route status against the page's view keys. Use stable IDs, including company identity when records span companies. Keep filter, sort and paging in the same request. Start page one for a new applied search, view, date, filter, sort or page size. A successful empty page above page one should recover to a valid page. |
| Page numbers | Rentals accepts 3, 5, 10, 20, 25, 30 or 40 rows. Default to 5. On a populated page use `pageFrom = (page - 1) * pageSize + 1` and `pageTo = pageFrom + rows.length - 1`. When empty, both positions are zero. Return the matching `total` before pagination. Use a stable tie-breaker when the chosen sort field is shared by multiple rows. |
| Filter dialog | Use `UModal` containing a `UCard`, titled form and right-aligned Cancel and Apply filters. On open, copy applied values to draft. Apply commits and closes. Cancel or dismiss leaves the active query intact. Dates, live search and filter cards apply independently of the dialog. |
| Totals | Calculate aggregates across the intended matching records before slicing a page and keep their authorization consistent with the list. In Rentals the payment cards respond to branch, date, search and status and retain their distribution while a payment method is selected. Deposits and result count also respond to the payment filter. A legitimate zero can display as a formatted amount. Use a loading indicator during reads and a separate unavailable state for errors. |
| Export and selection | When a bulk export is supported, bind checkboxes only for users allowed to export. Export explicitly selected rows when checked, or all filtered results using the current visible data columns when none are checked. Keep sorting and filter scope, and exclude action columns. Clear selections on result scope or page changes. Keep export failures separate from list load errors. |

[Rentals list query](../../apps/rentals/server/features/rental-reads.ts) · [Table fetch composable](../../apps/rentals/features/rentals/shared/composables/useRentalsWorkspace.ts) · [Table defaults and allowed values](../../apps/rentals/utils/rental-table-settings.ts)

## Row interaction

| User need | Pattern |
|---|---|
| See a few fields or line items quickly | Expand below the row. Use a labelled toggle and load additional data only if needed. |
| Work through details, history or related activity | Select the row or its explicit detail link and render a dedicated right-side detail component. Keep the list context where space permits. On a narrow screen provide a clear way back. |
| Edit a record or complete a long workflow | Open the owning form route with the selected record and authorized company context. |

For list-to-detail navigation, follow Rentals. Opening the record from a row, record link or chevron swaps the full table for a compact list on the left and the detail panel on the right. Keep the heading, status tabs, summary and both toolbar rows visible. Highlight the selected record, keep pagination available, and stack the views on narrow screens. Fade in the split view, slide the panel in from the right, and render immediately when reduced motion is enabled. Close returns to the full list and restores focus to the record link or search field. The detail panel has a header, close button and underlined record tabs. Use the most relevant tab first, with accessible keyboard controls and separate loading and retry states. Reset record detail state when the record or company changes. Checkboxes, menus and other nested controls keep their own actions. [Rentals split view and motion](../../apps/rentals/features/rentals/index/components/RentalSales.vue#L347) · [Rental detail panel](../../apps/rentals/features/rentals/index/components/RentalDetailPanel.vue)

| Area | Build details |
|---|---|
| Split frame | Render after the shared toolbar card. Use `flex min-w-0 flex-col items-start gap-4 lg:flex-row`. The table and its footer disappear in detail mode. |
| Compact list | Use `w-full shrink-0 overflow-hidden rounded-lg border lg:w-72`. Give its scrolling rows `max-h-48 divide-y overflow-auto lg:max-h-[65vh]`. Show identifier, secondary record information and a trailing menu. Highlight the active row with `bg-primary-50 dark:bg-primary-950` and `aria-current`. Keep compact pagination to three visible pages when needed. |
| Detail card | Use `min-w-0 flex-1 overflow-hidden rounded-lg border` with the same surface as the list. The tinted header uses `px-4 py-3` and shows record title, a secondary line and a gray close icon. Place record tabs immediately below that header, inside the right-hand panel. Use `TabGroup`, `TabList`, `Tab` and `TabPanel` from `@headlessui/vue`. Content scrolls in `max-h-[75vh] overflow-auto` with `p-4` inside each panel. |
| Record and focus | Key the panel by scoped record ID. Focus its title on mount with `tabindex="-1"`. Close returns focus after the table renders. Lazy-load secondary tab data and scope it to the active branch and record. Switching status closes the old detail view. |
| Motion | Fade the split frame from opacity `0` to `1` over `180ms ease-out`. Slide the card from `translateX(1rem)` to `translateX(0)` over `220ms ease-out`. Use `animation: none` for both in `@media (prefers-reduced-motion: reduce)`. |

### Right-hand detail tabs

When a row opens several record-specific views, give each view an underlined tab inside the right panel. Use the main view first and **History** as a peer when the record has history. For Dresses, use **Performance** and **History**. Reserve the page-level tabs above a table for changing the list scope. Show only tabs the current staff member can access and default to the first permitted tab when a record opens. Fetch each dataset when its tab becomes active and keep its loading, empty, and retry states inside that tab. Keep shared inventory information accessible without switching tabs. [Dress detail panel](../../apps/rentals/features/rentals/dresses/components/RentalDressDetailPanel.vue) · [Rental booking detail panel](../../apps/rentals/features/rentals/index/components/RentalDetailPanel.vue)

## Where state belongs

| State | Default location |
|---|---|
| Shareable view or search | Validated route query values when deep links are needed |
| Personal filters, sort, columns or page size | Component or Pinia state for the session. Use versioned browser storage when persistence across reloads is wanted. |
| Current page, selected rows or open detail | Transient state by default. Restore a page only when the saved query and current results still support it. |
| Company defaults, workflow switches or document presentation | Existing authorized company preference API and a Preference drawer. |

Follow Rentals for saved table state. Store search, date range, active view, permitted filters, visible column keys, sort, page size and the current page under a versioned browser key scoped to the user and branch. Restore after mount and validate against supported controls and current permissions. An explicit URL status or search takes precedence and starts on page one. Restore the new scope before saving when the user or branch changes. Keep the open record and export selections transient. **Reset** restores defaults, removes status and search query overrides, and returns to page one. [Rentals restore and save](../../apps/rentals/features/rentals/index/components/RentalSales.vue#L191) · [Settings validation](../../apps/rentals/utils/rental-table-settings.ts)

In Rentals the key is `markit:rentals-table:v1:<userId>:<companyId>`. The saved payload includes `search`, `filter`, `method`, `from`, `to`, `pageSize`, `sort`, `direction`, `page` and `columns`. When adapting this pattern, initialize defaults, parse saved values after mount, apply explicit route values field by field, restore the page last, and then enable storage writes. Invalid JSON or unavailable storage falls back to a usable table. Preserve unrelated URL state such as the branch in `entryCompany`. [Rentals state implementation](../../apps/rentals/features/rentals/index/components/RentalSales.vue#L172)

## Preference drawer

Place the gray gear **Preference** button in the owning table's second toolbar row. Open a right-side `USlideover` like Rentals, with a branch name under the drawer title, a close icon, a scrollable form and a footer with **Cancel** and **Save preferences** aligned right. Allow access through the app's preference permission and keep the create and edit forms focused on the current record. [Rental preferences drawer](../../apps/rentals/features/rentals/index/components/RentalPreferencesDrawer.vue)

| Section | Rental reference |
|---|---|
| Payment accounts | Default receiving account for each method. Cash, UPI, Card and Bank have separate choices. Split uses each component's method default. |
| Other accounts | Defaults by purpose for rental income, refundable deposits, output tax, refunds, cleaning and repair expense, and the account that pays those expenses. Offer **No default** and show active, eligible accounts for the current branch and currency. |
| Receipt defaults | Editable multiline default customer notes and terms and conditions for new receipts. |

Use the same section order for billing preferences, adapting fields to the workflow. On open, copy saved values into a draft. Cancel discards changes. Save validates account eligibility and branch permission on the server. Disable closing and repeated saves while pending, display errors in the drawer, and retain the draft on failure. On success, update the branch defaults used to prefill new forms and keep per-record choices editable. Existing receipts and posted transactions retain their saved values. Personal filters and display settings belong to the table state above. [Rental account definitions](../../apps/rentals/utils/rental-preferences.ts) · [Preference write handler](../../apps/rentals/server/api/rentals/preferences.put.ts)

### Drawer implementation

| Area | Exact layout or binding |
|---|---|
| Host | Mount a sibling drawer component after the table in the page's template. Parent owns `preferencesOpen`; drawer uses `defineModel<boolean>({ required: true })`. |
| Container | `USlideover v-model="open" side="right" :ui="{ width: 'max-w-2xl' }" :prevent-close="saving"`. Use one `form.flex.h-full.flex-col` with an accessible name and `@submit.prevent`. |
| Header | `flex items-start justify-between gap-3 border-b px-6 py-5`. Title `text-lg font-semibold`, branch `text-sm text-gray-500`. Close is a gray ghost `type="button"` with `i-heroicons-x-mark`. |
| Body | `fieldset` bound to `:disabled="saving"` with `min-w-0 flex-1 space-y-6 overflow-y-auto p-6`. Use `space-y-3` for each section and `grid gap-4 sm:grid-cols-2` for the account fields. Use one labeled `UFormGroup` and `USelect` per default, starting with the empty value labelled **No default**. Receipt defaults stack as three-row `UTextarea` controls. |
| Error and footer | Place `UAlert role="alert"` after the body and above the footer. Footer `flex justify-end gap-3 border-t px-6 py-4`. Neutral Cancel is `type="button"`. The default primary Save preferences is `type="submit"` with `:loading="saving"` and `:disabled="saving"`. |
| Data | Copy the nested settings as well as the top-level object so editing cannot mutate the stored values. Refresh or replace the branch preference value after confirmation. Keep account identifiers scoped and filter choices by eligibility and currency. When a formerly saved account becomes invalid, let the user choose an available account. |

[Drawer template and save flow](../../apps/rentals/features/rentals/index/components/RentalPreferencesDrawer.vue) · [Stored preference validation](../../apps/rentals/server/features/rental-preferences.ts)

The following shell shows where to place the body, error and actions. `save` validates and persists the draft, and sets `open` to false after success.

```vue
<USlideover v-model="open" side="right" :ui="{ width: 'max-w-2xl' }" :prevent-close="saving">
  <form class="flex h-full flex-col" :aria-label="title" @submit.prevent="save">
    <header class="flex items-start justify-between gap-3 border-b border-gray-200 px-6 py-5 dark:border-gray-800">
      <div>
        <h2 class="text-lg font-semibold">{{ title }}</h2>
        <p class="text-sm text-gray-500">{{ branchName }}</p>
      </div>
      <UButton type="button" color="gray" variant="ghost" icon="i-heroicons-x-mark"
        aria-label="Close preferences" :disabled="saving" @click="open = false" />
    </header>
    <fieldset :disabled="saving" class="min-w-0 flex-1 space-y-6 overflow-y-auto p-6">
      <!-- Payment account, other account and receipt default sections. -->
    </fieldset>
    <UAlert v-if="error" role="alert" color="red" class="mx-6 mb-4"
      title="Could not save preferences" :description="error" />
    <footer class="flex justify-end gap-3 border-t border-gray-200 px-6 py-4 dark:border-gray-800">
      <UButton type="button" color="gray" :disabled="saving" @click="open = false">Cancel</UButton>
      <UButton type="submit" :loading="saving" :disabled="saving">Save preferences</UButton>
    </footer>
  </form>
</USlideover>
```

## Table acceptance checks

- At desktop and phone widths, check the heading, tabs, cards and two toolbars in order. Date still precedes search on wrap and both stay outside the Filters dialog.
- With a seeded list longer than one page, check exact totals and result ranges, then change the page size, sort order, status and date. Test keyboard-only search and loading, empty and error states.
- Change columns and filters, reload, follow a URL with an explicit view or search, then reset. Open another branch to confirm settings and selected records are scoped independently.
- Open a record with both mouse and keyboard. Compare the compact list, active highlight and header against the reference. Check the fade/slide with motion enabled, the immediate render with reduced motion, and focus on close. Interact with a checkbox or menu separately to confirm it keeps its own action.
- Switch between the record tabs with mouse and keyboard. Verify the primary tab opens first, History loads on selection, permissions control which tabs appear, and tabs stay inside the right panel while the list toolbar stays visible.
- Check the preference drawer with an allowed and a restricted user. Verify reopening after Cancel restores saved values and a failed save keeps the draft available. Confirm a successful save appears as defaults in a new form for the branch.

## When filter or preference code changes

Update the owning screen guide in the same change when any observable behavior changes. Update this standard only for a reusable rule. Record the applicable details below.

| Change | Record in the owning guide |
|---|---|
| Filter added, removed or redefined | Label, allowed values, defaults, page reset, query or API mapping, and impact on results, totals and exports |
| Filter or column persistence changes | Storage location, key/version, company/user scope, URL precedence, restore/reset order and what happens to old saved values |
| Preference drawer or API changes | Fields, personal/company scope, defaults, source of truth, allowed roles, save/reload behavior, and which existing or new documents are affected |

Retain valid settings where feasible. When a version changes, migrate supported values or document the reset and safe fallback. Check Apply/Cancel/Reset, reload and deep links, old or invalid settings, switching companies, failed saves and late responses as applicable. A CSS-only adjustment or internal refactor needs a doc update only if it changes an established convention or visible behavior.
