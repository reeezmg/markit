import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'
import { compileScript, compileTemplate, parse } from '@vue/compiler-sfc'
import { createError } from 'h3'
import ts from 'typescript'
import { z } from 'zod'

const route = 'apps/erp/server/api/erp/record-history.get.ts'
const root = new URL('../', import.meta.url)
const read = file => readFileSync(new URL(file, root), 'utf8')

test('product and purchase order detail views and shared history compile', () => {
  for (const filename of [
    'apps/erp/pages/products/index.vue',
    'apps/erp/pages/distributor/purchaseOrder.vue',
    'apps/erp/features/erp/shared/components/ErpRecordDetailTabs.vue',
    'apps/erp/features/erp/shared/components/ErpRecordHistory.vue',
    'apps/erp/features/products/index/components/ProductStockHistory.vue',
  ]) {
    const { descriptor, errors } = parse(read(filename), { filename })
    assert.deepEqual(errors, [])
    compileScript(descriptor, { id: filename })
    assert.ok(descriptor.template)
    assert.deepEqual(compileTemplate({ source: descriptor.template.content, filename, id: filename }).errors, [])
  }
})

test('stock history restricts linked branches and adjustment notes before reading movements', async () => {
  const source = read('apps/erp/server/api/erp/stock-history.get.ts')
    .replace(/^import .*\r?\n/gm, '').replace('export default ', 'const handler = ')
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022 } })
  const grants = new Map([
    ['head', { actions: ['viewProducts', 'viewStock', 'viewStockAdjustments'] }],
    ['branch', { actions: ['viewProducts', 'viewStock', 'viewStockTransfers'] }],
    ['restricted', { actions: ['viewProducts'] }],
  ])
  const calls = []
  const pool = { async query(sql, args) {
    calls.push({ sql, args })
    if (sql.startsWith('SELECT id FROM products')) return { rows: [{ id: 'product' }] }
    if (sql.includes('to_regclass')) return { rows: [{ available: true, lineage: true }] }
    if (sql.includes('stock_transfer_catalog_links')) {
      assert.deepEqual(args.slice(0, 3), ['head', 'product', ['head', 'branch']])
      return { rows: [
        { kind: 'Product', company_id: 'branch', record_id: 'product-copy' },
        ...(args[3] ? [{ kind: 'Variant', company_id: 'branch', record_id: 'variant-copy' }] : []),
        ...(args[4] ? [{ kind: 'Item', company_id: 'branch', record_id: 'item-copy' }] : []),
      ] }
    }
    if (sql.startsWith('SELECT id,name FROM companies')) {
      return { rows: [{ id: 'head', name: 'Head office' }, { id: 'branch', name: 'Branch' }] }
    }
    assert.match(sql, /JOIN product_family f USING \(company_id,product_id\)/)
    assert.deepEqual(JSON.parse(args[0]), [{ company_id: 'head', product_id: 'product' }, { company_id: 'branch', product_id: 'product-copy' }])
    assert.deepEqual(args.slice(1), ['branch', null, '000012', ['variant', 'variant-copy'], ['item', 'item-copy'],
      'supplier_return', '2026-12-01', '2026-12-21', 20, 20, ['head'], ['branch']])
    return { rows: [{ total: 21, rows: [] }] }
  } }
  const bindings = {
    defineEventHandler: handler => handler, getQuery: event => event, getReadCompanyId: async () => 'head',
    getAuthorizedCompanyIds: async () => ['head', 'branch', 'restricted'], readSalesGrants: async () => grants,
    assertSalesActions(grant, ...actions) {
      if (!actions.every(action => grant?.actions.includes(action))) throw createError({ statusCode: 403 })
    },
    stockMovementLabels: { supplier_return: 'Supplier return' }, createError, z, pool, setResponseHeader() {},
  }
  const handler = new Function(...Object.keys(bindings), `${outputText}\nreturn handler`)(...Object.values(bindings))
  const result = await handler({ productId: 'product', branch: 'branch', item: '000012', kind: 'supplier_return', variantId: 'variant', itemId: 'item',
    page: '2', from: '2026-12-01', to: '2026-12-21' })
  assert.equal(result.total, 21)
  assert.equal(result.pageSize, 20)
  await assert.rejects(handler({ productId: 'product', branch: 'restricted' }), { statusCode: 403 })
  await assert.rejects(handler({ productId: 'product', from: '2026-12-22', to: '2026-12-21' }), { statusCode: 400 })
  assert.equal(calls.filter(call => call.sql.includes('item_stock_movements m')).length, 1)
})

test('product and purchase order data cells open details while nested controls retain their clicks', () => {
  for (const [filename, prefix, open] of [
    ['apps/erp/pages/products/index.vue', 'Product', 'openProductDetails'],
    ['apps/erp/pages/distributor/purchaseOrder.vue', 'PurchaseOrder', 'openDetailsModal'],
  ]) {
    const remember = `remember${prefix}RowClick`
    const select = `select${prefix}Row`
    const flag = `ignore${prefix}RowClick`
    const { descriptor } = parse(read(filename), { filename })
    assert.ok(descriptor.template.content.includes(`@click.capture="${remember}"`))
    assert.ok(descriptor.template.content.includes(`@select="${select}"`))
    const source = ts.createSourceFile(filename, descriptor.scriptSetup.content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
    const handlers = source.statements.map(statement => statement.getText(source))
      .filter(text => [`let ${flag} `, `function ${remember}(`, `function ${select}(`].some(start => text.startsWith(start)))
    assert.equal(handlers.length, 3)
    const script = ts.transpileModule(`${handlers.join('\n')}\n;[${remember}, ${select}]`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
    }).outputText
    const opened = []
    const [captureClick, selectRow] = runInNewContext(script, { [open]: row => opened.push(row) })
    const row = { id: 'row', companyId: 'branch' }
    for (const control of ['button', 'input', '[role="switch"]', '[role="menuitem"]']) {
      captureClick({ target: { closest: selector => selector.split(',').includes(control) ? {} : null } })
      selectRow(row)
    }
    assert.deepEqual(opened, [])
    captureClick({ target: { closest: () => null } })
    selectRow(row)
    assert.deepEqual(opened, [row])
  }
})

function historyEndpoint(query, sourceExists = true) {
  const calls = []
  const source = ts.createSourceFile(route, read(route), ts.ScriptTarget.Latest, true)
  const body = source.statements.filter(statement => !ts.isImportDeclaration(statement))
    .map(statement => statement.getText(source)).join('\n').replace('export default ', 'globalThis.handler = ')
  const context = {
    createError,
    defineEventHandler: handler => handler,
    getQuery: () => query,
    setResponseHeader: () => {},
    getReadCompanyId: async () => 'branch',
    requireSalesAction: async (_event, company, action) => {
      assert.equal(company, 'branch')
      assert.equal(action, query.type === 'PRODUCT' ? 'viewProducts' : 'viewPurchaseOrders')
    },
    pool: {
      query: async (sql, args) => {
        calls.push({ sql, args: Array.from(args) })
        return { rows: sourceExists ? [{ rows: [{ id: 'snapshot' }], total: 24 }] : [] }
      },
    },
  }
  runInNewContext(ts.transpileModule(body, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText, context)
  return { calls, run: () => context.handler({}) }
}

test('both history types scope current records and every version to the authorized company', async () => {
  for (const [type, table] of [['PRODUCT', 'products'], ['PURCHASE_ORDER', 'purchase_orders']]) {
    const endpoint = historyEndpoint({ type, id: 'source-id', page: '2', companyId: 'untrusted' })
    const result = await endpoint.run()
    assert.equal(result.total, 24)
    assert.equal(result.rows[0].id, 'snapshot')
    assert.equal(result.pageSize, 20)
    const [{ sql, args }] = endpoint.calls
    assert.match(sql, new RegExp(`FROM ${table} source`))
    assert.match(sql, /source.company_id = \$1 AND source.id = \$2/)
    assert.equal(sql.match(/company_id = source.company_id AND entity_type = \$3 AND entity_id = source.id/g)?.length, 2)
    assert.match(sql, /ORDER BY changed_at DESC, id DESC/)
    assert.deepEqual(args, ['branch', 'source-id', type, 20, 20])
  }
})

test('missing or foreign sources return 404 and invalid history requests never query the database', async () => {
  const missing = historyEndpoint({ type: 'PRODUCT', id: 'foreign' }, false)
  await assert.rejects(missing.run, { statusCode: 404 })
  for (const query of [
    { type: 'UNKNOWN', id: 'product' },
    { type: 'PRODUCT', id: 'product', page: ['1', '2'] },
    { type: 'PURCHASE_ORDER', id: 'order', page: '0' },
    { type: 'PURCHASE_ORDER', id: ' ' },
  ]) {
    const invalid = historyEndpoint(query)
    await assert.rejects(invalid.run, { statusCode: 400 })
    assert.equal(invalid.calls.length, 0)
  }
})
