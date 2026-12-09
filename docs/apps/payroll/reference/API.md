# Payroll Api

Read [this app guide](<../README.md>) for ownership. Source paths are relative to `storetools/`. Existing status/history notes are preserved; verify the implementation before relying on an old behavior or issue report.

## user/

| Route | Method | Description |
|---|---|---|
| `user/report` | GET | User sales report: `?startDate=&endDate=`. Groups entries by `companyUser.name`, distributes bill-level discount proportionally per entry via shared `apps/payroll/server/features/users/shared/user-sales.ts` net-sales helper (also used by payroll commission). Returns `{ labels[], countData[], salesData[], entryGroups{} }` |
| `users/ledger` | GET | Authenticated complete per-user ledger. Groups `user_ledger_entries` by `company_users` and returns total credit, total debit, latest balance, and expanded ledger entries with `balanceAfter`. Includes payroll accrual, salary payment, user credit bill, credit bill payment/reduction, opening, and adjustment rows. |
| `users/credit-ledger` | GET/POST | Authenticated credit-only filtered ledger. GET groups only `USER_CREDIT_BILL` + `CREDIT_BILL_PAYMENT` rows from `user_ledger_entries` by `company_users`; the same rows also appear in `users/ledger`. POST creates a manual credit or payment/reduction row for a staff user. |
| `users/credit-bills` | GET | Authenticated source/detail list for staff credit bills (`bills.credit_user_id`). Groups bills by staff user and calculates bill credit amount from the Credit split amount for Split bills or `grand_total` otherwise. |
| `salary/pay-with-credit` | POST | Authenticated payroll payout endpoint. In one pg transaction, optionally inserts a `salary_payments` + `money_transactions` salary payout and creates/updates a `user_credit_transactions` PAYROLL/PAYMENT row for credit cut by cycle line. Allows zero cash salary when the whole line is reduced by credit. |

---

### Salary writes and historical rates

- `GET /api/salary/payment-options?paymentId` requires salary-manager permission and company scope. It returns active native BANK accounts and the recorded native bank for an optional historical payment. Payout/edit `bankAccountId` now selects a native account, validated and snapshotted by `staff-payment-account.ts` in the source transaction; it is never written into legacy bank foreign-key columns.

- All salary mutation routes require admin/manager/accountant and authorized company scope. Generated SalaryConfig, SalaryPayment, PayrollCycle, PayrollCycleLine and PayrollAdjustment mutations are denied.
- `GET /api/salary/config?userId` returns the selected staff config and minimum effective date. POST appends a validated immutable rate version; dates must follow previous versions and saved payroll periods, and cannot precede today. `POST /api/salary/adjustment` creates validated pending additions/deductions or cancels/deletes pending records within the company.
- `apps/payroll/server/features/users/shared/salary-input.ts` validates public money/date/type/mode inputs. Public payment/edit requests reject internal ledgerAmount/cycle linkage overrides. Internal settlement writers validate company/user/cycle ownership before posting.
- Payroll run and clear-cycle use one serializable Prisma transaction for ORM records and SQL ledger writes, through `apps/payroll/server/features/users/shared/payroll-transaction.ts`. Company row locks coordinate salary writes. Reruns preserve line IDs and processed adjustments for that cycle; removing settled lines returns 409. Posting failure rolls back the cycle and all its postings.
- `apps/payroll/server/features/users/shared/salary-history.ts` resolves daily salary and sale-date commission versions while full-period attendance allowances remain intact. Legacy current rates provide a baseline, not recovery of previously overwritten values. Additive schema migration: `20260930120000_salary_rate_history`.
- Cycle deletion preserves actual payments, clears their cycle links and normalizes their salary-ledger debit to actual cash after removing internal settlements. The UI requires confirmation.

### Staff credit writes

`POST /api/users/credit-ledger`, `PUT /api/users/credit-ledger/:id` and DELETE require admin/manager/accountant and authorized company scope. POST/PUT use `user-credit-input.ts`: userId, CREDIT/PAYMENT, finite positive amount (maximum 999999999, two decimals), CASH/BANK, real transactionDate YYYY-MM-DD (2000-2100), optional note up to 1000 characters. Source is always MANUAL with null sourceId and derived ledger/money directions. Custom direction, non-manual source, sourceId and createdAt overrides are rejected. PUT preserves staff identity and an unchanged transaction date's original timestamp. The database transactions retain the staff ledger and linked money source atomically with native Staff Accounting triggers. They no longer write the legacy account ledger. GET transaction rows include userId for editing.

### Company holidays

- `GET /api/users/holidays?year` validates an integer year from 2000 through 2100 and retains authorized company-list fanout.
- POST creates a dated holiday; `PUT /api/users/holidays/:id` updates date/name within its authorized company; DELETE removes within that company. Mutations require admin/manager/accountant. `apps/payroll/server/features/users/shared/holiday-settings.ts` validates real local calendar dates and optional names up to 120 trimmed characters. Duplicate company/date writes return 409; updates to missing or foreign-company records return 404.
- POST no longer upserts, so adding a duplicate cannot silently erase an existing holiday name. The legacy `POST /api/users/holidays/bulk` returns 410 without writes; recurring weekly offs are configured through shifts.
- Generated CompanyHoliday mutations are denied by the authoritative schema. Existing dates and payroll policy semantics remain unchanged.

### Shift policies and leave

- `POST /api/users/shifts` and `PUT /api/users/shifts/:id` validate `apps/payroll/server/features/users/shared/shift-settings.ts`'s full shift payload, including `policy` and `effectiveFrom`. Creates default a missing effective date to today; edits require an explicit later version date. Edits append immutable JSON snapshots in a serializable transaction. Roles: admin/manager/accountant; all ownership comes from `useCompanyRequestSession`.
- `POST /api/users/leaves`, `PUT /api/users/leaves/:id` and DELETE require management roles and company ownership. POST/PUT accept CASUAL/SICK/EARNED/OTHER/COMP_OFF, half-day increments, valid ranges and a decision status. Overlapping pending/approved applications are rejected within a serializable transaction. Reject/cancel remains available without deleting history.
- `GET /api/users/leave-balances?userId&date` returns type allowances/usage and available compensatory days for the selected company. Users may read their own balance; managers may read others. Pending applications do not reserve entitlement.
- `apps/payroll/server/features/users/shared/shift-calendar.ts` replays effective-dated shifts, completed off-day attendance, company holidays and approved leave. `apps/payroll/server/features/users/shared/payroll.ts` applies break pay, automatic classifications, missing-checkout rules, fractional paid/unpaid leave and extra holiday/weekly-off pay. The payroll runner reads historical inputs to preserve allowance usage across separate payroll periods and validates calculation before saving a cycle shell.
- `POST /api/attendance/punch` can close the previous night's open shift within its grace period, or reuse the previous night attendance for a break return before shift end. The new log is timestamped now; ownership checks remain unchanged.
- Schema/rollout: `scripts/SHIFT-POLICY.md`; additive migration `20260929160000_shift_policy_scenarios` is required before the new generated client is used against a database.

### Attendance calendar and requests

- `GET /api/attendance/calendar?year&month` uses authorized company-list fanout to return overlapping shift assignments (latest-effective first), holidays and approved leave date/duration metadata. It supplies monthly display context, not payroll calculations.
- `POST /api/attendance/request` accepts optional id, userId, date, local dateAnchor, checkIn/checkOut, nextDay and reason. `DELETE /api/attendance/request` accepts id and records CANCELLED. Both use serializable transactions; only pending requests may change, staff identity is immutable on edit, and non-management staff can write only their own requests. Management roles are admin/manager/accountant. Generated AttendanceAdjustment mutations are denied.
- `/api/attendance/import` enforces management role before reading the workbook. Existing overwrite semantics remain unchanged.

### Attendance writes

All new attendance endpoints resolve authorized company ownership through `useCompanyRequestSession`.

| Endpoint | Contract |
|---|---|
| `POST /api/attendance/punch` | `{ userId, date, dayAnchor, type }`; `date` is YYYY-MM-DD, `dayAnchor` is local midnight with an explicit UTC offset, and `type` is CHECK_IN/CHECK_OUT. Only the current local day is accepted. Staff can punch themselves; admin/manager/accountant can punch others. Validates active company membership and alternating punches, then atomically updates attendance and creates the live log. |
| `POST /api/attendance/manual` | Management roles; `{ id?, userId, date, dayAnchor, status, checkIn, checkOut, nextDay?, shiftId?, note? }`. HH:mm times, optional next-day checkout. Create rejects existing day entries; edit verifies the existing company/staff/day identity. Resolves an omitted shift from assignments. Updates summary and boundary logs in a serializable transaction, preserving intermediate breaks and rejecting conflicting boundaries. |
| `DELETE /api/attendance/manual` | Management roles; `{ id }`. Deletes only an attendance owned by the selected authorized company; FK cascade removes logs. Adjustment requests remain. |
| `POST /api/attendance/decision` | Management roles; `{ id, status: APPROVED or REJECTED, note? }`. Requires a pending company-owned request. Approval updates attendance, boundary logs and decision together in a serializable transaction; rejection updates only the decision. |

`apps/payroll/server/features/users/shared/attendance-write.ts` owns strict calendar/time validation, browser-local midnight parsing, company staff/shift checks and boundary-log correction. Existing generated request CRUD and biometric import are separate flows. No new persistence models were added. Attendance changes affect subsequent payroll calculations; existing payroll cycles require their normal recalculation flow.

## Root-level routes

| Route | Method | Auth | Description |
|---|---|---|---|
| `getuser.get` | GET | session/company access | Requires `assertCompanyAccess(event, companyId)`; returns active, nondeleted company users whose User is not cleanup: `?companyId=`. Maps `{id,code,name,email,image}` from CompanyUser + User. Used by userStore and quote Prepared by; no users returns 404. |
