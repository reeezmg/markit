import assert from 'node:assert/strict';
import { test } from 'node:test';
import { financialYearFixture } from './financial-year-fixture';
import { yearEndChecklist, financialYearWindow } from '../apps/finance/features/accountant/shared/utils/financial-year';
import { accountantContext } from '../apps/finance/server/features/accountant/shared/context';
import { assertAccountingDateUnlocked } from '../apps/finance/server/features/accountant/shared/posting';

const checklist = Object.fromEntries(yearEndChecklist.map(item => [item.key, true]));
async function prepare(f: ReturnType<typeof financialYearFixture>, year = 2024) {
  return f.call('/prepare', 'POST', { year });
}
async function review(f: ReturnType<typeof financialYearFixture>, key = '2024-04', userId = 'admin') {
  const d = await f.call(`/${key}`);
  return f.call(`/${key}/review`, 'POST', { revision: d.record.revision, previewHash: d.preview.previewHash, checklist, notes: '' }, { userId });
}
async function close(f: ReturnType<typeof financialYearFixture>, key = '2024-04') {
  const d = await f.call(`/${key}`);
  return f.call(`/${key}/close`, 'POST', { revision: d.record.revision, previewHash: d.preview.previewHash, confirmation: key });
}

test('calendar windows include the full final day, January years and leap days', () => {
  assert.equal(financialYearWindow(2024, 4).end.toISOString(), '2025-03-31T23:59:59.999Z');
  assert.equal(financialYearWindow(2024, 1).to, '2024-12-31');
  assert.equal(financialYearWindow(2023, 3).to, '2024-02-29');
  assert.throws(() => financialYearWindow(2024, 13));
});
test('prepare, save partial checks, review, close and retry preserve source records and save statements', async () => {
  const f = financialYearFixture(), original = structuredClone(f.state.journals);
  let record = await prepare(f);
  assert.equal(record.status, 'PREPARING');
  assert.equal((await prepare(f)).revision, record.revision);
  record = await f.call('/2024-04/checklist', 'POST', { revision: record.revision, checklist: { bank: true }, notes: 'Reconciliation in progress' });
  assert.equal((await f.call('/2024-04')).record.checklist.bank, true);
  await assert.rejects(close(f), /approve/);
  const d = await f.call('/2024-04');
  assert.equal(d.preview.report.pnl.netProfit, 800); // Final-day expense included.
  assert.equal(d.preview.report.balanceSheet.assets, 800);
  assert.equal(d.preview.trialDebit, d.preview.trialCredit);
  await review(f); record = await close(f);
  assert.equal(record.status, 'CLOSED');
  assert.equal(record.snapshot.carryForward.accumulatedResult, 800);
  assert.equal(record.snapshot.carryForward.nextFrom, '2025-04-01');
  assert.equal(f.state.locks.length, 1);
  assert.equal(f.state.locks[0].lockDate.toISOString(), '2025-03-31T23:59:59.999Z');
  assert.equal((await close(f)).revision, record.revision);
  assert.equal(f.state.locks.length, 1);
  assert.deepEqual(f.state.journals, original);
  await assert.rejects(review(f), /Reopen/);
});
test('stale revisions, partial checklists and changed books invalidate approval', async () => {
  const f = financialYearFixture(); await prepare(f);
  const d = await f.call('/2024-04');
  await assert.rejects(f.call('/2024-04/review', 'POST', { revision: 1, previewHash: d.preview.previewHash, checklist: { bank: true } }), /every/);
  await review(f);
  await assert.rejects(f.call('/2024-04/checklist', 'POST', { revision: 1, checklist, notes: '' }), /changed/);
  // Changing both sides leaves the journal balanced but requires a fresh review.
  f.state.journals[0].lines.forEach((line: any) => line.amount = 1100);
  await assert.rejects(close(f), /current statements/);
  await review(f); await close(f);
});
test('editing review notes discards prior approvals and a new snapshot hash rejects an old submitted hash', async () => {
  const f = financialYearFixture(); await prepare(f); await review(f, '2024-04', 'reviewer-one');
  let d = await f.call('/2024-04');
  await f.call('/2024-04/review', 'POST', { revision: d.record.revision, previewHash: d.preview.previewHash, checklist, notes: 'Updated accountant conclusion' }, { userId: 'reviewer-two' });
  d = await f.call('/2024-04');
  assert.equal(d.record.approvals.length, 1);
  assert.equal(d.record.approvals[0].userId, 'reviewer-two');
  f.state.journals[0].updatedAt = new Date(); // Identity edit, even with unchanged totals.
  await assert.rejects(f.call('/2024-04/review', 'POST', { revision: d.record.revision, previewHash: d.preview.previewHash, checklist }), /books changed/);
});
test('multi-level approvals use distinct reviewers and enforce the self-approval policy', async () => {
  const f = financialYearFixture();
  f.state.preferences.a = { fyStartMonth: 4, journalApprovalType: 'MULTI_LEVEL', allowSelfApproval: false };
  await prepare(f);
  await assert.rejects(review(f), /other than the preparer/);
  await review(f, '2024-04', 'reviewer-one');
  await review(f, '2024-04', 'reviewer-one');
  await assert.rejects(close(f), /2 distinct/);
  await review(f, '2024-04', 'reviewer-two');
  assert.equal((await close(f)).status, 'CLOSED');
});
test('future years, draft journals and unbalanced posted journals block closing', async () => {
  const f = financialYearFixture(); await prepare(f, 2199);
  await assert.rejects(review(f, '2199-04'), /not ended/);
  await prepare(f);
  const draft = f.seed('2025-02-02', 100, 'a', 'sales', 'DRAFT');
  await assert.rejects(review(f), /draft journal/);
  const current = f.state.journals.find((row: any) => row.id === draft.id);
  current.status = 'PUBLISHED'; current.lines[0].amount = 150;
  await assert.rejects(review(f), /unbalanced/);
});
test('tenant and role boundaries apply to read, review, close and reopen actions', async () => {
  const f = financialYearFixture(); await prepare(f);
  await assert.rejects(f.call('/2024-04', 'GET', {}, { companyId: 'b' }), /not found/);
  await assert.rejects(f.call('/', 'GET', {}, { role: 'staff' }), /access requires/);
  await review(f);
  const d = await f.call('/2024-04');
  await assert.rejects(f.call('/2024-04/close', 'POST', { revision: d.record.revision, previewHash: d.preview.previewHash, confirmation: '2024-04' }, { role: 'accountant' }), /administrator or manager/);
  await assert.rejects(f.call('/2024-04/close', 'POST', { revision: d.record.revision, previewHash: d.preview.previewHash, confirmation: 'wrong' }), /confirmation/);
  const record = await close(f);
  await assert.rejects(f.call('/2024-04/reopen', 'POST', { revision: record.revision, reason: 'Correct accruals' }, { role: 'manager' }), /administrator/);
});
test('reopening latest year preserves audit snapshots, resets review and releases only its own lock', async () => {
  const f = financialYearFixture(); await prepare(f); await review(f); let record = await close(f);
  await f.call('/management/transaction-locks', 'POST', { module: 'BANKING', lockDate: '2025-05-01', reason: 'Banking review' });
  record = await f.call('/2024-04/reopen', 'POST', { revision: record.revision, reason: 'Correct year-end accruals' });
  assert.equal(record.status, 'PREPARING'); assert.deepEqual(record.approvals, []); assert.deepEqual(record.checklist, {});
  assert.equal(f.state.locks[0].isLocked, false); assert.equal(f.state.locks[1].isLocked, true);
  const history = (await f.call('/2024-04')).history;
  assert.equal(history.find((event: any) => event.action === 'closed').after.snapshot.report.pnl.netProfit, 800);
  await assert.rejects(close(f), /approve/);
});
test('generic lock actions cannot release or supersede a year-end lock', async () => {
  const f = financialYearFixture(); await prepare(f); await review(f); const record = await close(f);
  await assert.rejects(f.call(`/management/transaction-locks/${record.lockId}/unlock`, 'POST', { reason: 'Try to bypass close' }), /Reopen the financial year/);
  await f.call('/management/transaction-locks', 'POST', { module: 'ALL', lockDate: '2024-04-01', reason: 'Another period lock' });
  assert.equal(f.state.locks[0].isLocked, true);
  await assert.rejects(f.call('/management/transaction-locks', 'POST', { module: 'ALL', lockDate: '2024-04-01', reason: 'Year-end close forged' }), /must be created/);
});
test('closing uses the existing posting guard through the entire last day while new-year dates stay open', async () => {
  const f = financialYearFixture(); await prepare(f); await review(f); await close(f);
  await accountantContext.run({ companyId: 'a', userId: 'admin', role: 'admin', db: f.db }, async () => {
    await assert.rejects(assertAccountingDateUnlocked('a', new Date('2025-03-31T23:59:59.999Z')), /locked/);
    await assertAccountingDateUnlocked('a', new Date('2025-04-01T00:00:00.000Z'));
  });
});
test('close earlier prepared years first and reopen later closed years first', async () => {
  const f = financialYearFixture(); await prepare(f); await prepare(f, 2025);
  await assert.rejects(review(f, '2025-04'), /earlier prepared/);
  await review(f); await close(f); await review(f, '2025-04'); await close(f, '2025-04');
  const first = (await f.call('/2024-04')).record;
  await assert.rejects(f.call('/2024-04/reopen', 'POST', { revision: first.revision, reason: 'Correct earlier records' }), /later closed/);
  await assert.rejects(prepare(f, 2023), /earlier year/);
});
test('new-year transactions do not invalidate the prior-year review', async () => {
  const f = financialYearFixture(); await prepare(f); await review(f);
  f.seed('2025-04-02', 2000);
  assert.equal((await f.call('/2024-04')).preview.reviewed, true);
  await close(f);
});
test('calendar cannot be changed after preparation and approval policy changes invalidate review', async () => {
  const f = financialYearFixture(); await prepare(f); await review(f);
  const preferences = { fyStartMonth: 1, recurringChildStatus: 'DRAFT', allowThirteenthMonth: false, journalApprovalType: 'NONE', allowSelfApproval: false };
  await assert.rejects(f.call('/management/preferences', 'PUT', preferences), /calendar cannot change/);
  f.state.preferences.a = { fyStartMonth: 4, journalApprovalType: 'SIMPLE', allowSelfApproval: true };
  // Policy is equivalent (one approval, self allowed); increase it to two.
  f.state.preferences.a.journalApprovalType = 'MULTI_LEVEL';
  await assert.rejects(close(f), /current statements/);
});
test('an audit failure rolls the closing lock back with the whole operation', async () => {
  const f = financialYearFixture(); await prepare(f); await review(f);
  const original = f.db.accountantAudit.create;
  f.db.accountantAudit.create = async () => { throw Error('Audit unavailable'); };
  await assert.rejects(close(f), /Audit unavailable/);
  assert.equal(f.state.locks.length, 0);
  f.db.accountantAudit.create = original;
  assert.equal((await f.call('/2024-04')).record.status, 'REVIEWED');
});
