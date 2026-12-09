import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { addTransferItems, validTransferQuantity } from '../apps/erp/features/products/transfers/utils/stock-transfer';
import { commitStockTransfer, parseStockTransfer, previewStockTransfer, stockTransferCompanies } from '../apps/erp/server/features/products/transfers/stock-transfers';
import { prepareItemStockWrite } from '../server/utils/item-stock-write';

const actor = { id: 'admin', companyId: 'head' };
const input = (overrides: any = {}) => ({ sourceCompanyId: 'head', destinationCompanyId: 'east', requestKey: 'request-0000000001',
  note: 'Restock', lines: [{ itemId: 'small', quantity: 3 }], ...overrides });

/** SQL boundary adapter. No connections, fixtures or schema changes on a database. */
function fixture() {
  const state: any = { companies: [{ id: 'head', name: 'Head office' }, { id: 'east', name: 'East branch' }, { id: 'west', name: 'West branch' }], links: [], transfers: [], product_custom_fields: [],
    service_configurations: [], service_configuration_revisions: [], product_service_links: [],
    products: [{ id: 'product', name: 'Linen shirt', company_id: 'head', status: true, purchaseorder_id: 'original-po', product_no: 12,
      category_id: 'category', subcategory_id: null, brand_id: null, collection_id: null, dimension_id: null, custom_fields: { local: 'value' } }],
    categories: [{ id: 'category', company_id: 'head', name: 'Clothing', fixed_tax: 5 }],
    variants: [{ id: 'variant', company_id: 'head', product_id: 'product', name: 'Sand', size_label: 'Size', status: true, unit: 'pcs', p_price: 100, s_price: 150, brand_id: null, sold: 2, images: ['shared-photo'] }],
    items: ['small','large'].map((id, n) => ({ id, company_id: 'head', variant_id: 'variant', size: n ? 'L' : 'S', barcode: n ? 'ORIGINAL-L' : 'ORIGINAL-S',
      initial_qty: 10, sold_qty: 2, qty: 8, transferred_in_qty: 0, transferred_out_qty: 0, dimension_id: null })) };
  const calls: string[] = [];
  let corruptBarcode = false;
  const result = (rows: any[]) => ({ rows: structuredClone(rows), rowCount: rows.length });
  const expand = (row: any) => { const variant = state.variants.find((v: any) => v.id === row.variant_id); return { ...row, variant,
    product: state.products.find((p: any) => p.id === variant?.product_id) }; };
  const db = { async query(raw: string, args: any[] = []) {
    const sql = raw.replace(/\s+/g, ' ').trim(); calls.push(sql);
    if (sql.includes('pg_advisory_xact_lock') || sql.includes('set_config') || sql.includes('branch_stock_transfer_prepare') || sql.includes('branch_stock_transfer_post')) return result([]);
    if (sql.includes("to_regclass('public.product_service_links')")) return result([{ ready: state.service_configurations.length > 0 }]);
    if (sql.startsWith('SELECT configuration_id FROM product_service_links')) return result(state.product_service_links.filter((r: any) => r.product_id === args[0] && r.company_id === args[1]));
    if (sql.startsWith('INSERT INTO service_configuration_revisions')) { state.service_configuration_revisions.push({ id: args[0], company_id: args[1], configuration_id: args[2], revision: args[3], snapshot: JSON.parse(args[4]), created_by: args[5] }); return result([]); }
    if (sql.startsWith('INSERT INTO product_service_links')) { state.product_service_links.push({ id: args[0], company_id: args[1], product_id: args[2], configuration_id: args[3] }); return result([]); }
    if (sql.startsWith('SELECT * FROM product_custom_fields')) return result(state.product_custom_fields.filter((r: any) => r.company_id === args[0] && r.scope === args[1] && (Array.isArray(args[2]) ? args[2].includes(r.key) : r.key === args[2])));
    if (sql.startsWith('SELECT c.id FROM companies')) return result(args[0] === 'head' && args[1] === 'admin' ? [{ id: 'head' }] : []);
    if (sql.startsWith('SELECT id,name,currency FROM companies')) return result(state.companies);
    if (sql.startsWith('SELECT * FROM stock_transfers')) return result(state.transfers.filter((r: any) => r.company_id === args[0] && r.request_key === args[1]));
    if (sql.startsWith('SELECT i.*,to_jsonb(p) product')) return result(state.items.filter((r: any) => r.company_id === args[0] && args[1].includes(r.id)).sort((a: any,b: any) => a.id.localeCompare(b.id)).map(expand));
    if (sql.startsWith('SELECT i.*,to_jsonb(v) variant')) {
      const source = state.links.find((r: any) => r.head_office_id === args[0] && r.kind === 'Item' && r.record_id === args[1] && r.company_id === args[3]);
      const link = source && state.links.find((r: any) => r.head_office_id === args[0] && r.kind === 'Item' && r.family_id === source.family_id && r.company_id === args[2]);
      return result(state.items.filter((r: any) => r.id === link?.record_id && r.company_id === args[2]).map(expand));
    }
    if (sql.startsWith('SELECT id FROM items WHERE company_id')) return result(state.items.filter((r: any) => r.company_id === args[0] && r.barcode === args[1] && r.id !== args[2]).slice(0,1));
    if (sql.startsWith('SELECT family_id FROM stock_transfer_catalog_links')) return result(state.links.filter((r: any) => r.head_office_id === args[0] && r.kind === args[1] && r.record_id === args[2] && r.company_id === args[3]));
    if (sql.startsWith('SELECT record_id FROM stock_transfer_catalog_links')) return result(state.links.filter((r: any) => r.head_office_id === args[0] && r.kind === args[1] && r.family_id === args[2] && r.company_id === args[3]));
    if (sql.startsWith('INSERT INTO stock_transfer_catalog_links')) { state.links.push(Object.fromEntries(['id','head_office_id','company_id','kind','family_id','record_id'].map((key,i) => [key,args[i]]))); return result([]); }
    const select = sql.match(/^SELECT \* FROM (\w+) WHERE id=/);
    if (select) return result((state[select[1]] || []).filter((r: any) => r.id === args[0] && r.company_id === args[1]));
    const clone = sql.match(/^INSERT INTO (\w+)\(.+jsonb_populate_record/);
    if (clone) { const row = JSON.parse(args[0]); if (corruptBarcode && clone[1] === 'items') row.barcode = 'NEW-BARCODE'; state[clone[1]].push(row); return result([row]); }
    if (sql.startsWith('UPDATE items SET qty=')) {
      const row = state.items.find((r: any) => r.id === args[0] && r.company_id === args[1]);
      const outgoing = sql.includes('transferred_out_qty');
      if (!row || (outgoing && row.qty < args[2]) || (!outgoing && row.barcode !== args[3])) return result([]);
      row.qty += args[2] * (outgoing ? -1 : 1); row[outgoing ? 'transferred_out_qty' : 'transferred_in_qty'] += args[2];
      return result([{ qty: row.qty }]);
    }
    if (sql.startsWith('INSERT INTO stock_transfers')) { const keys = ['id','company_id','source_company_id','destination_company_id','request_key','signature','reference','note','created_by','snapshot'];
      state.transfers.push(Object.fromEntries(keys.map((key,i) => [key,key === 'snapshot' ? JSON.parse(args[i]) : args[i]]))); return result([]); }
    throw Error('Unhandled fixture SQL: ' + sql);
  } };
  return { db, state, calls, corrupt() { corruptBarcode = true; }, async commit(body: any) {
    const backup = structuredClone(state);
    try { return await commitStockTransfer(db, actor, body); }
    catch (e) { for (const key of Object.keys(state)) state[key] = backup[key]; throw e; }
  } };
}

test('validation rejects ambiguous, foreign-shaped and invalid quantity requests', () => {
  for (const value of [null, input({ destinationCompanyId: 'head' }), input({ requestKey: 'x' }), input({ lines: [] }),
    input({ lines: [{ itemId: 'small', quantity: 0 }] }), input({ lines: [{ itemId: 'small', quantity: 1.5 }] }),
    input({ lines: [{ itemId: 'small', quantity: '3' }] }), input({ lines: [{ itemId: 'small', quantity: 1 }, { itemId: 'small', quantity: 2 }] })]) {
    assert.throws(() => parseStockTransfer(value));
  }
  assert.deepEqual(parseStockTransfer(input({ note: '  Restock  ', lines: [{ itemId: 'small', quantity: 1 }, { itemId: 'large', quantity: 2 }] })).lines.map(l => l.itemId), ['large','small']);
});

test('scans add one, whole product fills available stock, over-scans do not mutate the draft', () => {
  const item: any = { id: 'stock', productId: 'product', productName: 'Shirt', size: 'M', qty: 3, barcode: 'ABC' };
  let lines = addTransferItems([], [item]); assert.equal(lines[0].quantity, 1);
  lines = addTransferItems(lines, [item]); assert.equal(lines[0].quantity, 2);
  lines = addTransferItems(lines, [item], true); assert.equal(lines[0].quantity, 3);
  assert.throws(() => addTransferItems(lines, [item]), /Only 3 available/); assert.equal(lines[0].quantity, 3);
  assert.equal(addTransferItems(lines, [item], true).length, 1);
  for (const qty of [0, -1, 1.5, NaN, 4, '1']) assert.equal(validTransferQuantity(qty, 3), false);
});

test('source/destination and admin boundaries are checked from database membership', async () => {
  const f = fixture();
  await assert.rejects(stockTransferCompanies(f.db, { id: 'staff', companyId: 'head' }), /head-office admin/);
  await assert.rejects(stockTransferCompanies(f.db, { id: 'admin', companyId: 'east' }), /head-office admin/);
  await assert.rejects(previewStockTransfer(f.db, actor, input({ destinationCompanyId: 'outside' })), /belong to this head office/);
  await assert.rejects(previewStockTransfer(f.db, actor, input({ sourceCompanyId: 'east', destinationCompanyId: 'west' })), /missing or belong/);
});

test('stock-only transfer conserves units/cost and preserves source documents, barcodes and purchase/sold counters', async () => {
  const f = fixture(), before = structuredClone(f.state);
  const body = input({ lines: [{ itemId: 'small', quantity: 3 }, { itemId: 'large', quantity: 2 }] });
  const preview = await previewStockTransfer(f.db, actor, body);
  assert.equal(f.state.links.length, 0); assert.equal(f.state.items.length, 2);
  const result = await f.commit({ ...body, token: preview.token });
  assert.equal(result.snapshot.units, 5); assert.equal(f.state.transfers.length, 1);
  assert.equal(f.state.products.length, 2); assert.equal(f.state.variants.length, 2);
  assert.equal(f.state.products[0].purchaseorder_id, 'original-po'); assert.equal(f.state.products[1].purchaseorder_id, null);
  assert.equal(f.state.products[1].category_id, f.state.categories[1].id); assert.equal(f.state.categories[1].fixed_tax, 5);
  assert.deepEqual(f.state.products[1].custom_fields, before.products[0].custom_fields);
  for (const source of f.state.items.filter((r: any) => r.company_id === 'head')) {
    const original = before.items.find((r: any) => r.id === source.id);
    const target = f.state.items.find((r: any) => r.company_id === 'east' && r.barcode === source.barcode);
    assert.equal(source.initial_qty, original.initial_qty); assert.equal(source.sold_qty, original.sold_qty);
    assert.equal(target.initial_qty, 0); assert.equal(target.sold_qty, 0);
    assert.equal(source.qty + target.qty, original.qty);
    assert.equal(source.qty, source.initial_qty - source.sold_qty + source.transferred_in_qty - source.transferred_out_qty);
    assert.equal(target.qty, target.initial_qty - target.sold_qty + target.transferred_in_qty - target.transferred_out_qty);
  }
  assert.ok(!f.calls.some(sql => /^(CREATE|ALTER|DROP)/.test(sql)));
  assert.ok(f.calls.findIndex(sql => sql.includes('branch_stock_transfer_prepare')) < f.calls.findIndex(sql => sql.startsWith('UPDATE items SET qty=')));
  assert.ok(f.calls.findIndex(sql => sql.includes('branch_stock_transfer_post')) > f.calls.findIndex(sql => sql.startsWith('INSERT INTO stock_transfers')));
});

test('duplicate retry, repeat, onward and return transfers reuse the same catalog identities', async () => {
  const f = fixture();
  async function move(body: any) { const p = await previewStockTransfer(f.db, actor, body); return f.commit({ ...body, token: p.token }); }
  const first = await move(input());
  assert.equal((await f.commit({ ...input(), token: 'lost-preview' })).replay, true);
  assert.equal(f.state.transfers.length, 1); assert.equal(f.state.items.length, 3);
  await assert.rejects(f.commit(input({ lines: [{ itemId: 'small', quantity: 1 }] })), /different transfer/);
  await move(input({ requestKey: 'request-0000000002', lines: [{ itemId: 'small', quantity: 1 }] }));
  assert.equal(f.state.items.length, 3);
  const eastItem = first.snapshot.lines[0].destinationItemId;
  await move(input({ sourceCompanyId: 'east', destinationCompanyId: 'west', requestKey: 'request-0000000003', lines: [{ itemId: eastItem, quantity: 1 }] }));
  await move(input({ sourceCompanyId: 'east', destinationCompanyId: 'head', requestKey: 'request-0000000004', lines: [{ itemId: eastItem, quantity: 1 }] }));
  assert.equal(f.state.items.length, 4); assert.equal(f.state.products.length, 3);
  assert.equal(f.state.items.reduce((n: number,r: any) => n + r.qty, 0), 16);
});

test('new branch copies retain custom fields and current warranty definitions without moving customer history', async () => {
  const f = fixture();
  f.state.product_custom_fields.push({ id: 'field', company_id: 'head', scope: 'PRODUCT', key: 'local', type: 'TEXT', label: 'Material', options: [] });
  f.state.service_configurations.push({ id: 'warranty', company_id: 'head', kind: 'WARRANTY', name: 'One year cover', rules: { duration: 12 }, revision: 3, archived: false });
  f.state.product_service_links.push({ id: 'link', company_id: 'head', product_id: 'product', configuration_id: 'warranty' });
  const preview = await previewStockTransfer(f.db, actor, input());
  await f.commit({ ...input(), token: preview.token });
  assert.equal(f.state.product_custom_fields.filter((r: any) => r.company_id === 'east').length, 1);
  assert.deepEqual(f.state.products[1].custom_fields, { local: 'value' });
  const copy = f.state.service_configurations.find((r: any) => r.company_id === 'east');
  assert.notEqual(copy.id, 'warranty'); assert.deepEqual(copy.rules, { duration: 12 });
  assert.equal(f.state.service_configuration_revisions[0].revision, 3);
  assert.equal(f.state.product_service_links.find((r: any) => r.company_id === 'east').configuration_id, copy.id);
  assert.ok(!f.calls.some(sql => /INSERT INTO (customer_products|customer_service_agreements|service_jobs)/.test(sql)));
});

test('conflicting custom field definitions and currencies reject the entire transfer', async () => {
  const f = fixture();
  f.state.product_custom_fields.push({ id: 'source-field', company_id: 'head', scope: 'PRODUCT', key: 'local', type: 'TEXT', label: 'Material', options: [] },
    { id: 'destination-field', company_id: 'east', scope: 'PRODUCT', key: 'local', type: 'NUMBER', label: 'Material', options: [] });
  const preview = await previewStockTransfer(f.db, actor, input()), before = structuredClone(f.state);
  await assert.rejects(f.commit({ ...input(), token: preview.token }), /different definition/);
  assert.deepEqual(f.state, before);
  f.state.companies[1].currency = 'USD';
  await assert.rejects(previewStockTransfer(f.db, actor, input()), /same currency/);
});

test('insufficient stock, stale review, conflicting barcode and failed preservation roll back all changes', async () => {
  for (const mode of ['insufficient','stale','collision','barcode']) {
    const f = fixture(), body = input(), preview = await previewStockTransfer(f.db, actor, body);
    if (mode === 'insufficient') f.state.items[0].qty = 0;
    if (mode === 'stale') f.state.variants[0].p_price = 105;
    if (mode === 'collision') f.state.items.push({ ...f.state.items[0], id: 'conflict', company_id: 'east' });
    if (mode === 'barcode') f.corrupt();
    const before = structuredClone(f.state);
    await assert.rejects(f.commit({ ...body, token: preview.token }));
    assert.deepEqual(f.state, before, mode);
  }
});

test('generic stock writes cannot forge transfer counters; product edits and reconciliation retain the net movement', () => {
  for (const creating of [true,false]) for (const field of ['transferredInQty','transferredOutQty']) assert.throws(() => prepareItemStockWrite({ [field]: 1 }, creating));
  const update = readFileSync('apps/erp/server/api/products/update.post.ts','utf8');
  assert.match(update,/to_jsonb\(items\)->>'transferred_in_qty'/); assert.match(update,/to_jsonb\(items\)->>'transferred_out_qty'/);
  for (const script of ['reconcile-company-stock-rows.mjs','reconcile-originals-stock-rows.mjs']) {
    const code = readFileSync('scripts/'+script,'utf8');
    assert.match(code,/to_jsonb\(i\)->>'transferred_in_qty'/); assert.match(code,/to_jsonb\(i\)->>'transferred_out_qty'/);
  }
});
