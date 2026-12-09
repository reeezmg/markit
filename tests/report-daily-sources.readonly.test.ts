import 'dotenv/config';
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import { dailyMoneyActivity } from '../apps/erp/server/features/reports/daily/report-daily-money';
import { billSalesSql } from '../apps/erp/server/features/reports/shared/report-bill-sales';

// Shadow every source with SELECT-only CTEs. No records or schemas are written.
const table = (name: string, columns: string, rows: object[]) =>
  `${name} AS (SELECT * FROM jsonb_to_recordset('${JSON.stringify(rows).replaceAll("'", "''")}'::jsonb) AS r(${columns}))`;
const date = '2026-11-02T00:00:00Z';
const transfer = (id: string, extra = {}) => ({ id, company_id: 'a', transfer_date: date,
  from_account_id: 'cash', to_account_id: 'bank', amount: 10, exchange_rate: 2, ...extra });
const event = (id: string, kind: string, amount: number, details: object, extra = {}) =>
  ({ id, company_id: 'a', event_date: '2026-11-02', kind, amount, details, ...extra });
const legacyMoney = (id: string, extra = {}) => ({ id, company_id: 'a', created_at: date,
  payment_mode: 'CASH', party_type: 'CUSTOMER', status: 'PAID', direction: 'RECEIVED', amount: 60, ...extra });
const journal = (id: string, source_type: string, extra = {}) => ({ id, company_id: 'a', source_type,
  journal_date: date, status: 'PUBLISHED', exchange_rate: 1, ...extra });
const line = (journal_id: string, side: string, amount: number, extra = {}) =>
  ({ journal_id, company_id: 'a', account_id: 'cash', side, amount, source_parties: {}, ...extra });
const fixtures = 'WITH ' + [
  table('accountant_v2_accounting_accounts', 'id text,company_id text,name text,account_type text', [
    { id: 'cash', company_id: 'a', name: 'Till', account_type: 'CASH' },
    { id: 'bank', company_id: 'a', name: 'Main bank', account_type: 'BANK' },
    { id: 'foreign', company_id: 'b', name: 'Foreign bank', account_type: 'BANK' },
  ]),
  table('accountant_v2_account_transfers', 'id text,company_id text,transfer_date timestamp,from_account_id text,to_account_id text,amount numeric,exchange_rate numeric,deleted_at timestamp', [
    transfer('native'), transfer('copy', { amount: 30, exchange_rate: 1, from_account_id: 'bank', to_account_id: 'cash' }),
    transfer('deleted-copy', { deleted_at: date }), transfer('foreign', { company_id: 'b' }),
  ]),
  table('account_transfers', 'id text,company_id text,created_at timestamp,from_type text,from_account_id text,to_type text,to_account_id text,amount numeric', [
    ...['old-copy', 'old-deleted-copy', 'old-only'].map(id => ({ id, company_id: 'a', created_at: date,
      from_type: 'CASH', to_type: 'BANK', amount: 5 })),
  ]),
  table('accountant_v2_accountant_audit', 'company_id text,resource text,action text,"resourceId" text,"after" jsonb', [
    { company_id: 'a', resource: 'transfer-history-import', action: 'imported', resourceId: 'old-copy', after: { transferId: 'copy' } },
    { company_id: 'a', resource: 'transfer-history-import', action: 'imported', resourceId: 'old-deleted-copy', after: { transferId: 'deleted-copy' } },
    ...[1, 2].map(() => ({ company_id: 'a', resource: 'transaction-history-import', action: 'imported', after: { journalId: 'imported' } })),
    ...[1, 2].map(() => ({ company_id: 'a', resource: 'transaction-history-import', action: 'imported', after: { journalId: 'adopted-history' } })),
  ]),
  table('accountant_v2_investor_events', 'id text,company_id text,event_date date,kind text,amount numeric,details jsonb,reversed_id text,legacy_id text', [
    event('original', 'CAPITAL_IN', 100, { counterAccountId: 'cash' }, { event_date: '2026-10-30' }),
    event('reverse', 'REVERSAL', 100, { originalKind: 'CAPITAL_IN' }, { reversed_id: 'original' }),
    event('paid', 'CAPITAL_IN', 100, { counterAccountId: 'cash' }),
    event('profit', 'PROFIT_PAY', 15, { counterAccountId: 'bank' }),
    event('loan', 'LOAN_IN', 50, { loanId: 'loan' }),
    event('loan-reverse', 'REVERSAL', 20, { loanId: 'loan', originalKind: 'LOAN_OUT' }, { reversed_id: 'loan-event' }),
    event('shares', 'SHARE_BUY', 500, { counterAccountId: 'cash', paidAmount: 25 }),
    event('share-paid', 'CAPITAL_IN', 25, { counterAccountId: 'cash', settleTradeId: 'shares' }),
    event('pending', 'CAPITAL_IN', 1000, { legacyStatus: 'PENDING', paymentMode: 'CASH' }, { legacy_id: 'pending-old' }),
    event('adopted', 'CAPITAL_IN', 40, { legacyStatus: 'COMPLETED', paymentMode: 'BANK' }, { legacy_id: 'old-imported' }),
    event('unknown', 'CAPITAL_IN', 7, { counterAccountId: 'foreign' }),
    event('foreign', 'CAPITAL_IN', 999, { counterAccountId: 'cash' }, { company_id: 'b' }),
    event('prior-day', 'CAPITAL_IN', 999, { counterAccountId: 'cash' }, { event_date: '2026-10-31' }),
    event('first-day', 'CAPITAL_IN', 3, { counterAccountId: 'cash' }, { event_date: '2026-11-01' }),
    event('last-day', 'CAPITAL_OUT', 2, { counterAccountId: 'cash' }, { event_date: '2026-11-30' }),
    event('allocation', 'PROFIT_ALLOCATE', 999, { counterAccountId: 'cash' }),
    event('next-day', 'CAPITAL_IN', 999, { counterAccountId: 'cash' }, { event_date: '2026-12-01' }),
  ]),
  table('accountant_v2_loans', 'id text,company_id text,accounts jsonb', [{ id: 'loan', company_id: 'a', accounts: { bank: 'bank' } }]),
  table('bank_accounts', 'id text,company_id text,bank_name text', [
    { id: 'old-bank', company_id: 'a', bank_name: 'Archive bank' },
    { id: 'foreign-bank', company_id: 'b', bank_name: 'Foreign archive' },
  ]),
  table('investments', 'id text,company_id text,created_at timestamp,status text,payment_mode text,direction text,amount numeric', [
    ...['old-imported', 'pending-old', 'old-only'].map(id => ({ id, company_id: 'a', created_at: date,
      status: 'COMPLETED', payment_mode: 'CASH', direction: 'IN', amount: 35 })),
  ]),
  table('money_transactions', 'id text,company_id text,created_at timestamp,payment_mode text,party_type text,status text,direction text,amount numeric,account_id text', [
    legacyMoney('standalone'), legacyMoney('bank-payment', { payment_mode: 'BANK', direction: 'GIVEN', amount: 10, account_id: 'old-bank' }),
    legacyMoney('pending', { status: 'PENDING' }), legacyMoney('salary'), legacyMoney('supplier'), legacyMoney('ledger'),
    legacyMoney('foreign', { company_id: 'b' }),
  ]),
  table('salary_payments', 'company_id text,money_transaction_id text', [{ company_id: 'a', money_transaction_id: 'salary' }]),
  table('distributor_credits', 'company_id text,money_transaction_id text', [{ company_id: 'a', money_transaction_id: 'supplier' }]),
  table('user_ledger_entries', 'company_id text,id text,source_type text', [{ company_id: 'a', id: 'ledger', source_type: 'MANUAL' }]),
  table('accountant_v2_manual_journals', 'id text,company_id text,journal_date timestamp,status text,deleted_at timestamp,source_type text,source_id text,reversed_from_id text,exchange_rate numeric', [
    journal('native', 'MONEY_RECEIVE'), journal('reversal', 'MONEY_REVERSAL', { reversed_from_id: 'native' }),
    journal('imported', 'MONEY_RECEIVE'), journal('imported-reversal', 'MANUAL_REVERSAL', { reversed_from_id: 'imported' }),
    journal('adopted-history', 'LEGACY_CASH_BANK_HISTORY'),
    journal('adopted-history-reverse', 'MANUAL_REVERSAL', { reversed_from_id: 'adopted-history' }),
    journal('legacy-pay', 'LEGACY_MONEY_PAY'),
    journal('foreign-money', 'MONEY_RECEIVE', { company_id: 'b' }),
    journal('deleted-money', 'MONEY_RECEIVE', { deleted_at: date }),
    journal('unrelated', 'INVESTOR'), journal('draft', 'MONEY_RECEIVE', { status: 'DRAFT' }),
    journal('receipt-reversal', 'ERP_CREDIT_RECEIPT_REVERSAL', { source_id: 'reversed', journal_date: '2026-11-04T00:00:00Z' }),
  ]),
  table('accountant_v2_manual_journal_lines', 'journal_id text,company_id text,account_id text,side text,amount numeric,deleted_at timestamp,distributor_id text,source_parties jsonb', [
    line('native', 'DEBIT', 12), line('reversal', 'CREDIT', 12), line('imported', 'DEBIT', 60),
    line('imported-reversal', 'CREDIT', 5), line('unrelated', 'DEBIT', 999), line('draft', 'DEBIT', 999),
    line('adopted-history', 'DEBIT', 40, { account_id: 'bank' }),
    line('adopted-history-reverse', 'CREDIT', 8, { account_id: 'bank' }),
    line('legacy-pay', 'CREDIT', 10, { account_id: 'bank' }),
    line('foreign-money', 'DEBIT', 999, { company_id: 'b', account_id: 'foreign' }),
    line('deleted-money', 'DEBIT', 999),
  ]),
  table('accountant_v2_money_sources', 'id text,company_id text,transaction_date timestamp,direction text,money_account_id text,amount numeric,exchange_rate numeric,status text,deleted_at timestamp', [
    ...[
      ['native','RECEIVE','cash',12],['reversal','PAY','cash',12],['imported','RECEIVE','cash',60],['imported-reversal','PAY','cash',5],
      ['adopted-history','RECEIVE','bank',40],['adopted-history-reverse','PAY','bank',8],['legacy-pay','PAY','bank',10],
    ].map(([id,direction,money_account_id,amount])=>({id,company_id:'a',transaction_date:date,direction,money_account_id,amount,exchange_rate:1,status:'PUBLISHED'})),
    {id:'foreign-source',company_id:'b',transaction_date:date,direction:'RECEIVE',money_account_id:'foreign',amount:999,exchange_rate:1,status:'PUBLISHED'},
    {id:'deleted-source',company_id:'a',transaction_date:date,direction:'RECEIVE',money_account_id:'cash',amount:999,exchange_rate:1,status:'PUBLISHED',deleted_at:date},
    {id:'draft-source',company_id:'a',transaction_date:date,direction:'RECEIVE',money_account_id:'cash',amount:999,exchange_rate:1,status:'DRAFT'},
  ]),
  table('bills', 'id text,company_id text,created_at timestamp,payment_status text,payment_method text,split_payments jsonb,grand_total numeric,deleted boolean,is_markit boolean,precedence boolean', [
    { id: 'bill', company_id: 'a', created_at: date, payment_status: 'PENDING', payment_method: 'Credit', grand_total: 1000, deleted: false, is_markit: false },
    { id: 'cleanup', company_id: 'a', created_at: date, payment_status: 'PAID', payment_method: 'Cash', grand_total: 999, deleted: false, is_markit: false, precedence: true },
  ]),
  table('payments', 'id text,company_id text,bill_id text,payment_date timestamp,payment_mode text,amount numeric,status text,deleted boolean', [
    { id: 'unposted-receipt', company_id: 'a', bill_id: 'bill', payment_date: date, payment_mode: 'Cash', amount: 100, status: 'POS_CREDIT_RECEIPT', deleted: false },
    { id: 'reversed', company_id: 'a', bill_id: 'bill', payment_date: date, payment_mode: 'Bank', amount: 20, status: 'POS_CREDIT_REVERSED', deleted: false },
    ...['DIRECT', 'POS_CREDIT_RECEIPT'].map((status, i) => ({ id: 'excluded' + i, company_id: 'a', bill_id: i ? 'cleanup' : 'bill', payment_date: date, payment_mode: 'Cash', amount: 999, status, deleted: false })),
  ]),
].join(',\n') + '\n';
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const connection = await pool.connect();
try {
  await connection.query('BEGIN READ ONLY');
  await connection.query('SET LOCAL statement_timeout=15000');
  const db = { query: (sql: string, args?: any[]) => {
    assert.doesNotMatch(sql, /\b(?:FROM|JOIN)\s+(?:account_transfers|investments|money_transactions|bank_accounts)\b/i,
      'Daily activity must never read legacy archive tables');
    if(sql.includes('accountant_v2_money_sources')) assert.doesNotMatch(sql,/accountant_v2_manual_journal|accountant_v2_accountant_audit/,
      'Receive/Pay reports read the source table without scanning journals or audit history');
    return connection.query(fixtures + sql.replace(/^WITH /, ', '), args);
  } };
  const from = new Date('2026-11-01T00:00:00+05:30'), to = new Date('2026-11-30T23:59:59.999+05:30');
  const result = await dailyMoneyActivity(db, 'a', from, to);
  assert.deepEqual(result.transfers, { cash: { debit: 30, credit: 20, net: 10 }, bank: { debit: 20, credit: 30, net: -10 } });
  assert.deepEqual(result.investments, { cash: { debit: 128, credit: 102, net: 26 }, bank: { debit: 110, credit: 15, net: 95 }, unassigned: { debit: 7, credit: 0, net: 7 } });
  assert.deepEqual(result.transactions, { cash: { debit: 72, credit: 17, net: 55 }, bank: { debit: 40, credit: 18, net: 22 } });
  assert.equal(result.investmentsDisplay.some(row => row.name === 'Foreign bank'), false);
  assert.equal(result.transactionsDisplay.find(row => row.type === 'BANK')?.name, 'Main bank');
  for (const [kind, field] of [['transfer', 'transfers'], ['money', 'transactions'], ['investment', 'investments']] as const) {
    const part = await dailyMoneyActivity(db, 'a', from, to, kind);
    assert.deepEqual(part[field], result[field]);
    assert.deepEqual(part[`${field}Display`], result[`${field}Display`]);
  }
  const receipt = async (start: string, end: string) => (await db.query(billSalesSql('b.grand_total', false, true), ['a', start, end, false])).rows[0];
  const original = await receipt('2026-11-01', '2026-11-03');
  assert.equal(Number(original.total_collections), 120, 'Source receipts do not require original journals; reversal retains original date');
  assert.equal(Number(original.total_sales), 1000, 'Collections never increase sales or include cleanup bills');
  assert.equal(Number((await receipt('2026-11-04', '2026-11-05')).total_collections), -20, 'Negative receipt uses effective reversal date');
  assert.equal(Number((await receipt('2026-11-01', '2026-11-30')).total_collections), 100);
  console.log('PASS current-only Daily SQL: legacy archives excluded, migrated current records counted once, FX, paid investments, reversals, loans, missing accounts, date/company/status scope and receipt dates. SELECT-only fixtures.');
} finally {
  await connection.query('ROLLBACK'); connection.release(); await pool.end();
}
