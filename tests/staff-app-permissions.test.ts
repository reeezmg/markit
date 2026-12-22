import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { createError } from 'h3'
import ts from 'typescript'
import { buildSidebarMenu } from '../utils/sidebar-menu'
import { erpDirectPageActions } from '../apps/erp/features/erp/shared/utils/erp-sidebar-access'
import { assignedErpAccess, resolveStaffAccess, salesProfiles, staffAccessApps, staffAccessCatalog, type SalesAccess } from '../apps/erp/features/erp/shared/utils/sales-access'
import { staffAppSettings } from '../utils/app-settings'
import { crmPagePermissions } from '../apps/crm/utils/crm-permissions'
import { storefrontApiActions, storefrontPageActions, storefrontPreferenceActions } from '../apps/storefront/utils/storefront-permissions'
import { financeApiRule, financePageActions, financeStatementActions } from '../apps/finance/utils/finance-permissions'
import { rbac } from '../apps/finance/server/features/accountant/shared/router'
import { rentalDressesAccess, rentalPagePermissions, rentalPreferenceAccess, rentalReceiptAccess, type RentalPermission } from '../apps/rentals/utils/rental-permissions'
import { assertRentalRequestAccess } from '../apps/rentals/server/features/rental-route'

const workflow = { includeInvoicing: true, includeAfterSales: true }

test('Staff access renders labels, groups and presets from registered app manifests', () => {
  for (const app of staffAppSettings) {
    const catalog = staffAccessCatalog.find(entry => entry.id === app.id)
    assert.equal(catalog?.label, app.staff.label)
    assert.deepEqual(catalog?.groups, app.staff.groups)
    assert.deepEqual(Object.values(app.staff.groups).flat().sort(), Object.keys(app.staff.permissions).sort())
    if ('presets' in app.staff) {
      for (const [name, preset] of Object.entries(app.staff.presets)) {
        assert.deepEqual(salesProfiles[name], { sales: 'none', inheritErp: true, apps: [app.id], actions: preset.actions })
        assert.ok(preset.actions.every(action => Object.hasOwn(app.staff.permissions, action)))
      }
    }
  }
})

test('Rentals uses branch grants for table links and allows the full catalog in Sidebar Settings', () => {
  const defaults = resolveStaffAccess('manager', null)
  assert.equal(defaults.actions.includes('rentals.activity.refund'), true)
  assert.equal(resolveStaffAccess('user', null).actions.some(action => action.startsWith('rentals.')), false)
  const sales = resolveStaffAccess('user', { sales: 'none', inheritErp: true, apps: ['rentals'], actions: ['rentals.sales.view'] })
  assert.deepEqual(buildSidebarMenu('rentals', { role: 'user' }, workflow, { actions: sales.actions }).map(link => link.to),
    ['/rentals', '/rentals/reports'])
  const links = buildSidebarMenu('rentals', { role: 'user' }, workflow, { actions: [], catalog: true })
  assert.equal(links.length, 4)
  for (const link of links) assert.ok(link.to === '/rentals' || link.to === '/rentals/dresses' || rentalPagePermissions(link.to!))
  const denied = resolveStaffAccess('manager', { sales: 'none', inheritErp: true, apps: ['rentals'], actions: [] })
  assert.deepEqual(buildSidebarMenu('rentals', { role: 'manager' }, workflow, { actions: denied.actions }), [])
})

test('The single dress list accepts either view grant and protects related operations', () => {
  const cases: RentalPermission[][] = [['rentals.dresses.view'], ['rentals.performance.view'], ['rentals.dresses.view', 'rentals.performance.view'], []]
  for (const actions of cases) {
    assert.equal(rentalDressesAccess(action => actions.includes(action)), actions.length > 0)
    const links = buildSidebarMenu('rentals', { role: 'manager' }, workflow, { actions })
    assert.deepEqual(links.map(link => link.to), actions.length ? ['/rentals/dresses'] : [])
    if (actions.length) assert.doesNotThrow(() => assertRentalRequestAccess(actions, false, { view: 'dress-list' }))
  }
  assert.throws(() => assertRentalRequestAccess([], false, { view: 'dress-list' }), { statusCode: 403 })
  assert.throws(() => assertRentalRequestAccess(['rentals.performance.view'], false, { view: 'units' }), { statusCode: 403 })
  assert.throws(() => assertRentalRequestAccess(['rentals.performance.view'], false, { view: 'activity' }), { statusCode: 403 })
  assert.throws(() => assertRentalRequestAccess(['rentals.dresses.view'], false, { view: 'performance' }), { statusCode: 403 })
})

test('Rentals checks read and write access, including the refund inside check-in', () => {
  const reader = ['rentals.sales.view'] as const
  assert.doesNotThrow(() => assertRentalRequestAccess(reader, false, { view: 'sales' }))
  assert.doesNotThrow(() => assertRentalRequestAccess(reader, false, { view: 'daily-report' }))
  assert.doesNotThrow(() => assertRentalRequestAccess(reader, false, { view: 'receipt' }))
  assert.doesNotThrow(() => assertRentalRequestAccess(reader, false, { view: 'order-dresses' }))
  assert.throws(() => assertRentalRequestAccess(['rentals.performance.view'], false, { view: 'orders' }), { statusCode: 403 })
  assert.throws(() => assertRentalRequestAccess(reader, false, { view: 'performance' }), { statusCode: 403 })
  assert.throws(() => assertRentalRequestAccess(reader, true, { action: 'checkout' }), { statusCode: 403 })
  assert.doesNotThrow(() => assertRentalRequestAccess([...reader, 'rentals.sales.checkout'], true, { action: 'checkout' }))
  assert.throws(() => assertRentalRequestAccess(reader, true, {}, rentalPreferenceAccess), { statusCode: 403 })
  assert.doesNotThrow(() => assertRentalRequestAccess([...reader, 'rentals.preferences.edit'], true, {}, rentalPreferenceAccess))
  const checkIn = ['rentals.activity.view', 'rentals.activity.return'] as const
  assert.equal(rentalReceiptAccess(action => action === 'rentals.activity.view'), true)
  assert.doesNotThrow(() => assertRentalRequestAccess(checkIn, false, { view: 'orders' }))
  assert.throws(() => assertRentalRequestAccess(checkIn, false, { view: 'sales' }), { statusCode: 403 })
  assert.throws(() => assertRentalRequestAccess(checkIn, false, { view: 'daily-report' }), { statusCode: 403 })
  assert.doesNotThrow(() => assertRentalRequestAccess(checkIn, true, { action: 'return', refundNow: false }))
  assert.throws(() => assertRentalRequestAccess(checkIn, true, { action: 'return', refundNow: true }), { statusCode: 403 })
  assert.throws(() => assertRentalRequestAccess(checkIn, true, { action: 'refund' }), { statusCode: 403 })
  assert.doesNotThrow(() => assertRentalRequestAccess([...checkIn, 'rentals.activity.refund'], true, { action: 'return', refundNow: true }))
  assert.throws(() => assertRentalRequestAccess([], false, { view: 'options' }), { statusCode: 403 })
  assert.throws(() => assertRentalRequestAccess(reader, false, { view: '__proto__' }), { statusCode: 400 })
})

test('Every CRM, Storefront and Finance sidebar leaf has a permission in full and simplified menus', () => {
  function paths(links: ReturnType<typeof buildSidebarMenu>): string[] {
    return links.flatMap(link => link.children?.length ? paths(link.children) : typeof link.to === 'string' ? [link.to] : [])
  }
  for (const plan of ['free', 'lite', 'pro']) {
    const session = { role: 'admin', plan, isUserTrackIncluded: true }
    for (const path of paths(buildSidebarMenu('crm', session, workflow))) {
      const key = path.startsWith('/client') ? 'clients' : path === '/crm' ? 'overview' : path.split('/').pop()!
      assert.ok(crmPagePermissions[key], path)
    }
    for (const path of paths(buildSidebarMenu('storefront', session, workflow))) {
      assert.ok(storefrontPageActions(path) || erpDirectPageActions(path, false), path)
    }
    for (const path of paths(buildSidebarMenu('finance', session, workflow))) assert.ok(financePageActions(path), path)
  }
})

test('Opting into one app preserves the defaults from other apps and leaves old ERP profiles usable', () => {
  const old = resolveStaffAccess('accountant', { sales: 'none', actions: ['viewExpenses'] })
  assert.ok(old.actions.includes('storefront.orders.view'))
  assert.ok(old.actions.includes('finance.accounts.view'))
  assert.ok(old.actions.includes('viewCrmClients'))
  assert.ok(!old.actions.includes('viewQuotes'))
  const reader: SalesAccess = { inheritErp: true, apps: ['storefront', 'finance'], sales: 'none', actions: ['storefront.faq.view', 'finance.journals.view'] }
  const access = resolveStaffAccess('manager', reader)
  assert.ok(access.actions.includes('viewCrmReports'))
  assert.ok(access.actions.includes('storefront.faq.view'))
  assert.ok(!access.actions.includes('storefront.faq.edit'))
  assert.ok(!access.actions.includes('finance.journals.post'))
  assert.ok(!access.actions.includes('storefront.editor.publish'))
  const missing = assignedErpAccess({ revision: 'one', assignments: {}, profileAssignments: { staff: 'deleted' } }, 'staff')
  assert.deepEqual(missing?.apps, [...staffAccessApps])
  assert.deepEqual(resolveStaffAccess('manager', missing).actions, [])
})

test('Storefront distinguishes ordinary writes, publishing, sending and carrier operations', () => {
  assert.deepEqual(storefrontApiActions('/api/ecommerce-cms/storefront-pages/home', 'PUT'), ['storefront.editor.view', 'storefront.editor.edit'])
  assert.deepEqual(storefrontApiActions('/api/ecommerce-cms/storefront-source/publish', 'POST'), ['storefront.editor.view', 'storefront.editor.publish'])
  assert.deepEqual(storefrontApiActions('/api/ecommerce-cms/marketing/campaigns/c1/queue', 'POST'), ['storefront.marketing.view', 'storefront.marketing.send'])
  assert.deepEqual(storefrontApiActions('/api/ecommerce-cms/orders/cancel', 'POST'), ['storefront.orders.view', 'storefront.orders.cancel'])
  assert.deepEqual(storefrontApiActions('/api/ecommerce-cms/shipping/bulk-create', 'POST'), ['storefront.orders.view', 'storefront.orders.ship'])
  assert.deepEqual(storefrontApiActions('/api/ecommerce-cms/shipping/labels-zip', 'POST'), ['storefront.orders.view', 'storefront.orders.documents'])
  assert.equal(storefrontApiActions('/api/ecommerce-cms/marketing/process', 'GET'), undefined)
  assert.equal(storefrontApiActions('/api/marketing/unsubscribe', 'POST'), undefined)
  assert.deepEqual(storefrontPreferenceActions('ecomm_payment', false), ['storefront.payment.view', 'storefront.payment.edit'])
})

test('Finance requires separate grants for posting, reversals, payouts, statements and closing', () => {
  assert.deepEqual(financeApiRule('POST', '/manual-journals', { status: 'DRAFT' })?.all, ['finance.journals.view', 'finance.journals.edit'])
  assert.deepEqual(financeApiRule('POST', '/manual-journals', { status: 'PUBLISHED' })?.all, ['finance.journals.view', 'finance.journals.post'])
  assert.deepEqual(financeApiRule('POST', '/manual-journals/j1/reverse')?.all, ['finance.journals.view', 'finance.journals.reverse'])
  assert.deepEqual(financeApiRule('POST', '/investors/i1/events', { kind: 'PROFIT_PAY' })?.all, ['finance.investments.view', 'finance.investments.payout'])
  assert.deepEqual(financeApiRule('POST', '/loans/l1/pay')?.all, ['finance.loans.view', 'finance.loans.repay'])
  assert.deepEqual(financeApiRule('POST', '/financial-years/2026/close')?.all, ['finance.years.view', 'finance.years.close'])
  assert.deepEqual(financeApiRule('POST', '/financial-years/2026/reopen')?.all, ['finance.years.view', 'finance.years.reopen'])
  assert.deepEqual(financeStatementActions('/api/statement/execute-row', 'POST'), ['finance.statements.view', 'finance.statements.post'])
  assert.equal(financeApiRule('POST', '/unrecognized'), undefined)
})

test('Seller and statement middleware respect the live branch assignment', async t => {
  const { Readable } = await import('node:stream')
  const { createEvent } = await import('h3')
  const { pool } = await import('../server/db')
  const storefrontAccess = (await import('../server/middleware/storefront-access')).default
  const financeAccess = (await import('../server/middleware/finance-access')).default
  const globals = globalThis as any
  const initialAuth = globals.requireAuthSession
  globals.requireAuthSession = async () => ({ data: { id: 'staff', companyId: 'east', role: 'admin' } })
  t.after(() => { globals.requireAuthSession = initialAuth })
  let assigned: SalesAccess = {
    sales: 'none', apps: ['storefront', 'finance'],
    actions: ['storefront.blogs.view', 'finance.statements.view', 'finance.statements.edit'],
  }
  let revoked = false
  t.mock.method(pool, 'query', async (_sql: string, params: any[]) => {
    assert.deepEqual(params[1], ['east'])
    return { rows: revoked ? [] : [{ id: 'east', role: 'user', policy: { assignments: { staff: assigned } } }] }
  })
  function event(url: string, method = 'GET') {
    const req = Readable.from([]) as any
    req.url = url
    req.method = method
    req.headers = { host: 'markit.test' }
    return createEvent(req, { setHeader() {} } as any)
  }

  await storefrontAccess(event('/api/ecommerce-cms/blogs'))
  await assert.rejects(storefrontAccess(event('/api/ecommerce-cms/blogs', 'POST')), { statusCode: 403 })
  await assert.rejects(storefrontAccess(event('/api/ecommerce-cms/storefront-source/publish', 'POST')), { statusCode: 403 })
  await financeAccess(event('/api/statement/banks'))
  await financeAccess(event('/api/statement/row/row-1', 'PUT'))
  await assert.rejects(financeAccess(event('/api/statement/execute-row', 'POST')), { statusCode: 403 })
  await assert.rejects(financeAccess(event('/api/accounts/cashledger')), { statusCode: 403 })
  const storefrontOperations: [string, string, SalesAccess['actions']][] = [
    ['POST', '/api/ecommerce-cms/storefront-source/publish', ['storefront.editor.view', 'storefront.editor.publish']],
    ['POST', '/api/ecommerce-cms/marketing/campaigns/fixture/queue', ['storefront.marketing.view', 'storefront.marketing.send']],
    ['POST', '/api/ecommerce-cms/orders/cancel', ['storefront.orders.view', 'storefront.orders.cancel']],
    ['POST', '/api/ecommerce-cms/shipping/bulk-create', ['storefront.orders.view', 'storefront.orders.ship']],
    ['POST', '/api/ecommerce-cms/shipping/labels-zip', ['storefront.orders.view', 'storefront.orders.documents']],
    ['POST', '/api/ecommerce-cms/payment/test', ['storefront.payment.view', 'storefront.payment.edit']],
    ['DELETE', '/api/ai/providers/fixture', ['storefront.models.view', 'storefront.models.edit']],
  ]
  for (const [method, path, actions] of storefrontOperations) {
    assigned = { sales: 'none', apps: ['storefront'], actions: actions.slice(0, -1) }
    await assert.rejects(storefrontAccess(event(path, method)), { statusCode: 403 }, path)
    assigned = { ...assigned, actions: actions.slice(1) }
    await assert.rejects(storefrontAccess(event(path, method)), { statusCode: 403 }, path)
    assigned = { ...assigned, actions }
    await storefrontAccess(event(path, method))
  }
  assigned = { sales: 'none', actions: [] }
  await storefrontAccess(event('/api/ecommerce-cms/blogs', 'POST'))
  await financeAccess(event('/api/statement/banks'))
  revoked = true
  await assert.rejects(storefrontAccess(event('/api/ecommerce-cms/blogs')), { statusCode: 403 })
  await assert.rejects(financeAccess(event('/api/statement/banks')), { statusCode: 403 })
})

test('Accountant dispatch checks branch grants before running actions or starting a transaction', async () => {
  const source = readFileSync('apps/finance/server/api/accountant/[...path].ts', 'utf8')
  const ast = ts.createSourceFile('accountant-dispatch.ts', source, ts.ScriptTarget.Latest, true)
  const declarations = ast.statements.filter(node => !ts.isImportDeclaration(node)).map(node => node.getText(ast)).join('\n')
  const code = ts.transpileModule(declarations, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } })
    .outputText.replace('export default ', 'return ')
  const router = { dispatch: async (_method: string, path: string, req: any, result: any) => {
    result.json({ path, companyId: req.user.companyId, authorized: req.financeAuthorized })
  } }
  const transactionReads: boolean[] = []
  const staff = new Map<string, { role: string; access: SalesAccess | null }>([
    ['east', { role: 'user', access: { sales: 'none', apps: ['finance'], actions: ['finance.journals.view'] } }],
    ['west', { role: 'accountant', access: null }],
  ])
  const bindings: Record<string, any> = {
    defineEventHandler: (handler: any) => handler,
    getQuery: () => ({}),
    getRequestURL: (event: any) => new URL(event.url, 'http://fixture.test'),
    readBody: async (event: any) => event.body,
    setResponseStatus: () => {},
    createError,
    ZodError: class extends Error {},
    financeApiRule, rbac,
    useCompanyRequestSession: async (event: any) => {
      if (!staff.has(event.companyId)) throw createError({ statusCode: 403 })
      return { data: { id: 'clerk', companyId: event.companyId, role: 'admin' } }
    },
    readSalesGrants: async (_event: any, ids: string[]) => new Map(ids.map(id => {
      const { role, access } = staff.get(id)!
      return [id, { ...resolveStaffAccess(role, access), role, userId: 'clerk' }]
    })),
    requireSalesAction: () => { throw new Error('Unexpected ERP action check') },
    runAccountant: async (_user: any, run: () => Promise<void>, options: { readOnly: boolean }) => {
      transactionReads.push(options.readOnly)
      await run()
    },
    logActivity: async () => {},
  }
  for (const node of ast.statements.filter(ts.isImportDeclaration)) {
    const imports = node.importClause?.namedBindings
    if (imports && ts.isNamedImports(imports)) {
      for (const { name } of imports.elements) if (name.text.endsWith('Router')) bindings[name.text] = router
    }
  }
  const handle = new Function(...Object.keys(bindings), code)(...Object.values(bindings))
  const call = (method: string, path: string, body = {}, companyId = 'east') =>
    handle({ method, url: '/api/accountant' + path, body, companyId })

  await assert.rejects(call('POST', '/manual-journals', { status: 'DRAFT' }), { statusCode: 403 })
  await assert.rejects(call('GET', '/manual-journals', {}, 'foreign'), { statusCode: 403 })
  assert.deepEqual(transactionReads, [], 'Denied requests must stop before opening a transaction')
  assert.deepEqual(await call('GET', '/manual-journals'), { path: '/', companyId: 'east', authorized: true })
  assert.deepEqual(await call('GET', '/manual-journals', {}, 'west'), { path: '/', companyId: 'west', authorized: false })
  staff.get('east')!.access!.actions.push('finance.journals.edit')
  await call('POST', '/manual-journals', { status: 'DRAFT' })
  await assert.rejects(call('POST', '/manual-journals', { status: 'PUBLISHED' }), { statusCode: 403 })
  await assert.rejects(call('POST', '/manual-journals/journal/reverse'), { statusCode: 403 })
  staff.get('east')!.access!.actions.push('finance.journals.post')
  await call('POST', '/manual-journals/journal/publish')
  assert.deepEqual(transactionReads, [true, true, false, false])
})
