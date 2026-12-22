# Form pages

Use `/rentals/new` as the Storetools form design reference. Match its card order, spacing, inputs and footer action pattern. Use the owning app's fields, validation, and workflow. Compact forms can use the same layout with the sections they need. [Billing form route](../../apps/rentals/pages/rentals/new.vue) · [Rental checkout source](../../apps/rentals/features/rentals/new/components/RentalCheckout.vue) · [Checkout workflow](../apps/rentals/workflow/RENTALS.md#checkout)

## Page and card order

1. **Title and context.** Put a clear left-aligned `text-2xl font-semibold` title above the cards. Keep the branch context in the app shell. For editing, load the saved record in its original scope and show loading or a retry action as appropriate.
2. **Record details card.** Use a responsive grid such as `grid gap-4 md:grid-cols-2`. Rentals places Customer with its adjacent square **Add client** icon on the left, and the return date and time on the right. After selection, show the customer with details and a small neutral **Change** button. Keep related inputs in task order and apply visible labels and required states. [Checkout heading and fields](../../apps/rentals/features/rentals/new/components/RentalCheckout.vue#L269)
3. **Line items and payment card.** Start with one short keyboard hint at the left and a searchable record picker at the right. Follow with the input table. Put applicable coupon and points controls below the grid, then the payment fields. Keep payment method, account, reference and split entry in that section. Show conditional account fields when the transaction needs them. [Checkout item and payment controls](../../apps/rentals/features/rentals/new/components/RentalCheckout.vue#L297)
4. **Notes and checkout total.** Use `grid items-start gap-4 lg:grid-cols-3`. The Notes card spans two columns on the left. Put labeled **Customer notes** and **Terms and conditions** textareas next to each other from `sm` up. The totals card occupies the right column. Stack Notes above totals on narrow screens. In the totals card, pair labels and amounts, place the amount input and currency/percent selector together, give Adjustment its own row, show tax and deposits separately where applicable, and finish with a bordered, larger **Total** row. [Notes and totals layout](../../apps/rentals/features/rentals/new/components/RentalCheckout.vue#L401)
5. **Footer.** Show a submit error above the footer, then left-align the primary action below both cards. The Rental billing reference uses a filled green **Pay now** split button and takes the full available width on small screens. Use the theme's primary action for regular saves. [Checkout footer](../../apps/rentals/features/rentals/new/components/RentalCheckout.vue#L439)

### Layout and field bindings

| Area | Rentals classes and component settings |
|---|---|
| Page shell | The workspace provides `p-4 sm:p-6` and `mx-auto max-w-7xl`. Inside it, use `section.space-y-5`. Render the page title before the identity card. Keep branch selection on the shared shell. |
| Record details | Inside a `UCard`, `grid gap-4 md:grid-cols-2`. Use `UFormGroup` for each field. Customer lookup and the adjacent square `i-heroicons-user-plus` button use `flex gap-2`. Selected customer uses `flex flex-wrap items-center gap-2 text-sm`, optional badge and a small gray ghost Change action. |
| Form and pending state | `form.space-y-4` wraps the editable sections and submits through `@submit.prevent`. Use `fieldset.min-w-0.space-y-4` with `:disabled="busy"` around the cards. An input before that form can bind to its `form` ID, as the required `datetime-local` field does in Rentals. |
| Item toolbar | `UCard` with `:ui="{ body: { base: 'space-y-4' } }"`. Toolbar `flex flex-wrap items-center justify-between gap-2`, a single help line in `text-sm text-gray-500`, picker `w-full sm:w-80`. Mobile lets the hint and picker wrap above the grid. |
| Extras and payment | Coupon and points fields use `grid gap-4 sm:grid-cols-2`. Payment fields use `grid gap-3 sm:grid-cols-2 lg:grid-cols-3`. For a split payment, one row per method uses `grid items-end gap-3 sm:grid-cols-[1fr_1fr_1fr_auto]`. |
| Notes | `UCard.lg:col-span-2` in the three-column footer grid. Title `mb-4 text-base font-semibold`. Both textareas are three rows in `grid gap-4 sm:grid-cols-2`. Choose labels and limits from the owning workflow. Rentals uses 5,000 characters for notes and 10,000 for terms. |
| Totals | Right `UCard` uses `space-y-4 text-sm` inside. Each amount row uses `flex justify-between gap-3`. The discount input and unit selector use `flex gap-2`, with `min-w-0 flex-1` on the input. The Total row uses `border-t border-gray-200 pt-4 text-xl font-semibold tabular-nums dark:border-gray-700`. |

[Workspace frame](../../apps/rentals/features/rentals/shared/components/RentalsWorkspace.vue) · [Billing form template](../../apps/rentals/features/rentals/new/components/RentalCheckout.vue#L269)

## Editable input table

Use Rentals' compact, horizontally scrollable table for entry. Use semantic table markup with uppercase small headers, a narrow row number column, consistently sized `UInput` cells, right-aligned calculated values, and a trailing icon-only remove button with an accessible name. Keep stable row IDs. Read-only data can remain focusable as in the barcode and dress cells. [Checkout grid](../../apps/rentals/features/rentals/new/components/RentalCheckout.vue#L309)

- For scan entry, keep one blank add row at the bottom with a focusable barcode input, disabled placeholder cells, and a neutral plus action. Focus the barcode cell on mount. Enter or forward Tab with a barcode adds the row and readies the barcode cell for the next scan. Add from search through the same validation path, then return focus to the barcode input. Queue rapid scans in order and show duplicate, unavailable and failed scans near the table.
- Use arrow keys to move through the input grid and Enter to advance. Preserve Left and Right for moving the caret in the scan field and preserve native activation of action buttons. Focus the next sensible barcode cell after a row is removed. Keep focusable cells reachable and use unique labels per row. [Grid keyboard handling](../../apps/rentals/features/rentals/new/components/RentalCheckout.vue#L192)
- Use the [searchable record picker](CONTROLS.md#searchable-record-picker) for customer and item lookup. Match labels and secondary details to the record type.

### Entry grid structure and keyboard behavior

| Grid element | Build details |
|---|---|
| Scroll frame and table | Wrapper `overflow-x-auto pb-1`. Use `<table class="w-full min-w-[44rem] text-left text-sm">` with an accessible name and a delegated `@keydown`. Use `scope="col"`. Keep overflow around the grid so the rest of the form fits the viewport. |
| Header | `border-b border-gray-100 text-xs font-medium uppercase text-gray-500`, with dark variants. Rentals order is **SN**, **Barcode**, **Dress**, **Rental fee**, **Tax**, **Deposit**, **Value**, and an accessible **Actions** header. The number and actions are `w-8`, barcode `w-40`, numeric columns `w-24`, and item label gets remaining space. |
| Populated row | Key by record ID. Render number as `px-1 text-center tabular-nums text-gray-500`. Read-only barcode and name use `size="sm"` inputs. Editable numeric cells use `px-0.5 py-1` and `UInput type="number" size="sm"`, with `min` and `step` from the domain. Use computed `Value` with `whitespace-nowrap px-2 text-right tabular-nums`. |
| Row actions | Use a red ghost square `size="xs"` button with `i-heroicons-trash`, `type="button"` and a record-specific accessible name. The add row uses a gray ghost square `i-heroicons-plus` button. Disable Add until the barcode contains text. |
| Scan row | Place one row inside `tbody` after populated rows. Use the next serial number, barcode cell with `ref`, and disabled inputs aligned under fields. Barcode input uses `enterkeyhint="enter"`, `autocomplete="off"`, `:spellcheck="false"` and points `aria-describedby` to the help line. Keep scan progress available via a live status and render rejected scan messages immediately after the grid. |

| Key or event | Expected focus and result |
|---|---|
| Initial render, scan submit or search add | Focus the barcode input. Clear the input at submission and keep it ready while lookup runs. Resolve scans sequentially through the same availability and duplicate checks. |
| Enter in scan field | Intercept form submit and add the barcode when present. Forward Tab with nonempty text also adds. Empty Tab and Shift+Tab can use normal browser focus navigation. |
| Up or Down in a grid cell | Move to the adjacent row's same column. Down into the add row focuses its barcode field. |
| Left or Right in a populated row | Focus the nearest marked cell in that direction, skipping display-only values. In the scan field preserve ordinary text editing. |
| Enter in a populated input | Move to the next marked cell or the barcode on the next row. A focused action button keeps native Enter behavior. |
| Remove an item | Update rows, wait for the DOM, and focus the barcode in the row now at that position, which may be the add row. |

Use a cell marker such as `data-rental-cell` on eligible cells. The reference resolves the event target with `closest('td[data-rental-cell]')`, uses `sectionRowIndex` and `cellIndex`, and focuses the inner `input` or `button`. Preserve browser or input-method handling for composition and Alt, Ctrl or Meta shortcuts. [Grid template](../../apps/rentals/features/rentals/new/components/RentalCheckout.vue#L309) · [Keyboard and scan handlers](../../apps/rentals/features/rentals/new/components/RentalCheckout.vue#L141)

Place this scan row after the keyed editable rows in `tbody`. The table's delegated keyboard handler and the plus button use the same `addBarcode` function.

```vue
<tr>
  <td class="px-1 text-center tabular-nums text-gray-500">{{ lines.length + 1 }}</td>
  <td ref="scanCell" data-rental-cell class="min-w-36 px-0.5 py-1">
    <UInput v-model="barcode" :loading="scanning" aria-label="Dress barcode"
      aria-describedby="rental-grid-help" enterkeyhint="enter" autocomplete="off"
      :spellcheck="false" placeholder="Scan barcode" size="sm" maxlength="64" />
  </td>
  <td v-for="field in ['Dress', 'Rental fee', 'Tax', 'Deposit']" :key="field" class="px-0.5 py-1">
    <UInput :aria-label="field + ' on next line'" size="sm" disabled />
  </td>
  <td class="px-2 text-right tabular-nums text-gray-500">{{ money(0) }}</td>
  <td data-rental-cell class="text-right">
    <UButton type="button" color="gray" size="xs" variant="ghost" square icon="i-heroicons-plus"
      aria-label="Add dress" title="Add dress" :disabled="!barcode.trim()" @click="addBarcode" />
  </td>
</tr>
```

### Checkout calculation and prefills

| State | Expected source and behavior |
|---|---|
| New form | Read branch defaults after the workspace options load. Prefill customer notes, terms and each eligible receiving or other account. Keep editable per-document selections. |
| Customer and items change | Refresh eligibility calculations tied to those inputs. In Rentals a customer or rental-fee change clears the applied coupon and redeemed points and reloads eligible coupons. Late responses must leave newer selections intact. |
| Payment method | Switching the method selects its saved receiving account. A split uses individual method, account and amount fields and displays entered split total against the payable total. Changing one row's method updates that row's account. |
| Conditional fields | In Rentals show the refundable deposit and output tax accounts only when their amounts are positive. Only show loyalty controls when applicable. A missing eligible account gets help beside its field. |
| Breakdown | In Rentals the line **Value** is fee plus tax plus refundable deposit. The totals card starts with rental-fee subtotal, then discount, coupon, adjustment, points, tax and deposit as applicable, and ends with the amount to collect. Calculate currency with the owning feature's precision and validate amounts again on the server. Follow the owning workflow for which amounts discounts or adjustments can affect. |

[Checkout state and totals](../../apps/rentals/features/rentals/new/components/RentalCheckout.vue) · [Account selector](../../apps/rentals/features/rentals/shared/components/RentalAccountField.vue) · [Preference defaults](TABLES.md#preference-drawer)

## Save and receipt actions

Use one form submit handler. For checkout with receipt actions, join a real submit button with a separate `type="button"` chevron that opens upward. The menu changes the icon and label of the main action and chooses what happens after save. Rentals starts with **Pay now** opening the receipt and offers **Pay now & Print**, **Pay now & Send**, and **Pay now & Download**. A form with a single action uses one button in the same footer position. Disable duplicate submission, reflect in-flight state, and run the selected receipt action only after the save succeeds. [Receipt action definitions](../../apps/rentals/features/rentals/new/components/RentalCheckout.vue#L49) · [Checkout submit](../../apps/rentals/features/rentals/new/components/RentalCheckout.vue#L239)

This outline shows the bottom card positions and split button structure. Bind the content and state to the owning form.

```vue
<div class="grid items-start gap-4 lg:grid-cols-3">
  <UCard class="lg:col-span-2">
    <h2 class="mb-4 text-base font-semibold">Notes</h2>
    <div class="grid gap-4 sm:grid-cols-2">
      <UFormGroup label="Customer notes">
        <UTextarea v-model="customerNotes" :rows="3" maxlength="5000" />
      </UFormGroup>
      <UFormGroup label="Terms and conditions">
        <UTextarea v-model="termsAndConditions" :rows="3" maxlength="10000" />
      </UFormGroup>
    </div>
  </UCard>
  <UCard>
    <div class="space-y-4 text-sm">
      <div class="flex justify-between gap-3"><span class="text-gray-500">Subtotal</span><span>{{ subtotal }}</span></div>
      <!-- The owning workflow's discounts, adjustments, tax and deposit rows. -->
      <div class="flex justify-between gap-3 border-t border-gray-200 pt-4 text-xl font-semibold tabular-nums dark:border-gray-700">
        <span>Total</span><span>{{ total }}</span>
      </div>
    </div>
  </UCard>
</div>
<UAlert v-if="error" color="red" :description="error" />
<div class="flex justify-start">
  <div class="flex w-full sm:w-auto">
    <UButton type="submit" color="green" block class="flex-1 rounded-r-none"
      :loading="busy" :disabled="!canSubmit || busy" :icon="actionIcon">
      {{ actionLabel }}
    </UButton>
    <UDropdown :items="receiptMenu" :disabled="busy" :popper="{ placement: 'top-end' }">
      <UButton type="button" color="green" class="rounded-l-none px-3"
        icon="i-heroicons-chevron-up" aria-label="After-payment receipt action" :disabled="busy" />
    </UDropdown>
  </div>
</div>
```

Read customer notes, terms and eligible account defaults from branch preferences when creating a document. Let the operator edit them for the current document. Open the [Preference drawer](TABLES.md#preference-drawer) from the table page. When editing a saved transaction, load its saved values and respect the feature's editing rules.

Use client validation for immediate feedback and server validation for the actual write. Keep values and explain errors after failed saves. Only show success after persistence. Update lists and details from the returned record or invalidate the affected scoped queries. Preserve existing idempotency and revision checks where the feature uses them. Recompute business totals on the server.

Draft restoration is useful for long create forms. Restore on mount under a versioned, validated key captured for the originating company and user. Respect the feature's data retention rules. Preserve edits on failure, clear a draft after save or explicit discard, and keep saved-document edits protected from stale revisions. Use an unsaved-change warning where a draft cannot be safely restored. Keep scoped drafts, browser preferences and server document data separate. [Quote draft helper](../../apps/erp/features/erp/shared/utils/quote-draft.ts)

Read the shared [control guidance](CONTROLS.md) for inputs and actions. If a change alters field defaults, draft compatibility or save behavior, update the owning form guide with the visible effect.

## Form acceptance checks

- At desktop and phone widths, verify field order, customer lookup placement, grid-only horizontal scrolling, stacked Notes and totals on mobile, and a left-aligned action below the cards. If the form has editable items, compare its empty and populated grids with the reference.
- Complete a record lookup with mouse and with keyboard. Add a line via lookup and via barcode. Enter two scans in quick succession, try a duplicate and an invalid code, and move between rows using arrows and Enter. Remove a row and verify focus lands in the right place.
- Load the form from the table with a branch selected. Confirm notes, terms and relevant accounts use saved defaults and remain editable. Change tender, check a split amount mismatch and verify the money displayed in the footer against the form's calculation.
- Open the receipt menu and select a different action. The choice updates the main label and icon. Pay through the single submit handler, check that a failed save preserves input, and confirm that success performs the chosen action once. Test disabled and pending controls while the request is active.
