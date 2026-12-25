import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountantContext } from '../apps/finance/server/features/accountant/shared/context';
import { partyAccountsRouter, partyStatementSql } from '../apps/finance/server/features/accountant/shared/party-accounts';
import { createPartyStatementPdf, type PartyStatement } from '../apps/finance/features/accountant/party-accounts/utils/party-statement';
import { financeApiRule } from '../apps/finance/utils/finance-permissions';

const user = { companyId: 'company-a', userId: 'staff', role: 'accountant' };
const client = { kind: 'client', partyId: 'client-a' };
const company = { findUnique: async () => ({ name: 'Example Company', currency: 'INR' }) };

async function get(path: string, query: Record<string, string>, db: any) {
  let result: any;
  const response = { json: (data: unknown) => { result = data; }, status: () => response };
  await accountantContext.run({ ...user, db, readOnly: true }, () =>
    partyAccountsRouter.dispatch('GET', path, { user, query, body: {}, params: {} }, response),
  );
  return result;
}

test('statement groups monetary sides once and carries separate receivable and payable balances across pages', () => {
  const query = {
    kind: 'client' as const, partyId: 'client-a', alsoPartyId: 'supplier-a', from: '2026-12-01', to: '2026-12-04', page: 2, pageSize: 5,
  };
  const { values, sql } = partyStatementSql(user.companyId, query);
  assert.deepEqual(values, [
    'company-a', '[{"kind":"client","id":"client-a"},{"kind":"distributor","id":"supplier-a"}]',
    '2026-12-01T00:00:00.000Z', '2026-12-04T23:59:59.999Z', 5, 5,
  ]);
  assert.match(sql, /l.company_id=\$1.*l.deleted_at IS NULL.*j.status='PUBLISHED'/);
  assert.match(sql, /j.source_type IS DISTINCT FROM 'STOCK_CONTROL'/);
  assert.match(sql, /a.account_type NOT IN \('STOCK','COST_OF_GOODS_SOLD'\)/);
  assert.match(sql, /SELECT kind,id FROM jsonb_to_recordset/);
  assert.match(sql, /AND EXISTS \(\s+SELECT 1 FROM selected_parties/);
  assert.match(sql, /i\.legacy_user_id=r\.id/);
  assert.match(sql, /ds\.contact_id=r\.id/);
  assert.match(sql, /WHEN 'creditAccount' THEN l\.source_parties->'creditAccount'->>'id'=selected\.id/);
  assert.match(sql, /'PARTY_BALANCE','PARTY_RECEIVE','PARTY_PAY'/);
  assert.match(sql, /'COST','COST_PAYMENT','SETTLEMENT'/);
  assert.match(sql, /'salaryPayable'/);
  assert.match(sql, /r\.liability_account_id=a\.id/);
  assert.match(sql, /THEN 'capital'/);
  assert.match(sql, /WHEN 'client' THEN l.source_parties->'client'->>'id'=selected.id/);
  assert.match(sql, /greatest\(\s+coalesce\(sum\(amount\) FILTER \(WHERE side='DEBIT'\),0\),\s+coalesce\(sum\(amount\) FILTER \(WHERE side='CREDIT'\),0\)/);
  assert.match(sql, /FILTER \(WHERE account_type='ACCOUNTS_RECEIVABLE'\),0\) AS receivable/);
  assert.match(sql, /FILTER \(WHERE account_type='ACCOUNTS_PAYABLE'\),0\) AS payable/);
  assert.match(sql, /string_agg\(DISTINCT account_name, ' · ' ORDER BY account_name\) AS particulars/);
  assert.match(sql, /'PO-'\|\|po.purchase_order_no, 'PR-'\|\|pr.return_no/);
  assert.match(sql, /original.id=j.reversed_from_id/);
  assert.match(sql, /ec\.signature->'metadata'->>'orderId'/);
  assert.match(sql, /FILTER \(WHERE account_code='MONEY-CLEARING'\),0\) AS unallocated/);
  assert.match(sql, /sum\(receivable-payable\) OVER \(ORDER BY journal_date,created_at,id ROWS UNBOUNDED PRECEDING\)/);
  assert.match(sql, /FROM running WHERE \$3::timestamp IS NULL OR journal_date>=\$3::timestamp/);
  assert.match(sql, /ORDER BY journal_date,created_at,id LIMIT \$5::int OFFSET \$6::int/);
  assert.throws(() => partyStatementSql(user.companyId, { ...query, from: '2026-12-05' }), /From date/);
});

test('combined statement checks both company records and includes unallocated cash without changing dues', async () => {
  const calls: unknown[][] = [];
  const db = {
    company,
    $queryRawUnsafe: async (sql: string, ...values: unknown[]) => {
      calls.push(values);
      if (sql.includes('AS parties')) {
        if (values[1] === 'client' && values[2] === 'client-a') return [{ id: 'client-a', kind: 'client', name: 'Example Client' }];
        if (values[1] === 'distributor' && values[2] === 'supplier-a') return [{ id: 'supplier-a', kind: 'distributor', name: 'Example Supplier' }];
        return [];
      }
      return [{ total: 8, openingReceivable: '0', openingPayable: '0', receivable: '10000', payable: '4000',
        additionalBalances: [{ id: 'salary', name: 'Salary payable', kind: 'liability', opening: 200, closing: 500 }], data: [
        { id: 'sale', date: '2026-12-01', number: 'ERP-cad7e724234ca036f64565458', reference: 'INV-430', sourceType: 'ERP_BILL', amount: 10000, receivable: 10000, payable: 0, net: 10000, unallocated: 0 },
        { id: 'purchase', date: '2026-12-02', number: 'DIST-cad7e724234ca036f64565458', reference: '782', sourceNumber: 'PO-282',
          sourceType: 'DISTRIBUTOR', amount: 4000, receivable: 0, payable: 4000, net: 6000, unallocated: 0 },
        { id: 'voucher', date: '2026-12-03', number: 'RC-1', reference: 'bank-private', particulars: 'Cash · Receive / Pay clearing',
          sourceType: 'MONEY_RECEIVE', amount: 150, receivable: 0, payable: 0, net: 6000, unallocated: 150 },
        { id: 'expense', date: '2026-12-04', number: 'ERP-some-long-journal-reference', reference: 'EXP-504',
          sourceType: 'ERP_EXPENSE', amount: 50, receivable: 0, payable: 0, net: 6000, unallocated: 0 },
        { id: 'other', date: '2026-12-04', number: 'LEGACY-long-journal-a1b2c3', sourceType: 'MANUAL',
          amount: 25, receivable: 0, payable: 0, net: 6000, unallocated: 0 },
        { id: 'rental', date: '2026-12-04', number: 'RENT-20112233-4455-4677-8899-001122f08285', reference: 'RENT-1',
          sourceType: 'RENTAL_CHECKOUT', amount: 25, receivable: 0, payable: 0, net: 6000, unallocated: 0 },
        { id: 'ecommerce', date: '2026-12-04', number: 'EC-cad7e724234ca036f64565458', reference: 'Order 42',
          sourceType: 'ECOMMERCE', amount: 25, receivable: 0, payable: 0, net: 6000, unallocated: 0 },
        { id: 'reversal', date: '2026-12-04', number: 'ERP-R-cad7e724234ca036f64565458', sourceNumber: 'INV-430',
          sourceType: 'ERP_REVERSAL', amount: 25, receivable: 0, payable: 0, net: 6000, unallocated: 0 },
      ] }];
    },
  };
  const query = { ...client, alsoPartyId: 'supplier-a' };
  const statement = await get('/statement', query, db);
  assert.deepEqual(statement.opening, { receivable: 0, payable: 0 });
  assert.deepEqual(statement.closing, { receivable: 10000, payable: 4000 });
  assert.equal(statement.additionalBalances[0].closing, 500);
  assert.equal(statement.alsoParty.name, 'Example Supplier');
  assert.equal(statement.data[0].number, 'INV-430');
  assert.equal(statement.data[3].number, 'EXP-504');
  assert.equal(statement.data[4].number, '');
  assert.equal(statement.data[5].number, 'RENT-1');
  assert.equal(statement.data[6].number, 'ORD-42');
  assert.equal(statement.data[7].number, 'INV-430');
  assert.equal(statement.data[1].number, 'PO-282');
  assert.equal(statement.data[1].reference, '782');
  assert.equal(statement.data[2].reference, 'bank-private');
  assert.equal(statement.data[2].particulars, 'Cash · Receive / Pay clearing');
  assert.deepEqual(statement.data.map((row: { net: number }) => row.net), [10000, ...Array(7).fill(6000)]);
  const nextPage = await get('/statement', { ...query, page: '2', pageSize: '5' }, db);
  assert.equal(nextPage.data[0].number, 'INV-430');
  assert.equal(nextPage.data[0].id, 'sale');
  const exported: PartyStatement = await get('/statement', { ...query, page: '2', export: 'all' }, db);
  assert.deepEqual(calls.at(-1)?.slice(-2), [null, 0]);
  assert.deepEqual([exported.data[2].reference, exported.data[2].particulars], [null, null]);
  assert.equal(exported.data[1].number, 'PO-282');
  assert.equal(exported.data[0].number, 'INV-430');
  assert.equal(exported.data[3].number, 'EXP-504');
  assert.equal(exported.data[4].number, '');
  assert.equal(exported.data[5].number, 'RENT-1');
  assert.equal(exported.data[1].reference, null);
  const pdf = await createPartyStatementPdf(statement, { from: '2026-12-01', to: '2026-12-04' });
  const contents = Buffer.from(pdf.output('arraybuffer')).toString('latin1');
  assert.ok(contents.startsWith('%PDF'));
  assert.match(contents, /Example Client/);
  assert.match(contents, /Example Supplier/);
  assert.match(contents, /RC-1/);
  assert.match(contents, /PO-282/);
  assert.match(contents, /INV-430/);
  assert.match(contents, /EXP-504/);
  assert.match(contents, /RENT-1/);
  assert.match(contents, /ORD-42/);
  assert.doesNotMatch(contents, /cad7e724234ca036f64565458|a1b2c3|f08285/);
  assert.match(contents, /6,000.00 receivable/);
  assert.match(contents, /150.00 receipt/);
  assert.match(contents, /Salary payable/);
  assert.doesNotMatch(contents, /bank-private|Receive \/ Pay clearing/);
  await assert.rejects(get('/statement', { ...query, alsoPartyId: 'other-company' }, db), /Company party/);
  await assert.rejects(get('/statement', { ...query, kind: 'investor' }, db), /Combined statements require/);
});

test('a B2B statement can include an explicitly selected company contact', async () => {
  const query = { kind: 'creditAccount', partyId: 'b2b-a', alsoKind: 'contact', alsoPartyId: 'contact-a' };
  const db = {
    company,
    $queryRawUnsafe: async (sql: string, ...values: unknown[]) => {
      if (sql.includes('AS parties')) {
        assert.equal(values[0], user.companyId);
        if (values[1] === 'creditAccount' && values[2] === 'b2b-a') return [{ id: 'b2b-a', kind: 'creditAccount', name: 'B2B account' }];
        if (values[1] === 'contact' && values[2] === 'contact-a') return [{ id: 'contact-a', kind: 'contact', name: 'Contact' }];
        return [];
      }
      assert.equal(values[1], '[{"kind":"creditAccount","id":"b2b-a"},{"kind":"contact","id":"contact-a"}]');
      return [{ total: 0, openingReceivable: '0', openingPayable: '0', receivable: '0', payable: '0', data: [] }];
    },
  };
  assert.equal((await get('/statement', query, db)).alsoParty.kind, 'contact');
  await assert.rejects(get('/statement', { ...query, alsoPartyId: 'other-company' }, db), /Company party/);
  await assert.rejects(get('/statement', { ...query, alsoKind: 'creditAccount', alsoPartyId: 'b2b-a' }, db), /different second party record/);
});

test('voucher lookup checks party membership before loading the journal', async () => {
  let authorized = false;
  const db = {
    $queryRawUnsafe: async (sql: string, ...values: unknown[]) => {
      if (sql.includes('AS parties')) return [{ id: 'client-a', kind: 'client', name: 'Example Client' }];
      assert.deepEqual(values, ['company-a', '[{"kind":"client","id":"client-a"}]', 'journal-a']);
      return authorized ? [{ '?column?': 1 }] : [];
    },
    accountantManualJournal: { findFirst: async ({ where, select }: any) => {
      assert.ok(authorized);
      assert.deepEqual(where, { id: 'journal-a', companyId: 'company-a', deletedAt: null, status: 'PUBLISHED' });
      assert.deepEqual(select.lines.where, { companyId: 'company-a', deletedAt: null });
      return { sourceType: 'ERP_BILL', lines: [{ side: 'DEBIT' }, { side: 'CREDIT' }] };
    } },
  };
  await assert.rejects(get('/voucher/journal-a', client, db), /Voucher for this party/);
  authorized = true;
  assert.equal((await get('/voucher/journal-a', client, db)).lines.length, 2);
});

test('party balance entries keep the selected party on both journal lines and protect approval and retry', async () => {
  const ar = 'c111111111111111111111111', ap = 'c222222222222222222222222', offset = 'c333333333333333333333333';
  const bank = 'c444444444444444444444444', clearing = 'c555555555555555555555555';
  const accounts = [
    { id: ar, accountType: 'ACCOUNTS_RECEIVABLE' },
    { id: ap, accountType: 'ACCOUNTS_PAYABLE' },
    { id: offset, accountType: 'EQUITY' },
    { id: bank, accountType: 'BANK' },
    { id: clearing, accountType: 'EQUITY', category: 'EQUITY', code: 'MONEY-CLEARING' },
  ];
  const receipts = new Map<string, unknown>();
  const journals: any[] = [];
  let approval = 'NONE', locked = false, bankingLocked = false, clearingActive = true;
  const db = {
    company,
    accountantPreference: { findUnique: async () => ({ journalApprovalType: approval }) },
    accountantTransactionLock: { findFirst: async ({ where }: any) =>
      locked || (bankingLocked && where.module.in.includes('BANKING')) ? { lockDate: new Date('2026-12-30') } : null },
    accountantAccountingAccount: { findMany: async ({ where }: any) =>
      accounts.filter(account => (account.id !== clearing || clearingActive) &&
        (where.OR ? where.OR.some((match: Record<string, string>) =>
          Object.entries(match).every(([field, value]) => account[field as keyof typeof account] === value))
          : where.id.in.includes(account.id))) },
    accountantAudit: { create: async () => ({}) },
    accountantManualJournal: {
      count: async () => journals.length,
      create: async ({ data }: any) => {
        journals.push(data);
        return { id: 'journal-' + journals.length, ...data };
      },
    },
    $executeRaw: async () => undefined,
    $executeRawUnsafe: async (sql: string, ...values: string[]) => {
      if (sql.startsWith('INSERT')) receipts.set(values[0], JSON.parse(values[5]));
    },
    $queryRawUnsafe: async (sql: string, ...values: string[]) => {
      if (sql.includes('AS parties')) return values[2] === 'supplier' || values[2] === 'client-a'
        ? [{ id: values[2], kind: values[1], name: 'Party' }] : [];
      if (sql.startsWith('SELECT "after"')) return receipts.has(values[0]) ? [{ after: receipts.get(values[0]) }] : [];
      throw new Error('Unexpected query: ' + sql);
    },
  };
  async function post(body: Record<string, unknown>) {
    let result: any;
    const response = { json: (data: unknown) => { result = data; }, status: () => response };
    await accountantContext.run({ ...user, db }, () =>
      partyAccountsRouter.dispatch('POST', '/entries', { user, query: {}, body, params: {} }, response),
    );
    return result;
  }
  const input = { ...client, requestId: '01234567-abcd-4def-9012-0123456789ab', direction: 'RECEIVABLE',
    accountId: ar, offsetAccountId: offset, notes: 'Opening customer balance', date: '2026-12-10', amount: 50, status: 'PUBLISHED' };
  const receivable = await post(input);
  assert.equal(receivable.status, 'PUBLISHED');
  assert.deepEqual(journals[0].lines.create.map((line: any) => [line.accountId, line.side, line.sourceParties.client.id]),
    [[ar, 'DEBIT', 'client-a'], [offset, 'CREDIT', 'client-a']]);
  assert.deepEqual(await post(input), receivable);
  await assert.rejects(post({ ...input, amount: 51 }), /different details/);
  approval = 'SIMPLE';
  const payable = { ...input, requestId: '11234567-abcd-4def-9012-0123456789ab', direction: 'PAYABLE',
    kind: 'distributor', partyId: 'supplier', accountId: ap };
  await assert.rejects(post(payable), /approval/);
  assert.equal((await post({ ...payable, status: 'DRAFT' })).status, 'DRAFT');
  assert.deepEqual(journals[1].lines.create.map((line: any) => [line.accountId, line.side, line.distributorId]),
    [[ap, 'CREDIT', 'supplier'], [offset, 'DEBIT', 'supplier']]);
  const next = { ...input, requestId: '21234567-abcd-4def-9012-0123456789ab', status: 'DRAFT' };
  await assert.rejects(post({ ...next, accountId: ap }), /requested receivable or payable type/);
  await assert.rejects(post({ ...next, offsetAccountId: ar }), /balancing account/);
  await assert.rejects(post({ ...next, partyId: 'other-company' }), /Company party/);
  locked = true;
  await assert.rejects(post(next), /locked/);
  assert.equal(journals.length, 2);
  assert.deepEqual(financeApiRule('POST', 'party-accounts/entries', input)?.all,
    ['finance.partyAccounts.view', 'finance.journals.view', 'finance.journals.post']);
  assert.deepEqual(financeApiRule('POST', 'party-accounts/entries', next)?.all,
    ['finance.partyAccounts.view', 'finance.journals.view', 'finance.journals.edit']);

  locked = false;
  approval = 'NONE';
  const receive = { ...input, direction: 'RECEIVE', requestId: '31234567-abcd-4def-9012-0123456789ab',
    offsetAccountId: bank, notes: '' };
  const pay = { ...payable, direction: 'PAY', requestId: '41234567-abcd-4def-9012-0123456789ab', offsetAccountId: bank };
  await assert.rejects(post({ ...receive, offsetAccountId: offset }), /cash or bank account/);
  await assert.rejects(post({ ...pay, accountId: ar }), /requested receivable or payable type/);
  bankingLocked = true;
  await assert.rejects(post(receive), /locked/);
  await assert.rejects(post(pay), /locked/);
  assert.equal(journals.length, 2);
  bankingLocked = false;
  await post(receive);
  await post(pay);
  assert.equal(journals[2].sourceType, 'PARTY_RECEIVE');
  assert.deepEqual(journals[2].lines.create.map((line: any) => [line.accountId, line.side, line.sourceParties.client.id]),
    [[ar, 'CREDIT', 'client-a'], [bank, 'DEBIT', 'client-a']]);
  assert.equal(journals[3].sourceType, 'PARTY_PAY');
  assert.deepEqual(journals[3].lines.create.map((line: any) => [line.accountId, line.side, line.distributorId]),
    [[ap, 'DEBIT', 'supplier'], [bank, 'CREDIT', 'supplier']]);

  const unallocatedReceive = { ...receive, accountId: undefined, requestId: '51234567-abcd-4def-9012-0123456789ab' };
  const unallocatedPay = { ...pay, accountId: undefined, requestId: '61234567-abcd-4def-9012-0123456789ab' };
  await assert.rejects(post({ ...next, accountId: undefined }), /Select a receivable or payable account/);
  clearingActive = false;
  await assert.rejects(post(unallocatedReceive), /clearing is unavailable/);
  clearingActive = true;
  bankingLocked = true;
  await assert.rejects(post(unallocatedReceive), /locked/);
  bankingLocked = false;
  const unallocated = await post(unallocatedReceive);
  assert.deepEqual(await post(unallocatedReceive), unallocated);
  await post(unallocatedPay);
  assert.equal(journals.length, 6);
  assert.equal(journals[4].sourceType, 'PARTY_RECEIVE');
  assert.deepEqual(journals[4].lines.create.map((line: any) => [line.accountId, line.side, line.sourceParties.client.id]),
    [[clearing, 'CREDIT', 'client-a'], [bank, 'DEBIT', 'client-a']]);
  assert.equal(journals[5].sourceType, 'PARTY_PAY');
  assert.deepEqual(journals[5].lines.create.map((line: any) => [line.accountId, line.side, line.distributorId]),
    [[clearing, 'DEBIT', 'supplier'], [bank, 'CREDIT', 'supplier']]);
});
