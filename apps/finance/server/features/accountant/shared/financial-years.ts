import { createHash } from 'node:crypto';
import { z } from 'zod';
import { createError } from 'h3';
import { accountantPrisma as prisma, context, logActivity } from './context';
import { Router, badRequest, notFound, requireAuth, rbac } from './router';
import { accountingReport } from '../../../../../erp/server/features/reports/shared/report-accounting';
import { financialYearWindow, yearEndChecklist } from '../../../../features/accountant/shared/utils/financial-year';

const resource = 'financial-year';
export const yearEndLockPrefix = 'Year-end close ';
export const financialYearRouter = Router();
financialYearRouter.use(requireAuth, rbac('ACCOUNT', 'UPDATE'));
const versionSchema = z.object({ revision: z.number().int().positive() });
const reviewSchema = versionSchema.extend({ previewHash: z.string().length(64), checklist: z.record(z.boolean()), notes: z.string().trim().max(2000).default('') });
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

async function events(key?: string) {
  return prisma.auditLog.findMany({ where: { resource, ...(key ? { resourceId: key } : {}) }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
}
export async function financialYearStates() {
  const latest = new Map<string, any>();
  for (const event of await events()) {
    if (!latest.has(event.resourceId) || event.after.revision > latest.get(event.resourceId).revision) latest.set(event.resourceId, event.after);
  }
  return [...latest.values()].sort((a, b) => a.from.localeCompare(b.from));
}
async function load(key: string) {
  const record = (await financialYearStates()).find(row => row.key === key);
  if (!record) throw notFound('Financial year');
  return record;
}
async function append(record: any, action: string) {
  const next = { ...record, revision: (record.revision || 0) + 1 };
  await logActivity({ ...context(), resource, resourceId: record.key, action, meta: next });
  return next;
}
function assertRevision(record: any, revision: number) {
  if (record.revision !== revision) throw createError({ statusCode: 409, statusMessage: 'This financial year changed. Refresh before continuing.' });
}
function assertFinalizer(adminOnly = false) {
  if (!(adminOnly ? ['admin'] : ['admin', 'manager']).includes(context().role)) throw createError({ statusCode: 403, statusMessage: adminOnly ? 'Only an administrator can reopen a financial year' : 'An administrator or manager must finalize the close' });
}
async function approvalPolicy() {
  const pref = await prisma.accountantPreference.findUnique({ where: { companyId: context().companyId } });
  return { required: pref?.journalApprovalType === 'MULTI_LEVEL' ? 2 : 1,
    allowSelf: !pref?.journalApprovalType || pref.journalApprovalType === 'NONE' || !!pref.allowSelfApproval };
}

/** The published books are the same source used by the existing financial reports.
 * No copying of balances, stock or open documents is necessary at the year boundary.
 */
export async function financialYearPreview(record: any) {
  const window = financialYearWindow(record.year, record.startMonth);
  const { companyId, db } = context();
  const report = await accountingReport({ query: async (sql, args = []) => ({ rows: await db.$queryRawUnsafe(sql, ...args) }) }, [companyId], window.start, window.end);
  const journals = await prisma.manualJournal.findMany({
    where: { journalDate: { lte: window.end } },
    select: { id: true, status: true, updatedAt: true, journalDate: true, exchangeRate: true,
      lines: { where: { deletedAt: null }, select: { id: true, companyId: true, accountId: true, side: true, amount: true, updatedAt: true,
        account: { select: { companyId: true, deletedAt: true } } }, orderBy: { id: 'asc' } } },
    orderBy: { id: 'asc' },
  });
  const drafts = journals.filter((journal: any) => journal.status === 'DRAFT').length;
  const malformed = journals.filter((journal: any) => {
    if (journal.status !== 'PUBLISHED') return false;
    let debit = 0, credit = 0;
    for (const line of journal.lines) {
      const amount = Number(line.amount), converted = Math.round(amount * Number(journal.exchangeRate) * 100);
      if (!Number.isFinite(amount) || amount <= 0 || !Number.isFinite(Number(journal.exchangeRate)) || Number(journal.exchangeRate) <= 0 || !Number.isSafeInteger(converted) || !['DEBIT', 'CREDIT'].includes(line.side) || line.companyId !== companyId || line.account?.companyId !== companyId || line.account?.deletedAt) return true;
      if (line.side === 'DEBIT') debit += converted; else credit += converted;
    }
    return journal.lines.length < 2 || debit !== credit || !Number.isSafeInteger(debit) || debit <= 0;
  }).length;
  const states = await financialYearStates();
  const blockers: string[] = [];
  if (window.end >= new Date()) blockers.push('The financial year has not ended yet. You can prepare it while trading continues.');
  if (drafts) blockers.push(`${drafts} draft journal(s) dated on or before year end need to be posted or removed.`);
  if (malformed) blockers.push(`${malformed} published journal(s) have invalid or unbalanced lines.`);
  if (Math.abs(report.balanceSheet.difference) > 0.005) blockers.push('The balance sheet does not balance. Resolve the difference before closing.');
  if (states.some(row => row.key !== record.key && row.from < record.from && row.status !== 'CLOSED')) blockers.push('Close earlier prepared financial years first.');
  const trialDebit = report.accounts.reduce((sum: number, row: any) => sum + Math.max(0, Math.round(row.closing * 100)), 0) / 100;
  const trialCredit = report.accounts.reduce((sum: number, row: any) => sum + Math.max(0, -Math.round(row.closing * 100)), 0) / 100;
  if (Math.abs(trialDebit - trialCredit) > 0.005 && !blockers.includes('The balance sheet does not balance. Resolve the difference before closing.')) blockers.push('The trial balance does not balance.');
  const policy = await approvalPolicy();
  // Hash complete journal identities/lines as well as totals: an edit that leaves
  // net profit unchanged must still invalidate the accountant's previous review.
  const previewHash = hash({ companyId, key: record.key, report, journals, policy });
  return { report, trialDebit, trialCredit, drafts, malformed, published: journals.filter((j: any) => j.status === 'PUBLISHED' && j.journalDate >= window.start).length,
    blockers, policy, previewHash, reviewed: record.reviewHash === previewHash,
    carryForward: { nextFrom: window.nextFrom, accumulatedResult: report.balanceSheet.retainedResult } };
}

financialYearRouter.get('/', async (_req, res) => {
  const company = await prisma.company.findUnique({});
  const now = new Date();
  res.json({ data: await financialYearStates(), startMonth: company.fyStartMonth, currency: company.currency,
    defaultYear: now.getUTCFullYear() - (now.getUTCMonth() + 1 < company.fyStartMonth ? 1 : 0) });
});
financialYearRouter.post('/prepare', async (req, res) => {
  const { year } = z.object({ year: z.number().int().min(2000).max(2200) }).parse(req.body);
  const company = await prisma.company.findUnique({});
  const { start, end, ...window } = financialYearWindow(year, company.fyStartMonth);
  const states = await financialYearStates();
  const existing = states.find(row => row.key === window.key);
  if (existing) return res.json(existing); // A retry never creates another year.
  if (states.some(row => row.from <= window.to && row.to >= window.from)) throw badRequest('This year overlaps an existing financial year');
  if (states.some(row => row.status === 'CLOSED' && row.from > window.from)) throw badRequest('An earlier year cannot be added behind an already closed year');
  res.status(201).json(await append({ ...window, revision: 0, status: 'PREPARING', preparedById: context().userId,
    preparedAt: new Date().toISOString(), checklist: {}, approvals: [], notes: '', reviewHash: null, lockId: null }, 'prepared'));
});
financialYearRouter.get('/:key', async (req, res) => {
  const record = await load(req.params.key);
  res.json({ record, preview: await financialYearPreview(record), history: await events(record.key) });
});
financialYearRouter.post('/:key/checklist', async (req, res) => {
  const body = reviewSchema.omit({ previewHash: true }).parse(req.body), record = await load(req.params.key);
  assertRevision(record, body.revision);
  if (record.status === 'CLOSED') throw badRequest('Reopen the financial year before editing its checklist');
  const checklist = Object.fromEntries(yearEndChecklist.map(item => [item.key, !!body.checklist[item.key]]));
  res.json(await append({ ...record, status: 'PREPARING', checklist, notes: body.notes, approvals: [], reviewHash: null }, 'checklist saved'));
});
financialYearRouter.post('/:key/review', async (req, res) => {
  const body = reviewSchema.parse(req.body), record = await load(req.params.key);
  assertRevision(record, body.revision);
  if (record.status === 'CLOSED') throw badRequest('Reopen the financial year before changing its review');
  if (yearEndChecklist.some(item => !body.checklist[item.key])) throw badRequest('Complete every year-end checklist item before approval');
  const preview = await financialYearPreview(record);
  if (preview.blockers.length) throw badRequest(preview.blockers.join(' '));
  if (body.previewHash !== preview.previewHash) throw badRequest('The books changed. Refresh and review the updated statements.');
  if (!preview.policy.allowSelf && record.preparedById === context().userId) throw badRequest('Your approval policy requires someone other than the preparer to review this year');
  const approvals = preview.reviewed && body.notes === record.notes ? [...record.approvals] : [];
  if (!approvals.some(row => row.userId === context().userId)) approvals.push({ userId: context().userId, at: new Date().toISOString() });
  res.json(await append({ ...record, status: 'REVIEWED', checklist: body.checklist, notes: body.notes,
    reviewHash: preview.previewHash, approvals }, 'reviewed'));
});
financialYearRouter.post('/:key/close', async (req, res) => {
  assertFinalizer();
  const body = versionSchema.extend({ previewHash: z.string().length(64), confirmation: z.string() }).parse(req.body);
  const record = await load(req.params.key);
  if (record.status === 'CLOSED') return res.json(record); // Safe retry after a lost response.
  assertRevision(record, body.revision);
  if (body.confirmation !== record.key) throw badRequest('Enter the financial year confirmation exactly');
  const preview = await financialYearPreview(record);
  if (record.status !== 'REVIEWED' || !preview.reviewed || body.previewHash !== preview.previewHash) throw badRequest('Refresh and approve the current statements before closing');
  if (preview.blockers.length) throw badRequest(preview.blockers.join(' '));
  const validApprovals = new Set(record.approvals.filter((row: any) => preview.policy.allowSelf || row.userId !== record.preparedById).map((row: any) => row.userId));
  if (validApprovals.size < preview.policy.required) throw badRequest(`${preview.policy.required} distinct review approval(s) are required`);
  const lock = await prisma.transactionLock.create({ data: { module: 'ALL', lockDate: financialYearWindow(record.year, record.startMonth).end,
    reason: `${yearEndLockPrefix}${record.key}`, lockedById: context().userId } });
  res.json(await append({ ...record, status: 'CLOSED', lockId: lock.id, closedAt: new Date().toISOString(), closedById: context().userId,
    snapshot: { report: preview.report, trialDebit: preview.trialDebit, trialCredit: preview.trialCredit, carryForward: preview.carryForward } }, 'closed'));
});
financialYearRouter.post('/:key/reopen', async (req, res) => {
  assertFinalizer(true);
  const body = versionSchema.extend({ reason: z.string().trim().min(8).max(2000) }).parse(req.body);
  const record = await load(req.params.key);
  assertRevision(record, body.revision);
  if (record.status !== 'CLOSED') throw badRequest('Only a closed financial year can be reopened');
  if ((await financialYearStates()).some(row => row.from > record.from && row.status === 'CLOSED')) throw badRequest('Reopen later closed financial years first');
  const lock = await prisma.transactionLock.findFirst({ where: { id: record.lockId, isLocked: true } });
  if (!lock || lock.reason !== `${yearEndLockPrefix}${record.key}`) throw badRequest('The closing lock could not be verified. Contact an administrator.');
  await prisma.transactionLock.update({ where: { id: lock.id }, data: { isLocked: false, unlockedAt: new Date(), unlockedById: context().userId, unlockReason: body.reason } });
  res.json(await append({ ...record, status: 'PREPARING', approvals: [], checklist: {}, reviewHash: null, lockId: null,
    snapshot: null, closedAt: null, closedById: null, reopenedAt: new Date().toISOString(), reopenedById: context().userId, reopenReason: body.reason }, 'reopened'));
});
