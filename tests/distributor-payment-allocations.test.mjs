import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import crypto from 'node:crypto';
import ts from 'typescript';
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc';

const source = ts.transpileModule(readFileSync('apps/erp/server/features/distributor/shared/distributor-payment-save.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText.replace(/^import .*;\r?\n/gm, '').replace(/export /g, '');
let body, calls, saved, transaction, failAllocation = false, foreignOrder = false, posting = [], orderPaymentType = 'CREDIT', orderCleared = false;
let linkedReturnCents = 0;
const db = { release() {}, async query(sql, args = []) {
  calls.push({ sql, args });
  const result = rows => ({ rows, rowCount: rows.length });
  if (sql === 'BEGIN') { transaction = structuredClone(saved); return result([]); }
  if (sql === 'ROLLBACK') { saved = transaction; return result([]); }
  if (sql.startsWith('SELECT id,expense_id,distributor_id')) return result(saved.payment ? [saved.payment] : []);
  if (sql.startsWith('SELECT 1 FROM distributor_companies')) return result([{}]);
  if (sql.startsWith('SELECT 1 FROM distributor_payment_allocations')) return result(saved.allocations.length ? [{}] : []);
  if (sql.startsWith('SELECT id,total_amount')) return result(foreignOrder ? [] : args[2].map(id => ({ id, total_amount: id === 'po1' ? 100 : 200, payment_type: orderPaymentType, due_cleared: orderCleared })));
  if (sql.startsWith('SELECT purchase_order_id, SUM')) {
    assert.match(sql, /FROM purchase_returns\s+WHERE company_id=\$1 AND distributor_id=\$4/);
    assert.equal(args[3], 'vendor');
    return result([{ purchase_order_id: 'po1', cents: 2000 + linkedReturnCents }]);
  }
  if (sql.startsWith('SELECT id FROM expense_categories')) return result([{ id: 'purchase' }]);
  if (sql.startsWith('UPDATE companies')) return result([{ number: 10 }]);
  if (sql.startsWith('INSERT INTO expenses')) { saved.expense = { id: args[0], amount: args[4] }; return result([]); }
  if (sql.startsWith('UPDATE expenses')) { saved.expense.amount = args[2]; return result([{ id: args[0] }]); }
  if (sql.startsWith('INSERT INTO distributor_payments')) { saved.payment = { id: args[0], amount: args[3], distributor_id: args[7], purchase_order_id: args[9], expense_id: args[10] }; return result([]); }
  if (sql.startsWith('UPDATE distributor_payments')) { saved.payment.amount = args[2]; saved.payment.purchase_order_id = args[6]; return result([]); }
  if (sql.startsWith('DELETE FROM distributor_payment_allocations')) { saved.allocations = []; return result([]); }
  if (sql.startsWith('INSERT INTO distributor_payment_allocations')) {
    if (failAllocation) throw Error('allocation write failed');
    saved.allocations.push({ paymentId: args[2], purchaseOrderId: args[3], amount: args[4] }); return result([]);
  }
  if (sql === 'COMMIT' || sql.includes('pg_advisory_xact_lock')) return result([]);
  throw Error('Unhandled SQL: ' + sql);
} };
const { paymentParts, saveDistributorPayment } = new Function('readBody', 'createError', 'crypto', 'pool', 'useCompanyRequestSession', 'lockCompanyRequest', 'requireSalesAction', 'selectDistributorAccounts', source + '\nreturn {paymentParts,saveDistributorPayment};')(
  async () => body, ({ statusMessage }) => Error(statusMessage), crypto, { connect: async () => db }, async () => ({ data: { companyId: 'company' } }), async () => {}, async () => {}, async (...args) => { posting.push(args); },
);
const original = { distributorId: 'vendor', amount: 150, createExpense: true, paymentType: 'BANK', allocations: [{ purchaseOrderId: 'po1', amount: 80 }, { purchaseOrderId: 'po2', amount: 70 }] };
for (const invalid of [
  { ...original, amount: 151 },
  { ...original, allocations: [{ purchaseOrderId: 'po1', amount: 75 }, { purchaseOrderId: 'po1', amount: 75 }] },
  { ...original, allocations: [{ purchaseOrderId: 'po1', amount: -1 }] },
  { ...original, amount: 0.001 },
]) assert.throws(() => paymentParts(invalid));
assert.deepEqual(paymentParts({ amount: 100, purchaseOrderId: 'po1' }), [{ purchaseOrderId: 'po1', amount: 100 }]);
function reset() { saved = { payment: null, expense: null, allocations: [] }; calls = []; posting = []; foreignOrder = false; failAllocation = false; orderPaymentType = 'CREDIT'; orderCleared = false; linkedReturnCents = 0; body = structuredClone(original); }
reset();
const created = await saveDistributorPayment({});
assert.equal(saved.payment.amount, 150);
assert.equal(saved.expense.amount, 150);
assert.equal(saved.payment.purchase_order_id, null);
assert.equal(saved.allocations.length, 2);
assert.ok(saved.allocations.every(a => a.paymentId === created.id));
assert.equal(calls.filter(c => c.sql.startsWith('INSERT INTO distributor_payments')).length, 1, 'One payment record, not split payments');
assert.equal(posting.length, 1, 'Accounting selection and source posting use the complete payment once');
body = { ...original, allocations: [{ purchaseOrderId: 'po1', amount: 50 }, { purchaseOrderId: 'po2', amount: 100 }] };
await saveDistributorPayment({}, created.id);
assert.deepEqual(saved.allocations.map(a => a.amount), [50, 100]);
assert.equal(saved.payment.id, created.id);
body = { ...original }; delete body.allocations;
await assert.rejects(saveDistributorPayment({}, created.id), /preserve/);
body = { ...original, allocations: [] };
await saveDistributorPayment({}, created.id);
assert.equal(saved.allocations.length, 0, 'Explicitly clearing links preserves the payment and expense');
assert.equal(saved.payment.amount, 150);
reset(); body.allocations[0].amount = 90; body.allocations[1].amount = 60;
await assert.rejects(saveDistributorPayment({}), /exceeds/);
assert.equal(saved.payment, null);
reset(); foreignOrder = true;
await assert.rejects(saveDistributorPayment({}), /belong/);
assert.equal(saved.payment, null);
reset(); failAllocation = true;
await assert.rejects(saveDistributorPayment({}), /write failed/);
assert.deepEqual(saved, { payment: null, expense: null, allocations: [] }, 'Failure rolls back payment, expense and allocations together');
for (const mode of ['CASH','BANK','UPI','CARD','CHEQUE']) {
  reset(); orderPaymentType = mode; await saveDistributorPayment({});
  assert.equal(saved.allocations.length, 2, `${mode} PO with a genuine remaining due can be settled`);
}
reset(); orderCleared = true; await assert.rejects(saveDistributorPayment({}), /cleared/);
reset(); linkedReturnCents = 2500;
await assert.rejects(saveDistributorPayment({}), /exceeds/, 'An allocation cannot consume a purchase-return credit');
assert.equal(saved.payment, null);
body = { ...body, amount: 125, allocations: [{ purchaseOrderId: 'po1', amount: 55 }, { purchaseOrderId: 'po2', amount: 70 }] };
await saveDistributorPayment({});
assert.deepEqual(saved.allocations.map(part => part.amount), [55, 70]);
const helper = ts.transpileModule(readFileSync('apps/erp/features/distributor/shared/utils/purchase-order-payments.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText.replace(/export /g, '');
const purchaseOrderPayments = new Function(helper + '\nreturn purchaseOrderPayments;')();
const purchaseOrderDue = new Function(helper + '\nreturn purchaseOrderDue;')();
const po = { totalAmount: 100, distributorPayment: [{ id: 'old', amount: 20 }], paymentAllocations: [{ amount: 80, payment: { id: 'shared', amount: 150 } }] };
assert.equal(purchaseOrderPayments(po).reduce((sum, p) => sum + p.amount, 0), 100, 'PO due counts its 80 allocation plus 20 legacy, not the parent payment of 150');
assert.equal(purchaseOrderPayments({ paymentAllocations: [{ amount: 70, payment: { id: 'shared', amount: 150 } }] })[0].amount, 70);
for (const paymentType of ['CREDIT','CASH','BANK','UPI','CARD','CHEQUE']) {
  const edited = { ...po, paymentType, totalAmount: 120 };
  assert.equal(purchaseOrderDue(edited), 20, `${paymentType} edit shows actual outstanding amount`);
  assert.equal(purchaseOrderDue(edited, 'shared'), 100, 'Editing a shared payment adds back only this PO allocation');
  assert.equal(purchaseOrderDue({ ...edited, dueCleared: true }), 0);
}
assert.equal(purchaseOrderDue({totalAmount:0.3,distributorPayment:[{amount:0.1},{amount:0.2}]}),0,'Cent precision prevents phantom dues');
const withReturns = {
  ...po, totalAmount: 150, companyId: 'company', distributorId: 'vendor',
  distributorPayment: [...po.distributorPayment, { amount: 25.05, purchaseReturnId: 'return' }],
  purchaseReturns: [
    { companyId: 'company', distributorId: 'vendor', totalAmount: 25.05 },
    { companyId: 'other-company', distributorId: 'vendor', totalAmount: 10 },
    { companyId: 'company', distributorId: 'other-vendor', totalAmount: 10 },
  ],
};
assert.equal(purchaseOrderPayments(withReturns).reduce((sum, payment) => sum + payment.amount, 0), 100);
assert.equal(purchaseOrderDue(withReturns), 24.95, 'Count the linked return once and exclude foreign returns');
assert.equal(purchaseOrderDue(withReturns, 'shared'), 104.95, 'A payment edit excludes its allocation but keeps return credit');
assert.equal(purchaseOrderDue({ ...withReturns, purchaseReturns: [] }), 50, 'Removing the return restores the due');
for (const file of [
  'apps/erp/pages/distributor/payments.vue',
  'apps/erp/pages/distributor/purchaseOrder.vue',
  'apps/erp/pages/distributor/index.vue',
  'apps/erp/features/distributor/shared/components/DistributorPaymentFormModal.vue',
]) {
  const { descriptor, errors } = parse(readFileSync(file, 'utf8'), { filename: file });
  assert.deepEqual(errors, []);
  compileScript(descriptor, { id: file });
  assert.deepEqual(compileTemplate({ source: descriptor.template.content, filename: file, id: file }).errors, []);
}
console.log('Payment allocations passed: one payment/expense, multiple PO amounts, edit/unlink, ownership, overpayment and atomic rollback. Vue forms compile. No database used.');
