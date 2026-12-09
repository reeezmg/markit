# Payroll architecture

Payroll owns `/users`: staff records, attendance, shifts, holidays, salary, final settlement, staff credit and staff ledgers. Its route name does not make it the owner of login identity or shared company membership infrastructure.

## Trace salary work

1. [Salary route](../../../apps/payroll/pages/users/salary.vue) waits for a table company scope and presents **Pay**, **Adjustments**, **Run Payroll**, and **F & F** tabs. It combines generated company hooks with dedicated salary APIs; not every operation uses one persistence mechanism.
2. Payment actions call `/api/salary/pay`. [Payment handler](../../../apps/payroll/server/api/salary/pay.post.ts) obtains `useCompanyRequestSession`, applies `assertSalaryManager`, normalizes public input and derives company scope from the authenticated request.
3. [Shared payment writer](../../../apps/payroll/server/api/salary/_payment.ts) implements the payout. Its contract records salary payment and linked money-transaction source history for native posting; it does not maintain the archived ledger. Read the writer before changing financial payloads, reversals or account selection.

## Where to work

| Change | Start |
|---|---|
| Staff directory or employee details | [apps/payroll/pages/users/index.vue](../../../apps/payroll/pages/users/index.vue), its feature guide |
| Salary tabs, request building or table filters | Salary route above and `features/users/salary/` |
| Salary payment / account choice | Payment handler/writer above and `server/features/users/shared/` |
| Attendance / holiday / shift behavior | `pages/users/attendance.vue`, `holidays.vue`, `shift.vue`; use [PAGES.md](PAGES.md) for their exact guides/APIs |
| Company membership or sign-in | [Shared users](<../../shared/identity/USERS.md>), not an app-local auth implementation |
| Staff activity reporting | [ERP reports](<../erp/reports/REPORTS.md>), not a duplicate Payroll reports route |

Frontend role checks only control the UI. Preserve handler-level role and company checks. A page-local company filter must not silently rewrite the active login company. Source transfers and staff history have cross-app accounting implications; follow [the detailed Payroll contracts](<README.md>) and the actual transfer/payment code.

The existing staff guide holds detailed attendance, salary, credit and settlement rules. Read the relevant section rather than loading it alongside every API reference. Representative verification sources: [tests/salary-safety.test.ts](../../../tests/salary-safety.test.ts), [tests/attendance-write.test.ts](../../../tests/attendance-write.test.ts). Their presence is not a claim that this documentation review ran them.
