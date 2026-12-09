import { accountantContext } from '../apps/finance/server/features/accountant/shared/context';
import { financialYearRouter } from '../apps/finance/server/features/accountant/shared/financial-years';
import { accountantManagementRouter } from '../apps/finance/server/features/accountant/shared/management';

/** In-memory transaction adapter for the real routers. Never connects to a DB. */
export function financialYearFixture() {
  let state: any = { audits: [], locks: [], journals: [], preferences: {}, sequence: 0 };
  const accounts = [
    ['cash', 'Cash', 'ASSET', 'CASH'], ['sales', 'Sales', 'INCOME', 'INCOME'],
    ['expense', 'Expenses', 'EXPENSE', 'EXPENSE'], ['capital', 'Capital', 'EQUITY', 'EQUITY'],
  ].flatMap(([id, name, category, type]) => ['a', 'b'].map(companyId => ({ id: `${companyId}-${id}`, companyId, name, category, type, code: id, deletedAt: null })));
  const clone = <T>(value: T): T => structuredClone(value);
  const matches = (row: any, where: any = {}): boolean => Object.entries(where).every(([key, value]: any) => {
    if (key === 'NOT') return !matches(row, value);
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      if ('in' in value) return value.in.includes(row[key]);
      if ('startsWith' in value) return row[key].startsWith(value.startsWith);
      if ('lte' in value) return new Date(row[key]) <= value.lte;
      if ('gte' in value) return new Date(row[key]) >= value.gte;
    }
    return row[key] === value;
  });
  const stamp = () => new Date(Date.UTC(2020, 0, 1) + ++state.sequence * 1000);
  function seed(date: string, amount = 100, companyId = 'a', sideAccount = 'sales', status = 'PUBLISHED') {
    const at = stamp(), id = `journal-${state.sequence}`;
    state.journals.push({ id, companyId, status, journalDate: new Date(date), updatedAt: at, deletedAt: null, exchangeRate: 1,
      lines: [{ accountId: `${companyId}-cash`, side: sideAccount === 'expense' ? 'CREDIT' : 'DEBIT', amount },
        { accountId: `${companyId}-${sideAccount}`, side: sideAccount === 'expense' ? 'DEBIT' : 'CREDIT', amount }]
        .map((line, index) => ({ ...line, companyId, id: `${id}-${index}`, updatedAt: at, deletedAt: null, account: accounts.find(a => a.id === line.accountId) })) });
    return state.journals[state.journals.length - 1];
  }
  seed('2024-05-01', 1000); seed('2025-03-31T23:59:59.999Z', 200, 'a', 'expense');
  seed('2025-04-01', 900); seed('2024-06-01', 99999, 'b');
  const db: any = {
    company: { findUnique: async ({ where }: any) => ({ currency: 'INR', id: where.id }) },
    accountantPreference: {
      findUnique: async ({ where }: any) => clone(state.preferences[where.companyId] || null),
      upsert: async ({ where, create, update }: any) => state.preferences[where.companyId] = { ...(state.preferences[where.companyId] ? update : create) },
    },
    accountantAudit: {
      findMany: async ({ where }: any) => clone(state.audits.filter((row: any) => matches(row, where))),
      create: async ({ data }: any) => { const row = { id: `audit-${state.sequence}`, createdAt: stamp(), deletedAt: null, ...clone(data) }; state.audits.push(row); return clone(row); },
    },
    accountantManualJournal: { findMany: async ({ where }: any) => clone(state.journals.filter((row: any) => matches(row, where)).sort((a: any, b: any) => a.id.localeCompare(b.id))) },
    accountantTransactionLock: {
      findFirst: async ({ where }: any) => clone(state.locks.find((row: any) => matches(row, where)) || null),
      create: async ({ data }: any) => { const row = { id: `lock-${state.sequence}`, createdAt: stamp(), deletedAt: null, isLocked: true, ...clone(data) }; state.locks.push(row); return clone(row); },
      update: async ({ where, data }: any) => { const row = state.locks.find((row: any) => matches(row, where)); if (!row) throw Error('Lock not found'); Object.assign(row, clone(data)); return clone(row); },
      updateMany: async ({ where, data }: any) => { for (const row of state.locks.filter((row: any) => matches(row, where))) Object.assign(row, clone(data)); },
    },
    $queryRawUnsafe: async (_sql: string, companyIds: string[], start: string, end: string) => {
      const rows = new Map<string, any>();
      for (const journal of state.journals.filter((j: any) => companyIds.includes(j.companyId) && j.status === 'PUBLISHED' && !j.deletedAt && j.journalDate <= new Date(end))) {
        for (const line of journal.lines.filter((l: any) => !l.deletedAt)) {
          const account = accounts.find(a => a.id === line.accountId)!;
          const row = rows.get(account.id) || { ...account, company_id: account.companyId, opening: 0, debit: 0, credit: 0 };
          const amount = Math.round(line.amount * journal.exchangeRate * 100) / 100;
          if (journal.journalDate < new Date(start)) row.opening += line.side === 'DEBIT' ? amount : -amount;
          else row[line.side === 'DEBIT' ? 'debit' : 'credit'] += amount;
          rows.set(account.id, row);
        }
      }
      return [{ section_0: companyIds.map(id => ({ id, name: id, currency: 'INR' })), section_1: [...rows.values()].sort((a, b) => a.id.localeCompare(b.id)), section_2: [], section_3: [] }];
    },
  };
  async function call(path: string, method = 'GET', body: any = {}, options: { companyId?: string; userId?: string; role?: string } = {}) {
    const user = { companyId: options.companyId || 'a', userId: options.userId || 'admin', role: options.role || 'admin' };
    const before = clone(state); let result: any;
    const res: any = { json: (data: any) => { result = data; return res; }, status: () => res };
    try {
      await accountantContext.run({ ...user, db }, () => (path.startsWith('/management/') ? accountantManagementRouter : financialYearRouter)
        .dispatch(method, path.replace(/^\/management/, ''), { user, body, query: {}, params: {} }, res));
      return clone(result);
    } catch (error) { state = before; throw error; }
  }
  return { call, seed, get state() { return state; }, db };
}
