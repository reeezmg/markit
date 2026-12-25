# Party

Open **ERP → Party** at `/erp/party`. Use the type tabs, search by name, phone
or email, and the branch filter when available. The table paginates and sorts
across the selected branch scope. The same person can appear under different
types or branches when they have separate records in those directories.

Select a party row to open its account on the right. The directory switches to a
compact list with its own pagination. Close the account to return to the full
table. On narrow screens the account opens below the compact list.

The account shows the same published ledger data as
[Finance Party accounts](../../finance/party-accounts/README.md) for the selected
party and branch. One **Statement** shows the paginated transactions and their
voucher details, closing trade balances, and any linked liability and capital
balances. The liability and capital balances appear below the transaction table.
The date range applies to the whole statement. The running trade net
uses trade receivables and payables, while liabilities and capital are itemized
in the same view. The panel uses existing Finance read permissions.

In the **Statement** tab, **Add entry** offers **Add receivable**, **Add payable**,
**Receive money**, and **Pay money** for the open party and its branch. Receive
and Pay use the branch's Receive / Pay clearing account if the party account is
left empty and clearing is available. Journal permissions and approval settings
determine whether the entry is posted immediately or saved as a draft.

The **Activity** tab lists linked source records newest first, including sales,
online orders, quotes, sales orders, customer payments and advances, expenses
and expense payments, purchase orders and returns, distributor payments and
credits, staff payments and payroll activity, investment events, and Finance receipts, payments and
manual journals. Record type and date filters apply before pagination. An
unposted source record can appear here with its saved status. Activity uses
the branch and read permissions for each source and has no accounting totals.

Investor profiles are available in the Party directory with Finance investment
read access. A user with a linked investor profile can also have investment
activity on their user record. Manage investor profiles in Finance.

Choose **Add party**, a branch when available, and the party type.

| Type | Form and record |
|---|---|
| Client | Phone, name and optional email in the existing client form. A registered phone can link an existing client to the branch. |
| User | Name, email, phone, role and opening balance. The existing staff API adds the company's user membership. Only an administrator can add another administrator. |
| Distributor | The existing distributor form, including supplier contact, address, tax and account details supported by that branch. |
| Other | Name and optional phone or email. Saves an Other contact in the branch's existing contact directory. |

**View the ERP Party directory** is required for the page and listing API.
Client and distributor lookup and creation follow their existing branch rules.
Staff rows and user creation are available to branch administrators and managers.
Other creation requires **Add other parties to the ERP Party directory**. Both
Party permissions are included in administrator, manager and accountant role
defaults. Custom assignments use their configured grants. The Party page does
not post accounting entries when an Other contact is added.

[Page](../../../../apps/erp/pages/erp/party.vue) ·
[List API](../../../../apps/erp/server/api/erp/parties.get.ts) ·
[Activity API](../../../../apps/erp/server/api/erp/party-activity.get.ts) ·
[Other contact API](../../../../apps/erp/server/api/erp/parties.post.ts)
