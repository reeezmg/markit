# Finance Statement Processing

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

## Bank Statement Processing

Two entry points for uploading bank statements:
1. **AI Chat** — user uploads PDF/image in chat → Gemini extracts rows → MCP `save_statement_rows` saves batch → MCP `find_statement_mappings` auto-matches → redirects to `/statement/[batchId]`
2. **Bank Detail Page** — `accounts/bank/[id].vue` has "Upload Statement" button → `POST /api/statement/upload` extracts rows via Gemini + saves batch + auto-matches → redirects to `/statement/[batchId]?bankAccountId=[id]`

### Shared Helpers (`apps/finance/server/api/statement/_helpers.ts`)

| Function | Purpose |
|---|---|
| `fetchCompanyContext(companyId)` | Parallel queries for categories, users, distributors, bank accounts, primary bank — all with IDs |
| `classifyRow(row, userInput, bankAccountId, context)` | Builds rich AI prompt with full DB context (IDs included), calls Gemini `gemini-3-flash-preview`, returns `{operation, operationMeta, operationLabel}` |
| `executeOperation(row, operation, meta, companyId)` | Switch/case creating actual DB records using UUIDs from meta directly (no name lookups). Returns `{operationId, insertedData}` |
| `deleteExecutedRecord(operation, executionResult)` | Deletes old record by operationId for re-execution |
| `upsertMapping(companyId, description, operation, meta, label, userInput)` | Saves remark→operation mapping for future auto-match |
| `parseMeta(raw)` | Handles string vs object meta (pg driver varies) |

### Two-Step Flow: Assign → Execute

1. **Assign** (`POST /api/statement/find-operation`): User types instruction → AI classifies with full DB context → saves operation+meta+userInput to row → saves mapping. Does NOT create any actual record.
2. **Execute** (`POST /api/statement/execute-row`): Uses saved meta UUIDs to create expense or supplier-payment sources. TRANSFER, TRANSACTION and INVESTMENT are retired and rejected; use native Accountant/Investments. Marks row executed.
3. **Execute All** (`POST /api/statement/execute`): Batch executes all assigned-but-not-executed rows.

### Operation Meta Format (AI returns real DB UUIDs)

| Operation | Meta fields |
|---|---|
| EXPENSE | `categoryId`, `categoryName`, `userId?`, `userName?`, `note?` |
| TRANSFER | `fromType`, `fromAccountId?`, `toType`, `toAccountId?`, `note?` |
| TRANSACTION | `partyType`, `direction`, `accountId?`, `note?` |
| DISTRIBUTOR_PAYMENT | `distributorId`, `distributorName`, `billNo?`, `purchaseOrderNo?`, `remarks?` |
| INVESTMENT | `userId`, `userName`, `direction` |
| IGNORE | null |

### Key behaviors
- **Date parsing:** DD/MM/YYYY format (Indian bank statements), stored with IST offset (+05:30)
- **Notes/remarks:** Always append bank statement description in brackets, e.g. `Rent [NEFT/HDFC/RENT PAYMENT]`
- **Name fallback:** If AI returns name but not UUID, execute looks up by name (LIKE match) before failing
- **Re-execution:** Editing an executed row resets `executed=false`; old DB record deleted on next execute
- **Error display:** Per-row errors shown in Status column (e.g. `User "Naufal" not found, please create it first`)
- **PO linking:** For distributor payments, if user mentions PO number, backend looks up `purchase_order_id` by `purchase_order_no`

### Statement Page States (`apps/finance/pages/statement/[id].vue`)

| Row State | UI |
|---|---|
| Unmatched | Input field + "Assign" button |
| Assigned, not executed | Badge + edit icon + "Execute" button |
| Executed | Badge + edit icon (Status column shows green checkmark) |
| Editing | Input (pre-filled with saved userInput) + "Assign" + cancel |

---
