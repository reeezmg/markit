# Invoicing

Read [the app architecture](<../ARCHITECTURE.md>) for the current request flow and source entry points. Source paths below are relative to `storetools/`.

This topic retains the existing detailed contracts. Dated deployment, migration and adoption notes describe prior operations; they do not authorize a new database application.

## Recurring invoices and retainer invoices

`/erp/recurring-invoices` and `/erp/retainer-invoices` are separate ERP pages backed by
`apps/erp/features/erp/recurring-invoices/index/components/BillingRecurringWorkspace.vue` and `apps/erp/features/erp/retainer-invoices/index/components/BillingRetainerWorkspace.vue`. Both use a single
authorized company form scope; the toolbar selector locks while editing or viewing a
selected document. Sidebar links live in `layouts/default.vue`. Lists search within
that company and return at most 500 profiles/retainers; recurring history shows the
latest 200 occurrences. These are database-backed documents, not localStorage records.

Recurring invoice permissions cover viewing, editing, pausing/resuming, generating
due occurrences, and issuing invoices. Enabling automatic issue, resuming an
auto-issue profile, or generating an immediately issued invoice requires both
invoice issuance and recurring issuance. Scheduled runs execute saved company
schedules. Retainer permissions independently cover viewing, editing, marking
sent, voiding, collecting, applying, refunding and removing applications.
[Program request guards](<../../../../apps/erp/server/features/erp/billing/invoice-program-route.ts>)

Recurring profiles store a validated quote-shaped invoice template, customer, currency,
original start date, optional inclusive end date, interval/frequency (day/week/month/year),
due days and generation mode DRAFT or ISSUE. The original calendar anchor survives short
months/leap years. New profiles with a past start skip earlier occurrences. Active
profiles catch up dates missed during scheduler downtime; pausing stops generation and
resuming skips paused dates. Start/frequency changes require a new profile. Profile
edits use optimistic revisions and never rewrite existing occurrence templates.

`apps/erp/server/features/erp/recurring-invoices/recurring-invoices.ts` creates one unique profile/date occurrence at a
time. A draft freezes the invoice template/dates with no Bill, stock or posting. Issue
uses `issueProgramInvoice` -> `createBillSource`, retaining native invoice numbering,
stock and accounting behavior. Manual generation consumes only a due occurrence;
issuing a saved draft is idempotent even with a new request ID. Deleting the resulting
bill does not clear its occurrence or regenerate it. Issued invoices use the existing
Invoices page for payments, printing and sending. Automatic emailing/card charging is
not configured by this module.

The authenticated `/api/cron/recurring-invoices` job runs at 06:00 IST via `vercel.json`,
using the existing `CRON_SECRET` (minimum 16 characters, timing-safe Bearer comparison).
Company -> profile locks serialize scheduler and interactive actions. Each dated child
and schedule advance commit together; failures, including deferred posting errors, roll
back the entire occurrence and leave its date due. Failures store safe visible errors;
a run skips its failed profiles, caps work at 200 occurrences/40 seconds, and returns
HTTP 500 when any occurrence failed so scheduling can retry.

Retainers request a positive advance against an explicitly selected active same-currency
OTHER_CURRENT_LIABILITY account. Creating, editing, marking sent or voiding an unpaid
request posts no receivable, revenue, tax or stock. Mark as sent records a manual status;
Print / PDF produces an A4 advance request with requested/collected/applied/refunded/unused
amounts, customer notes, terms and transaction history. Collection posts Dr Cash/Bank,
Cr the frozen liability account. Partial collections cannot exceed the requested amount.
Applying unused collected credit posts Dr liability, Cr the invoice's frozen posted
receivable and creates a normal `POS_CREDIT_RECEIPT` Payment with mode `Retainer`.
Multiple retainers can pay the same invoice; a retainer can fund multiple invoices.
Applications share the normal outstanding calculation and edit/delete receipt guards.

`apps/erp/server/features/erp/retainer-invoices/retainer-invoices.ts` owns append-only collection/application/refund/removal
events and balanced system journals. Refunds debit liability/credit Cash or Bank and
cannot consume applied funds. Collection, application and refund save the retainer's
client ID on both journal lines. Removing an application withdraws its original journal,
marks its Payment `POS_CREDIT_REVERSED`, reopens the invoice and restores unused credit;
it can happen only once. The regular receipt removal route directs Retainer payments
back to this module. All actions check company/customer/currency, active accounts,
accounting locks, dates, remaining credit and the exact posted invoice receivable.
Transactions cannot be dated before the request, invoice (for applications), or any
previous retainer event, or after today. Retainers with financial history cannot be
edited or voided. Draft/Sent/Void is stored; Paid/Partially paid/Applied/Refunded labels
are derived from events.

The source contract starts in `schema.zmodel`; local migration
`20261030120000_invoice_programs` prepares the four tables and checks/FKs. It has **not
been applied** as part of implementation. Separate explicit database authorization is
required. Missing-table API reads/writes return a setup-needed 503. Generated CRUD and
nested relation mutations cannot bypass the source APIs. Durable source request receipts
and browser retry IDs protect interactive saves/actions after timeouts.

Validation: `npm run test:invoice-programs` type-checks the new screens/APIs, runs real
services against a transaction-aware in-memory adapter, and exercises browser generation,
issue, pause/resume, collections, retries, application/removal/refund and print contents.
No database schema or data is changed by that suite. The workflows were checked against
Zoho Books [recurring invoices](https://www.zoho.com/in/books/help/recurring-invoice/ri-createsend.html)
and [retainer invoices](https://www.zoho.com/in/books/help/retainer-invoice/).
