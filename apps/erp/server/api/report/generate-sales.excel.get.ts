import { dailyExportReport } from '~/apps/erp/server/features/reports/daily/report-daily';
import { reportWindow } from '~/apps/erp/server/features/reports/shared/report-accounting';
import { reportCompany } from '~/apps/erp/server/features/reports/shared/report-access';
import { defineEventHandler, getQuery, createError, setHeader } from 'h3';
import { pool } from '~/server/db';
import ExcelJS from 'exceljs';

export default defineEventHandler(async (event) => {
  const session = await useAuthSession(event);
  const companyId = await reportCompany(event, 'viewDailyReport', true);
  const cleanup = session.data.cleanup ?? false;

  if (!companyId) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Unauthorized',
    });
  }

  const query = getQuery(event);
  const showCleanedValues = String(query.showCleanedValues) === 'true';
  const useOriginalCleanupValues = cleanup && !showCleanedValues;
  const includeCleanupPrecedence = cleanup && !showCleanedValues;

  const { from: startDate, to: endDate } = reportWindow(query);

  const {
    sales,
    totalCollections,
    collectionsByPaymentMethod,
    expenses,
    salaryGiven,
    purchase,
    transfers,
    transferCashNet,
    transferBankNet,
    transactions,
    investments,
    transactionCashNet,
    transactionBankNet,
    selectedPeriodCash,
    selectedPeriodBank,
    selectedPeriodTotal,
    moneyAccounts,
    customerDues,
    dailySales,
    dailyExpenses,
    expenseByCategory,
  } = await dailyExportReport(pool, {
    companyId,
    startDate,
    endDate,
    useOriginalCleanupValues,
    includeCleanupPrecedence,
  });
  const workbook = new ExcelJS.Workbook();

  workbook.creator = 'Financial System';
  workbook.created = new Date();

  const summarySheet = workbook.addWorksheet('Summary');

  summarySheet.addRow(['Store Financial Summary']);
  summarySheet.addRow([
    `From: ${startDate.toLocaleDateString()}  To: ${endDate.toLocaleDateString()}`,
  ]);
  summarySheet.addRow([]);

  /* ---------- SELECTED PERIOD BALANCE ---------- */

  summarySheet.addRow(['Type', 'Posted cash/bank movement']);

  summarySheet.addRow(['Cash', selectedPeriodCash]);

  summarySheet.addRow(['Bank', selectedPeriodBank]);

  summarySheet.addRow(['Total', selectedPeriodTotal]);

  summarySheet.addRow([]);
  summarySheet.addRow(['Customer dues (separate)', customerDues]);
  const positionSheet = workbook.addWorksheet('Cash and bank movement');
  positionSheet.addRow(['Account', 'Debits', 'Credits', 'Net movement']);
  for (const account of moneyAccounts) positionSheet.addRow([account.name, account.debit, account.credit, account.movement]);

  const salesSheet = workbook.addWorksheet('Sales');

  salesSheet.addRow(['Type', 'Amount']);

  salesSheet.addRow(['Total Sales', sales.total_sales]);
  salesSheet.addRow(['Cash', sales.cash]);
  salesSheet.addRow(['UPI', sales.upi]);
  salesSheet.addRow(['Card', sales.card]);
  salesSheet.addRow(['Bank', sales.bank]);
  salesSheet.addRow(['Cheque', sales.cheque]);
  salesSheet.addRow(['Credit', sales.credit]);
  const collectionsSheet = workbook.addWorksheet('Collections');
  collectionsSheet.addRow(['Total collections', totalCollections]);
  collectionsSheet.addRow(['Credit repayments (net of reversals)', totalCollections]);
  for (const [method,amount] of Object.entries(collectionsByPaymentMethod)) collectionsSheet.addRow([method,amount]);

  const expenseSheet = workbook.addWorksheet('Expenses');

  expenseSheet.addRow(['Type', 'Amount']);

  expenseSheet.addRow(['Total Expense', Number(expenses.total_expense || 0) + salaryGiven]);
  expenseSheet.addRow(['Salary Given', salaryGiven]);
  expenseSheet.addRow(['Cash', expenses.cash]);
  expenseSheet.addRow(['UPI', expenses.upi]);
  expenseSheet.addRow(['Card', expenses.card]);
  expenseSheet.addRow(['Bank', expenses.bank]);
  expenseSheet.addRow(['Cheque', expenses.cheque]);

  const purchaseSheet = workbook.addWorksheet('Purchases');

  purchaseSheet.addRow(['Type', 'Amount']);

  purchaseSheet.addRow(['Total Purchase', purchase.total_purchase]);
  purchaseSheet.addRow(['Cash', purchase.cash]);
  purchaseSheet.addRow(['UPI', purchase.upi]);
  purchaseSheet.addRow(['Card', purchase.card]);
  purchaseSheet.addRow(['Bank', purchase.bank]);
  purchaseSheet.addRow(['Cheque', purchase.cheque]);

  const transferSheet = workbook.addWorksheet('Transfers');

  transferSheet.addRow(['Account', 'Debit', 'Credit', 'Net']);

  transferSheet.addRow(['Cash', transfers.cash_debit, transfers.cash_credit, transferCashNet]);

  transferSheet.addRow(['Bank', transfers.bank_debit, transfers.bank_credit, transferBankNet]);

  const txnSheet = workbook.addWorksheet('Transactions');

  txnSheet.addRow(['Account', 'Debit', 'Credit', 'Net']);

  txnSheet.addRow(['Cash', transactions.cash_debit, transactions.cash_credit, transactionCashNet]);

  txnSheet.addRow(['Bank', transactions.bank_debit, transactions.bank_credit, transactionBankNet]);

  const investmentSheet = workbook.addWorksheet('Investments');
  investmentSheet.addRow(['Account', 'Money in', 'Money out', 'Net']);
  for (const key of ['cash', 'bank'] as const) {
    const row = investments[key];
    investmentSheet.addRow([key === 'cash' ? 'Cash' : 'Bank', row.debit, row.credit, row.net]);
  }
  if (investments.unassigned) {
    const row = investments.unassigned;
    investmentSheet.addRow(['Unassigned', row.debit, row.credit, row.net]);
  }

  const dailySalesSheet = workbook.addWorksheet('Daily Sales');
  dailySalesSheet.addRow(['Date (IST)', 'Total Sales']);
  for (const row of dailySales) dailySalesSheet.addRow([row.date, row.amount]);
  dailySalesSheet.addRow(['Total', sales.total_sales]);
  dailySalesSheet.getColumn(2).numFmt = '#,##0.00';

  const dailyExpenseSheet = workbook.addWorksheet('Daily Expenses');
  dailyExpenseSheet.addRow(['Date (IST)', 'Expenses', 'Salary', 'Total Expense']);
  for (const row of dailyExpenses) dailyExpenseSheet.addRow([row.date, row.expenses, row.salary, row.total]);
  dailyExpenseSheet.addRow(['Total', Number(expenses.total_expense || 0), salaryGiven, Number(expenses.total_expense || 0) + salaryGiven]);
  for (const column of [2, 3, 4]) dailyExpenseSheet.getColumn(column).numFmt = '#,##0.00';

  const expCatSheet = workbook.addWorksheet('Expense by Category');

  expCatSheet.addRow(['Category', 'Amount']);

  Object.entries(expenseByCategory).forEach(([category, amount]) => {
    expCatSheet.addRow([category, amount]);
  });

  workbook.worksheets.forEach((sheet) => {
    sheet.columns.forEach((column) => {
      column.width = 18;
    });
  });

  const buffer = await workbook.xlsx.writeBuffer();

  setHeader(
    event,
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );

  setHeader(event, 'Content-Disposition', 'attachment; filename="summary.xlsx"');

  return Buffer.from(buffer);
});
