# Expenses

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

## Expense parties (2026-10-12)

`apps/erp/features/erp/expenses/shared/components/ExpensePartySelect.vue` is shared by quick-add and edit. Its searchable menu has
Users, Distributors and Clients headings and one optional selection. The scoped
`GET /api/accounts/expense-parties` endpoint reads company memberships; writes
validate and lock that membership and category in the source transaction.
`from_id` remains the staff link; the local `schema.zmodel` adds nullable
`distributor_id` and `client_id` relations to company memberships. At most one
party is allowed. These fields were synchronized to the authorized `.env` test
database on 2026-10-21 through the zmodel/generate/db-push workflow. Other database
deployments require their own authorized schema release before using the APIs.

Expense lists/search/exports display Party and accept typed `partyKeys`; legacy
`userIds` remain supported. Edit uses `expenseDate`, preserving the document date.
`server/utils/expense-party.ts` invalidates the native source signature on a
party-only edit so native posting checks its date locks and refreshes the journal.
The expense APIs enrich the current journal lines with the selected party ID and
name. The prepared `20261221130000_expense_posting_party` migration carries
the same party through native posting, including imports and rebuilds. For a
distributor it also saves the ID in the journal line's distributor field.
Linked distributor-payment expenses resolve their party from DP, are edited/deleted
through Payments, and never create an extra expense journal. Expenses invalidate
the Accountant query cache and refresh open distributor Accounts views.

## `apps/erp/pages/erp/recurring-expenses.vue` — Recurring Expense

Branch administrators grant viewing, editing, pause/resume, and manual generation
separately. An edit that changes an existing schedule's active state requires the
pause/resume grant. Scheduled generation uses the company's saved schedules and
still creates pending expenses.

The sidebar's Expense group contains Daily Expense (the existing `/erp/expenses`
page) and Recurring Expense. Both links are available in the ERP sidebar on all plans.
Recurring Expense uses a form company scope, scoped raw-pg APIs and existing category,
tax-recovery and Accountant-connection components. Users can add/edit fixed monthly
schedules, pause/resume them, and generate due entries for the selected company.
Existing expenses are edited/paid on Daily Expense. Variable bills are entered there
manually; recurring schedules require a fixed positive amount. There is no automatic payment.

`apps/erp/server/features/erp/recurring-expenses/recurring-expenses.ts` runs one occurrence per transaction with row locks,
`SKIP LOCKED`, and a unique schedule/date receipt. It reserves the expense counter,
inserts a Pending expense including tax recovery and company currency, links the receipt,
and advances the date atomically with existing deferred accounting triggers. No cash
ledger movement occurs until paid. Accountant accruals require ERP integration enabled.
Failed accounting/category checks retain the due date and show an error; other schedules
continue. The original day survives short months (Jan 31 -> Feb 28 -> Mar 31).
Resuming catches up missed dates; editing the next date intentionally skips periods.
Dates cannot be edited to/before the latest generated occurrence.

Vercel calls `GET /api/cron/recurring-expenses` daily at `30 0 * * *` (06:00 India time).
Due-date comparisons use Asia/Kolkata's UTC+05:30 calendar. The handler requires a
`CRON_SECRET` of at least 16 characters and bearer authentication; responses are not cached.
Each run handles at most 200 occurrences, with a 40-second loop budget and SQL/lock
timeouts. Nitro's Vercel function duration is 60 seconds. Remaining work catches up on
later runs or via Generate due expenses. The existing five-minute marketing cron remains.

Setup: the owner pushes the updated schema to the development database, then to
production when ready. There is no separate recurring-expense installer command.
Configure the production `CRON_SECRET`, then
deploy with Storetools as the Vercel root. Do not replace an existing marketing secret.
Vercel scheduling/authentication reference: https://vercel.com/docs/cron-jobs/manage-cron-jobs.
The existing marketing schedule requires a plan supporting more-than-daily runs.
Tests: `npm run test:recurring-expenses` validates dates/money and tests concurrent runs,
catch-up, deleted occurrences, deferred-commit rollback, company boundaries, CRUD handlers
and cron authentication in a temporary database schema. No production records are changed.
This integration suite creates a schema. Under the current repository no-DDL policy,
do not run it as part of ordinary feature validation; use the pure date/money checks
and in-memory service/browser tests until separately authorized database work is scoped.

## `apps/erp/pages/erp/expenses.vue` — Daily Expense

Branch grants control expense viewing, creation, editing, deletion, payments and
category maintenance. The edit form displays the current status. The bulk status
menu applies approval or pending states to expenses without active payments.

Use **Payments** on a pending expense row to record a dated full or partial
payment from an active cash or bank account. The original expense stays accrued
in Accounts Payable, and the payment voucher debits Accounts Payable and credits
the selected account. The expense becomes Paid when the balance reaches zero.
**Remove payment** records a dated reversal voucher and puts the expense back
in Pending with the restored balance. Both vouchers retain the original party.
The [expense payment endpoint](../../../../apps/finance/server/api/accounts/expenses/payment.ts)
uses the selected branch and requires the Expense settlement grant. Recording
requires the native expense settlement posting migration. An expense originally
entered as paid has no separate payment voucher in this workflow. Distributor
payments are managed through the distributor payment source.

**Fully raw-pg endpoints + TanStack Query on the client — no ZenStack hooks.** All reads/writes go through `/api/accounts/expense*` + `/api/accounts/company-users` (see API table above), but the list is cached and the writes are optimistic via `apps/erp/features/erp/expenses/shared/composables/useExpenses.ts` (`@tanstack/vue-query`).

- `apps/erp/features/erp/expenses/shared/composables/useExpenses.ts`:
  - `useExpenseList(params)` — `useQuery` keyed `['expenses','list', <params>]`, `placeholderData: prev` (keeps the page visible while refetching), `enabled` on `companyId`. Returns `rows`/`total`/`isLoading`/`refresh`.
  - `useExpenseMutations()` — `create`/`update`/`remove`/`status` `useMutation`s with **optimistic cache writes**: `onMutate` snapshots all `['expenses','list']` variants and patches them (create prepends a temp row + `total+1`; update merges fields by id; delete filters by id; status sets the field), `onError` restores the snapshot (**row removed on DB failure**), `onSettled` fire-and-forget `invalidateQueries(['expenses'])` to reconcile. Every mutation is gated by an `navigator.onLine` check that toasts "No internet connection" and aborts when **offline**. Exposes `creating`/`updating` (`isPending`) for spinners and `createExpense`/`updateExpense`/`deleteExpense`/`updateStatus` wrappers returning a success boolean.
- Parent `expenses.vue` calls the mutation wrappers (`createExpense` → resets the quick-add on success; `updateExpense` → closes the modal on success; `deleteExpense`). No manual `listRef.refresh()` — the cache invalidation drives the list.
- Sub-components:
  - `apps/erp/features/erp/expenses/shared/components/ExpenseQuickAdd.vue` — **inline quick-add bar** (replaced the old add modal). Rendered **below the KPI summary cards** via `ExpenseList`'s `#quick-add` slot (parent passes the component into the slot, so `ref`/`@create` stay in `expenses.vue` scope). Horizontal field row (date/category/party/amount/payment/status/note) + an Add button. Add is optimistic (the row appears instantly via the cache), and the parent clears the form (`quickAddRef.reset()`) **only after the create succeeds** (`await createExpense`); on failure (validation/DB error, or offline) the optimistic row is rolled back and the inputs are kept so the user can fix and retry. The Add button shows a **`loading` spinner** (`creating` = `create.isPending`) while the create is in flight (`submit` no-ops if already loading), since the inputs stay populated until the server confirms. Error toasts show the clean server `statusMessage` via `errMessage(err)` (data.statusMessage → data.message → message), not ofetch's verbose `[POST] "/url": 400 …` string. Emits `create` with the form payload. Stores status as title-case (`Paid`/`Pending`/…) so table badges/filters match. The **Category select mirrors `apps/erp/pages/erp/billing.vue`** — `multiple` + `searchable` + `creatable`, `v-model` an array — so clicking the selected option toggles it off (deselect) natively. Since an expense has one category, `handleCategoryChange` keeps only the most-recently-picked option (`form.category` is a 1-element array; `submit` reads `form.category[0]`). Payment and Status use the same single-item `multiple` pattern (`form.paymentMode[0]`, `form.status[0]` via `coerceSingleSelection`); Party uses the grouped single-selection popover so any select's option can be toggled off while still holding one active value. **Category, Party, Payment and Status are searchable** — a non-searchable `multiple` Listbox does **not** close on programmatic focus-out (it stays stuck open), whereas the searchable Combobox does; Category is additionally `creatable`. **On pick, every select closes its menu and advances focus to the next field** via `advanceFromSelect(wrapper)` — it focuses the next field's element (which also closes the open Combobox through focus-out), counting only each select's trigger button as a field so an open panel's search input isn't treated as "next". (Earlier attempts — one-way binding for click-to-deselect, then `closeSelect`, then per-select reset `#hint` icons — were all dropped in favor of this billing-style approach.)
    - **Layout:** `grid grid-cols-2 sm:grid-cols-4` → 2 rows × 4 columns (Date/Category/User/Amount; Payment/Status/Note/Add).
    - **Keyboard** (`@keydown.capture` handler so it pre-empts HeadlessUI): ← / → / ↑ / ↓ traverse fields via a geometric nearest-neighbor search (`findFocusableNeighbor`, adapted from `apps/erp/pages/products/add.vue`), so ↑ / ↓ move between the two grid rows and ← / → move within a row (caret-edge aware for text inputs; `number`/`date` always traverse, ← / → fall back to doc order at row edges). On a **closed** select, ↑ / ↓ navigate rows — the capture handler `stopPropagation`s to block the native arrow-to-open; menus open only via **Enter / Space / click**. Only an **open** menu keeps native ↑ / ↓ for option highlighting. Each `USelectMenu` is wrapped in `<div ref="...">`; open menu + ← / → closes it via `wrapper.querySelector('button')` (focus + click) and keeps focus on the trigger; after an option is picked `advanceFromSelect` moves focus to the next field (closing the menu via focus-out) — mirrors `apps/erp/pages/erp/billing.vue` (`movecatgeory`). On mount focus goes to the Category select; Enter in inputs advances to the next field (via `onInputEnter`, bound to **`@keydown.enter.prevent`** — not `keyup`, so the Enter that *picks* a select option doesn't also fire the next input's handler when focus lands on it and double-advance; `.prevent` suppresses the follow-up `keypress` so the Enter that lands focus on the Add button doesn't also activate it) through the Add button; the Add button then saves only on its **own** fresh Enter (native `@click`)/click; `reset()` clears all fields and returns focus to Category after a successful add.
  - `apps/erp/features/erp/expenses/shared/components/ExpenseForm.vue` — **edit-only modal** now. Accepts `:loading` (Save button spinner) + `submitLabel` ("Update"). Opened only from a row's Edit action.
  - `apps/erp/features/erp/expenses/shared/components/ExpenseList.vue` — owns all filter state, table, and summary cards; the list comes from `useExpenseList(expenseQueryParams)` (cached query) and "Mark as" uses `useExpenseMutations().updateStatus`. Default sort is **`expenseNumber` desc** (numeric — newest/highest EXP number first; legacy `id`/uuid and older expense-number ascending localStorage state are ignored/migrated on restore). The old header "Add Expense" button and `open` emit were removed.
- `apps/erp/features/erp/expenses/shared/composables/useExpenseFormOptions.ts` — shared category (load/create/delete with 409 FK handling) + grouped party-option loading, used by both `ExpenseQuickAdd` and `ExpenseForm`.
- Expense fields: `expenseDate`, `expensecategoryId`, `userId` / `distributorId` / `clientId` (one selected party; staff maps to `from_id`), `totalAmount`, `paymentMode`, `status`, `note`
- `CompanyUser` joined via `company_id` + `from_id` = `user_id`
- **Expense list features:** search (note/category/party name via server JOINs), filter by party, filter by amount range (min/max), filter modal with draft pattern (apply on confirm); table state persistence via localStorage; page resets to 1 on filter change
- **Fixed this session:** the "Mark as" bulk action passed `selectedRows.id` (always `undefined`) — now passes `selectedRows.map(r => r.id)` to `/api/accounts/expenses/status`.
- **Status casing:** legacy rows were stored uppercase (`PAID`) while newer rows are title-case (`Paid`). `ExpenseList` normalizes display via `formatStatus`/`statusColor` (case-insensitive) for both the table badge and Excel/PDF export, so casing in the DB no longer affects the UI. NOTE: the status **filter** still sends title-case and compares `e.status = ANY($)` case-sensitively in `/api/accounts/expenses` (GET), so filtering legacy uppercase rows by status would miss them — not yet normalized.

**Summary cards (`apps/erp/features/erp/expenses/shared/components/ExpenseList.vue`):**
- 6 cards rendered above the table: Total Expense, Cash, Card, UPI, Bank, Cheque
- Totals computed from `sales.value` (current visible page rows) — not a separate query
- `paymentMode` enum values used in cards: `CASH`, `CARD`, `UPI`, `BANK`, `CHEQUE`
- Clicking a card sets `selectedPaymentMode` to that mode and resets to page 1; clicking the active card clears the filter; clicking Total Expense clears all payment mode filters
- Total Expense card always shows the sum of all currently visible rows regardless of which mode card is active

---
