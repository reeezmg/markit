import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Client } from 'pg';
import dotenv from 'dotenv';
import { readFileSync } from 'node:fs';
import { previewStockTransfer, searchTransferStock } from '../apps/erp/server/features/products/transfers/stock-transfers';

dotenv.config({ quiet: true });
test('PostgreSQL SELECT-only fixtures: search, tenant isolation, preview and posting valuation SQL', { skip: !process.env.DATABASE_URL }, async () => {
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    await db.query('BEGIN READ ONLY');
    await db.query("SET LOCAL statement_timeout = '15000ms'");
    const fixture = {
      companies: { columns: 'id text,name text,currency text,status boolean,is_head_office boolean,parent_company_id text', rows: [
        { id: 'head', name: 'Head office', status: true, is_head_office: true }, { id: 'east', name: 'East', status: true, parent_company_id: 'head' }] },
      company_users: { columns: 'company_id text,user_id text,role text,status boolean,deleted boolean', rows: [
        { company_id: 'head', user_id: 'admin', role: 'admin', status: true, deleted: false }] },
      products: { columns: 'id text,company_id text,name text,status boolean,created_at timestamptz,product_no integer,category_id text,brand_id text', rows: [
        { id: 'shirt', company_id: 'head', name: 'Linen shirt', status: true, product_no: 7, created_at: '2026-12-07T00:00:00Z' },
        { id: 'foreign-product', company_id: 'outside', name: 'Linen shirt outside', status: true, created_at: '2026-12-07T00:00:00Z' }] },
      variants: { columns: 'id text,company_id text,product_id text,name text,status boolean,variant_no integer,code text,p_price numeric,unit text,size_label text,images text[]', rows: [
        { id: 'sand', company_id: 'head', product_id: 'shirt', name: 'Sand', status: true, variant_no: 9, code: 'LINEN', p_price: 100, unit: 'pcs', size_label: 'Size', images: [] },
        { id: 'foreign-variant', company_id: 'outside', product_id: 'foreign-product', name: 'Sand', status: true, images: [] }] },
      items: { columns: 'id text,company_id text,variant_id text,barcode text,size text,qty integer', rows: [
        { id: 'small', company_id: 'head', variant_id: 'sand', barcode: 'ORIGINAL', size: 'S', qty: 8 },
        { id: 'large', company_id: 'head', variant_id: 'sand', barcode: 'LARGE', size: 'L', qty: 4 },
        { id: 'empty', company_id: 'head', variant_id: 'sand', barcode: 'EMPTY', size: 'XL', qty: 0 },
        { id: 'foreign', company_id: 'outside', variant_id: 'foreign-variant', barcode: 'ORIGINAL', size: 'S', qty: 50 },
        { id: 'bad-relation', company_id: 'head', variant_id: 'foreign-variant', barcode: 'ORIGINAL', size: 'S', qty: 50 }] },
      brands: { columns: 'id text,company_id text,name text', rows: [] },
      categories: { columns: 'id text,company_id text,name text', rows: [] },
      stock_transfer_catalog_links: { columns: 'head_office_id text,company_id text,kind text,record_id text,family_id text', rows: [] },
    };
    const adapter = { async query(sql: string, values: any[] = []) {
      assert.match(sql.trim(), /^(SELECT|WITH)\b/);
      assert.doesNotMatch(sql, /\b(?:INSERT|UPDATE|DELETE|CREATE|ALTER|DROP)\b/);
      const params = [...values];
      const ctes = Object.entries(fixture).map(([table, definition]) => {
        params.push(JSON.stringify(definition.rows));
        return `${table} AS (SELECT * FROM jsonb_to_recordset($${params.length}::jsonb) AS fixture(${definition.columns}))`;
      });
      return db.query('WITH ' + ctes.join(',') + ',' + sql.replace(/^\s*WITH\s+/,'') .replace(/^\s*SELECT/, 'result AS (SELECT') + (sql.trimStart().startsWith('SELECT') ? ') SELECT * FROM result' : ''), params);
    } };
    const all = await searchTransferStock(adapter, 'head', { q: 'linen' });
    assert.equal(all.products.length, 1); assert.equal(all.products[0].items.length, 2);
    assert.deepEqual(new Set(all.products[0].items.map((i: any) => i.id)), new Set(['small','large']));
    const exact = await searchTransferStock(adapter, 'head', { barcode: 'ORIGINAL' });
    assert.deepEqual(exact.exactItemIds, ['small']);
    assert.equal((await searchTransferStock(adapter, 'head', { q: 'PROD-7' })).products.length, 1);
    assert.equal((await searchTransferStock(adapter, 'head', { q: "x%' OR true --" })).products.length, 0);
    const preview = await previewStockTransfer(adapter, { id: 'admin', companyId: 'head' }, {
      sourceCompanyId: 'head', destinationCompanyId: 'east', requestKey: 'readonly-request-0001', lines: [{ itemId: 'small', quantity: 3 }],
    });
    assert.equal(preview.units, 3); assert.equal(preview.lines[0].sourceAfter, 5); assert.equal(preview.lines[0].destinationAfter, 3);
    // Execute the prepared posting function's exact aggregation as SELECT-only SQL.
    // Substitute only its PL/pgSQL variables and stock-account snapshot dependency.
    const migration = readFileSync('prisma/migrations/20261207120000_branch_stock_transfers/migration.sql','utf8');
    const start = migration.indexOf('SELECT COALESCE(jsonb_agg(to_jsonb(g)');
    const end = migration.indexOf('SELECT COALESCE(sum((value', start);
    const valuation = migration.slice(start,end).trim().replace(/;$/, '')
      .replace('INTO stock_rows', 'AS stock_rows')
      .replaceAll('accountant_v2_stock_snapshot(c)', '$4::jsonb')
      .replaceAll('doc.snapshot', '$3::jsonb').replaceAll('outgoing', '$2::boolean').replaceAll('company_id=c', 'company_id=$1');
    const document = { lines: [{ id: 'small', destinationItemId: 'large', quantity: 3, unitCost: 100 },
      { id: 'large', destinationItemId: 'small', quantity: 2, unitCost: 100 }] };
    for (const outgoing of [true,false]) {
      const result = await adapter.query(valuation, ['head', outgoing, JSON.stringify(document), JSON.stringify([{ product_id: 'shirt', account_id: 'stock-fixture' }])]);
      assert.deepEqual(result.rows[0].stock_rows, [{ account_id: 'stock-fixture', amount: 500 }]);
    }
    assert.match(migration, /WHEN outgoing THEN 'OTHER_CURRENT_ASSET' ELSE 'OTHER_CURRENT_LIABILITY'/);
    assert.doesNotMatch(migration, /'EXPENSE'|'INCOME'/);
    await assert.rejects(previewStockTransfer(adapter, { id: 'staff', companyId: 'head' }, {
      sourceCompanyId: 'head', destinationCompanyId: 'east', requestKey: 'readonly-request-0001', lines: [{ itemId: 'small', quantity: 3 }],
    }), /head-office admin/);
  } finally { await db.query('ROLLBACK'); await db.end(); }
});
