# Ecommerce Accounting

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

### Ecommerce connection

`/accountant/ecommerce` (`apps/finance/features/accountant/[view]/components/AccountantEcommercePage.vue`) connects new
ecommerce activity per company through `apps/finance/server/features/accountant/shared/ecommerce.ts`.
The `/api/accountant/ecommerce` router uses existing admin/manager/accountant
authorization, tenant scope and company transaction locks. Install migrations
`20261001120000_document_status_history` and `20261001130000_ecommerce_accounting`
with `node scripts/apply-ecommerce-accounting.mjs --apply`, then choose accounts
and activate in the page. Preview without `--apply` is read-only. The standalone
installer requires existing Accountant/ERP/party-link migrations, does not enable
companies and does not apply unrelated pending migrations.

Activation explicitly excludes existing orders: no fabricated payment dates or
silent historical import. Those orders show "History review required"; no history
import action is exposed. New storefront and seller-created orders use their linked
bill as financial truth. Deferred database triggers cover bill, entry and order
changes, including customer API raw SQL. ERP routes eligible ecommerce bills here
once; ordinary POS/expense and historical ERP posting paths remain unchanged.
Stock control flushes the ERP-prefixed constraints before comparing item quantities.

| Activity | Posting |
|---|---|
| Order/invoice | Dr receivable; Cr merchandise, delivery income, COD-charge income and output tax; Dr COGS / Cr stock at snapshotted entry cost |
| Discounts | Reduce merchandise consideration. Inclusive stored tax scales across discounted merchandise, never delivery/COD fees; exclusive tax already charged on top is retained |
| Redeemed rewards | Dr loyalty expense; only remaining money due enters receivables. Issuing unused reward points does not post money |
| Confirmed collection | Dr courier COD clearing, gateway clearing or cash/bank / Cr receivable. Record COD collection separately from delivery and bank remittance |
| Customer receipt | Dr collection account / Cr remaining receivable; a full receipt synchronizes bill, order and checkout without double collection |
| Bank settlement | Dr selected bank net of fees; Dr courier/gateway expense and supplied recoverable tax / Cr order clearing |
| Confirmed cost | Dr expense and supplied recoverable tax / Cr selected cash, bank, clearing or unpaid expenses. Quotes/waybills alone do not post cost |
| Payment of a recorded unpaid cost | Dr unpaid expenses / Cr actual funding; capped by the order's unpaid cost balance, with no second expense |
| Extra customer charge | Dr receivable / Cr income and output tax. A new outstanding balance returns the order, bill and checkout payment status to Pending |
| Cancellation | Reverse sale/tax/receivable/COGS source posting; existing cancellation workflow restores quantities. Collected money remains an asset and becomes refund payable, not an automatic bank refund |
| Received return | Credit proportional merchandise/tax/rewards and optional original delivery/COD fees; restore received quantities and original-cost stock/COGS; create refund payable where needed |
| Completed refund | Dr refund payable / Cr actual funding account on the supplied date. Does not invoke a gateway refund API |
| Payment reversal | Swap the original dated voucher's account sides. Reversing a customer receipt reopens the receivable if an amount is due. Reversing a refund, cost payment or remittance restores its balance |

Received returns restore available quantity and reduce sold quantity equally; the sold counter is not independently clamped, preserving the stock formula.

Return accounting accepts delivered/returned orders. Request approval, a policy fee,
reverse shipment or exchange waybill alone is not received stock, earned income, a
refund or a replacement sale. Exchanges use actual received returns and replacement
sales/extra charges. Returns remove any still-awarded bill points and cumulatively
restore whole redeemed points; fractional reward allocation stays in metadata until
it reaches a whole point. Rewards are never refunded as cash.

Activities require an actual date, reference and payload-checked UUID. Replays reuse
the journal; changed payloads fail. Per-order balances cap settlements/receipts/refunds
and clearing deductions. Invalid types, foreign accounts/items, excess quantities,
dates before the latest order posting and accounting locks roll back everything.
Once a financial return exists, edits/cancellation of the original invoice are blocked
to prevent double credit/restock; further received returns remain available.

Ecommerce-prefixed `accountant_v2_erp_sources` snapshots link balanced `ECOMMERCE` /
`ECOMMERCE_REVERSAL` journals with customer/order dimensions. Source corrections
update postings at the source date under existing locks after the source-edit
migration (installed older functions reverse/repost). Collections are retained
separately; refund-payable changes append dated adjustments. Journal links use the
existing viewer. The Activity menu exposes dated reversals of recorded payments.
Customer receipt reversals require the prepared
`20261222121000_ecommerce_receipt_reversals` posting update. Reverse dependent
clearing settlements before removing a receipt already remitted.
`tests/settlement-flows.test.ts` exercises the payment routes with a transactional
in-memory fixture. `npm run test:ecommerce-accounting`
covers PostgreSQL posting, API handlers, returns, scope, idempotency, locks and stock
control in an isolated schema which is rolled back. It also calls the production
`createEcommOrder` and `cancelEcommOrder` writers: COD creation through receipt,
bank settlement, delivery, received return and refund; and prepaid creation through
cancellation and refund. These checks verify fee/tax allocation, stock restoration,
collection deduplication, retained paid dates and balanced journals. This is backend
integration coverage; browser authentication and external carrier/payment-provider
calls are outside this test harness.
