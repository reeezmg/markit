# Dress rental workflow

## Sidebar and staff access

In Main Settings, open **Sidebar** and enable **Rentals** for the selected
branch. Select the pages to show in its sidebar. In **Staff access**, a branch
administrator can use a staff member's role defaults or assign custom Rentals
permissions directly or through a profile. Role defaults retain full Rentals
access for administrators and managers. Other staff need an explicit grant.
Sidebar visibility and staff permissions are both required for a link to appear.

Grant Sales view or Rental activity view to open the combined Rentals table.
Sales view shows payment method and amount paid, and can be paired with checkout
or preference editing. Rental activity view can be paired with check-in with
deductions and deposit refunds separately. Staff with
check-in access can leave a refund pending for someone authorized to pay it.
**Dresses** is one table. Either Dresses view or Performance view makes its
shortcut available when enabled in Sidebar Settings. Dresses view grants inventory
columns and actions, with separate grants for management and care costs.
Performance view grants the lifetime figures in the selected dress panel. Adding
or editing catalog products also requires ERP Products access. Rentals Settings
has its own view permission.

## Dress setup

Open **Dresses** to search the branch's physical dresses, including pieces that
have yet to be rented. The table shows an exact count and numbered pages. Use the
toolbar to change visible columns and page size. Inventory users can also filter
by status. Search, sort and table settings are saved in the current browser for
the user and branch. Selecting a dress opens it on the right beside a compact
dress list. Staff with Rental activity view can select the **History** tab and open
a booking's receipt from the panel.

In **Rentals → Dresses → Add dress**, use the ERP Add Product screen to enter
product details, variants, sizes and photos. Enter the rental fee, refundable
deposit and rental quantity. **Add Product** adds the entry to the draft list.
Select a draft product to edit it or add more products before pressing **Save**.

Save creates the catalog products and their rental pieces together in the
selected branch. The barcode preview appears after Save, with one printable
barcode for each physical dress. Automatic labels follow the branch's ERP
sequence, for example `1A000001`, `1A000002`, and `1A000003` for store code
`1`. ERP items also use that counter. Existing dress labels remain usable.
The variant purchase price seeds each piece's
acquisition cost. Rental quantities are available in Rentals and the new
catalog items start with zero sellable stock. Labels can also be printed from
the Dresses list. [Add Product screen](../../../../apps/erp/pages/products/add.vue)

Use **Edit dress** to change shared product information or the selected
barcode's rental fee, deposit and acquisition cost. The existing barcodes and
physical piece counts stay attached to their sizes. Pricing changes apply to
future checkouts. Use **Link existing product** to register an additional
physical piece or connect a product that is already in the catalog. [Dresses list](../../../../apps/rentals/features/rentals/dresses/components/RentalDresses.vue)

### Rental fee depreciation

In **Rental details**, choose **Percentage** or **Fixed amount** and enter the
decrease per rental and the minimum rental fee. The preview shows the default
fee after the next checkout. For a ₹1,000 fee with a ₹500 minimum, a ₹100
decrease gives ₹900 for the next rental and ₹800 for the one after that. A 5%
decrease gives ₹950 and then ₹902.50, because it uses the current fee each time.

Each successful checkout advances the default once for each piece. The receipt
records the amount charged on that checkout. A manual checkout price affects
that receipt only. Enable or adjust the rule in **Edit dress** to start using it
from the current fee for that barcode. [Depreciation fields](../../../../apps/rentals/features/rentals/shared/components/RentalDepreciationFields.vue)

## Preferences

Staff with the Sales view and preference edit grants can open **Rentals → Preferences** for
the selected branch. Set a receiving account for Cash, UPI, Card and Bank, plus
default rental income, refundable deposit, output tax, refund, and cleaning or
repair accounts. Set the default **Customer notes** and **Terms and conditions**
for new checkouts.

**Save preferences** shares the defaults with staff in that branch. **Cancel**
discards changes. New checkout, refund and care forms preselect the saved
accounts, and each split payment uses the default for its own method. Staff can
edit these choices on each form. **No default** clears a saved account choice.
If a default account becomes unavailable or belongs to an earlier currency,
the form uses its ordinary account choices. A sole eligible account is still
selected automatically. Saved receipts and posted transactions keep their
original text and accounts. [Rentals table](../../../../apps/rentals/features/rentals/index/components/RentalSales.vue)

## Checkout

Open **Rentals → New rental**. Search for a company customer by name or phone, or use
**Add client**, and enter the return deadline in IST. Search for available
dresses by name or barcode above the item table. Both search inputs show
matching records as you type. Select a result or use the arrow keys and Enter.

Scan into the blank **Barcode** cell at the bottom of the numbered table. A scan
ending in Enter or Tab adds the dress and keeps the next barcode cell ready.
For a typed barcode, press Enter or select **Add dress**. Selecting a dress from
search also adds a row and returns focus to the scanner. Use the arrow keys to
move across cells and between rows. **Value** adds the line's rental fee, tax and
refundable deposit before checkout-level discounts, points or adjustments.

Choose Cash, UPI, Card, Bank, or Split and select the receiving accounts. Split
payments must add up to the total collected. Confirm **Pay now** after receiving
payment. The button opens the receipt by default. Use its adjacent arrow to
choose Print, Send or Download. The main button shows the selected action and
performs it after checkout succeeds.

Storewide fixed and percentage coupons follow their date, spending, customer,
and usage limits. In the totals card, enter a rental discount in the company
currency or as a percentage of the rental-fee subtotal. An adjustment can
increase or decrease the remaining rental fee. Discounts, adjustments and
points affect the rental fee portion of the total. Tax and refundable deposits
are shown separately. When loyalty is enabled, staff can redeem available
points and choose whether the customer earns points. Optional customer notes and
terms appear on the saved receipt and its print and PDF versions. Checkout
blocks another rental for each issued piece. [Checkout](../../../../apps/rentals/features/rentals/new/components/RentalCheckout.vue)

## Rental sales and receipts

**Rentals** shows one row per checkout, with its receipt, customer, issue date,
return deadline, return status and deposit still held. Staff with Sales view see
the payment method and amount originally paid. The payment cards show amounts
paid at checkout, including tax and refundable deposits, across the selected
branch, search, dates and status. **Other** includes Bank, Split and rentals
without a recorded method. Select a payment card to filter the table by that
method or select **Total paid** for all methods. The deposit breakdown covers the
currently filtered rentals, including the payment filter.

The date selector and search sit above the table actions. **All dates** is the
default. **Date range** starts with today and opens a calendar button for both
issue dates. The range includes both days in IST. Search by receipt number,
customer name or phone, dress name or barcode. Staff with Sales view can open
**Filters** to choose Cash, UPI, Card, Bank, Split, Other or **All methods**.
**Apply filters** updates the payment filter, and **Cancel** discards changes.
The footer shows the exact result count and page controls. New table settings
start at five rows per page. Staff with Sales view and ERP report export access
can download Excel or PDF for the checked rows, or all filtered results when no
rows are checked. The download uses the visible data columns.

The underlined status tabs preserve their filter in the page URL. Search, date
range, payment method, status, visible columns, sorting, page size and page
number are saved in this browser for the current user and branch. A receipt
search or status supplied in the URL takes precedence over the saved value and
starts on page one. Changing filters, sort or page size returns to page one.
**Reset** restores the defaults. If a saved page no longer has results, the
table returns to page one.

Select a rental row to open its **Receipt** tab, with a thermal preview and
**Print**. The list transitions to a compact column beside the receipt on wide
screens. The heading, status tabs, summary and toolbar remain visible. The detail panel
opens without animation if reduced motion is enabled. **Dresses** shows pieces and deposit
status, and **History** shows issue, check-in, deduction and refund activity.
Close the detail panel to return to the full table. Use the receipt menu to open
the full receipt, send it or download a PDF. **Print** uses the Storetools
receipt printer. **Share PDF**
uses the device's share sheet where supported. **Open WhatsApp** prepares a
message for the saved customer and leaves sending to staff. Existing Sales
bookmarks open the combined Rentals table. [Rentals table](../../../../apps/rentals/features/rentals/index/components/RentalSales.vue) · [Receipt](../../../../apps/rentals/features/rentals/receipt/components/RentalReceipt.vue)

## Check-in and refunds

Rentals opens to **All rentals**. Use **Out** for bookings with dresses still out,
**Due today** for open dresses due on the current IST date, and **Overdue** for
open dresses past their deadline. **Returned** shows fully checked-in bookings.
Select a booking and open **Dresses** to see all its pieces, including pieces already returned. Check in each piece
individually. Cleaning, Repair and Retired block checkout until the dress is set to
Available in Dresses.

A late or damage deduction requires a reason and can use up to the collected
deposit. Confirm repayment at check-in or use **Refund pending** to find bookings
with an unpaid refund, then open **Dresses** on the booking to settle it.
**Reverse refund** requires a reason and posts a separate journal against the
original payment. The deposit returns to **Refund pending**. Check-in, any
deduction, the original payment and the reversal remain visible in **History**.
Search and filters reset pagination and last
for the current visit. [Rental activity](../../../../apps/rentals/features/rentals/index/components/RentalActivity.vue)

## Performance

Select a row in **Dresses** to see that piece's lifetime figures in the
**Performance** tab on the right. **History** sits beside it for staff with
Rental activity view. Staff see the tabs their grants allow.
The former Performance bookmark opens the same table and preserves the branch
and search.

Record paid cleaning or repair under Dresses. Performance counts each checkout
once. Rental margin equals fees plus finalized deductions minus paid care costs.
Lifetime profit subtracts the piece's original purchase cost once. Refundable
deposits and checkout tax are excluded. The ERP Profit report follows posted
Finance journals. [Dress performance panel](../../../../apps/rentals/features/rentals/dresses/components/RentalDressDetailPanel.vue)
