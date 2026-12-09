Storetools internal app documentation. Source paths in backticks are relative to `storetools/`, unless stated otherwise. Start with [this app guide](<../README.md>); shared identity, company scope and settings are in [shared features](<../../../shared/README.md>).

## Users / Staff Pages

The seller user dropdown also links to `/users`; opening it selects Payroll.
The Payroll tab follows Finance in the main sidebar. Existing Users URLs remain
under `/users`; the parent shell displays Payroll and nested routes select that
section automatically. Its full menu has Staff (Staff list), Payroll (Salary,
Credit Bills, User Ledger), and Attendance & shifts (Attendance, Holiday, Shift).
The free/lite menu keeps its existing Staff list access. ERP no longer duplicates
these links. Missing Payroll preferences inherit ERP visibility and hidden `/users`
paths; explicit company choices override that compatibility behavior. See
[SIDEBAR.md](<../../../architecture/SIDEBAR.md>).

Staff company transfers preserve old investment and account-ledger history in its
original company. If old investments require the original CompanyUser identity,
that membership is retained with `deleted=true,status=false` instead of deleting
its historical foreign-key target. The destination receives the active membership;
salary, payroll and staff-credit source movement remains transactional.

