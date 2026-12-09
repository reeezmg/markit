import 'dotenv/config';
import assert from 'node:assert/strict';
import { Pool } from 'pg';
import { accountingMoneyActivity } from '../apps/erp/server/features/reports/shared/report-accounting';
import { previousMoneySql } from './fixtures/report-money-previous';

// CTE fixtures only: no schema or data writes. Execute the actual report SQL.
const fixtures = `WITH accountant_v2_manual_journals AS (
 SELECT id,company_id,journal_date::timestamptz,status,NULL::timestamptz AS deleted_at,
 source_type,reversed_from_id,1::numeric AS exchange_rate FROM (VALUES
 ('original','a','2026-09-30','PUBLISHED','INVESTOR',NULL::text),
 ('reverse','a','2026-10-02','PUBLISHED','INVESTOR_REVERSAL','original'),
 ('legacy','a','2026-10-03','PUBLISHED','LEGACY_INVESTOR',NULL),
 ('native','a','2026-10-03','PUBLISHED','INVESTOR',NULL),
 ('withdraw','a','2026-10-04','PUBLISHED','INVESTOR',NULL),
 ('receive','a','2026-10-04','PUBLISHED','MONEY_RECEIVE',NULL),
 ('transfer','a','2026-10-04','PUBLISHED','ACCOUNT_TRANSFER',NULL),
 ('import-original','a','2026-09-30','PUBLISHED','LEGACY_TRANSACTION',NULL),
 ('import-reverse','a','2026-10-02','PUBLISHED','MANUAL_REVERSAL','import-original'),
 ('import','a','2026-10-03','PUBLISHED','LEGACY_TRANSACTION',NULL),
 ('unlinked','a','2026-10-03','PUBLISHED','MANUAL',NULL),
 ('draft','a','2026-10-04','DRAFT','INVESTOR',NULL),
 ('foreign','b','2026-10-04','PUBLISHED','INVESTOR',NULL)
 ) j(id,company_id,journal_date,status,source_type,reversed_from_id)
), accountant_v2_accounting_accounts AS (
 SELECT * FROM (VALUES ('cash','a','Cash','CASH'),('bank','a','Bank','BANK'),
 ('bank2','a','Second Bank','BANK'),('equity','a','Capital','EQUITY'),('foreign-cash','b','Cash','CASH'))
 a(id,company_id,name,account_type)
), accountant_v2_manual_journal_lines AS (
 SELECT *,NULL::timestamptz AS deleted_at,NULL::text AS distributor_id,
 '{}'::jsonb AS source_parties FROM (VALUES
 ('original','a','cash','DEBIT',100::numeric),
 ('reverse','a','cash','CREDIT',100),
 ('legacy','a','cash','DEBIT',300),
 ('legacy','a','equity','CREDIT',300),
 ('native','a','cash','DEBIT',200),
 ('native','a','bank2','DEBIT',25),
 ('withdraw','a','bank','CREDIT',50),
 ('receive','a','cash','DEBIT',20),
 ('transfer','a','cash','CREDIT',40),
 ('transfer','a','bank','DEBIT',40),
 ('import-original','a','bank','DEBIT',9),
 ('import-reverse','a','bank','CREDIT',9),
 ('import','a','bank','DEBIT',30),
 ('unlinked','a','cash','DEBIT',999),
 ('draft','a','cash','DEBIT',999),
 ('foreign','b','foreign-cash','DEBIT',999)
 ) l(journal_id,company_id,account_id,side,amount)
), accountant_v2_accountant_audit AS (
 SELECT id,company_id,resource,action,"after"::jsonb FROM (VALUES
 ('audit-original','a','transaction-history-import','imported','{"journalId":"import-original","sourceRow":{"party_type":"CUSTOMER"}}'),
 ('audit-import','a','transaction-history-import','imported','{"journalId":"import","sourceRow":{"party_type":"SUPPLIER"}}'),
 ('audit-import-duplicate','a','transaction-history-import','imported','{"journalId":"import","sourceRow":{"party_type":"SUPPLIER"}}'),
 ('audit-other-company','b','transaction-history-import','imported','{"journalId":"unlinked"}'),
 ('audit-other-resource','a','other-resource','imported','{"journalId":"unlinked"}'),
 ('audit-other-action','a','transaction-history-import','other-action','{"journalId":"unlinked"}')
 ) audit(id,company_id,resource,action,"after")
)
`;
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const db = await pool.connect();
try {
  await db.query('BEGIN READ ONLY');
  const activity = await accountingMoneyActivity(
    { query: (sql, args) => db.query(fixtures + sql.replace(/^WITH /, ', '), args) },
    ['a'], new Date('2026-10-01T00:00:00Z'), new Date('2026-10-05T23:59:59Z')
  );
  assert.deepEqual(activity.investments, {
    cash: { debit: 500, credit: 100, net: 400 },
    bank: { debit: 25, credit: 50, net: -25 },
  });
  assert.equal(activity.investmentsDisplay.find(row => row.id === 'bank').net, -50);
  assert.equal(activity.investmentsDisplay.find(row => row.id === 'bank2').net, 25);
  assert.equal(activity.investmentsDisplay.reduce((sum, row) => sum + row.net, 0), 375);
  assert.equal(activity.transactionsDisplay.find(row => row.name === 'Cash').net, 20);
  assert.equal(activity.transactions.cash.net, 20);
  assert.equal(activity.transactions.bank.net, 51);
  assert.equal(activity.moneyTransactions.in.total, 80);
  assert.equal(activity.moneyTransactions.out.total, 9);
  assert.equal(activity.moneyTransactions.in.byParty.SUPPLIER, 60);
  assert.equal(activity.moneyTransactions.out.byParty.CUSTOMER, 9);
  assert.equal(activity.transfers.cash.net + activity.transfers.bank.net, 0);
  for (const [kind, key] of [['transfer', 'transfers'], ['money', 'transactions'], ['investment', 'investments']] as const) {
    const part = await accountingMoneyActivity(
      { query: (sql, args) => db.query(fixtures + sql.replace(/^WITH /, ', '), args) },
      ['a'], new Date('2026-10-01T00:00:00Z'), new Date('2026-10-05T23:59:59Z'), kind
    );
    assert.deepEqual(part[key], activity[key], `${kind} totals match the combined query`);
    assert.deepEqual(part[`${key}Display`], activity[`${key}Display`], `${kind} details match the combined query`);
    for (const other of ['transfers', 'transactions', 'investments'] as const) {
      if (other !== key) assert.deepEqual(part[other], {
        cash: { debit: 0, credit: 0, net: 0 }, bank: { debit: 0, credit: 0, net: 0 },
      }, `${kind} excludes ${other}`);
    }
  }
  // Compare with the former join for nonempty imports, reversal-parent links,
  // resource/action isolation, normal native activity and combined company scope.
  for (const ids of [['a'], ['b'], ['a', 'b'], []]) {
    for (const kind of [undefined, 'money', 'transfer', 'investment'] as const) {
      const currentDb = { query: (sql: string, args?: any[]) => db.query(fixtures + sql.replace(/^WITH /, ', '), args) };
      const legacyDb = { query: (sql: string, args?: any[]) => {
        return db.query(fixtures + previousMoneySql(args?.length === 4), args);
      } };
      const from = new Date('2026-10-01T00:00:00Z'), to = new Date('2026-10-05T23:59:59Z');
      assert.deepEqual(await accountingMoneyActivity(currentDb, ids, from, to, kind),
        await accountingMoneyActivity(legacyDb, ids, from, to, kind), `Legacy parity for ${ids}/${kind}`);
    }
  }
  console.log('Read-only investment fixtures passed: native/imported movements, dated reversal, cash/bank-only, draft/date/company isolation and Receive/Pay separation');
} finally {
  await db.query('ROLLBACK');
  db.release();
  await pool.end();
}
