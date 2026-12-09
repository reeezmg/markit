# Payroll Composables

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

### `apps/payroll/features/users/index/composables/companyReports.ts` — `useCompanyEntries(startDate?, endDate?)`

Fetches `GET /api/user/report` with optional date range. Returns raw report data for the reports pages.

---
