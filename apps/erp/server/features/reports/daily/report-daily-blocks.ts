import { accountingReport } from '../shared/report-accounting';
import { dailyMoneyActivity } from './report-daily-money';
import { dailySourceSections, dailyItemSalesWithClause, dailyArgs, dailySales, dailyExpenses,
  dailyItems, dailyCreditBills, dailySalarySql, dailySalaryPayments, type DailyReportContext } from './report-daily';
import { reportSections, type ReportDatabase } from '../shared/report-query';
import { accountingFundMovement } from '../shared/report-fund-movement';

export const dailyReportBlocks = ['sales', 'expenses', 'money', 'transfers', 'transactions', 'investments', 'movement', 'balances', 'items', 'details', 'print'] as const;
export type DailyReportBlock = typeof dailyReportBlocks[number];

/** Independently requested blocks; no date slicing or adding overlapping openings. */
export async function dailyReportBlock(db: ReportDatabase, context: DailyReportContext, block: DailyReportBlock) {
  const { companyId, startDate, endDate } = context;
  if (block === 'movement') {
    return { financial: await accountingFundMovement(db, [companyId], startDate, endDate) };
  }
  if (block === 'balances') {
    const report = await accountingReport(db, [companyId], startDate, endDate, { balancesOnly: true });
    const { cash, bank, receivable, total } = report.balances;
    // A partial response must not advertise uncalculated P&L/cash-flow values.
    const financial = { basis: report.basis, currency: report.currency, companies: report.companies,
      window: report.window, accounts: report.accounts, balances: { cash, bank, receivable, total } };
    return { financial, balances: {
      opening: { cash: financial.balances.cash.opening, bank: financial.balances.bank.opening,
        credit: financial.balances.receivable.opening, total: financial.balances.total.opening },
      cashBalance: financial.balances.cash.delta, bankBalance: financial.balances.bank.delta,
      creditBalance: financial.balances.receivable.delta, totalBalance: financial.balances.total.delta,
    } };
  }
  if (block === 'money') {
    const activity = await dailyMoneyActivity(db, companyId, startDate, endDate);
    return { transfers: activity.transfers, transfersDisplay: activity.transfersDisplay,
      transactions: activity.transactions, transactionsDisplay: activity.transactionsDisplay,
      investments: activity.investments, investmentsDisplay: activity.investmentsDisplay };
  }
  if (block === 'transfers' || block === 'transactions' || block === 'investments') {
    const kind = block === 'transfers' ? 'transfer' : block === 'investments' ? 'investment' : 'money';
    const activity = await dailyMoneyActivity(db, companyId, startDate, endDate, kind);
    // Return only this block's fields so parallel responses cannot overwrite another block.
    return { [block]: activity[block], [`${block}Display`]: activity[`${block}Display`] };
  }
  if (block === 'sales') {
    const { rows: [sales] } = await db.query(dailySourceSections(context).sales, dailyArgs(context));
    return dailySales(sales);
  }
  if (block === 'expenses') {
    const sql = dailySourceSections(context);
    const [expense, salary, purchase] = await reportSections(db, [sql.expenses, sql.salaryTotals, sql.purchase], dailyArgs(context).slice(0, 3));
    return dailyExpenses(expense.rows[0], salary.rows, purchase.rows[0]);
  }
  if (block === 'items') {
    const sql = dailySourceSections(context);
    const [brands, categories] = await reportSections(db, [sql.brands, sql.categories], dailyArgs(context), dailyItemSalesWithClause(context));
    return { categorySales: dailyItems(categories.rows), brandSales: dailyItems(brands.rows) };
  }
  if (block === 'print') {
    const sql = dailySourceSections(context);
    const [credit, expenses] = await reportSections(db, [sql.creditBills, sql.printExpenses], dailyArgs(context));
    return { creditBills: dailyCreditBills(credit.rows), expenses: expenses.rows.map(({ categoryName, ...row }) =>
      ({ ...row, totalAmount: Number(row.totalAmount), expensecategory: { name: categoryName } })) };
  }
  // The expanded screen needs salary rows only; credit bills are print-only.
  const { rows } = await db.query(dailySalarySql(), dailyArgs(context).slice(0, 3));
  return { salaryPayments: dailySalaryPayments(rows) };
}
