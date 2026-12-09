# Payroll

This Nuxt layer owns staff management, salaries, attendance, holidays, shifts,
credit bills and staff ledger. The existing `/users` route tree is preserved.

- Route entries: `pages/users.vue`, `pages/users/`.
- Page UI, composables and utilities: `features/users/`.
- Staff list Pinia store: `stores/user.ts`.
- API handlers: `server/api/attendance/`, `server/api/salary/`, `server/api/user/`,
  `server/api/users/`, `server/api/getuser.get.ts` and staff download handlers.
- Server helpers: `server/features/users/`.
- User performance report screens belong to ERP's Reports area.
- Authentication, membership creation infrastructure and company scope stay shared.

Read [the app contract](<../README.md>) and [the staff topic](<../../docs/apps/payroll/README.md>).

## Business documentation

Start with [the payroll documentation](../../docs/apps/payroll/README.md) and [its source flow](../../docs/apps/payroll/ARCHITECTURE.md), then choose one task guide. The generated page index locates files; it does not explain all business rules or authorization.
