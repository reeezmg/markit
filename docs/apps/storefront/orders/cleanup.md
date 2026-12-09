# Cleanup

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

## Cleanup Page

### `apps/storefront/pages/cleanup.vue` — Bill Cleanup / Bulk Delete Tool

The tool has a local page-form Company / branch selector for authorized head-office admins. Selecting a target remounts its form/previews and scopes every cleanup request. This does not bypass the existing cleanup entitlement/code gate or authorize cleanup execution during a read-only page audit.
**Purpose:** Admin tool to selectively delete old bills to reduce data volume while preserving a target total revenue amount.

**Access control (fully in-page — middleware no longer guards this route):**

- `const unlocked = useState('cleanup-unlocked', () => false)` — shared state with `layouts/default.vue` (controls sidebar + navbar visibility)
- `hasAccess` computed: reads `route.query.code` first (to register it as reactive dep), then returns `session?.cleanup === true && unlocked.value`
- **Keyboard shortcut Ctrl+U:** opens a hidden `<input type="text">` (`opacity-0 absolute pointer-events-none`). On Enter, checks typed code against `session?.cleanupCode` locally. If correct: `unlocked.value = true`. No URL navigation.
- `unlocked` resets to `false` in `onUnmounted`
- **Sidebar hidden:** when `!hasAccess`, `default.vue` hides `UDashboardPanel` via shared `useState('cleanup-unlocked')`
- **Navbar hidden:** `<UDashboardNavbar v-if="hasAccess">` inside cleanup.vue
- **404 UI (inline):** when `!hasAccess`, page renders orange "404", "Page not found", and a "Go back home" button — not via middleware or `showError()`

**Tabs:**
- **Bill Delete:** cleanup delete tool with Preview Delete, then Soft/Permanent confirm.
- **Bill Reduce:** cleanup amount-reduction tool with Preview Reduce, then Reduce Amount confirm.
- **Bulk Payment Method:** shifts a specific amount from one or more source payment methods into a target method across bills in the selected date range. Partial simple-method bills become `Split`; existing `Split` bills have source method amounts reduced and target method amount increased while preserving the bill `grandTotal`.

**Two-step flow:**
1. **Preview Delete** or **Preview Reduce** - fills form -> `POST /api/cleanup/getCleanupBill` returns both plans; the page displays only the selected preview mode.
2. **Confirm Cleanup** - delete preview modal offers Soft/Permanent delete; reduce preview modal offers Reduce Amount. Both post to `POST /api/cleanup/deleteCleanupBill` with the relevant preview plan and `deleteType: 'soft' | 'permanent' | 'reduce'`.

**Delete types:**
- **Soft Delete:** sets `precedence = true` on matched `bills` and their `billHistories` — does NOT remove rows. Bills with `precedence = true` are excluded from all normal queries but visible in cleanup view. Uses `applySoftBillDeletionCleanup` utility.
- **Permanent Delete:** hard-deletes bills and re-sequences invoice numbers. Uses `applyBillDeletionCleanup` utility.
- **Reduce Amount:** preserves first real values in `bills.original_subtotal`, `bills.original_grand_total`, `bills.original_discount`, `entries.original_rate`, `entries.original_value`, and `entries.original_discount`, then lowers visible `entries.rate`, `entries.value`, `bills.subtotal`, and `bills.grand_total` from the preview `reductionPlan`, recalculates visible `entries.tax` from category tax rules using the reduced per-unit value (`value / qty`), and sets visible bill/entry discounts to `0`. Uses `applyBillReductionCleanup` utility. Sales list exposes real totals/rates/values/entry discounts only when `session.cleanup === true`.

**Form fields:**
- Start/End date range
- Target total amount (keep bills totaling at least this value)
- Time preference: oldest/newest first
- Value preference: lowest/highest value first
- Payment method filter
- Delete mode only: Minimum bill amount (exclude small bills from deletion)
- Reduce mode only: repeatable reduction rules `{ fromAmount, toAmount, reducePercent }`; default is `0, 0, 100` where `toAmount = 0` means no upper limit. Each bill uses the first matching rule by bill total.

**Preview summary shows:**
- Delete mode: value to be removed, bills to be deleted, remaining total/count after deletion
- Reduce mode: value to reduce, bills to reduce, matching reduction rule / percentage cap, remaining total/count after amount reduction, and any amount still above target when the per-bill percentage cap prevents reaching the target

**Preview table:** Paginated (10/page). Delete mode columns: Action, Inv#, Payment Method, Original Total. Reduce mode columns: Inv#, Original Total, Rule, Reduce %, Reduce By, Reduced Total. Already-soft-deleted bills (`precedence = true`) are excluded from candidates.

**Note:** Uses `alert()` for success message after deletion (not toast) — native browser alert

---
