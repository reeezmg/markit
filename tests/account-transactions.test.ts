import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountantContext } from '../apps/finance/server/features/accountant/shared/context';
import { accountantManagementRouter } from '../apps/finance/server/features/accountant/shared/management';

const user = { companyId: 'company-a', userId: 'staff', role: 'accountant' };

async function get(path: string, query: Record<string, string>, db: any) {
  let result: any;
  const response = { json: (data: unknown) => { result = data; }, status: () => response };
  await accountantContext.run({ ...user, db, readOnly: true }, () =>
    accountantManagementRouter.dispatch('GET', path, { user, query, body: {}, params: {} }, response),
  );
  return result;
}

test('account transactions filter before counting and paginate in a stable order', async () => {
  const countCalls: any[] = [], pageCalls: any[] = [];
  const db = {
    accountantManualJournalLine: {
      count: async (args: unknown) => { countCalls.push(args); return 26; },
      findMany: async (args: unknown) => {
        pageCalls.push(args);
        return [{ id: 'line', amount: '100.50', journal: { sourceType: 'MONEY_RECEIVE', exchangeRate: '2' } }];
      },
    },
    company: { findUnique: async () => ({ currency: 'INR' }) },
    accountantPreference: { findUnique: async () => null },
  };
  const result = await get('/account-transactions', {
    page: '99', pageSize: '20', order: 'asc', side: 'DEBIT', accountId: 'cabcdefgh1234567890123456',
    search: 'invoice_10%', from: '2026-12-01', to: '2026-12-04',
  }, db);
  const { where, skip, take, orderBy } = pageCalls[0];
  assert.deepEqual(where, countCalls[0].where);
  assert.equal(where.companyId, user.companyId);
  assert.equal(where.accountId, 'cabcdefgh1234567890123456');
  assert.equal(where.side, 'DEBIT');
  assert.equal(where.deletedAt, null);
  assert.deepEqual(where.journal, { companyId: user.companyId, status: 'PUBLISHED', deletedAt: null,
    journalDate: { gte: new Date('2026-12-01T00:00:00.000Z'), lte: new Date('2026-12-04T23:59:59.999Z') } });
  assert.deepEqual(where.OR[4], { journal: { referenceNumber: { contains: 'invoice\\_10\\%', mode: 'insensitive' } } });
  assert.deepEqual([skip, take], [20, 20]);
  assert.deepEqual(orderBy, [{ journal: { journalDate: 'asc' } }, { createdAt: 'asc' }, { id: 'asc' }]);
  assert.deepEqual([result.page, result.pageSize, result.total, result.currency, result.data[0].amount, result.data[0].type],
    [2, 20, 26, 'INR', 201, 'Receipt']);
  await assert.rejects(get('/account-transactions', { pageSize: '101' }, db));
  await assert.rejects(get('/account-transactions', { from: '2026-12-04', to: '2026-12-01' }, db), /From date/);
  assert.equal(pageCalls.length, 1);
});

test('each party kind matches published journals through company-scoped line links', async () => {
  const whereCalls: any[] = [];
  const lookup: unknown[][] = [];
  const db = {
    $queryRawUnsafe: async (_sql: string, ...values: unknown[]) => {
      lookup.push(values);
      const [company, kind, id] = values;
      return company === user.companyId && id === 'linked-id' ? [{ id, kind, name: 'Linked' }] : [];
    },
    accountantDistributorSettings: { findUnique: async ({ where }: any) => {
      assert.deepEqual(where, { companyId_distributorId: { companyId: user.companyId, distributorId: 'linked-id' } });
      return { contactId: 'supplier-contact' };
    } },
    accountantManualJournalLine: {
      count: async ({ where }: any) => { whereCalls.push(where); return 2; },
      findMany: async ({ where }: any) => {
        assert.deepEqual(where, whereCalls.at(-1));
        return ['linked-line', 'counterpart-line'].map(id => ({ id, amount: 10, journal: {} }));
      },
    },
    company: { findUnique: async () => ({ currency: 'INR' }) },
    accountantPreference: { findUnique: async () => null },
  };
  const snapshot = (kind: string) => ({ sourceParties: { path: [kind, 'id'], equals: 'linked-id' } });
  const matches = {
    client: [snapshot('client')], investor: [snapshot('investor')],
    user: [snapshot('user'), snapshot('creditUser')],
    distributor: [snapshot('distributor'), { distributorId: 'linked-id' }, { partyId: 'supplier-contact' }],
    contact: [{ partyId: 'linked-id' }],
  };
  for (const [partyKind, filters] of Object.entries(matches)) {
    const result = await get('/account-transactions', { partyKind, partyId: 'linked-id', side: 'CREDIT' }, db);
    assert.deepEqual(lookup.at(-1), [user.companyId, partyKind, 'linked-id', '', 1]);
    assert.equal(whereCalls.at(-1).side, 'CREDIT');
    assert.deepEqual(whereCalls.at(-1).journal.lines.some, { companyId: user.companyId, deletedAt: null, OR: filters });
    assert.deepEqual(result.data.map((line: any) => line.id), ['linked-line', 'counterpart-line']);
  }
  await assert.rejects(get('/account-transactions', { partyKind: 'investor', partyId: 'another-company' }, db), /belonging to this company/);
  await assert.rejects(get('/account-transactions', { partyId: 'linked-id' }, db), /party type and party together/);
  assert.equal(whereCalls.length, 5);
});

test('party choices are bounded and searched under the accounting company', async () => {
  const db = { $queryRawUnsafe: async (_sql: string, ...values: unknown[]) => {
    assert.deepEqual(values, [user.companyId, 'client', null, 'anita', 51]);
    return Array.from({ length: 51 }, (_, index) => ({ id: `${index}`, kind: 'client', name: `Anita ${index}` }));
  } };
  const result = await get('/account-transactions/parties', { kind: 'client', search: ' anita ' }, db);
  assert.equal(result.data.length, 50);
  assert.equal(result.more, true);
});

test('empty pages avoid row reads and account choices stay company scoped', async () => {
  const db = {
    accountantManualJournalLine: { count: async () => 0 },
    accountantAccountingAccount: { findMany: async ({ where, select }: any) => {
      assert.deepEqual(where, { companyId: user.companyId, deletedAt: null });
      assert.deepEqual(select, { id: true, name: true, code: true });
      return [{ id: 'acct', name: 'Primary Bank', code: 'BANK' }];
    } },
    company: { findUnique: async () => ({ currency: 'INR' }) },
    accountantPreference: { findUnique: async () => null },
  };
  assert.deepEqual(await get('/account-transactions', {}, db), { data: [], total: 0, page: 1, pageSize: 20, currency: 'INR' });
  assert.deepEqual(await get('/account-transactions/accounts', {}, db), { data: [{ id: 'acct', name: 'Primary Bank', code: 'BANK' }] });
});
