# Online Sales

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

Online bills require the **View online bills** grant and a Sales history scope.
The bill and its entries use the owning branch's grant for list requests and
direct links. Online report totals have their own view grant. Editing notes
requires bill editing permission, and data export requires the ERP export grant.
Storefront fulfilment pages use the order fulfilment grants and their own source workflows.

## Online sales pages

### `apps/erp/pages/erp/online/index.vue`

Online bill/sales list. Fetches report data through `/api/report/online` and bill rows through `/api/billSale/findManyBills`; exposes filtering, downloadable output, notes, print actions and expandable entry detail. Unlike POS bill creation, this page is for finding and reviewing existing online sales.

### `apps/erp/pages/erp/online/[salesId].vue`

Online sale detail and bill-edit screen for the selected sales ID. Loads bill and entry data, allows supported bill edits through `/api/billEdit/*` and `/api/bill/update`, and includes notification/WhatsApp-related actions. The page checks `bill.isMarkit` to disable certain editing actions for Markit-origin bills. Review the route's validation and server APIs before assuming all fields are editable.
