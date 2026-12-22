import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Readable } from 'node:stream'
import { createEvent, type H3Event } from 'h3'
import { pool } from '../server/db'
import { assignedErpAccess, billingAccessActions, legacySalesAccess, normalizeSalesAccess, salesAccessGroups, salesActionKeys, salesProfiles, staffAccessApps } from '../apps/erp/features/erp/shared/utils/sales-access'
import { erpDirectPageActions, filterErpSidebar } from '../apps/erp/features/erp/shared/utils/erp-sidebar-access'
import { buildSidebarMenu } from '../utils/sidebar-menu'
import { sidebarPages } from '../utils/sidebar-navigation'
import { orderRequestAccess } from '../apps/storefront/server/features/order/shared/order-request-access'
import { readSalesGrants, requireSalesAction, salesBillVisibility } from '../apps/erp/server/features/erp/billing/sales-access'
import { invoiceListQuery } from '../apps/erp/server/features/erp/billing/invoice-lists'
import getErpAccess from '../apps/erp/server/api/erp-sales-access/index.get'
import saveErpAccess from '../apps/erp/server/api/erp-sales-access/index.put'

test('invoice issuance, credit sales, adjustments and returns have distinct permissions', () => {
  assert.deepEqual(billingAccessActions({ paymentMethod: 'Cash' }), ['payNow'])
  assert.deepEqual(billingAccessActions({ billingMode: 'invoice', paymentMethod: 'Credit' }), ['issueInvoice'])
  assert.deepEqual(billingAccessActions({
    paymentMethod: 'Split', splitPayments: [{ method: 'Cash' }, { method: 'Credit' }],
    adjustment: -2, entries: { create: [{ return: true }] },
  }), ['payNow', 'sellOnCredit', 'processReturn', 'adjustBill'])
  assert.deepEqual(normalizeSalesAccess({ sales: 'own', actions: ['payNow', 'applyCoupons', 'shareSalesReceipts', 'payNow'] }), salesProfiles.Cashier)
  assert.throws(() => normalizeSalesAccess({ sales: 'own', actions: ['admin'] }))
})

test('Sales access honors branch assignments and revocation without refreshing the session', async t => {
  const globals = globalThis as any
  const previous = globals.requireAuthSession
  globals.requireAuthSession = async () => ({ data: { id: 'member', companyId: 'east', role: 'admin' } })
  t.after(() => { globals.requireAuthSession = previous })
  const event = {} as H3Event
  const east = { id: 'east', role: 'biller', policy: { assignments: { member: salesProfiles.Cashier } } }
  const west = { id: 'west', role: 'biller', policy: { assignments: { member: salesProfiles['Collections Clerk'] } } }
  const data = [east, west]
  t.mock.method(pool, 'query', async (_sql: string, [userId, ids, activeCompany]: [string, string[], string]) => {
    assert.equal(userId, 'member')
    assert.equal(activeCompany, 'east')
    return { rows: data.filter(row => ids.includes(row.id)) }
  })

  await requireSalesAction(event, 'east', 'payNow')
  await assert.rejects(requireSalesAction(event, 'east', 'issueInvoice'), { statusCode: 403 })
  await assert.rejects(requireSalesAction(event, 'east', 'collectPayment'), { statusCode: 403 })
  await requireSalesAction(event, 'west', 'collectPayment')
  await assert.rejects(requireSalesAction(event, 'west', 'reversePayment'), { statusCode: 403 })
  await assert.rejects(requireSalesAction(event, 'outside', 'payNow'), { statusCode: 403 })

  const grants = await readSalesGrants(event, ['east', 'west'])
  const values: unknown[] = ['existing']
  assert.match(salesBillVisibility(grants, values), /b\.company_id=ANY\(\$2::text\[\]\).*b\.user_id=\$4/s)
  assert.deepEqual(values, ['existing', ['west'], ['east'], 'member', []])
  const invoices = invoiceListQuery(['east', 'west'], {}, false, grants)
  assert.match(invoices.sql, /b\.company_id=ANY\(\$3::text\[\]\).*b\.user_id=\$5/s)
  assert.deepEqual(invoices.values.slice(2, 5), [['west'], ['east'], 'member'])

  west.policy.assignments.member = { sales: 'none', actions: [] }
  await assert.rejects(requireSalesAction(event, 'west', 'collectPayment'), { statusCode: 403 })
  east.role = 'admin'
  assert.deepEqual((await readSalesGrants(event, ['east'])).get('east')?.actions, legacySalesAccess('admin').actions)
})

test('linked profiles resolve their current permissions and preserve individual assignments', () => {
  const profile = { name: 'Warehouse', access: normalizeSalesAccess({ sales: 'none', actions: ['viewStock'] }) }
  const policy = {
    profiles: { warehouse: profile },
    assignments: { cashier: salesProfiles.Cashier },
    profileAssignments: { first: 'warehouse', second: 'warehouse', removed: 'missing-profile' },
  }
  assert.deepEqual(assignedErpAccess(policy, 'cashier'), salesProfiles.Cashier)
  assert.equal(assignedErpAccess(policy, 'unassigned'), null)
  assert.deepEqual(assignedErpAccess(policy, 'removed'), { sales: 'none', actions: [], apps: [...staffAccessApps] })
  assert.deepEqual(assignedErpAccess(policy, 'first'), profile.access)
  profile.access = normalizeSalesAccess({ sales: 'none', actions: ['viewStock', 'viewStockAdjustments'] })
  assert.deepEqual(assignedErpAccess(policy, 'first'), profile.access)
  assert.deepEqual(assignedErpAccess(policy, 'second'), profile.access)
})

test('the access catalog exposes every action and redirects group links to an authorized page', () => {
  assert.deepEqual(Object.values(salesAccessGroups).flat().sort(), [...salesActionKeys].sort())
  const links = [
    { label: 'Sales', to: '/erp/sales', children: [{ label: 'Sales', to: '/erp/sales' }, { label: 'Billing', to: '/erp/billing' }] },
    { label: 'Products', to: '/products', children: [{ label: 'Products', to: '/products' }, { label: 'Stock', to: '/products/stocks' }] },
    { label: 'Online', to: '/erp/online' },
    { label: 'Settings', to: '/erp/settings' },
  ]
  assert.deepEqual(filterErpSidebar(links, { sales: 'none', actions: ['viewStock', 'viewOnlineSales'] }, false), [
    { label: 'Products', to: '/products/stocks', children: [{ label: 'Stock', to: '/products/stocks' }] },
  ])
})

test('every ERP menu leaf is covered on free, lite and full plans', () => {
  const workflow = { includeInvoicing: true, includeAfterSales: true }
  for (const plan of ['free', 'lite', 'pro']) {
    const menu = buildSidebarMenu('erp', { plan, role: 'admin', type: 'admin', allStores: true, isUserTrackIncluded: true }, workflow)
    const full = { sales: 'branch', actions: salesActionKeys } as const
    assert.deepEqual(sidebarPages(filterErpSidebar(menu, full, true)), sidebarPages(menu))
    assert.equal(sidebarPages(filterErpSidebar(menu, { sales: 'none', actions: [] }, false)).length, 0)
  }
  const staffMenu = buildSidebarMenu('erp', { plan: 'pro', role: 'biller', type: 'biller', erpAccessConfigured: true }, workflow)
  const visible = sidebarPages(filterErpSidebar(staffMenu, { sales: 'none', actions: ['viewGstReport'] }, false))
  assert.deepEqual(visible.map(item => item.key), ['/reports/gst'])
  assert.deepEqual(erpDirectPageActions('/order/exchange', false), ['viewOrderExchanges'])
  assert.deepEqual(erpDirectPageActions('/products/add', true), ['viewProducts', 'editProducts', 'viewPurchaseOrders', 'editPurchaseOrders'])
})

test('returns may be viewed without authorization to approve them or see exchanges', async t => {
  const globals = globalThis as any
  const previousAuth = globals.requireAuthSession
  globals.requireAuthSession = async () => ({ data: { id: 'staff', companyId: 'east', role: 'user' } })
  t.after(() => { globals.requireAuthSession = previousAuth })
  t.mock.method(pool, 'query', async () => ({
    rows: [{ id: 'east', role: 'user', policy: { assignments: { staff: { sales: 'none', actions: ['viewOrderReturns'] } } } }],
  }))
  const req: any = Readable.from([])
  req.method = 'GET'
  req.url = '/api/ecommerce-cms/returns'
  req.headers = { 'x-company-id': 'east' }
  const request = createEvent(req, {} as any)
  request.context.authorizedCompanyIds = Promise.resolve(['east'])
  assert.deepEqual(await orderRequestAccess(request), { companyId: 'east', userId: 'staff', types: ['return'] })
  await assert.rejects(orderRequestAccess(request, false, 'exchange'), { statusCode: 403 })
  await assert.rejects(orderRequestAccess(request, true), { statusCode: 403 })
})

test('branch admin can publish one profile to staff, edit it live and reject stale or foreign changes', async t => {
  let actor = 'admin'
  let policy: any
  const audit: any[] = []
  const globals = globalThis as any
  const previousAuth = globals.requireAuthSession
  globals.requireAuthSession = async () => ({ data: { id: actor, companyId: 'east', role: 'admin' } })
  t.after(() => { globals.requireAuthSession = previousAuth })
  const staff = [{ id: 'one', name: 'One', code: 1, role: 'biller' }, { id: 'two', name: 'Two', code: 2, role: 'biller' }]
  const query = async (sql: string, values: any[] = []) => {
    if (sql.includes('c.id=ANY')) return { rows: values[1].map((id: string) => ({ id, policy, role: values[0] === 'admin' ? 'admin' : 'biller' })) }
    if (sql.includes('SELECT p.preference_value AS policy')) return { rows: [{ policy, staff }] }
    if (sql.includes('SELECT preference_value')) return { rows: [{ preference_value: policy }] }
    if (sql.includes('SELECT user_id')) {
      const ids = Array.isArray(values[1]) ? values[1] : [values[1]]
      return { rowCount: staff.filter(member => ids.includes(member.id)).length }
    }
    if (sql.includes('INSERT INTO general_preferences')) policy = JSON.parse(values[3])
    else if (sql.includes('INSERT INTO accountant_v2_accountant_audit')) audit.push({ branch: values[1], resource: values[4], ...JSON.parse(values[6]) })
    else if (!/^(BEGIN|COMMIT|ROLLBACK|SELECT id FROM companies)/.test(sql)) throw Error(`Unexpected SQL: ${sql}`)
    return { rows: [] }
  }
  t.mock.method(pool, 'query', query)
  t.mock.method(pool, 'connect', async () => ({ query, release() {} }))
  function event(body?: object, company = 'east', origin = 'http://localhost') {
    const payload = body ? JSON.stringify(body) : ''
    const req: any = Readable.from([Buffer.from(payload)])
    req.url = '/api/erp-sales-access?manage=1'
    req.method = body ? 'PUT' : 'GET'
    req.headers = { host: 'localhost', origin, 'x-company-id': company, 'content-type': 'application/json', 'content-length': String(Buffer.byteLength(payload)) }
    const request = createEvent(req, { setHeader() {} } as any)
    request.context.authorizedCompanyIds = Promise.resolve(['east'])
    return request
  }
  const profile = await saveErpAccess(event({ operation: 'saveProfile', revision: null, name: 'Front desk', access: salesProfiles.Cashier }))
  for (const userId of ['one', 'two']) await saveErpAccess(event({ revision: policy.revision, userId, profileId: profile.profileId }))
  assert.deepEqual((await getErpAccess(event()) as any).staff.map((member: any) => member.profileId), [profile.profileId, profile.profileId])
  await assert.rejects(saveErpAccess(event({ operation: 'deleteProfile', revision: policy.revision, profileId: profile.profileId })), { statusCode: 409 })
  await assert.rejects(saveErpAccess(event({ userId: 'one', access: null, revision: profile.revision })), { statusCode: 409 })
  await assert.rejects(saveErpAccess(event({ userId: 'other', access: null, revision: policy.revision })), { statusCode: 404 })
  await assert.rejects(saveErpAccess(event({ userId: 'one', access: null, revision: policy.revision }, 'west')), { statusCode: 403 })
  await assert.rejects(saveErpAccess(event({ userId: 'one', access: null, revision: policy.revision }, 'east', 'http://another-site')), { statusCode: 403 })
  await saveErpAccess(event({ operation: 'saveProfile', profileId: profile.profileId, revision: policy.revision, name: 'Front desk',
    access: { sales: 'none', apps: ['rentals'], actions: ['viewCoupons', 'rentals.sales.view'] } }))
  for (const staffId of ['one', 'two']) {
    actor = staffId
    await requireSalesAction(event(), 'east', 'viewCoupons')
    await requireSalesAction(event(), 'east', 'rentals.sales.view')
    await assert.rejects(requireSalesAction(event(), 'east', 'rentals.sales.checkout'), { statusCode: 403 })
    await assert.rejects(requireSalesAction(event(), 'east', 'payNow'), { statusCode: 403 })
    await assert.rejects(saveErpAccess(event({ userId: staffId, access: null, revision: policy.revision })), { statusCode: 403 })
  }
  assert.equal(audit.length, 4)
  assert.ok(audit.every(entry => entry.branch === 'east'))
  assert.deepEqual(audit.at(-1).before.access, salesProfiles.Cashier)
})
