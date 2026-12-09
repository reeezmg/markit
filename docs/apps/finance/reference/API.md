# Finance Api

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

## accounts/

Historical cash/bank ledger reads and retired write endpoints. For current scope and write rejection, inspect [the archive guard](<../../../../server/utils/legacy-accounting.ts>). Native financial changes use the Accountant resource routers; see [the current request flow](<../ARCHITECTURE.md>).

| Route | Method | Description |
|---|---|---|
| `accounts/cashledger` | GET | Cash ledger: `?from=&to=`. Reads persisted `account_ledger_entries` for `accountType=CASH`, computes opening from rows before `from`, and returns `{ cash, from, to, ledger[], closingBalance }` with stored `balanceAfter`. |
| `accounts/primaryledger` | GET | Primary bank ledger: `?from=&to=`. Reads persisted `account_ledger_entries` for `accountType=PRIMARY_BANK` and returns company bank metadata plus ledger rows. |
| `accounts/secondaryledger` | GET | Secondary bank ledger: `?from=&bankId=&to=`. Reads persisted `account_ledger_entries` for `accountType=BANK` + `accountId=bankId`. |
| `accounts/transactions*`, `accounts/transfers*`, `accounts/investments*`, `accounts/banks*`, `accounts/primary-bank`, `accounts/opening-balances` | POST/PUT/DELETE | Read-only archive: scoped HTTP 410; use native Accountant. Expense APIs remain active source writes and native ERP postings. |
| `accounts/primary-bank` | PUT | Authenticated archive guard returns HTTP 410; this route no longer updates bank details or opening balances. |
| `accounts/opening-balances` | PUT | Authenticated archive guard returns HTTP 410; use native account/opening management. |
| `accounts/cash-ledger.pdf` | GET | PDF export of cash ledger. Fetches `/api/accounts/cashledger` via `$fetch` then generates jsPDF A4 with autoTable. Returns `application/pdf` |
| `accounts/bank-ledger.pdf` | GET | PDF export of primary bank ledger. Fetches `/api/accounts/primaryledger` then generates jsPDF A4. Returns `application/pdf` |

---

### Independent Accountant API

Distributor profile form routes use the same authenticated company context and
`runAccountant` transaction while retaining ordinary supplier profile permissions:

| Route | Contract |
|---|---|
| `GET /api/distributor/form?id?` | Read-only profile/opening/account options for one authorized company. An edit requires an existing company-distributor membership. Admin/manager/accountant responses include active company accounts, company purchase defaults overlaid by saved supplier mappings, and enabled status; other roles receive profile-only data. No setup or journal writes on load. |
| `POST /api/distributor/save` | Atomic profile/address/membership/numbering save through `distributor-form.ts`. Only admin/manager/accountant may submit accounting selections, and those roles must choose all six compatible active same-company purchase accounts. Existing supplier mappings overlay company fallbacks. Already-connected suppliers update configuration without another import; unconnected suppliers configure and run the existing history import/reconciliation inside the same company-locked transaction. Failures roll back all changes. Other authenticated roles retain profile-only saves. The audit stores the previous profile/address/opening/mappings; edits upsert the existing address and update the linked vendor contact. Uses existing tables/functions, with no runtime DDL. |

`apps/finance/server/api/accountant/[...path].ts` serves the new `/api/accountant/*` namespace.
It resolves `useCompanyRequestSession`, performs the dispatcher's `ACCOUNT/READ` check,
and dispatches to resource routers. Each selected resource enforces its additional permissions; do not infer a blanket role rule from this overview.
The registry adapts the Contractor Accountant request/response handlers to Nitro;
it does not mount an Express app. No legacy accounting endpoint is redirected.

| Relative resource | Operations / owner |
|---|---|
| `accounting-accounts` | List/default chart, create, patch, delete unused accounts, `:id/status`, `:id/ledger`; `accounts.ts` |
| `manual-journals` | List, next number, source lookup, detail, create/edit/delete draft, approve/publish/reverse; `journals.ts` |
| `account-transfers` | List, next number, create/edit/delete with source journals; `transfers.ts` |
| `money` | Receive/pay options, source-based paginated list, POST posting, PATCH native edit, DELETE withdrawal, and POST `/:id/reverse`. Journal/source/audit changes share one transaction. Uses `20261201120000_accountant_money_sources`, applied with explicit approval on 2026-12-01; `money.ts` + `money-source.ts` |
| `investors` | GET list with asOf, options, users, ledger and :id (read-only ownership/event history); GET/PUT share-settings (includeShares, fixed totalShares; manager/admin writes). POST profile (userId/newUser, effectiveDate, optional requestId; ownershipPercent/profitPercent in percentage mode), PUT :id updates details/accounts and optional dated percentages. Share-mode profiles start at zero shares. GET :id/capital-preview accepts date, kind, amount for purchases or shareQuantity for redemptions, and pricePerShare + paymentStatus (PAID/DUE/PARTIAL with paidAmount) for a new share trade, or settleTradeId + amount for a due payment. GET :id/share-dues?asOf= returns trade value, paid, due and status. POST :id/events saves normalized previewHash, ownership and optional confirmed linked cash atomically; share trades require manager/admin. POST :id/reverse/:eventId reopens a due for payment reversals; trade cancellation restores units only after payments are reversed and dependency/allocation checks pass. Legacy initialAgreement and term mutation routes reject with replacement-flow instructions; historic terms remain readable. Share dues are distinct from old capital commitments. Share-only events have no journal; only confirmed settlements affect Capital. Summaries include shareCapitalDue/shareRedemptionDue. Creation/percentage edits validate tenant/company totals; existing roles and account mapping protections remain. |
| `investor-profits` | GET `profit?periodFrom=&periodTo=`, POST `preview` (period + distributable), POST `approve` (period, distributable, date, previewHash, requestId, optional note), GET `history`, GET/PUT `settings` (accountId). Computes posted book profit and atomically allocates all active investor shares; `investor-profits.ts`. Approval/settings writes require manager/admin. Preview changes, missing/changing terms, overlapping periods and excessive amounts are rejected. This router has a 120-second transaction timeout for multi-investor batches. |
| `account-settings/investment-defaults` | POST initializes missing investment and loan account defaults from standard company codes, creating missing accounts in company currency. Preserves valid custom defaults and existing investor mappings, audits account creation and configuration before/after, and posts no journals. Uses the accounting write gate, request transaction and company lock; GET options remain read-only. Investor creation also fills missing purpose defaults server-side. |
| `loans` | GET list (readiness, currency and positions), GET `options`, POST `preview`, POST loan (immediately records receipt and opens the loan), GET `:id`, PUT `:id` (completes an older unposted draft and records its receipt on save), POST `post-due`, `pay`, `settle`, `reverse-payment`; `loans.ts`. Save/post/payment use the Accountant gate with no separate approval. Settlement and payment reversal require manager/admin. Legacy `:id/validate` and `:id/cancel` remain manager-only compatibility routes for old drafts. Cash requests and repeated saves are retry-safe. Company-locked writes have a 120-second timeout; GETs never post. Dedicated tables require `20261102120000_loan_management`; list returns `ready:false` until installed. |
| `parties`, `projects` | Independent directory list/create; `directories.ts` |
| `financial-years` | GET list/detail with live checks and audit history; POST prepare, :key/checklist, :key/review, :key/close, :key/reopen. Revision/hash checks, approval policy, atomic ALL lock and saved statements, admin-only reasoned reopening. Existing audit/lock models; no migration. `financial-years.ts`; see [ARCH-pages-accounts.md](<WORKFLOWS.md>) |
| `accountant-management` | Bootstrap, details/sub-accounts/activity/credits, templates, recurring profiles/generate/toggle, budgets/actuals, locks/unlock, openings, assets/categories/depreciation/disposal, currency drafts/publish, year-end journals, preferences, engagements and bulk account updates; `management.ts` |

`context.ts` resolves every model operation through request-local AsyncLocalStorage
and the same Prisma transaction, injecting company predicates. Check the current transaction and lock path in `context.ts` and the selected resource.
The dispatcher marks GET/HEAD work read-only; mutation auditing commits with the operation. `posting.ts` validates balanced
two-decimal lines, active account ownership, optional contact/project ownership,
accounting periods and approvals. `reporting.ts` converts journal amounts to company
base currency for reporting. Schema changes are exclusively the new `Accountant*`
models in `schema.zmodel`; generated CRUD denies all access to these models.

See [ARCH-pages-accounts.md](<WORKFLOWS.md>) for rollout boundaries, UI behavior, operational setup
and verification. The independent-adoption notes describe an earlier phase. For current cross-app calls, inspect the owning source handler; those notes do not establish current posting behavior.

`GET /api/cron/loans` requires the existing `CRON_SECRET` as a Bearer token
(constant-time comparison, minimum 16 characters). The Vercel schedule is daily
at 01:30 UTC. It discovers open loans in the configured schema and runs each loan's
due charges/reclassifications/reversals in its company-locked transaction. It
returns per-loan failures for review, never posts future entries, returns
`ready:false` before installation, and performs no DDL.

## Root-level routes

| Route | Method | Auth | Description |
|---|---|---|---|
| `statement/_helpers.ts` | — | — | Shared module: `fetchCompanyContext`, `classifyRow` (Gemini AI with DB context), `executeOperation` (INSERT using meta UUIDs), `deleteExecutedRecord`, `upsertMapping`, `parseMeta` |
| `statement/banks.get` | GET | session | Lists active native BANK accounts owned by the authenticated company. Statement selection never writes a native ID to the legacy batch bank foreign key. |
| `statement/upload.post` | POST | session | Upload bank statement (base64 PDF/image). Extracts rows via Gemini `gemini-3-flash-preview`, saves batch + rows, auto-matches mappings (30% keyword overlap). Body: `{file, mimeType, fileName?, bankAccountId?}`. Returns `{batchId, rowCount, matched, unmatched}` |
| `statement/find-operation.post` | POST | session | AI-classify a statement row. Uses `classifyRow` with full DB context (categories, users, distributors, bank accounts with IDs). Saves operation+meta+userInput to row + upserts mapping. Resets `executed=false` on re-assign. Body: `{rowId, userInput, bankAccountId}` |
| `statement/execute-row.post` | POST | session | Creates/replaces expense or supplier sources using the selected native bank snapshot. Source, postings and completion commit together. Completed rows replay; explicit replacement uses a durable request receipt. Returns `{success, operationId, operation, meta, insertedData, bankAccountId}`. Body: `{rowId, bankAccountId, requestId?, reexecute?}`; replacement requires requestId. |
| `statement/execute.post` | POST | session | Resumable batch execution: retries failed rows, skips completed rows and marks EXECUTED only when all rows finish. Returns per-row failures and posts a noncritical AI chat summary. Body: `{batchId, bankAccountId}`. |
| `statement/row/[id].put` | PUT | session | Locked company/batch/row assignment updates operation/meta/label/userInput and mapping, retaining the prior source receipt. Reopens the batch. Explicit `reassign:true` permits editing a completed row; Ignore uses this endpoint. |
