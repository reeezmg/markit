import { accountingReport, reportNumber } from '../shared/report-accounting';
import { dailyMoneyActivity } from './report-daily-money';
import { accountingFundMovement } from '../shared/report-fund-movement';
import { reportSections, type ReportDatabase } from '../shared/report-query';
import { billSalesSql, billCreditSql, billSalesByDaySql, reportDaySql } from '../shared/report-bill-sales';

export type DailyReportContext = {
  companyId: string;
  startDate: Date;
  endDate: Date;
  useOriginalCleanupValues: boolean;
  includeCleanupPrecedence: boolean;
};

export const dailyArgs = (context: DailyReportContext) => [context.companyId,
  context.startDate.toISOString(), context.endDate.toISOString(), context.includeCleanupPrecedence];
const methods = (row: any, prefix = '') => Object.fromEntries(
  ['Cash', 'UPI', 'Card', 'Bank', 'Cheque'].map(method => [method, Number(row[prefix + method.toLowerCase()] || 0)])
);
const expenseMethods = (row: any) => ({ Cash: Number(row.cash || 0), UPI: Number(row.upi || 0),
  Card: Number(row.card || 0), BankTransfer: Number(row.bank || 0), Cheque: Number(row.cheque || 0) });
export function dailySales(row: any) {
  return { totalSales: Number(row.total_sales || 0), totalCollections: Number(row.total_collections || 0),
    collectionsByPaymentMethod: methods(row, 'collected_'),
    salesByPaymentMethod: { ...methods(row), Credit: Number(row.credit || 0) } };
}
export function dailyExpenses(expense: any, salary: any[], purchase: any) {
  const salaryExpense = salary.reduce((sum, row) => sum + Number(row.amount), 0);
  return { totalExpenses: Number(expense.total_expense || 0) + salaryExpense, salaryExpense,
    salaryByPaymentMethod: Object.fromEntries(salary.map(row => [row.payment_mode, Number(row.amount)])),
    expensesByPaymentMethod: expenseMethods(expense), totalPurchaseExpense: Number(purchase.total_purchase || 0),
    purchaseExpensesByPaymentMethod: expenseMethods(purchase) };
}
export const dailyItems = (rows: any[]) => rows.map(row => ({ name: row.name, qty: Number(row.qty), sales: Number(row.total) }));
export const dailyCreditBills = (rows: any[]) => rows.map(row => ({ invoiceNumber: row.invoiceNumber,
  accountName: row.accountName || 'Unknown', amount: Number(row.amount || 0) }));
export const dailySalaryPayments = (rows: any[]) => rows.map(row => ({ ...row, date: new Date(row.date),
  amount: Number(row.amount || 0), ...(row.note !== undefined ? { note: row.note || '' } : {}) }));

/** Category and brand sections share one company/date-filtered entry scan. */
export function dailyItemSalesWithClause(context: DailyReportContext) {
  const value = context.useOriginalCleanupValues ? 'COALESCE(NULLIF(e.original_value,0),e.value)' : 'e.value';
  return `WITH daily_item_sales AS MATERIALIZED (
    SELECT e.qty,e.variant_id,e.category_id,${value} AS value FROM entries e JOIN bills b ON e.bill_id=b.id
    WHERE b.company_id=$1 AND b.deleted=false AND b.payment_status IN ('PAID','PENDING')
      AND b.is_markit=false AND b.created_at BETWEEN $2 AND $3 AND ($4=true OR b.precedence IS NOT TRUE)
  ) `;
}

/** Named sections let each consumer select only the data it renders. */
export function dailySourceSections(context: DailyReportContext) {
  const billTotal = context.useOriginalCleanupValues ? 'COALESCE(NULLIF(b.original_grand_total,0),b.grand_total)' : 'b.grand_total';
  return {
    sales: billSalesSql(billTotal, false, true),
    brands: `SELECT COALESCE(br.name,'Unbranded') AS name,ROUND(SUM(e.value)::numeric,2) AS total,COALESCE(SUM(e.qty),0) AS qty
      FROM daily_item_sales e LEFT JOIN variants v ON e.variant_id=v.id LEFT JOIN products p ON v.product_id=p.id
      LEFT JOIN brands br ON p.brand_id=br.id GROUP BY br.name ORDER BY total DESC`,
    categories: `SELECT COALESCE(c.name,'Uncategorized') AS name,ROUND(SUM(e.value)::numeric,2) AS total,COALESCE(SUM(e.qty),0) AS qty
      FROM daily_item_sales e LEFT JOIN categories c ON e.category_id=c.id GROUP BY c.name ORDER BY total DESC`,
    creditBills: `SELECT b.invoice_number AS "invoiceNumber",${billCreditSql('b', billTotal)} AS amount,a.name AS "accountName"
      FROM bills b LEFT JOIN accounts a ON a.id=b.account_id
      WHERE b.company_id=$1 AND b.deleted=false AND ${billCreditSql('b', billTotal)}>0
        AND b.payment_status IN ('PAID','PENDING') AND b.is_markit=false AND b.created_at BETWEEN $2 AND $3
        AND ($4=true OR b.precedence IS NOT TRUE) ORDER BY a.name ASC`,
    expenses: `SELECT SUM(total_amount) AS total_expense,
      SUM(total_amount) FILTER (WHERE payment_mode='CASH') AS cash,
      SUM(total_amount) FILTER (WHERE payment_mode='UPI') AS upi,
      SUM(total_amount) FILTER (WHERE payment_mode='CARD') AS card,
      SUM(total_amount) FILTER (WHERE payment_mode='BANK') AS bank,
      SUM(total_amount) FILTER (WHERE payment_mode='CHEQUE') AS cheque
      FROM expenses WHERE company_id=$1 AND UPPER(status)='PAID' AND expense_date BETWEEN $2 AND $3`,
    salaryTotals: `SELECT payment_mode,SUM(amount) AS amount FROM salary_payments
      WHERE company_id=$1 AND payment_date BETWEEN $2 AND $3 GROUP BY payment_mode`,
    purchase: `SELECT SUM(amount) AS total_purchase,
      SUM(amount) FILTER (WHERE payment_type='CASH') AS cash,
      SUM(amount) FILTER (WHERE payment_type='UPI') AS upi,
      SUM(amount) FILTER (WHERE payment_type='CARD') AS card,
      SUM(amount) FILTER (WHERE payment_type='BANK') AS bank,
      SUM(amount) FILTER (WHERE payment_type='CHEQUE') AS cheque
      FROM distributor_payments WHERE company_id=$1 AND created_at BETWEEN $2 AND $3`,
    printExpenses: `SELECT e.note,e.total_amount AS "totalAmount",ec.name AS "categoryName",COALESCE(cu.name,'') AS "userName"
      FROM expenses e LEFT JOIN expense_categories ec ON ec.id=e.expense_category_id
      LEFT JOIN company_users cu ON cu.company_id=e.company_id AND cu.user_id=e.from_id
      WHERE e.company_id=$1 AND e.expense_date BETWEEN $2 AND $3 ORDER BY e.expense_date DESC`,
  };
}

export const dailySalarySql = (includeNotes = false) => `SELECT sp.id,sp.payment_date AS date,sp.amount,
  sp.payment_mode AS "paymentMode",COALESCE(cu.name,'Staff') AS "userName"${includeNotes ? ',sp.note' : ''}
  FROM salary_payments sp LEFT JOIN company_users cu ON cu.company_id=sp.company_id AND cu.user_id=sp.user_id
  WHERE sp.company_id=$1 AND sp.payment_date BETWEEN $2 AND $3 ORDER BY sp.payment_date ASC,sp.id ASC`;
const salaryExportSql = `SELECT COALESCE(SUM(amount),0) AS total_salary_expense,
  COALESCE(json_agg(salary),'[]'::json) AS payments FROM (${dailySalarySql(true)}) salary`;

// The no-block endpoint retains its documented financial/collection aliases.
export async function dailyReport(db: ReportDatabase, context: DailyReportContext) {
  const { companyId, startDate, endDate } = context, sql = dailySourceSections(context);
  const [financial, money, [sales, brands, credit, expense, salary, purchase, categories]] = await Promise.all([
    accountingReport(db, [companyId], startDate, endDate), dailyMoneyActivity(db, companyId, startDate, endDate),
    reportSections(db, [sql.sales, sql.brands, sql.creditBills, sql.expenses, salaryExportSql, sql.purchase, sql.categories],
      dailyArgs(context), dailyItemSalesWithClause(context)),
  ]);
  const salesData = dailySales(sales.rows[0]), salaryExpense = Number(salary.rows[0].total_salary_expense);
  return { ...salesData, totalCreditSales: salesData.salesByPaymentMethod.Credit,
    creditCollections: salesData.totalCollections, creditCollectionsByPaymentMethod: salesData.collectionsByPaymentMethod,
    totalExpenses: Number(expense.rows[0].total_expense || 0) + salaryExpense, salaryExpense,
    salaryPayments: dailySalaryPayments(salary.rows[0].payments), expensesByPaymentMethod: expenseMethods(expense.rows[0]),
    totalPurchaseExpense: Number(purchase.rows[0].total_purchase || 0), purchaseExpensesByPaymentMethod: expenseMethods(purchase.rows[0]),
    creditBills: dailyCreditBills(credit.rows), ...money,
    categorySales: dailyItems(categories.rows), brandSales: dailyItems(brands.rows), financial, balances: {
      opening: { cash: financial.balances.cash.opening, bank: financial.balances.bank.opening,
        credit: financial.balances.receivable.opening, total: financial.balances.total.opening },
      cashBalance: financial.balances.cash.delta, bankBalance: financial.balances.bank.delta,
      creditBalance: financial.balances.receivable.delta, totalBalance: financial.balances.total.delta,
    } };
}

export function dailyExportSections(context: DailyReportContext) {
  const billTotal = context.useOriginalCleanupValues ? 'COALESCE(NULLIF(b.original_grand_total,0),b.grand_total)' : 'b.grand_total';
  return {
    sales: billSalesByDaySql(billTotal),
    expenses: `SELECT date,SUM(expenses) AS expenses,SUM(salary) AS salary,SUM(expenses+salary) AS total
      FROM (
        SELECT ${reportDaySql('expense_date')} AS date,total_amount AS expenses,0::numeric AS salary
        FROM expenses WHERE company_id=$1 AND UPPER(status)='PAID' AND expense_date BETWEEN $2 AND $3
        UNION ALL
        SELECT ${reportDaySql('payment_date')} AS date,0::numeric AS expenses,amount AS salary
        FROM salary_payments WHERE company_id=$1 AND payment_date BETWEEN $2 AND $3
      ) activity GROUP BY date ORDER BY date`,
    expenseCategories: `SELECT ec.name AS category,SUM(e.total_amount) AS amount
      FROM expenses e JOIN expense_categories ec ON ec.id=e.expense_category_id
      WHERE e.company_id=$1 AND e.expense_date BETWEEN $2 AND $3 GROUP BY ec.name ORDER BY ec.name`,
  };
}

export async function dailyExportReport(db: ReportDatabase, context: DailyReportContext) {
  const { companyId, startDate, endDate } = context, sql = dailySourceSections(context), daily = dailyExportSections(context);
  const [money, financial, [sales, expense, salary, purchase, dailySalesRes, dailyExpensesRes, expenseCategories, duesRes]] = await Promise.all([
    dailyMoneyActivity(db, companyId, startDate, endDate), accountingFundMovement(db, [companyId], startDate, endDate),
    reportSections(db, [sql.sales, sql.expenses,
      `SELECT COALESCE(SUM(amount),0) AS total_salary_expense FROM salary_payments WHERE company_id=$1 AND payment_date BETWEEN $2 AND $3`,
      sql.purchase, daily.sales, daily.expenses, daily.expenseCategories, `
      SELECT COALESCE(SUM(CASE l.side WHEN 'DEBIT' THEN round(l.amount*j.exchange_rate,2)
        ELSE -round(l.amount*j.exchange_rate,2) END),0)::text AS amount
      FROM accountant_v2_accounting_accounts a
      JOIN accountant_v2_manual_journal_lines l ON l.account_id=a.id AND l.company_id=a.company_id
      JOIN accountant_v2_manual_journals j ON j.id=l.journal_id AND j.company_id=l.company_id
      WHERE a.company_id=$1 AND l.company_id=$1 AND a.account_type='ACCOUNTS_RECEIVABLE'
        AND l.deleted_at IS NULL AND j.status='PUBLISHED' AND j.deleted_at IS NULL AND j.journal_date<=$3`
    ], dailyArgs(context)),
  ]);
  const dailySales = dailySalesRes.rows.map(row => ({ date: row.date as string, amount: Number(row.amount || 0) }));
  const dailyExpenses = dailyExpensesRes.rows.map(row => ({ date: row.date as string,
    expenses: Number(row.expenses || 0), salary: Number(row.salary || 0), total: Number(row.total || 0) }));
  const expenseByCategory = Object.fromEntries(expenseCategories.rows.map(row => [row.category, Number(row.amount || 0)]));
  const movement = (rows: typeof money.transfers) => ({ cash_debit: rows.cash.debit, cash_credit: rows.cash.credit,
    bank_debit: rows.bank.debit, bank_credit: rows.bank.credit });
  // SQL numeric values arrive as strings; exports keep their numeric cell contract.
  const numeric = (row: any) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, Number(value || 0)]));
  const salesRow = sales.rows[0];
  return { sales: { total_sales: Number(salesRow.total_sales || 0), credit: Number(salesRow.credit || 0),
      ...Object.fromEntries(['cash', 'upi', 'card', 'bank', 'cheque'].map(key => [key, Number(salesRow[key] || 0)])) },
    totalCollections: Number(salesRow.total_collections || 0),
    collectionsByPaymentMethod: methods(sales.rows[0], 'collected_'), expenses: numeric(expense.rows[0]),
    salaryGiven: Number(salary.rows[0].total_salary_expense),
    purchase: numeric(purchase.rows[0]), transfers: movement(money.transfers), transferCashNet: money.transfers.cash.net,
    transferBankNet: money.transfers.bank.net, transactions: movement(money.transactions),
    transactionCashNet: money.transactions.cash.net, transactionBankNet: money.transactions.bank.net,
    selectedPeriodCash: financial.balances.cash.delta, selectedPeriodBank: financial.balances.bank.delta,
    selectedPeriodTotal: financial.balances.total.delta,
    moneyAccounts: financial.accounts.map(({ name, debit, credit, movement }) => ({ name, debit, credit, movement })),
    investments: money.investments,
    customerDues: reportNumber(duesRes.rows[0]?.amount), dailySales, dailyExpenses, expenseByCategory };
}
