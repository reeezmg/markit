# Sales Overview

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

Storetools internal app documentation. Source paths in backticks are relative to `storetools/`, unless stated otherwise. Start with [this app guide](<../README.md>); shared identity, company scope and settings are in [shared features](<../../../shared/README.md>).

### ERP (`/erp`)

The user-facing sidebar group and navbar are labeled **Sales**. Existing `/erp/*`
routes remain, including `/erp/settings` for sales accounts, printer settings,
numbering and the shared sales/invoice/quote/sales-order preference editors. See
[SETTINGS.md](<../../../shared/settings/SETTINGS.md>) for settings behavior and company scoping.

After-sales registration is part of the bill source transaction for products with
linked configurations. With after-sales enabled, billing requires a customer and
shows a unit-details icon beside each row's Delete action, including mobile cards.
The modal captures optional serial, delivery and installation dates for each covered
unit; returns select exact registered units there. There is no serial-number column
or standalone registration panel. Confirm stages the modal values on draft rows;
Cancel leaves the draft unchanged. Saving the bill maps them to the existing
per-unit payload. Ecommerce delivery remains order/carrier-owned. Invoice edits
require removed unit IDs for quantity reductions, product changes or customer
corrections, and link to service history. Returned/replaced units retain their original
quantity slots so later source edits cannot silently recreate coverage. Explicit
service-job invoicing uses the existing unpaid invoice flow; completion alone never
collects money. See [ARCH-after-sales.md](<../after-sales/AFTER-SALES.md>).

Completed service visits/resolved claims support named labour/other charge lines plus
regular and service product parts. Explicit conversion opens the existing invoice
editor for payment/print/share. Service invoices can total zero (including free stock
parts); ordinary invoice issuance retains its positive-total rule. Only the internal
service source option or a verified existing service-invoice link permits zero.
After saving a completed visit/resolved claim, the service product page asks whether
to create its invoice. Create invoice opens billing; Later leaves the saved job
available for invoicing afterward. Saving alone does not issue an invoice or payment.

Head-office administration uses local table filters or form company fields across
billing/sales/expenses, products/purchases, suppliers, staff, clients, coupons,
reports, Accountant and Investments. Settings now retains its own `entryCompany`
selection across tabs through `useSettingsCompany`, without a sidebar switch.
Offline stock, notifications, cleanup and legacy account-history pages also have
local company controls. Statement review resolves the saved statement's owner.
Organization management and global user credentials remain organization/user
operations. The separate Storefront navigation (CMS/orders/editor/AI) is not part
of this ERP company-control change.
