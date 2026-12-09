export const yearEndChecklist = [
  { key: 'sources', label: 'Sales, purchases, expenses and payroll are complete', detail: 'Review missing postings and historical imports. Unpaid invoices may stay open.', href: '/accountant/manual-journals' },
  { key: 'bank', label: 'Cash, banks and payment settlements are reconciled', detail: 'Compare balances with statements, cash counts and courier/payment gateway settlements.', href: '/accountant/account-transactions' },
  { key: 'parties', label: 'Customer and supplier balances are verified', detail: 'Review outstanding amounts, advances, credits and disputed balances.', href: '/accountant/account-details' },
  { key: 'stock', label: 'Stock quantities and valuation are verified', detail: 'Complete stock counts and record approved differences where applicable.', href: '/products/stocks' },
  { key: 'adjustments', label: 'Year-end adjustments are complete', detail: 'Review depreciation, accruals, prepayments, tax and currency adjustments where applicable.', href: '/accountant/thirteenth-month' },
  { key: 'reports', label: 'Financial statements and supporting records are reviewed', detail: 'Review the trial balance, profit and loss, balance sheet and supporting documents below.', href: '' },
] as const;

export function financialYearWindow(year: number, startMonth: number) {
  if (!Number.isInteger(year) || year < 2000 || year > 2200 || !Number.isInteger(startMonth) || startMonth < 1 || startMonth > 12) throw new Error('Invalid financial year');
  const start = new Date(Date.UTC(year, startMonth - 1, 1));
  const next = new Date(Date.UTC(year + 1, startMonth - 1, 1));
  const end = new Date(next.getTime() - 1);
  return { key: `${year}-${String(startMonth).padStart(2, '0')}`, year, startMonth,
    label: startMonth === 1 ? `FY ${year}` : `FY ${year}-${String(year + 1).slice(-2)}`,
    from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10),
    nextFrom: next.toISOString().slice(0, 10), start, end };
}
