# storetools — Shared Components Reference

## App-owned references

- [Erp COMPONENTS.md](<../apps/erp/reference/COMPONENTS.md>)
- [Storefront COMPONENTS.md](<../apps/storefront/reference/COMPONENTS.md>)
- [Finance COMPONENTS.md](<../apps/finance/reference/COMPONENTS.md>)

## Sidebar configuration

`features/settings/sidebar/components/SettingsSidebarPreferences.vue` is the section/group/page editor for Settings → Sidebar. It edits a local draft and emits explicit saves; read-only staff and pending saves disable changes. Finance renders seven peer groups from the filtered shared menu through standard sidebar links and compact popovers. The retained `apps/finance/components/Accountant/SidebarNavigation.vue` accepts optional `allowedPaths`, but the default layout no longer mounts its outer Accounts dropdown. See [SIDEBAR.md](<SIDEBAR.md>).


Page-owned components live under `storetools/apps/<app>/features/`, with shared
host features under `storetools/features/`. App-level components can live under
`apps/<app>/components/`; shared UI remains in `storetools/components/`.
This file covers components not documented
inline in the pages topic files. See [the page map](<../ARCH-INDEX.md>) and
[directory contract](<ORGANIZATION.md>) for current source locations.

After-sales components use the app's Nuxt UI theme. `apps/erp/features/after-sales/shared/components/AfterSalesRecordTable.vue` supplies
the Sales-style list card, search/filter/action slots, column selector, sorting and
client-side pagination. `Configurations`/`RulesEditor` own structured plan editing;
`Items` uses the shared product forms and modal charge editing; the charge modal
shows its automatic company service category as a read-only field. `JobEditor` fills the
product-detail side panel with scrolling fields and a persistent invoice total/action
footer. The customer-product page owns the post-save invoice confirmation modal for
completed visits/resolved claims; deferring returns to the saved JobEditor, which keeps
its explicit invoice action. `CustomerSelect` initially lists up to 20 company-linked clients for manual
registration and searches by name/phone, with loading/error/retry states and selection
reset when the company changes.
`ProductSelector` owns product coverage selection. Bill edit keeps `InvoiceUnits`
in a toolbar dialog for existing unit history/removal. Billing and bill edit
use `apps/erp/features/erp/shared/components/BillingSerialNumbers.vue` next to Delete in the table/mobile
cards. It opens a modal for serial/delivery/installation details per covered unit
or exact returned units. Confirm updates the draft; Cancel discards modal edits.
`useBillingSerialNumbers` owns draft metadata and the existing save payload; the
standalone registration panel is absent from billing and bill edit. See [ARCH-after-sales.md](<../apps/erp/after-sales/AFTER-SALES.md>)
for data/API contracts.

Billing invoice programs are documented in [ARCH-pages-erp.md](<../apps/erp/sales/WORKFLOWS.md>): `RecurringWorkspace`
and `RetainerWorkspace` own the two pages; `ProgramCustomer` searches authorized
company-linked customers and `ProgramTemplate` edits tax-inclusive recurring lines.
`RetainerPrint` teleports an A4 print/PDF document with advance balances/history to
body, isolates it for printing and removes its Escape listener on unmount.
Recurring draft previews reuse `Quotes/PrintPreview` with INVOICE DRAFT title, Due
date label and a draft-specific footer. Quote/sales-order labels remain unchanged.

---

## Global / Layout Components

### ERP company selector placement
- `ErpPageNavbar.vue` preserves the dashboard navbar's original left title and named slots and supplies `#company-page-topbar` at the far right, after any existing right-side actions.
- Top-bar company selectors show only the dropdown, with an accessible `aria-label`; embedded/modal form selectors retain their visible field label.
- `CompanyControlPlacement.vue` moves its slot to that anchor with Vue Teleport after mount. It retains the originating component's scope and handlers, falls back to the original position when no anchor exists, and removes the teleported control when its owner unmounts. The server and initial client render both use the original position.
- `CompanyTableFilter.vue` uses that placement by default. `CompanyFormField.vue` opts in with `toolbar` for forms occupying the whole page; embedded forms, modals and slideovers omit the prop and remain inline. Salary payment/adjustment forms and the leave-balance subform keep their own selectors in the form while their page table filter moves to the navbar. Transfer confirmation keeps existing locks and transfer behavior.
- Mounted tabs can contain repeated selectors; the navbar displays one copy per existing purpose (`table` filtering or `form` ownership), without merging their state. `tests/branch-browser.ts` verifies DOM placement, navigation cleanup, independent modal scope and scoped request headers in Chrome.

### `UserDropdown.vue`
Seller-side account dropdown rendered in the sidebar footer.
- **Auth:** `useNuxtApp().$auth` (seller session)
- **Logout:** calls `authLogout()` directly; Firebase token cleanup has been removed.
- **Menu items:** Settings (`/settings`), Users (`/users`), Client (`/client`), AI Chat (opens `isChatSlideoverOpen`), Sign out. Help & Support is absent from this seller dropdown. The same shortcuts are available in expanded and compact sidebar modes.
- **Avatar:** `https://images.markit.co.in/{session.image}`
- Used in: `default.vue` layout

### `ClientDropdown.vue`
Customer-side account dropdown for the store frontend (`store` layout).
- **Auth:** `useNuxtApp().$authClient` (customer session)
- **Avatar:** DiceBear generated — random style from 9 options, seeded by client name, regenerated each render (no persistence)
- **Menu items:** View Profile (opens avatar modal inline), Help & Support, Sign out
- **Logout:** calls `authClientLogout()` + `cartStore.clearCart()`
- **Avatar modal:** shows client name/phone, `UAvatar` large version
- Used in: `store` layout

### `TeamsDropdown.vue`
Company switcher in the sidebar — lets a user with multiple companies switch between them.
- **Data:** `useFindUniqueUser` — fetches all `CompanyUser` records with their companies (including `productinput`, `variantinput`)
- **Switch company:** calls `updateCompanySession(...)` with full company config using **object syntax**, then `window.location.reload()` (50ms delay). On native (Capacitor): shows `SplashScreen` before reload
- **Company fields sent:** logo, description, thankYouNote, refundPolicy, returnPolicy, companyPhone, commissionRate, printerLabelSize, code, storeUniqueName, isTaxIncluded, isAiImage, all delivery config fields, isCostIncluded, isUserTrackIncluded, companyId, companyType, companyName, pipelineId, role, pointsValue, currency, type, address, openTime, closeTime, gstin, accHolderName, ifsc, accountNo, bankName, upiId, plan, productInputs, variantInputs
- **User fields NOT sent (preserved via session merge):** `id`, `name`, `image`, `cleanup`, `cleanupCode`, `email`
- **Admin only:** "Create company" action appears only for `session.role === 'admin'` — opens `CreateCompany.vue` modal
- Used in: `default.vue` layout

### `CreateCompany.vue`
Modal to create a new company for the logged-in user.
- **Hook:** `useCreateCompany` — creates `Company` + links current user as `CompanyUser`
- **Fields:** company name, type (buyer/seller)
- **After create:** calls `updateCompanySession({ id: res?.id, companyType: res?.type, companyName: res?.name })` (object syntax) → `router.push('/}')` (**Bug:** typo in route — `/}` instead of `/`)
- Used in: `TeamsDropdown.vue`

### `NotificationIcon.vue`
Bell icon with unread badge in the navbar. Opens a popover with notifications inline.
- **Data:** `useNotifications()` composable — `notifications`, `unreadCount`, `markAsRead`, `markAllAsRead`, `typeConfigs`, `getAction`, `isLoading`, `isConnected`
- **Role filter:** non-admin users cannot see `BILL_CREATED` notifications
- **Filter bar:** shown only if `availableFilters.length > 2`; filters by type or `all`/`unread`
- **Notification row:** icon (from `typeConfigs`), title, message (expands on hover), relative time, action button
- **Connection indicator:** red pulsing dot when `!isConnected`
- **"View all":** closes popover, opens `NotificationsSlideover`
- **Bug:** `console.log(session?.role)` fires on component mount
- Used in: `default.vue` layout, `landing.vue` (wrapped in `<ClientOnly>`)

### `NotificationsSlideover.vue`
Full notification list in a `UDashboardSlideover`.
- **Data:** same `useNotifications()` composable
- **Click:** marks as read + navigates to `notification.actionPath` if present
- **Re-render key:** `notificationsVersion` increments when `notifications.length` changes — forces full re-render of list
- Used in: `NotificationIcon.vue` (triggered via `isNotificationsSlideoverOpen`)

### `HelpSlideover.vue`
Not read — assumed to be a Nuxt UI starter template stub (triggered by `isHelpSlideoverOpen` from `useDashboard()`).

---

## Print / Barcode Components

### Shared document designer
`PrinterDesignerWorkspace.vue` supplies the focus-contained fullscreen shell for quotes,
sales orders, labels and receipts. `apps/erp/features/erp/shared/components/DocumentDesignerTools.vue` owns template application,
paper presets and the custom-section form; `TableProperties.vue` and `ColumnWidth.vue` share table geometry and column sizing;
`TextProperties.vue` edits heading/list/border
content; `CanvasToolbar.vue` owns zoom presets/buttons and fit. Adapters supply validated
templates, supported paper choices and live data. `apps/erp/features/erp/shared/utils/document-designer-sections.ts`
centralizes reorder/deep-copy/delete with per-document limits/protected sections;
`designer-history.ts` groups local undo transactions. Renderers remain document-specific
to preserve flowing quote tables and fixed/thermal printer geometry. Stored data stays
in the existing company preference JSON; no executable HTML is accepted.


### `ThermalReceipt.vue`
Invoice-mode data includes its due date, terms, Subject and receipt-derived
received/balance values. `invoiceDocumentLines` adds these to original HTML/PDF
fallbacks and every custom design through `print-template-renderer.client.ts`.
Invoice UPI requests use the current balance and are hidden once paid. Shared PDF
links keep the uploaded snapshot; regenerate a PDF after subsequent collections.
Custom receipt designs are rendered through `PrintTemplateReceipt.vue`; the original layout below is used when no receipt default is selected. Bill receipt API data includes the owning company's template and `companyId`, so cross-store previews do not use the viewer's default company. Locally built print payloads load their company default through the settings API. Rendering failures are displayed rather than silently changing the design.
Saved receipt reads also include sizes, return signs, unit visibility, coupon/redemption
amounts, current available points and vouchers earned from that company-owned bill.
`receipt-entry-amounts.ts` shares signed row values and totals between new billing,
bill edit and reprints; returns reduce quantities, amounts and line savings. Original
HTML and standalone no-tax exports use the shared discount/adjustment savings, and
invoice/notes footers use the same Subject, payment terms and customer text.
Renders a thermal receipt for printing. Used by `apps/erp/pages/receipt/[id].vue` and the `usePrint` composable.
- **Props:** `data: any` — receipt payload from `GET /api/billSale/receipt`
- **Layout:** 90mm wide, monospace font, dashed borders — matches typical 80mm thermal paper
- **Sections:** store name + address + GSTIN, invoice info + client, line items table (SL/Description/QTY/MRP/DISC/VALUE) with an optional UNIT column when the selected billing units include more than one value, totals row, round-off, GRAND TOTAL, savings box, footer (thankYouNote, returnPolicy, refundPolicy, phone). HSN and tax render as compact metadata below the description.
- Product descriptions stay on one line and use CSS ellipsis when they exceed the description column. The item rows and totals use the same six-column grid (seven with UNIT), right-aligned tabular numeric cells, and totals map directly beneath QTY/MRP/DISC/VALUE.
- **Print CSS:** removes border + scale transform during `@media print`

## Settings Components

### `features/settings/index/components/SettingsDeleteAccountModal.vue`
Modal to delete the current account.
- **State:** `v-model` boolean prop
- **Delete action:** `onDelete()` — **stub only**: runs a 2-second `setTimeout` then shows a toast saying "Your account has been deleted" but **does NOT actually delete anything** (no API call, no hook). The button closes the modal after the timeout.
- **Status:** Unimplemented — UI stub only

### `features/settings/shared/components/SettingsMembersForm.vue` / `SettingsMembersList.vue`
Retained Nuxt UI starter components. The former `pages/settings/members.vue` route
is absent and is not a current settings tab; these files do not establish a working
member-management API. See [SETTINGS.md](<../shared/settings/SETTINGS.md>), historical members route.

---

## Nuxt UI Template Stubs (Unused)

The unused Unovis sample chart and its server placeholder were removed together with
the `@unovis/vue` and `@unovis/ts` packages. Active dashboard/report charts use their existing chart libraries.

These components are from the Nuxt UI Pro dashboard starter template and are **not connected to real data**:

| Component | Content |
|---|---|
| `features/home/shared/components/HomeSales.vue` | Hardcoded list of 4 fake sales (Jordan Brown, etc.) — static mock data, USD prices |
| `features/home/shared/components/HomeCountries.vue` | Template countries list stub |
| `features/home/shared/components/HomeDateRangePicker.vue` | Date range picker wrapper |
| `features/home/shared/components/HomePeriodSelect.vue` | Period selector stub |
| `features/notifications/shared/components/InboxList.vue` | Messaging inbox list — uses messaging `$client` subscriptions, `Mail` type from `~/types` |
| `features/notifications/shared/components/InboxMail.vue` | Mail detail view stub |
| `features/notifications/shared/components/InboxConversation.vue` | Conversation thread stub |
| `features/notifications/shared/components/InboxMessage.vue` | Single message bubble stub |
| `features/blogs/shared/components/BlogCTACustomerCTA.vue` | Static CTA component for blog pages |
| `features/blogs/what_is_try_n_buy/components/BlogCTAStoreCTA.vue` | Static CTA for blog — used in `blogs/what_is_try_n_buy.vue` |
| `features/marketplace/index/components/CompanyCard.vue` | Company card used in `pages/marketplace.vue` |
| `features/settings/index/components/ColorPicker.vue` | Color picker component |
| `features/settings/index/components/ColorPickerPill.vue` | Color swatch pill |
| `Steps.vue` | Multi-step progress indicator stub |

> **Note:** Inbox `$client` calls are messaging subscriptions/queries (`onOnlineUsers`,
> `getOnlineUsers`, typing and message operations); they do not import the removed
> ElectricSQL/PGlite composables.

---

## Shared Utility Components

### `DatePicker.vue`
v-calendar date picker wrapper with Nuxt UI theming.
- **Library:** `v-calendar` (`DatePicker as VCalendarDatePicker`)
- **Modes:** if `modelValue` has `start` + `end` → range mode (`v-model.range`), else single date
- **Responsive:** 2-column layout on desktop, 1-column on mobile (`window.innerWidth < 640`)
- **Config:** transparent, borderless, primary color, first day of week = Monday (2)
- **Emits:** `update:model-value`, `close` (on day click)
- Used throughout: sales filters, accounts ledger, reports, order filters

### `features/settings/store/components/MapLocationPicker.vue`
Google Maps location picker with text search and GPS.
- **Map:** Google Maps JS API (`mapId: 85423aee1b59e235e896d3e7`), draggable marker, click-to-place
- **Search:** `USlideover` with text input → Google Places `textSearch` (biased to India bounding box) → `getDetails` on selection
- **GPS:** Requested from the location button with a bounded wait; denied/unsupported location displays an inline error. `navigator.geolocation.getCurrentPosition` → centers map + reverse geocode via `Geocoder`
- **Pre-fill:** Uses finite saved session coordinates, including zero. Missing address/coordinates keeps the overview without requesting location automatically.
- **Emits:** `locationSelected({ lat, lng, name, formattedAddress, street, locality, city, state, pincode, placeId })`
- **API key:** Existing browser key is embedded in the component; required Google services/configuration must be available.
- Used in: `pages/settings/store.vue` (address section)

MapLocationPicker displays an inline address-service failure when reverse geocoding fails, distinguishes an empty result from service unavailability, and clears the error on retry. The existing Maps project reported that billing must be enabled; this code change does not enable Cloud billing.
