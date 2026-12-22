# Rentals architecture

Rentals is a local Nuxt layer under `apps/rentals/` with `/rentals` pages and
GET/POST `/api/rentals`. Each sidebar destination has its own route file and URL.
The shared sidebar links to those routes. The shell renders the shared topbar
and company selector, and the workspace renders the active page.
[Sidebar catalog](../../../apps/rentals/utils/rentals-navigation.ts) · [Shell](../../../apps/rentals/pages/rentals.vue)

The API validates origin on writes, authorized company scope and the current
staff grant for the route or action. Writes commit a request receipt with the rental
and its journals. [Request boundary](../../../apps/rentals/server/features/rental-route.ts) · [Writer](../../../apps/rentals/server/features/rental-writes.ts)

The Rentals table pages bookings through the `orders` API view. Selecting a
booking loads the existing receipt view and renders it with the same thermal
template used to print. The Dresses and History tabs load piece-level details
and timestamps through `order-dresses`.
Either Sales view or
Rental activity view grants table and receipt access. Only Sales view grants
payment columns and payment filtering in the table. Check-in, refund, checkout
and preference changes require their respective action grants. The legacy
`/rentals/sales` route redirects to `/rentals` with its query intact.
[Rental reads](../../../apps/rentals/server/features/rental-reads.ts)

The Reports route at `/rentals/reports` reads `daily-report` from the same
branch-scoped API. Sales view controls the sidebar link, direct page and API
access. The read aggregates checkouts and returns by their IST timestamps
and refunds and reversals by the posted journal date.
[Report query](../../../apps/rentals/server/features/rental-daily-report.ts)

The Dresses route at `/rentals/dresses` reads `dress-list` with either Dresses
view or Performance view. Inventory-only fields, sorts, filters and actions retain
their inventory permissions. The table returns the exact filtered count before
paging. Selecting a row opens the dress panel and requests its `performance`
summary when permitted. The panel can also request `activity` for the exact unit
and branch with Rental activity view. `/rentals/performance` redirects to Dresses
with its existing query intact.
[Dresses table](../../../apps/rentals/features/rentals/dresses/components/RentalDresses.vue) · [Rental access rules](../../../apps/rentals/utils/rental-permissions.ts)

The catalog supplies product, variant, size and purchase cost defaults. Rental
units own piece barcodes and condition. Checkout rechecks catalog ownership and
availability. The company lock serializes numbering and lifecycle actions.
The open-line index enforces one active checkout per piece.

The Rentals add route renders ERP's Add Product page with a company- and
user-scoped rental draft list. The ERP product save handlers also accept
rental details from authorized Rentals users. They commit product and rental
changes in one transaction with an idempotent request receipt. Save reserves
piece barcodes using the ERP company barcode counter and the same company row
lock. The reservation skips barcodes already assigned to catalog items or
rental pieces, while the response supplies the saved labels to the printer
preview. Save writes zero
sellable stock. Edits preserve the existing variant and item
identities, refresh the dress labels and update financial defaults for the
selected piece. [Rental catalog writer](../../../apps/rentals/server/features/rental-catalog-save.ts)

Rental fee depreciation stores a rule on each physical dress. Checkout records
the charged amount and advances the dress's default fee in the same transaction.
The existing request receipt prevents a replay from applying the rule twice.
The prepared `20261215130000_rental_fee_depreciation` migration enables saving
these rules. [Checkout writer](../../../apps/rentals/server/features/rental-writes.ts) · [Migration](../../../prisma/migrations/20261215130000_rental_fee_depreciation/migration.sql)

Finance records payment against rental income, optional tax liability and
refundable deposit liability. Settlement converts a deduction to rental income
and debits the remaining liability when a refund is paid. Care costs post expense
against cash or bank. These journals feed ERP Profit totals. Rentals produces
operational receipts. The ERP GST source report reads sales documents. [Posting](../../../apps/rentals/server/features/rental-posting.ts) · [ERP reporting](../erp/reports/REPORTS.md)

Pay Now validates tender legs, discounts, the signed rental adjustment, company
coupon usage and available points inside the checkout transaction. The net rental
fee is allocated in cents across the rental lines so per-dress revenue reconciles
to the accounting entry. The optional checkout snapshot carries the tender
breakdown, discount and adjustment amounts, customer notes and terms for Sales
and receipts. Receipt printing uses the shared Storetools printer with a
rental template, and sharing uses a PDF or an operator-confirmed WhatsApp message.
The prepared `20261215140000_rental_pay_now` migration adds the snapshot.
[Checkout rules](../../../apps/rentals/server/features/rental-checkout-payment.ts) · [Migration](../../../prisma/migrations/20261215140000_rental_pay_now/migration.sql)

The prepared `20261215120000_rentals` migration is required before using Rentals.
The API reports an unavailable workspace when the tables are missing. [Migration](../../../prisma/migrations/20261215120000_rentals/migration.sql)
