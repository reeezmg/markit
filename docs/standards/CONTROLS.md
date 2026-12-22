# UI controls and feedback

Storetools pages use Vue, Nuxt UI controls and Tailwind. Match the installed components and existing app styles before adding a wrapper or custom control. Check the project configuration and the Rentals table and checkout references for supported props. [Nuxt configuration](../../nuxt.config.ts) · [Table layout](TABLES.md#table-page) · [Form layout](FORMS.md#page-and-card-order)

| Element | Default |
|---|---|
| Primary action | One prominent action per section, named for the operation, such as Save quote or New sale. Use an explicit submit button in a form. |
| Secondary action | Neutral existing button variant for Back, Cancel, Refresh and print/export. Reserve destructive styling for actions that delete or undo data. |
| Icon-only button | Accessible name and a tooltip if its meaning benefits from one. Use the app's existing icon set. |
| Input or select | Label, predictable default, consistent size and appropriate input type. Use a placeholder as an example. Put constraints and errors where the user can act on them. |
| Async operation | Show what is loading or saving, guard repeat actions and keep user input visible when practical. Give failed operations a retry path. |
| Dialog or drawer | Title, meaningful close/cancel action, predictable focus and keyboard behavior. Confirm destructive choices in plain language. |

Use existing theme tokens for primary color, spacing, borders and text. Keep light/dark contrast, keyboard focus and responsive layouts usable. Show status using text as well as color. Check the component's resolved behavior before relying on a styling prop, and update an existing shared control only when the requested change applies to its callers. A company-specific aesthetic belongs in the applicable company theme or local standard. [Standards and company preferences](README.md)

## Searchable record picker

Use the Rental billing search pattern for looking up existing customers, products or other records. The control opens a menu directly under a Nuxt `UInput` with a magnifying-glass icon. Each option has a primary label and a smaller secondary detail. For customers the detail is the phone number, and for dresses it is the barcode. Keep the menu anchored to the input, full width, scrollable and above neighboring controls. The reference uses `relative min-w-0` for the wrapper and `absolute inset-x-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-md` for the menu. [Search component](../../apps/rentals/features/rentals/new/components/RentalBillingSearch.vue)

- Debounce requests by about 250 ms and discard stale responses. Show loading, no matches and errors in the menu. Query the authorized branch and use stable record keys.
- Provide `combobox`, `listbox` and `option` semantics. Arrow keys move the highlight, Enter selects the highlighted option or sole result, Escape or focus outside closes the menu, and a click selects the result. Clear the query on selection and hand focus back to the next control when the workflow defines one.
- Use `USelect` for short fixed lists such as payment methods and discount units. Use `USelectMenu` with stable option values for table column selection. Keep any add-new action adjacent to the lookup, such as the square **Add client** icon in Rental billing. [Lookup placement](../../apps/rentals/features/rentals/new/components/RentalCheckout.vue#L279) · [Table actions](TABLES.md#table-page)

The Rental billing usage shows the component contract. The lookup returns `{ key, label, detail }` and can carry the selected record payload.

```vue
<RentalBillingSearch id="rental-dress-search" v-model="dressQuery" class="w-full sm:w-80"
  label="Search dresses" placeholder="Search dresses by name or barcode"
  empty-message="No available dresses found." :lookup="searchDresses"
  :disabled="busy" @selected="selectDress" />
```

### Lookup state and menu anatomy

| Part | Rental billing reference |
|---|---|
| Component inputs | `id`, `label`, `placeholder`, `emptyMessage`, optional `disabled`, and `lookup(query): Promise<Option[]>`. Bind the typed text with `v-model`. `selected` emits the full option so the caller can use the record ID and payload directly. |
| Search field | `UInput` with `icon="i-heroicons-magnifying-glass"`, `:loading`, `maxlength="128"`, and `autocomplete="off"`. Add a `role="combobox"` and `aria-autocomplete="list"`. Set `aria-expanded` from menu visibility. Set `aria-controls` to the stable list ID while open. |
| Opening condition | Open under a focused, enabled, nonblank input. On query or disabled-state changes, clear the old options, active index and error before the new lookup. Cancel the current timer and ignore its response once invalidated. |
| Menu and options | Menu `absolute inset-x-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-md border p-1 shadow-lg` with the theme surface. List `role="listbox"` with the derived ID. Each option is a full-width `type="button"`, `role="option"`, `aria-selected` and `rounded px-3 py-2 text-left text-sm`. Render the primary line with `font-medium` and detail with `text-xs text-gray-500`. |
| Highlight and select | Keep input focus while moving the highlight and expose it through `aria-activedescendant`. Scroll the active result into view with `block: 'nearest'`. On pointer selection, preserve focus through mousedown until click completes. On commit, close the menu, clear the input and emit the option. The parent then shows the selected customer or returns focus to the scan field. |
| Lookup status | Loading and no-match messages use `role="status"` in the menu; lookup errors use `role="alert"`. Blank input leaves the menu closed. Distinguish an empty response from a failed request. |

| Need | Control choice |
|---|---|
| Search server records as you type | Use the Rental billing `UInput` and listbox pattern. The value is selected via the emitted option and the input text remains a transient query. |
| Select one short fixed option | Use `USelect`. Examples include date mode, payment method and discount type. Match compact sizing to the toolbar or form field. |
| Select multiple stable options | Use `USelectMenu multiple value-attribute="value"` with `{ label, value }` options. The table binds visible column keys. |
| Choose an operation | Use `UDropdown` with grouped items and `type="button"` trigger. Row actions use a neutral ellipsis and `bottom-end`. The receipt split button uses an upward chevron and `top-end`. |
| Show subordinate information or a date picker | Use `UPopover`. Anchor range pickers to `bottom-start` and an amount breakdown at the right edge to `bottom-end`. |
| Apply a short batch of filters | Use `UModal` with an explicit draft, Cancel and Apply filters. View the [event rules](TABLES.md#list-data-and-event-rules) for how each control commits. |
| Edit branch-wide defaults | Use the [right-side Preference drawer](TABLES.md#preference-drawer) with a form, a scrollable body and an independent save state. |

[Picker implementation](../../apps/rentals/features/rentals/new/components/RentalBillingSearch.vue) · [Receipt action markup](../../apps/rentals/features/rentals/new/components/RentalCheckout.vue#L441)

## App navigation

Give each sidebar destination its own Nuxt page file and URL. Put navigation between app pages in the shared sidebar. Keep the page topbar for the title, company selector where applicable, and page-specific actions. Do not repeat sidebar destinations as tabs in the topbar or app shell. Use in-page tabs for views within a single page, such as a record's details and history. [App setup guide](../apps/README.md#add-a-new-internal-app)
