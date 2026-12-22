# Sidebar section and page settings

ERP's Products group includes **Stock transfers** (`/products/transfers`) only for
admin sessions with active head-office `allStores` capability; simplified menus
show the link beside Products. Other sidebar sections and ordinary branch sessions
omit it. The existing visibility preferences still apply. APIs independently
recheck database head-office membership and organization ownership.

`pages/settings/sidebar.vue` adds **Settings → Sidebar**, retaining the existing
authorized `entryCompany` settings scope. Administrators and managers select ERP,
Finance, Payroll, CRM, Storetools (the existing storefront tools), Connect and Rentals, plus individual pages
within each section. `features/settings/sidebar/components/SettingsSidebarPreferences.vue` provides search,
section toggles, grouped page checkboxes, select/clear, Show all, Hide all and save.
Other members can inspect settings but cannot save them. Connect includes separate
WhatsApp Business and Instagram pages for administrators and managers. Both use
the existing section/page preferences and company scope.

Sidebar Settings lists the full Rentals page catalog for the selected branch.
The live sidebar uses the intersection of those saved choices and the staff
member's Rentals page grants. Rentals opens the combined bookings table and its **New rental**
action opens Billing for staff with checkout access. [Rental permissions](../apps/rentals/workflow/RENTALS.md#sidebar-and-staff-access)

`utils/app-settings.ts` registers the app-owned `settings.manifest.ts` files. The
registry supplies sidebar labels, icons, ordering, route matching and default
visibility. Both Sidebar Settings and the live layout call `utils/sidebar-menu.ts`.
It dispatches to the manifest menu for Rentals, CRM and Connect and retains
the existing shared menu builders for ERP, Finance, Payroll and Storetools. New
sections can implement their menu entirely in their manifest. ERP omits
the top-level Client and global Settings groups. The seller user dropdown provides
Settings (`/settings`), Users (`/users`), Client (`/client`), AI Chat and Sign out;
Help & Support is omitted. These global shortcuts remain available even when
company sidebar preferences hide all sections. Each app exposes its own Settings destination. The user menu opens common Settings. Existing plan, role,
invoicing, after-sales and staff-tracking gates run before presentation filtering in
the live sidebar. Sidebar Settings lists all eight Sales pages so managers can
configure their visibility while invoicing is off. The settings page indicates
when invoicing is off and links authorized staff to ERP Workflows for the selected
company. The live sidebar applies the invoicing gate and saved page choices together.
Finance appears immediately after ERP with a banknotes icon. Its seven top-level
groups are Accounts, Journals, Planning and controls, Fixed assets, Setup,
Investments and Loans. Party accounts is a direct link immediately after Accounts.
Settings appears after Loans for accounting roles. The Finance navigation catalog
in `apps/finance/utils/accountant-navigation.ts` supplies Accounts through Setup,
including Party accounts. Each entry has a stable ID and icon.
Investments contains Overview, Investors, Capital, Allocate profit, Profit payouts
and Settings; Loans contains Loan accounts, Repayments, Settings and Earlier history.
The accounting groups remain restricted to admin, manager and accountant roles.
Existing route URLs, company scopes, plan gates and saved hidden-page URL keys are
unchanged; empty groups disappear after filtering. These groups are absent from ERP.

Payroll follows Finance with an identification icon. It groups the existing Users
links into Staff (Staff list), Payroll (Salary, Credit Bills, User Ledger), and
Attendance & shifts (Attendance, Holiday, Shift). Free/lite retain their existing
Staff list link; full menus retain all seven entries. Empty groups are omitted.
`/users` and its descendants, including salary cycle and leave pages, select Payroll.
The Users shell keeps its URL and now displays the Payroll title. Staff links no
longer appear in ERP.

The active company's sidebar intersects its permitted menu with the saved settings;
editing a branch changes only that branch's preferences and never the login cookie.
After-sales appears only in ERP, immediately below Expense when the after-sales
workflow is enabled. The Storetools/ecommerce section omits this group.

`utils/sidebar-navigation.ts` owns versioned normalization, stable path/query page
keys and recursive filtering. A disabled section or empty filtered group disappears.
Parent destinations follow the first selected child when their original destination
is unavailable. Each section has independent choices, including shared Settings
routes. CRM's client link retains `?from=crm` as part of its page key;
`entryCompany` is context and is excluded from page keys. Existing page selections
remain saved while a section/workflow is disabled. Newly available pages default to
visible unless their saved page key was explicitly hidden.

Expanded and collapsed layout sections use the same filtered menu. With zero or one
available section, the entire switcher header is omitted in both modes; a sole
section's pages remain visible automatically. With multiple sections, the expanded
sidebar shows section icons in a horizontal strip that wraps when the available width cannot fit them.
Each icon has a tooltip and accessible section name, a 40px-high click target (32–40px wide in the expanded strip), and an
orange underline for the active section. Left/Right and Home/End select sections;
only the active icon is a Tab stop, with a visible keyboard focus ring.
Collapsed sections use the same icons in a centered vertical column with an active
left marker, Up/Down and Home/End selection. Only enabled, nonempty sections appear.
Empty switchers are hidden. Switching sections starts the new link list at the top
in both sidebar modes.
Expanded Finance uses the standard `UDashboardSidebarLinks` for each peer group;
the group containing the current page opens automatically. Collapsed Finance gives
each group its own icon and scrollable page popover. The Party accounts icon opens
the page directly. Active icon matching for groups includes
child routes and nested pages. Both modes consume the same filtered menu, so hidden
pages and empty groups stay hidden. The retained
`apps/finance/components/Accountant/SidebarNavigation.vue` component is no longer
mounted by the default layout.
Route-based section selection falls back to the first nonempty enabled section.
`layouts/default.vue` keeps the selected section in company-keyed Nuxt state so
layout remounts retain the choice. CRM routes (including `/client?from=crm`),
Connect, Rentals, after-sales and Storetools-specific routes select their owning section.
`/accountant`, `/accounts` archive routes, `/investments` and `/loans`, including
their descendants, select Finance.
Shared Settings and plain `/client` destinations preserve the originating section;
`/client?from=crm` explicitly selects CRM, while `/users` selects Payroll.
refreshing preferences on the same route does not reset an enabled selection.
Disabling the selected section still falls back to an available section.
When all sections/pages are hidden, the user-menu Settings, Users and Client links remain available
in both sidebar modes. Hiding navigation changes presentation only; existing route
and API authorization remains responsible for access. Keyboard shortcuts and direct
links retain their existing behavior.

`useSidebarPreferences` shares company-keyed reactive values between layout and
Settings. Saving updates the edited company immediately. Read generations and local
save revisions prevent an older GET or another company's response replacing a saved
value. Requests use the authorized company header; SSR uses the request fetcher.
Settings displays loading/save failures and offers reload. Companies without saved
preferences have ERP, Finance and Payroll enabled. CRM, Storetools, Connect and Rentals default to false.
Rentals is available to administrators and managers. Older preferences without its key get the same default.
Explicit saved section flags override these defaults, so company exceptions persist
without hard-coded merchant names or IDs in application behavior.
Older version-1 JSON missing `finance` is normalized in memory: Finance inherits
ERP's enabled flag and its hidden `/accountant`, `/accounts`, `/investments` and
`/loans` page keys. JSON missing `payroll` independently inherits ERP visibility
and hidden `/users` page keys. Unrelated ERP choices stay in ERP. Explicit Finance
and Payroll settings win; normalization preserves the revision and performs no
database write.

`GET /api/settings/sidebar-navigation` reads preferences without initializing data.
`PUT` requires a live originating membership, admin/manager role, authorized selected
company and same-origin request. A company row lock serializes saves. Optimistic JSON
revision checks return 409 for stale edits; previous JSON is backed up before the
replacement is written, all in one transaction. Generic generated preference APIs
reject creation, update or deletion of the reserved `sidebar-navigation` namespace,
including its backup.

Persistence uses existing `general_preferences` rows with
`page_name='sidebar-navigation'`, `preference_key='defaults'` and `defaults-backup`.
JSON is `{version:1,revision,sections:{erp,finance,payroll,crm,storefront,connect,rentals}}`. Section values
are `{enabled,hiddenPages}`. The physical `storefront` key remains stable while its
visible section label is Storetools. The authoritative GeneralPreference contract
is recorded in `schema.zmodel`. No database schema change or migration is required.

Focused verification lives in `tests/sidebar-navigation.test.ts` and
`tests/sidebar-navigation-browser.html`. The browser fixture mounts the real layout,
settings editor, shared composable and seller user dropdown with presentation
stubs and mocked HTTP. Finance checks cover seven peer groups, the direct Party
accounts link in both modes, independent compact icons, active nested routes and
hidden-page/empty-group filtering. Firebase/Capacitor push mocks were removed with push support; the fixture calls no live logout services. It checks all 63 nonempty section combinations at sidebar
widths 200, 250 and 300px in both modes, including single-row icon placement, accessible names, section selection,
collapsed icon bounds, centering and keyboard selection. It does not send customer messages or modify live
data. The browser runner's `--preview` option displays one to seven section counts for
visual inspection; `PRINT_TEST_SCREENSHOT` optionally captures that fixture.

Run `npm run test:sidebar-navigation` and `npm run test:sidebar-navigation:mobile`.
The 19 November 2026 verification passed all six focused scenarios, desktop/mobile
browser journeys, 139 Vue compilation checks and a comparison preserving 288
existing plan/role/workflow menu combinations. Catalog generation/checks passed.
The initial settings implementation performed no live database writes. Authorized
company-default data updates are recorded separately in the sidebar verification
artifact. No database schema changes are needed or performed.
