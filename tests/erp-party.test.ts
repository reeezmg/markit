import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import vm from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import { createError } from 'h3'
import ts from 'typescript'
import { z } from 'zod'
import { format, subDays } from 'date-fns'
import { ref, unref } from 'vue'
import { composable, harness, plain } from './billing/harness'
import { canReadParty, erpDirectoryPartyKinds } from '../apps/erp/server/features/erp/party/activity-access'
import { partyActivityQuery } from '../apps/erp/server/features/erp/party/activity'
import type { SalesGrant } from '../apps/erp/server/features/erp/billing/sales-access'

function handler(file: string, values: Record<string, unknown>, resource = 'parties') {
  const name = `../apps/erp/server/api/erp/${resource}.${file}.ts`
  const source = ts.createSourceFile(name, readFileSync(new URL(name, import.meta.url), 'utf8'), ts.ScriptTarget.Latest, true)
  const body = source.statements.filter(node => !ts.isImportDeclaration(node)).map(node => node.getText(source))
    .join('\n').replace('export default ', 'globalThis.handler = ')
  const globals = { createError, z, canReadParty, erpDirectoryPartyKinds, defineEventHandler: (callback: unknown) => callback, setHeader() {}, ...values }
  vm.runInNewContext(ts.transpile(body, { target: ts.ScriptTarget.ES2022 }), globals)
  return (globals as typeof globals & { handler: (event?: unknown) => Promise<any> }).handler
}

test('Party list sends category-specific, authorized branch IDs and binds filters', async () => {
  const queries: any[] = []
  const list = handler('get', {
    getQuery: () => ({ type: 'distributor', search: 'Test', page: '2', size: '10', sort: 'phone', direction: 'desc' }),
    getReadCompanyIds: async () => ['branch', 'restricted', 'denied'],
    readSalesGrants: async () => new Map([
      ['branch', { role: 'manager', actions: ['viewParties', 'viewDistributors', 'editDistributors', 'createOtherParties'] }],
      ['restricted', { role: 'accountant', apps: ['crm'], actions: ['viewParties'] }],
      ['denied', { role: 'manager', actions: ['viewDistributors'] }],
    ]),
    pool: { query: async (...args: any[]) => { queries.push(args); return { rows: [{ rows: [], total: 15 }] } } },
  })
  const response = await list()
  assert.equal(response.total, 15)
  assert.deepEqual(JSON.parse(JSON.stringify(queries[0][1])), [['branch'], ['branch'], ['branch'], ['branch', 'restricted'], 'distributor', 'Test', 10, 10, ['branch', 'restricted']])
  assert.match(queries[0][0], /ORDER BY phone desc NULLS LAST/)
  assert.deepEqual(JSON.parse(JSON.stringify(response.branches)), [
    { id: 'branch', role: 'manager', createTypes: ['client', 'user', 'distributor', 'other'] },
    { id: 'restricted', role: 'accountant', createTypes: [] },
  ])
})

test('Party list rejects forbidden scopes and invalid sorts before querying', async () => {
  const pool = { query: () => assert.fail('Unexpected query') }
  const access = { getReadCompanyIds: async () => ['branch'], readSalesGrants: async () => new Map(), pool }
  const denied = handler('get', { ...access, getQuery: () => ({}) })
  const invalid = handler('get', { ...access, getQuery: () => ({ sort: 'name, id' }) })
  await assert.rejects(denied(), { statusCode: 403 })
  await assert.rejects(invalid(), { statusCode: 400 })
})

test('Other contact creation requires both grants and makes identical retries safe', async () => {
  const queries: any[] = []
  const id = '67ed8740-c72b-4511-ae34-2a9b5bb8ac61'
  let permitted = false
  let saved = false
  const save = handler('post', {
    getHeader: () => 'https://store.example',
    getRequestURL: () => new URL('https://store.example/api/erp/parties'),
    useCompanyRequestSession: async () => ({ data: { companyId: 'branch' } }),
    requireSalesAction: async (_event: unknown, ...args: string[]) => {
      assert.deepEqual(args, ['branch', 'viewParties', 'createOtherParties'])
      if (!permitted) throw createError({ statusCode: 403 })
    },
    readBody: async () => ({ id, name: ' Courier ', email: '', phone: '', companyId: 'foreign' }),
    pool: { query: async (...args: any[]) => {
      queries.push(args)
      if (queries.length === 1) { saved = true; return { rowCount: 1 } }
      return queries.length === 2 ? { rowCount: 0 } : { rows: saved ? [{ id }] : [] }
    } },
  })
  await assert.rejects(save(), { statusCode: 403 })
  assert.equal(queries.length, 0)
  permitted = true
  assert.equal((await save()).id, id)
  assert.equal((await save()).id, id)
  assert.deepEqual(Array.from(queries[0][1]), [id, 'branch', 'Courier', '', ''])
  assert.match(queries[0][0], /ON CONFLICT \(id\) DO NOTHING/)
  assert.match(queries[2][0], /company_id=\$2 AND type='OTHER'/)
})

const partyPage = 'apps/erp/pages/erp/party.vue'
const accountPanel = 'apps/erp/features/erp/party/components/ErpPartyAccountPanel.vue'
const activityPanel = 'apps/erp/features/erp/party/components/ErpPartyActivity.vue'
const financeComponents = 'apps/finance/features/accountant/party-accounts/components'
const entryActions = financeComponents + '/AccountantPartyEntryActions.vue'

test('ERP Party table and its account panel compile', () => {
  for (const path of [partyPage, accountPanel, activityPanel, entryActions, financeComponents + '/AccountantPartyAccountsPage.vue']) {
    const { descriptor, errors } = parse(readFileSync(new URL(`../${path}`, import.meta.url), 'utf8'))
    assert.deepEqual(errors, [])
    compileScript(descriptor, { id: 'erp-party' })
    assert.deepEqual(compileTemplate({ source: descriptor.template!.content, filename: path, id: 'erp-party', isTS: true }).errors, [])
  }
  const page = readFileSync(new URL(`../${partyPage}`, import.meta.url), 'utf8')
  assert.match(page, /<UDashboardPanelContent[^>]+min-h-0 min-w-0 flex-1 overflow-y-auto/)
  assert.match(page, /<BillingAddClient/)
  assert.match(page, /<DistributorForm/)
  assert.match(page, /@select="openParty"/)
  assert.match(page, /<ErpPartyAccountPanel :key="selectedParty.key"/)
  const panel = readFileSync(new URL(`../${accountPanel}`, import.meta.url), 'utf8')
  assert.doesNotMatch(panel, /Other balances/)
  assert.match(panel, /\['Statement', 'Activity'\]/)
  assert.match(panel, /<ErpPartyActivity v-if="activityOpened"/)
  assert.match(panel, /<AccountantPartyEntryActions :company-id="party.companyId"/)
  assert.match(panel, /Liability and capital balances/)
  assert.match(panel, /:rows="rows"/)
})

test('Statement entry options, permissions, and posting use the selected party branch', async t => {
  const requests: any[] = []
  const invalidations: any[] = []
  const queries: any[] = []
  const saved: any[] = []
  const branch = 'party-branch'
  const company = {
    companyId: ref('head-office'),
    fetch: async (url: string, options: any) => {
      requests.push({ url, ...options })
      if (url.endsWith('/erp-sales-access')) return { access: {
        actions: ['finance.partyAccounts.view', 'finance.journals.view', 'finance.journals.edit', 'finance.journals.post'],
      } }
      if (url.endsWith('/entry-options')) return { requiresApproval: true, canLeaveUnallocated: true }
      return { id: 'journal', entryNumber: 'JV-1', status: options.body.status }
    },
  }
  const api = composable('apps/finance/composables/useAccountantApi.ts', 'useAccountantApi', [ref(branch)], {
    useCompanyScope: () => company,
    useQueryClient: () => ({ invalidateQueries: async (value: unknown) => { invalidations.push(value) } }),
    useSelectedAccounts: () => ({}),
  })
  t.after(api.stop)
  const form = harness(entryActions, undefined, {
    defineProps: () => ({ companyId: branch, party: { id: 'person', kind: 'contact', label: 'Contact' } }),
    defineEmits: () => (...args: any[]) => saved.push(args),
    useCompanyScope: () => company, useAccountantApi: () => api.result, format,
    crypto: { randomUUID: () => 'request-id' },
    useQuery: (options: any) => {
      const query = { ...options, data: ref(), isError: ref(false) }
      queries.push(query)
      return query
    },
  })
  t.after(form.stop)
  const [access, accounts] = queries
  access.data.value = await access.queryFn({ queryKey: access.queryKey.map(unref) })
  vm.runInContext("startEntry('RECEIVE')", form.context)
  accounts.data.value = await accounts.queryFn()
  await vm.runInContext("Object.assign(entry.value, { amount: 500, offsetAccountId: 'cash' }); saveEntry()", form.context)
  assert.equal(requests.length, 3)
  for (const request of requests) {
    assert.deepEqual(plain(request.headers), { 'x-company-id': branch, 'x-company-filter': branch })
  }
  assert.equal(requests[2].url, '/api/accountant/party-accounts/entries')
  assert.equal(requests[2].body.partyId, 'person')
  assert.equal(requests[2].body.kind, 'contact')
  assert.equal(requests[2].body.accountId, undefined)
  assert.deepEqual(plain(invalidations), [{ queryKey: ['accountant-v2', branch] }])
  assert.deepEqual(plain(saved), [['saved', { id: 'journal', entryNumber: 'JV-1', status: 'DRAFT' }]])
})

test('Activity SQL reads authorized source records, filters, and paginates before serialization', () => {
  const grant: SalesGrant = { userId: 'staff', role: 'manager', sales: 'own', apps: ['finance'], actions: [
    'viewParties', 'viewExpenses', 'viewPayments', 'finance.investments.view',
  ] }
  const filters = { id: 'party', kind: 'user' as const, source: 'expense', page: 3, size: 10 }
  const query = partyActivityQuery('branch', grant, filters)
  assert.deepEqual(query.categories.map(item => item.value), ['sale', 'receipt', 'expense', 'payroll', 'investment'])
  assert.deepEqual(query.values, ['branch', 'party', null, null, 10, 20, 'user', 'expense', [], ['branch'], 'staff', []])
  assert.match(query.sql, /b\.credit_user_id=\$2 OR b\.user_id=\$2/)
  assert.match(query.sql, /b\.user_id=\$11/)
  assert.match(query.sql, /FROM expenses e WHERE e\.company_id=\$1/)
  assert.match(query.sql, /FROM accountant_v2_investor_events ev/)
  assert.match(query.sql, /i\.legacy_user_id=\$2/)
  assert.match(query.sql, /FROM filtered ORDER BY activity_date DESC,category,id LIMIT \$5 OFFSET \$6/)
  assert.doesNotMatch(query.sql, /FROM accountant_v2_money_sources m/)
})

test('Activity rejects foreign records before reading any source row', async () => {
  const calls: any[] = []
  const readActivity = handler('get', {
    getQuery: () => ({ kind: 'investor', id: 'foreign' }),
    getReadCompanyId: async () => 'branch',
    requireSalesAction: async () => ({ role: 'manager', actions: ['viewParties'] }),
    partyExists: async (...args: any[]) => { calls.push(args); return false },
    partyActivityQuery: () => assert.fail('Unexpected activity query'),
  }, 'party-activity')
  await assert.rejects(readActivity(), { statusCode: 404 })
  assert.deepEqual(calls, [['branch', 'investor', 'foreign']])
})

test('ERP Party uses the Finance statement for the selected branch and page', async t => {
  const queries: any[] = []
  const requests: any[] = []
  const h = harness(accountPanel, undefined, {
    defineProps: () => ({ party: { kind: 'other', id: 'contact', companyId: 'owner' } }),
    defineEmits: () => () => {},
    useCompanyScope: () => ({ fetch: async (...args: any[]) => { requests.push(args); return {} } }),
    useQuery: (options: any) => {
      queries.push(options)
      return { data: ref(), isFetching: ref(false), isError: ref(false), isPlaceholderData: ref(false) }
    },
    format, subDays,
  })
  t.after(h.stop)
  const [statement, voucher] = queries
  const [cache, branch, name, criteria] = statement.queryKey.map(unref)
  const signal = new AbortController().signal
  await statement.queryFn({ queryKey: [cache, branch, name, { ...criteria, from: '2026-12-01', to: '2026-12-23' }, 2], signal })
  assert.equal(requests[0][0], '/api/accountant/party-accounts/statement')
  assert.deepEqual(JSON.parse(JSON.stringify(requests[0][1].headers)), { 'x-company-id': 'owner', 'x-company-filter': 'owner' })
  assert.deepEqual(JSON.parse(JSON.stringify(requests[0][1].query)), {
    kind: 'contact', partyId: 'contact', from: '2026-12-01', to: '2026-12-23', pageSize: 20, page: 2,
  })
  assert.equal(requests[0][1].signal, signal)
  assert.equal(statement.placeholderData({ total: 4 }, { queryKey: [cache, 'other-branch', name, criteria] }), undefined)
  assert.equal(statement.placeholderData({ total: 4 }, { queryKey: [cache, branch, name, { ...criteria, partyId: 'another' }] }), undefined)
  assert.equal(statement.placeholderData({ total: 4 }, { queryKey: [cache, branch, name, criteria] }).total, 4)
  const voucherKey = voucher.queryKey.map(unref)
  voucherKey[4] = 'voucher/1'
  await voucher.queryFn({ queryKey: voucherKey, signal })
  assert.equal(requests[1][0], '/api/accountant/party-accounts/voucher/voucher%2F1')
  assert.equal(requests[1][1].query.partyId, 'contact')
  assert.equal(requests[1][1].headers['x-company-id'], 'owner')
})
