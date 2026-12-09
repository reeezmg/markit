# Finance Components

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

## Finance Components

### `apps/finance/features/accounts/cash/shared/components/CashForm.vue`
Simple create/edit form for a `CashAccount`.
- **Props:** `cash?: any`
- **Fields:** name (defaults to `"Cash"`)
- **Emits:** `save(form)`, `cancel`
- Used in: `apps/finance/pages/accounts/` (cash account management — rarely needed since only one cash account per company)

### `apps/finance/features/accounts/investment/shared/components/InvestmentList.vue`
Investment list with filters, sorting, pagination, and bulk status update.
- **Hooks:** `useFindManyInvestment`, `useUpdateManyInvestment`, `useFindManyCompanyUser`
- **Filters:** status, direction (IN/OUT), user (CompanyUser), date range
- **Emits:** `edit(row)`, `delete(row)`, `open` (create), `values({ total, count })`
- Used in: `apps/finance/pages/accounts/investment.vue`

---
