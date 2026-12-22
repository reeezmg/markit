import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import ts from 'typescript';
import { parse, compileScript, compileTemplate } from '@vue/compiler-sfc';
import * as Vue from 'vue';
import { renderToString } from '@vue/server-renderer';

test('daily blocks start together, render independently, reject stale data and lazily load details', async () => {
  const descriptor = parse(readFileSync('apps/erp/features/reports/daily/components/ReportsStandardDailyReport.vue', 'utf8'), { filename: 'daily.vue' }).descriptor;
  const script = compileScript(descriptor, { id: 'daily-loading' });
  assert.deepEqual(compileTemplate({ source: descriptor.template!.content, filename: 'daily.vue', id: 'daily-loading',
    compilerOptions: { bindingMetadata: script.bindings } }).errors, []);
  const js = ts.transpileModule(script.content, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
  } }).outputText;
  const requests: { url: string; options: any; resolve: (value: any) => void; reject: (error: Error) => void }[] = [];
  const fetch = (url: string, options: any) => new Promise((resolve, reject) => requests.push({ url, options, resolve, reject }));
  const printed: any[] = [];
  const notices: any[] = [];
  const allowExport = Vue.ref(true);
  const bindings = {
    useCompanyScope: () => ({ fetch, auth: { session: Vue.ref({ companyId: 'fixture', cleanup: true }) } }),
    useToast: () => ({ add(notice: any) { notices.push(notice); } }), usePrint: () => ({ printReport(report: any) { printed.push(report); } }), useRoute: () => ({ query: {} }),
  };
  const require = createRequire(import.meta.url), module = { exports: {} as any };
  new Function('require', 'exports', 'module', ...Object.keys(bindings), js)(
    (name: string) => name === 'vue' ? Vue
      : name.endsWith('/useErpAccess') ? { useErpAccess: async () => (action: string) => action === 'viewDailyReport' || allowExport.value }
      : require(name), module.exports, module, ...Object.values(bindings));
  let state: any;
  const component = module.exports.default;
  component.render = function(this: any) { state = this.$.setupState; return Vue.h('div'); };
  await renderToString(Vue.createSSRApp(component));
  const first = state.refresh();
  assert.deepEqual(requests.map(r => r.options.params.block), ['sales', 'expenses', 'transfers', 'transactions', 'investments', 'movement', 'items']);
  assert.ok(requests.every(r => r.options.params.showCleanedValues === false));
  assert.ok(!requests.some(r => r.options.params.block === 'details'));
  requests[0].resolve({ totalSales: 123, salesByPaymentMethod: { Cash: 123 } });
  await new Promise(done => setImmediate(done));
  assert.equal(state.dashboard.totalSales, 123);
  assert.ok(state.ready('sales'));
  assert.ok(!state.ready('movement'));
  assert.ok(!requests.some(r => r.options.params.block === 'balances'), 'opening balances are deferred');
  assert.equal(state.loading, true);
  requests[2].resolve({ transfers: { cash: { net: -40 } }, transfersDisplay: [{ name: 'Cash', net: -40 }] });
  await new Promise(done => setImmediate(done));
  assert.ok(state.ready('transfers'));
  assert.ok(!state.ready('transactions', 'investments'));
  const groups = state.transactionDetailGroups;
  assert.ok(state.ready(...groups.find(group => group.title === 'Account transfers').blocks));
  assert.ok(!state.ready(...groups.find(group => group.title === 'Receive / Pay money').blocks));
  assert.ok(!state.ready(...state.summaryCards.find(card => card.name === 'Other transactions').blocks));
  const second = state.refresh();
  assert.ok(requests.slice(0, 7).every(r => r.options.signal.aborted));
  for (const request of requests.slice(1, 7)) request.resolve({ totalSales: 999 });
  await first;
  assert.equal(state.dashboard.totalSales, undefined, 'aborted results never populate the new range');
  for (const request of requests.slice(7)) {
    if (request.options.params.block === 'transactions') request.reject(new Error('Temporary failure'));
    else request.resolve({ [request.options.params.block]: true });
  }
  await second;
  assert.ok(state.ready('sales', 'expenses', 'transfers', 'investments', 'movement', 'items'));
  assert.equal(state.blockStatus.transactions, 'error');
  assert.equal(state.blockErrors.transactions, 'Temporary failure');
  assert.equal(state.loading, false);
  assert.equal(state.lastUpdated, null, 'partial failure is not marked fully updated');
  state.detailsOpen = true;
  const details = state.loadDetails();
  await state.loadDetails();
  assert.equal(requests.length, 15, 'opening details starts only one request');
  requests[14].resolve({ salaryPayments: [{ amount: 10 }] });
  await details;
  assert.equal(state.dashboard.salaryPayments[0].amount, 10);
  assert.ok(state.ready('details'));
  const nextStart = requests.length;
  const next = state.refresh();
  for (const request of requests.slice(nextStart)) request.resolve(request.options.params.block === 'movement'
    ? { financial: { accounts: [], balances: { cash: { delta: 25 }, bank: { delta: 0 }, total: { delta: 25 } } } }
    : request.options.params.block === 'investments' ? { investments: { unassigned: { debit: 7, credit: 0, net: 7 } }, investmentsDisplay: [{ name: 'Unassigned', debit: 7, credit: 0, net: 7 }] } : {});
  await next;
  assert.equal(state.summaryCards.find(card => card.name === 'Other transactions').amount, 7, 'unassigned source investments remain in the headline total');
  assert.equal(state.position.opening, undefined, 'screen movement does not claim an opening balance');
  const printStart = requests.length;
  allowExport.value = false;
  await state.print();
  assert.equal(requests.length, printStart, 'viewing the report does not grant print access');
  allowExport.value = true;
  const printing = state.print();
  assert.equal(requests.length - printStart, 1, 'printing requests only print-specific detail when salaries are already loaded');
  assert.ok(!requests.some(r => r.options.params.block === 'balances'), 'printing never requests opening/closing balances');
  requests.slice(printStart).find(r => r.options.params.block === 'print')!.resolve({ creditBills: [{ invoiceNumber: 1, accountName: 'Customer', amount: 10 }], expenses: [] });
  await printing;
  assert.equal(printed.length, 1);
  assert.equal(printed[0].moneyPosition, undefined);
  assert.equal(printed[0].creditBills[0].amount, 10);
  assert.deepEqual(printed[0].expenses, []);
  assert.deepEqual(printed[0].balances, { cashBalance: 25, bankBalance: 0, totalBalance: 25 });
  const staleStart = requests.length;
  const stalePrint = state.print();
  const freshStart = requests.length;
  const fresh = state.refresh();
  requests[staleStart].reject(new Error('Request aborted after date change'));
  await stalePrint;
  assert.equal(printed.length, 1, 'cancelled printing never uses a newer period');
  assert.equal(notices.length, 0, 'changing period does not report a cancelled print as failure');
  for (const request of requests.slice(freshStart)) request.resolve({});
  await fresh;
  const count = requests.length;
  state.selectedDate = { start: new Date('2026-11-16'), end: new Date('2025-11-16') };
  await state.refresh();
  assert.equal(requests.length, count, 'invalid ranges do not issue block requests');
  assert.equal(state.dashboard, null);
  assert.ok(state.error.includes('start date'));
});
