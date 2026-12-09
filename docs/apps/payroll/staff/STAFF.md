### Users (`/users`)

**Files:**
- `apps/payroll/pages/users/index.vue` — split user management view (table/list + detail tabs)
- `apps/payroll/features/users/shared/components/UsersForm.vue` — basic form stub (not used in main flow; inline form in index.vue is used instead)
- `apps/erp/features/reports/users/components/UsersReportTable.vue` — user performance report table with expandable entry rows
- `apps/erp/features/reports/users/components/UsersReportChart.vue` — user performance chart
- `apps/payroll/server/api/user/report.get.ts` — user report API
- `apps/payroll/server/api/getuser.get.ts` — lightweight user list API (used by userStore)
- `apps/payroll/stores/user.ts` — Pinia store for global user list
- `apps/payroll/server/api/users/add.post.ts` + `server/utils/add-company-user.ts` — transactional account reuse and staff membership creation/restoration

**ZenStack hooks used:**
`useFindManyCompanyUser`, `useCountCompanyUser`, `useUpdateCompanyUser`, `useFindManyEntry`, `useCountEntry`, `useFindManyExpense`, `useCountExpense`, `useFindManyExpenseCategory`

**Tables touched:** `company_users`, `users`, `entries` (for sales detail), `expenses` (for expense detail)

---

#### Company scope across Users

- All Users pages (`index`, `attendance`, `shift`, `holidays`, `salary`, `credit-bills`, `ledger`) use page-local scope. Table filters never write the auth session or switch the sidebar company.
- `CompanyTableFilter` controls combined reads; `CompanyFormField` controls the form owner independently. New modals default to the active head office; edit modals select the stored owner. Staff, shift and bank options use exact form-company reads.
- `server/utils/companyListHandler.ts` fans out existing SQL ledger, credit-bill, salary-dues and holiday calculations across authorized companies, annotating rows with `companyId`, `companyName`, and `scopeKey`. Calculations and running balances stay separate per company/user.
- Payroll cycle detail resolves its stored company through `/api/organization/context`. Downloads from the main staff detail explicitly request that membership's company.
- Generated CompanyUser mutations protect the last active admin inside a serializable transaction; final settlement also protects the last admin. `/api/getuser` validates company access.
- `companyTransfer.ts` supports staff membership, shifts, attendance requests, salary configuration, payroll cycles and payments. Staff transfers move dependent records, preserve the shared User identity, allocate a destination staff code and clear delegated access. An existing destination staff membership, moving the current active membership, or removing the source's last active admin is rejected.
- Payroll scalar links to payments, cycle lines and money transactions are explicitly discovered. Destination staff/bank mappings are required, linked documents require confirmation, and all writes and ledger recalculations are transactional.

#### User Management (`index.vue`)
- Lists `CompanyUser` memberships through `useCompanyScope('table')`: head-office admins default to the head office and active direct branches, with a local Company / branch filter; branches remain single-company. Rows use company/user composite keys. The list is filtered by name search + status, paginated; related `User.cleanup = true` accounts are excluded from the table/count
- **Left panel behavior:** pre-selection shows table layout; after selecting a user, left panel switches to WhatsApp-style compact list rows (`name` on top, smaller `ROLE - code` below)
- **Layout:** two-pane bordered layout (`left user panel + right detail panel`) with responsive width change when a user is selected
- **Table columns:** `Name`, `Email`, `Phone`, `Code`, `Role`, `Status`, `Actions`
- **Add user:** calls `POST /api/users/add` in the selected form company. The server requires admin/manager access (only admins may add admins), trims/lowercases email and looks up the shared User case-insensitively under a `user-email:<email>` advisory lock.
  - Existing user → creates a `CompanyUser` without changing the shared credentials; an existing non-deleted membership returns 409 with instructions to edit it.
  - Deleted membership → restores that same `CompanyUser`, retaining its code, opening balance and history.
  - New user → creates a lowercase-email `User` with password = `hash(normalized email)` as default + `CompanyUser`.
  - Company counter allocation and identity/membership changes share one transaction. The page invalidates CompanyUser queries after success. Email is read-only in the edit form.
- **Edit:** updates `CompanyUser.name`, `CompanyUser.role`, and optional `CompanyUser.phone`
- **Delete:** soft delete — sets `deleted: true, status: false` on `CompanyUser`. Safety: cannot delete last admin. If deleting self → calls `authLogout()`
- **Toggle status:** flips `CompanyUser.status` individually via `useUpdateCompanyUser`
- **Per-row actions:** edit/delete via dropdown in both table mode and compact list mode
- **Detail panel tabs:** `Sales` and `Expenses` rendered in `UCard` blocks with filter header, table body, and footer pagination
- **Sales tab:** `useFindManyEntry` + `useCountEntry` filtered by `companyUser.userId` + `bill.createdAt` date range + optional search (name/category). Includes `category.name` and `bill.discount`/`paymentMethod`/`paymentStatus`. Columns: Category, Product, Rate, Qty, Value
- **Expenses tab:** `useFindManyExpense` + `useCountExpense` filtered by `userId` + date range + optional search + status/category filters. Uses `useFindManyExpenseCategory` for filter dropdown. Columns: Date, Category, Note, Payment, Amount, Status

**Roles:** `admin | manager | biller | accountant | investor | user`

Investments can select an existing active CompanyUser (preserving its role) or create
a User and CompanyUser with role `investor` in the same transaction as the investor
profile. Fresh investment-created users receive a random password hash and use
Forgot password to establish credentials. The new role does not grant Accountant
management access. The Users role selector also includes Investor.

**Add user flow:**
1. Enter email → `/api/users/add` validates and normalizes the email server-side; the page also normalizes it on blur/submit.
2. The server reuses the global User by normalized email, creates or restores the company membership, and rejects an already-linked non-deleted user. `users` has no name column; names belong to `company_users`.
3. Password defaults to hashed lowercase email only for new users; existing credentials are preserved. Generated User creation/email changes are blocked by `organizationModelScope.ts`, including nested/bulk creation.

4. Modal also accepts optional phone number and stores it on `CompanyUser.phone`

**Delete (soft delete):** `UpdateCompanyUser({ deleted: true, status: false })`
- **Admin safety check:** counts active admins — blocks delete if this is the last admin
- If deleting self → calls `authLogout()` after delete

**Role change:** `UpdateCompanyUser({ role: newRole })` — also triggers `updateSession()` to reflect new role in session

---

#### `GET /api/getuser` — Global User List
- Fetches all non-cleanup `CompanyUser` rows for a `companyId` with `user.email` and `user.image` (`user.cleanup = false`)
- Returns: `[{ id, code, name, email, image }]`
- Used by `userStore` to maintain a persisted global user list for quick lookups (e.g. who made a bill)
- Requires `assertCompanyAccess(event, companyId)` before reading staff; the query company must be accessible to the authenticated user.
- Quote Prepared by uses this endpoint with the editor's exact selected company;
  it filters the returned active users locally by name, code or email and saves
  the selected display name in the quote's existing `salesperson` text field.

---

#### `GET /api/user/report` — User Performance Report
- Authenticated (requires `session.companyId`)
- Fetches `entries` with optional date range filter (via `bill.createdAt`)
- Includes `bill.discount` and `entry.return` fields for accurate calculation
- Groups entries by `companyUser.name` → returns `{ labels, countData, salesData, entryGroups }`
- **Bill-level discount proration:** entries grouped by `billId`; for each bill, the bill-level discount is distributed across non-return entries proportional to their value share. Discount is interpreted as: negative = flat amount, positive = percentage of sales total. Discount is capped at `salesValueTotal` to prevent negative net values.
- **Return handling:** return entries are included as negative values in both `entryGroups` and `salesData`
- `salesData` values are rounded to 2 decimal places
- Used in Reports > Users page

---

#### `userStore` (Pinia — `apps/payroll/stores/user.ts`)
- Persisted to localStorage (`key: 'users'`, picks only `users` array)
- Fetches from `GET /api/getuser` via `config.public.prismaUrl`
- Methods: `fetchUsers(companyId)`, `getuserById(id)`, `getuserByCode(code)`
- Refreshed after any user add/delete operation
- Used across the app to resolve user name/email from id or code (e.g. in bills, entries)

---

### Server-rendered staff data

Attendance, holiday and salary pages await company-access readiness before creating their queries. Salary assignment queries share an initial Nuxt-state timestamp during hydration and refresh that timestamp after mounting, so a new client timestamp does not discard the SSR query cache.
