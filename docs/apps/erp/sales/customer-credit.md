# Customer Credit

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

## `apps/erp/pages/erp/accounts.vue` — Credit Accounts (B2B)

Lists `Account` records (B2B customers with deferred payment) with their bills.

Branch access controls viewing, account maintenance, deletion, posted customer
ledgers, and manual reminders. Credit and Billing use the same account maintenance
grant for account creation. Payment collection and reversal continue to use the
shared Sales payment grants. The posted ledger also requires Accountant access.

- ZenStack hooks: `useFindManyAccount`, `useCountAccount`, `useCreateAccount`, `useUpdateAccount`, `useDeleteAccount`, `useUpdateBill`
- Uses `select` (not `include`) for optimized queries: `id`, `name`, `phone`, `address`, `bill[]` with entries + category
- Filter: name/phone search + payment status filter (applied at Account → Bill level)
- Expand an account to see its Sales-style bill rows with the sale or invoice number, date, grand total, payment method and status. Expand a bill to see its entries.
- Actions include editing or deleting an account or bill, opening permitted payment history, and sending a WhatsApp reminder. For credit sales, **Collect** and **Remove payment** open the same receipt workflow as Sales and follow the bill's branch permissions.
- Bill deletion awaits the scoped `billSale/deleteBill` service, then refreshes the
  table. It restores stock/loyalty and reverses connected staff/native journals;
  historical old-ledger rows remain frozen. Nested bill actions retain the parent
  customer's company ID.
- Create account inline: name, phone, address (street/locality/city/state/pincode)
- `pending` amount = original Credit obligation minus active `POS_CREDIT_RECEIPT` payments on PENDING bills; Split bills count only their original Credit portion.
- **Credit payments:** Sales and Credit Accounts open `apps/erp/features/erp/shared/components/BillingCreditReceiptModal.vue` to record an amount, payment date, method, receiving native CASH/BANK account and optional reference. Full settlement changes status to PAID; partial settlement remains PENDING. The original payment method/splits and invoice date are retained. Payment history offers manager/accountant/admin dated reversals.
- **Excel export:** `Download` button generates `.xlsx` (exceljs + file-saver) with account name, phone, pending amount, bills count
- **Table state persistence:** filter/sort/pagination/column state saved to `localStorage` key `erp_accounts_table_state_v1` and restored on mount
- **WhatsApp reminder:** The legacy `Send Reminder` action calls `POST /api/whatsapp/send-pending-template` with phone, customer/company names, amount and row ID as `receiptId`. The current template route has one URL button, not a separate UPI payment button. Company-owned automatic invoice reminders are configured separately in [WHATSAPP-NOTIFICATIONS.md](<../../connect/whatsapp-business/NOTIFICATIONS.md>).

---

### Customer credit accounts in Accountant

`apps/erp/pages/erp/accounts.vue` embeds the per-customer
`apps/erp/features/erp/accounts/components/AccountantCustomerLedger.vue`. GET `/api/accountant/erp/customers/:id` shows posted
receivable lines and their net balance for that company-owned B2B `Account`.
`20260930140000_customer_account_links` extends ERP source snapshots with
`sourceParties.creditAccount` (ID/name). Current journal lines are enriched without
changing balances; new/changed source links validate company ownership. Customers
share the configured receivable account while retaining separate identities.

Customer credit settlement uses company-scoped `billSale/receipts` GET/POST and
`billSale/reverseReceipt` POST. `apps/erp/server/features/erp/billing/bill-receipts.ts` reuses the existing
`payments` table and native journals; no new table, trigger or schema installation
is required. Receipt status is `POS_CREDIT_RECEIPT`; reversed records remain as
`POS_CREDIT_REVERSED`. `deposit_to` stores the receiving native account ID.

The Sales row shows Collect only for a bill that is not PAID and has a positive
balance due. Reverse appears only when the row has an active, non-deleted
`POS_CREDIT_RECEIPT`. The button container is hidden when neither action applies;
payment history remains available from the row menu.

Each receipt debits the selected cash/bank account and credits the original ERP
source's receivable account, carrying its original customer party snapshots.
The receipt uses its own payment date. The invoice's Credit/Split payment portions,
created date, sales/tax and COGS remain unchanged. PENDING-to-PAID changes retain the
existing ERP financial signature and therefore do not reverse/repost the sale.
Partial receipts keep PENDING until the original credit obligation is fully paid.

Receipt/reversal writes, status history, journals and request-ID audit receipts
share one transaction. Bill row locks serialize collections; integer cents validate
amounts and prevent overpayment. Changed-payload retries reject. Receipts also verify the original posted credit amount against the invoice. They cannot
precede the invoice day or use a future date, foreign/inactive receiving account,
or a locked Accounts/Banking period. Removing a receipt checks the original posting
date, withdraws the linked journal and reopens the due. The payment and audit record
remain available in the source history.

Collection requires an existing published ERP receivable source. Excluded/unposted
history must be reviewed and posted through the existing history workflow first;
no receipt backfill or invented historical collection date is performed. Staff
credit recipients use Staff Accounting and are rejected by this customer API.
Both receipt lines carry the bill's client and B2B account IDs when present.
Collection recovers missing party snapshots from the locked bill and its ERP
source. Conflicting receivable party IDs require accounting review before collection.

Active receipts block invoice edits, deletion and payment-method/status changes.
Unpaid credit edits preserve original paid portions; use receipts to collect money.
Sales Delete and Change method first inspect active receipts (including partial
collections). They show a remove-first toast and open `CreditReceiptModal` for
removal. A structured server conflict `BILL_RECEIPTS_REQUIRE_REVERSAL` opens the
same removal form if a collection raced the UI. Users remove each active receipt
and retry the original action. After all receipts are removed, or if none were
collected, Delete follows the existing soft-delete, stock, points and coupon lifecycle.
Sales and B2B show payment status as read-only. **Collect** records a dated receipt
against the receivable. After a successful collection, the [payment dialog](../../../../apps/erp/features/erp/shared/components/BillingCreditReceiptModal.vue)
offers **Send**, **Print**, **Download** or **None** for the updated bill. Send
requires the receipt-sharing grant and uses the customer's WhatsApp number, with
the linked credit account's number as a fallback. Print uses the configured
receipt design and printer. Download saves the bill as a PDF. A failed bill action
can be retried from the confirmation without recording another payment.

Each active collection appears at the bottom of the bill preview, print and PDF
with its payment date, method and amount. Reversals remove the corresponding
line from future bill outputs.

In payment history, select **Remove** on the receipt to
review the correction date and choose **Confirm removal** or **Cancel** in the
same row. Confirming withdraws the active receipt journal, reopens the outstanding
balance and keeps the receipt in payment history.
**Change method** corrects the original tender while preserving its paid or
outstanding state. Split amounts can be adjusted when a bill total changes, within
that same payment state. Staff credit uses Staff Accounting.
Sales and Online Sales edit requests also preserve the saved payment status.
Receipt writes retain active-bill and customer-credit validation. Payment requests
use the selected bill's company scope.
Transfers and cleanup reject any receipt history, including reversed receipts.
Generated Payment/Entry mutations and financial Bill mutations are blocked by the
scoped model adapter so nested or bulk CRUD cannot bypass the source flow.
Customer accounting ledgers refresh after receipt/reversal saves.

Verification: `npm run test:bill-receipts` runs targeted type checks, in-memory
transaction/journal tests and compiled Vue/form regressions. `npm run test:bill-receipts:readonly` uses SELECT CTE fixtures and EXPLAIN without ANALYZE
inside a PostgreSQL read-only transaction, checks the existing schema/ERP function,
and compares screen/export totals. `npm run test:customer-accounting` combines
these safe suites. Neither creates schemas nor modifies database records.


Sales history tolerates absent account objects and category data that arrives after the history snapshot. Its watcher updates category labels when categories load, and reads the stored `return_Amt` field with the older `return_amt` fallback. Category/account options use scoped query adapters.


Sales-history list query callbacks use the captured company scope rather than looking up the Nuxt app after setup, preventing an unavailable-instance error during SSR.

Sales-history initial date filters use a timestamp serialized through Nuxt state, so server rendering and client hydration retain the same query key.

Online sales await the initial company scope, rows and report totals through useAsyncData. The browser restores that initial snapshot before mounted refreshes or persisted filters run. Bill-store updates continue to refresh the page without an immediate setup-time fetch.

useExpenseList awaits company scope and the initial query in onServerPrefetch. Successful rows and failed-query loading states therefore finish before the Nuxt payload is transferred. Missing database columns remain backend errors; the hook does not alter the schema.

ExpenseList awaits companyScope.ready before creating its query observer. This aligns the initial client company-filter key with the server-rendered cache when the query fails and canceled earlier keys are absent from the payload.

The ordinary sales list also awaits its initial company-scoped rows, page count, payment totals and credit-collection total through useAsyncData. Bill-store changes refresh later without an immediate setup-time fetch, keeping SSR and client hydration aligned.
