# Accounts

This folder follows **finance → Accounts** in the Storetools sidebar.

## Screens

| Sidebar page | URL | Source entry |
|---|---|---|
| Chart of accounts | `/accountant/chart-of-accounts` | [apps/finance/pages/accountant/[view].vue](<../../../../apps/finance/pages/accountant/[view].vue>) |
| Account details | `/accountant/account-details` | [apps/finance/pages/accountant/[view].vue](<../../../../apps/finance/pages/accountant/[view].vue>) |
| Sub-accounts | `/accountant/sub-accounts` | [apps/finance/pages/accountant/[view].vue](<../../../../apps/finance/pages/accountant/[view].vue>) |
| Receive / Pay money | `/accountant/money` | [apps/finance/pages/accountant/[view].vue](<../../../../apps/finance/pages/accountant/[view].vue>) |
| [Account transactions](#account-transactions) | `/accountant/account-transactions` | [AccountantAccountTransactionsPage.vue](<../../../../apps/finance/features/accountant/[view]/components/AccountantAccountTransactionsPage.vue>) |
| Transfers | `/accountant/account-transfers` | [apps/finance/pages/accountant/[view].vue](<../../../../apps/finance/pages/accountant/[view].vue>) |
| Opening balances | `/accountant/opening-balances` | [apps/finance/pages/accountant/[view].vue](<../../../../apps/finance/pages/accountant/[view].vue>) |
| Bulk updates | `/accountant/bulk-updates` | [apps/finance/pages/accountant/[view].vue](<../../../../apps/finance/pages/accountant/[view].vue>) |
| Ecommerce accounting | `/accountant/ecommerce` | [apps/finance/pages/accountant/[view].vue](<../../../../apps/finance/pages/accountant/[view].vue>) |

## Read for this area

- [ecommerce-accounting](<ecommerce-accounting.md>)
- [money](<money.md>)
- [stock-control](<stock-control.md>)
- [native-accounting](<../reference/native-accounting.md>)

Read the matching topic, then inspect its page, feature component and selected API handler. The menu controls presentation; permissions and company scope must be checked in the server implementation.

## Account transactions

The table shows the active company's published journal lines in base currency,
with separate Debit and Credit columns. Select a journal number to see the line,
reference, and journal note. The Date heading sorts newest or oldest first.

Search matches account names and codes, journal numbers, references and notes.
The toolbar defaults to today's **Date range**, like the Sales list. Choose
**All dates** to see earlier entries. The range opens the shared Sales calendar
and its six shortcuts. Calendar selections and shortcuts apply an inclusive range
immediately. Choose account, debit/credit or party constraints in
**Filters**, then choose **Apply Filter**. **Cancel** discards those edits.
**Reset** restores today's date range and clears the search, account, entry-type
and party filters. **Columns** changes which fields are displayed. The server
filters and sorts before pagination.
The page-size choices match Sales (3, 5, 10, 20, 30 or 40) and default to 5.
Changing filters, sort or page size starts at page one. The table-head progress
bar, result range and rounded page controls follow the Sales table. These settings
last for the current visit.

To review a party across the full ledger, choose **All dates**, then select a
**Party type** and search for a **Client**, **Investor**, **Distributor**, **User**
or **Other contact** in **Filters**. The query matches published journals with
the selected party's saved ID and includes their counterpart lines. Other
filters still narrow the rows. Distributor accounting contacts and user credit
links are included. The results cover the current company's published ledger
entries with recorded party links.

The table reads `/api/accountant/accountant-management/account-transactions` for
rows and totals, `/api/accountant/accountant-management/account-transactions/accounts`
for account choices and `/api/accountant/accountant-management/account-transactions/parties`
for company-scoped party search (up to 50 matches per request). All three routes
use the accounting read permission.
