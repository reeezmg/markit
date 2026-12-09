# Shared users and identity

Storetools shares authentication and account identity across its internal apps. Read [auth/session contracts](<../auth/AUTH.md>) and [login/registration pages](<../auth/PAGES.md>) before changing sign-in or account creation. Shared staff membership creation is implemented in [add-company-user.ts](<../../../server/utils/add-company-user.ts>); company authorization belongs to the shared [company scope](<../companies/COMPANIES.md>).

The user menu's Staff shortcut opens `/users`, whose source is in `apps/payroll/`. Staff lists, salary, shifts, attendance, credit and staff ledgers are documented in [Payroll](<../../apps/payroll/README.md>) and its [staff topic](<../../apps/payroll/README.md>). Staff activity reports belong to [ERP reports](<../../apps/erp/reports/REPORTS.md>). Do not create a second global `/users` route or app-local login implementation.
