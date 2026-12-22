import { createHash, randomUUID } from 'node:crypto';
import { createError } from 'h3';
import { setStockMovementContext } from '../../../../../../server/utils/stock-movement-context'

type DB = { query: (sql: string, values?: any[]) => Promise<any> };
export type TransferActor = { id: string; companyId: string };
type Input = { sourceCompanyId: string; destinationCompanyId: string; note: string;
  requestKey: string; lines: { itemId: string; quantity: number }[]; token?: string };
function fail(message: string, statusCode = 409): never { throw createError({ statusCode, statusMessage: message }); }
const digest = (value: any) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const quote = (value: string) => '"' + value.replaceAll('"', '""') + '"';

export function parseStockTransfer(raw: any): Input {
  if (!raw || typeof raw.sourceCompanyId !== 'string' || typeof raw.destinationCompanyId !== 'string' ||
    !raw.sourceCompanyId || !raw.destinationCompanyId || raw.sourceCompanyId === raw.destinationCompanyId) fail('Choose two different branches.', 400);
  if (typeof raw.requestKey !== 'string' || !/^[a-zA-Z0-9-]{16,80}$/.test(raw.requestKey)) fail('Invalid transfer request. Reload the page.', 400);
  if (!Array.isArray(raw.lines) || !raw.lines.length || raw.lines.length > 500) fail('Select between 1 and 500 stock sizes.', 400);
  if (raw.note != null && (typeof raw.note !== 'string' || raw.note.length > 1000)) fail('Notes must be under 1,000 characters.', 400);
  const seen = new Set<string>();
  const lines = raw.lines.map((line: any) => {
    if (!line || typeof line.itemId !== 'string' || !line.itemId || seen.has(line.itemId) ||
      !Number.isSafeInteger(line.quantity) || line.quantity <= 0 || line.quantity > 2147483647) fail('Each size needs a unique item and a positive whole quantity.', 400);
    seen.add(line.itemId);
    return { itemId: line.itemId, quantity: line.quantity };
  }).sort((a: any, b: any) => a.itemId.localeCompare(b.itemId));
  return { sourceCompanyId: raw.sourceCompanyId, destinationCompanyId: raw.destinationCompanyId,
    note: raw.note?.trim() || '', requestKey: raw.requestKey, lines, token: raw.token };
}

/** Authorization uses the actual active head office, never a caller's company header. */
export async function stockTransferCompanies(db: DB, actor: TransferActor, lock = false) {
  const membership = (await db.query(`SELECT c.id FROM companies c JOIN company_users u ON u.company_id=c.id
    WHERE c.id=$1 AND c.status=true AND c.is_head_office=true AND c.parent_company_id IS NULL
    AND u.user_id=$2 AND u.role='admin' AND u.status=true AND u.deleted=false
    ${lock ? 'FOR SHARE OF c,u' : ''}`, [actor.companyId, actor.id])).rows;
  if (!membership.length) fail('Open the head-office admin account to transfer stock.', 403);
  return (await db.query(`SELECT id,name,currency FROM companies WHERE status=true AND (id=$1 OR parent_company_id=$1)
    ORDER BY id ${lock ? 'FOR UPDATE' : ''}`, [actor.companyId])).rows as { id: string; name: string; currency?: string }[];
}

export async function stockTransfersReady(db: DB) {
  const row = (await db.query(`SELECT to_regclass('public.stock_transfers') IS NOT NULL
    AND to_regclass('public.stock_transfer_catalog_links') IS NOT NULL
    AND to_regprocedure('branch_stock_transfer_post(text)') IS NOT NULL
    AND to_regprocedure('branch_stock_transfer_prepare(text,text)') IS NOT NULL
    AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='items' AND column_name='transferred_in_qty')
    AND EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='items' AND column_name='transferred_out_qty') AS ready`)).rows[0];
  return Boolean(row?.ready);
}

function publicItem(row: any) {
  return { id: row.id, productId: row.product.id, productName: row.product.name, variantId: row.variant.id,
    variantName: row.variant.name, size: row.size, sizeLabel: row.variant.size_label || 'Size',
    qty: Number(row.qty || 0), unit: row.variant.unit || 'Nos', barcode: row.barcode, image: row.variant.images?.[0] || null };
}

export async function searchTransferStock(db: DB, companyId: string, query: { q?: string; barcode?: string }) {
  const q = query.q?.trim() || '', barcode = query.barcode?.trim() || '';
  if (q.length > 120 || barcode.length > 120) fail('Search is too long.', 400);
  const rows = (await db.query(`WITH matches AS (
    SELECT DISTINCT p.id,p.created_at FROM products p JOIN variants v ON v.product_id=p.id AND v.company_id=p.company_id
    JOIN items i ON i.variant_id=v.id AND i.company_id=p.company_id
    LEFT JOIN brands b ON b.id=p.brand_id AND b.company_id=p.company_id
    LEFT JOIN categories c ON c.id=p.category_id AND c.company_id=p.company_id
    WHERE p.company_id=$1 AND p.status=true AND v.status=true AND COALESCE(i.qty,0)>0 AND NULLIF(i.barcode,'') IS NOT NULL
    AND (($3<>'' AND i.barcode=$3) OR ($3='' AND ($2='%%' OR p.name ILIKE $2 OR v.name ILIKE $2
      OR v.code ILIKE $2 OR i.barcode ILIKE $2 OR b.name ILIKE $2 OR c.name ILIKE $2
      OR ('PROD-'||p.product_no::text) ILIKE $2 OR ('VAR-'||v.variant_no::text) ILIKE $2)))
    ORDER BY p.created_at DESC,p.id LIMIT 12
  ) SELECT i.*,to_jsonb(p) product,to_jsonb(v) variant FROM matches m
    JOIN products p ON p.id=m.id AND p.company_id=$1
    JOIN variants v ON v.product_id=p.id AND v.company_id=$1 AND v.status=true
    JOIN items i ON i.variant_id=v.id AND i.company_id=$1 AND COALESCE(i.qty,0)>0 AND NULLIF(i.barcode,'') IS NOT NULL
    ORDER BY p.name,p.id,v.name,i.size,i.id`, [companyId, `%${q.replaceAll('\\', '\\\\').replaceAll('%', '\\%').replaceAll('_', '\\_')}%`, barcode])).rows;
  const products = new Map<string, any>();
  for (const row of rows) {
    if (!products.has(row.product.id)) products.set(row.product.id, { id: row.product.id, name: row.product.name, items: [] });
    products.get(row.product.id).items.push(publicItem(row));
  }
  return { products: [...products.values()], exactItemIds: barcode ? rows.filter((r: any) => r.barcode === barcode).map((r: any) => r.id) : [] };
}

async function review(db: DB, actor: TransferActor, input: Input, lock: boolean) {
  const companies = await stockTransferCompanies(db, actor, lock);
  const source = companies.find(c => c.id === input.sourceCompanyId), destination = companies.find(c => c.id === input.destinationCompanyId);
  if (!source || !destination) fail('Both branches must be active and belong to this head office.', 403);
  if ((source.currency || 'INR') !== (destination.currency || 'INR')) fail('Branches must use the same currency for stock transfers.');
  const rows = (await db.query(`SELECT i.*,to_jsonb(p) product,to_jsonb(v) variant FROM items i
    JOIN variants v ON v.id=i.variant_id AND v.company_id=i.company_id
    JOIN products p ON p.id=v.product_id AND p.company_id=i.company_id
    WHERE i.company_id=$1 AND i.id=ANY($2::text[]) ORDER BY i.id ${lock ? 'FOR UPDATE OF i,v,p' : ''}`,
  [source.id, input.lines.map(l => l.itemId)])).rows;
  if (rows.length !== input.lines.length) fail('Some items are missing or belong to another branch. Refresh the selection.');
  const planned: any[] = [];
  for (const row of rows) {
    const quantity = input.lines.find(l => l.itemId === row.id)!.quantity;
    if (!row.barcode || !row.product.status || !row.variant.status) fail('Select active products with a saved barcode.');
    if (Number(row.qty || 0) < quantity) fail(`${row.product.name} · ${row.size || row.variant.name}: only ${row.qty || 0} available. Refresh the selection.`);
    const target = (await db.query(`SELECT i.*,to_jsonb(v) variant,to_jsonb(p) product FROM stock_transfer_catalog_links src
      JOIN stock_transfer_catalog_links dst ON dst.head_office_id=src.head_office_id AND dst.kind=src.kind AND dst.family_id=src.family_id AND dst.company_id=$3
      JOIN items i ON i.id=dst.record_id AND i.company_id=dst.company_id
      JOIN variants v ON v.id=i.variant_id AND v.company_id=i.company_id
      JOIN products p ON p.id=v.product_id AND p.company_id=i.company_id
      WHERE src.head_office_id=$1 AND src.kind='Item' AND src.record_id=$2 AND src.company_id=$4
      ${lock ? 'FOR UPDATE OF i,v,p' : ''}`, [actor.companyId, row.id, destination.id, source.id])).rows[0];
    const collision = (await db.query('SELECT id FROM items WHERE company_id=$1 AND barcode=$2 AND id<>$3 LIMIT 1',
      [destination.id, row.barcode, target?.id || ''])).rows[0];
    if (collision) fail(`Barcode ${row.barcode} already belongs to another stock row in ${destination.name}. Resolve that conflict before transferring.`);
    if (target && (target.barcode !== row.barcode || target.size !== row.size || Number(target.variant.p_price || 0) !== Number(row.variant.p_price || 0))) {
      fail(`${row.product.name}: the destination barcode, size or purchase cost has changed. Align the branch product before transferring.`);
    }
    if (target && (!target.product.status || !target.variant.status)) fail(`${row.product.name} is inactive in the destination. Activate it before transferring.`);
    const destinationQty = Number(target?.qty || 0);
    if (destinationQty + quantity > 2147483647) fail('Destination quantity exceeds the stock limit.');
    planned.push({ row, target, quantity, destinationQty });
  }
  const token = digest({ source: source.id, destination: destination.id, note: input.note,
    rows: planned.map(l => ({ row: l.row, target: l.target || null, quantity: l.quantity })) });
  return { companies, planned, token, sourceName: source.name, destinationName: destination.name,
    units: input.lines.reduce((sum, line) => sum + line.quantity, 0),
    lines: planned.map(({ row, quantity, destinationQty }) => ({ ...publicItem(row), quantity, destinationQty,
      sourceAfter: Number(row.qty) - quantity, destinationAfter: destinationQty + quantity })) };
}

export async function previewStockTransfer(db: DB, actor: TransferActor, raw: any) {
  const { planned, companies, ...result } = await review(db, actor, parseStockTransfer(raw), false);
  return result;
}

const tables = { Product: 'products', Variant: 'variants', Item: 'items', Category: 'categories',
  Subcategory: 'subcategories', Brand: 'brands', Collection: 'collections', ShippingBox: 'shipping_boxes',
  ServiceConfiguration: 'service_configurations' } as const;
type Kind = keyof typeof tables;
// Every tenant-owned catalog FK is rewritten; document/supplier ownership is never copied.
const relations: Partial<Record<Kind, Record<string, Kind>>> = {
  Product: { category_id: 'Category', subcategory_id: 'Subcategory', brand_id: 'Brand', collection_id: 'Collection', dimension_id: 'ShippingBox' },
  Variant: { product_id: 'Product', brand_id: 'Brand' }, Item: { variant_id: 'Variant', dimension_id: 'ShippingBox' },
  Subcategory: { category_id: 'Category' },
};

/** Caller holds company/stock locks. Lineage keeps repeat and reverse movement deterministic. */
async function copyCatalog(db: DB, actor: TransferActor, input: Input) {
  const cache = new Map<string, string>();
  async function insertCopy(table: string, source: any, overrides: any) {
    const target = { ...source, ...overrides };
    const columns = Object.keys(source).map(quote).join(',');
    return (await db.query(`INSERT INTO ${table}(${columns}) SELECT ${columns}
      FROM jsonb_populate_record(NULL::${table},$1::jsonb) RETURNING *`, [JSON.stringify(target)])).rows[0];
  }
  async function customFields(values: any, scope: string) {
    if (!values || typeof values !== 'object' || !Object.keys(values).length) return;
    const definitions = (await db.query(`SELECT * FROM product_custom_fields
      WHERE company_id=$1 AND scope=$2 AND key=ANY($3::text[]) FOR SHARE`, [input.sourceCompanyId, scope, Object.keys(values)])).rows;
    for (const definition of definitions) {
      const existing = (await db.query('SELECT * FROM product_custom_fields WHERE company_id=$1 AND scope=$2 AND key=$3 FOR SHARE',
        [input.destinationCompanyId, scope, definition.key])).rows[0];
      if (existing) {
        if (existing.type !== definition.type || JSON.stringify(existing.options) !== JSON.stringify(definition.options)) {
          fail(`Custom field ${definition.label} has a different definition in the destination branch.`);
        }
      } else await insertCopy('product_custom_fields', definition, { id: randomUUID(), company_id: input.destinationCompanyId,
        created_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    }
  }
  async function copy(kind: Kind, id: string): Promise<string> {
    const key = `${kind}:${id}`;
    if (cache.has(key)) return cache.get(key)!;
    const table = tables[kind];
    const source = (await db.query(`SELECT * FROM ${table} WHERE id=$1 AND company_id=$2 FOR SHARE`, [id, input.sourceCompanyId])).rows[0];
    if (!source) fail(`A linked ${kind.toLowerCase()} is missing or belongs to another company.`);
    let family = (await db.query(`SELECT family_id FROM stock_transfer_catalog_links
      WHERE head_office_id=$1 AND kind=$2 AND record_id=$3 AND company_id=$4`, [actor.companyId, kind, id, input.sourceCompanyId])).rows[0]?.family_id;
    if (!family) {
      family = randomUUID();
      await db.query(`INSERT INTO stock_transfer_catalog_links(id,head_office_id,company_id,kind,family_id,record_id)
        VALUES($1,$2,$3,$4,$5,$6)`, [randomUUID(), actor.companyId, input.sourceCompanyId, kind, family, id]);
    }
    const targetId = (await db.query(`SELECT record_id FROM stock_transfer_catalog_links
      WHERE head_office_id=$1 AND kind=$2 AND family_id=$3 AND company_id=$4`, [actor.companyId, kind, family, input.destinationCompanyId])).rows[0]?.record_id;
    if (targetId) {
      const target = (await db.query(`SELECT * FROM ${table} WHERE id=$1 AND company_id=$2 FOR SHARE`, [targetId, input.destinationCompanyId])).rows[0];
      if (!target) fail(`The destination ${kind.toLowerCase()} was deleted or moved. Restore it before transferring.`);
      if (kind === 'Variant' && Number(target.p_price || 0) !== Number(source.p_price || 0)) fail('Purchase cost differs between branches. Align costs before transferring.');
      if ((kind === 'Product' || kind === 'Variant') && !target.status) fail('The destination product is inactive. Activate it before transferring.');
      cache.set(key, targetId);
      return targetId;
    }
    const target = { ...source, id: randomUUID(), company_id: input.destinationCompanyId,
      created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
    cache.set(key, target.id);
    for (const [field, relatedKind] of Object.entries(relations[kind] || {})) {
      if (source[field]) target[field] = await copy(relatedKind, source[field]);
    }
    if ('write_id' in target) target.write_id = randomUUID();
    if (kind === 'Product') {
      target.purchaseorder_id = null;
      target.product_no = null;
      await customFields(source.custom_fields, 'PRODUCT');
    }
    if (kind === 'Variant') { target.variant_no = null; target.sold = 0; await customFields(source.custom_fields, 'VARIANT'); }
    if (kind === 'Item') {
      target.qty = 0; target.initial_qty = 0; target.sold_qty = 0;
      target.transferred_in_qty = 0; target.transferred_out_qty = 0;
      if ('adjusted_qty' in source) target.adjusted_qty = 0;
    }
    // Source keys are trusted database column names; tables are a fixed allowlist.
    const created = await insertCopy(table, source, target);
    if (kind === 'Item' && created.barcode !== source.barcode) fail('Barcode preservation is not installed. No stock was moved.');
    await db.query(`INSERT INTO stock_transfer_catalog_links(id,head_office_id,company_id,kind,family_id,record_id)
      VALUES($1,$2,$3,$4,$5,$6)`, [randomUUID(), actor.companyId, input.destinationCompanyId, kind, family, target.id]);
    if (kind === 'ServiceConfiguration') {
      await db.query(`INSERT INTO service_configuration_revisions(id,company_id,configuration_id,revision,snapshot,created_by)
        VALUES($1,$2,$3,$4,$5::jsonb,$6)`, [randomUUID(), input.destinationCompanyId, target.id, target.revision,
        JSON.stringify({ name: target.name, kind: target.kind, rules: target.rules }), actor.id]);
    }
    if (kind === 'Product' && (await db.query("SELECT to_regclass('public.product_service_links') IS NOT NULL AS ready")).rows[0]?.ready) {
      const links = (await db.query('SELECT configuration_id FROM product_service_links WHERE product_id=$1 AND company_id=$2', [id, input.sourceCompanyId])).rows;
      for (const link of links) {
        const configurationId = await copy('ServiceConfiguration', link.configuration_id);
        await db.query(`INSERT INTO product_service_links(id,company_id,product_id,configuration_id)
          VALUES($1,$2,$3,$4)`, [randomUUID(), input.destinationCompanyId, target.id, configurationId]);
      }
    }
    return target.id;
  }
  return copy;
}

/** Runs wholly inside the route's SERIALIZABLE transaction. Never commits itself. */
export async function commitStockTransfer(db: DB, actor: TransferActor, raw: any) {
  const input = parseStockTransfer(raw);
  // Organization-wide lock precedes all company locks, including opposing transfers.
  await db.query("SELECT pg_advisory_xact_lock(hashtextextended('stock-transfer:'||$1,0))", [actor.companyId]);
  await stockTransferCompanies(db, actor, true);
  const signature = digest({ ...input, token: undefined });
  const previous = (await db.query('SELECT * FROM stock_transfers WHERE company_id=$1 AND request_key=$2', [actor.companyId, input.requestKey])).rows[0];
  if (previous) {
    if (previous.signature !== signature) fail('This request was already used for a different transfer. Start a new transfer.');
    return { id: previous.id, reference: previous.reference, snapshot: previous.snapshot, replay: true };
  }
  const plan = await review(db, actor, input, true);
  if (!input.token || input.token !== plan.token) fail('Stock or product details changed. Review the transfer again.');
  await db.query("SELECT set_config('app.accountant_user',$1,true)", [actor.id]);
  await db.query('SELECT branch_stock_transfer_prepare($1,$2)', [input.sourceCompanyId, input.destinationCompanyId]);
  await db.query("SELECT set_config('markit.stock_transfer','on',true)");
  const id = randomUUID(), reference = 'ST-' + id.replaceAll('-', '').slice(0, 12).toUpperCase();
  await setStockMovementContext(db, { kind: 'transfer', id, reference, actorId: actor.id, reason: input.note || undefined });
  const copy = await copyCatalog(db, actor, input);
  const lines: any[] = [];
  for (const { row, target, quantity } of plan.planned) {
    const destinationItemId = target?.id || await copy('Item', row.id);
    const removed = await db.query(`UPDATE items SET qty=COALESCE(qty,0)-$3,transferred_out_qty=transferred_out_qty+$3,updated_at=now()
      WHERE id=$1 AND company_id=$2 AND COALESCE(qty,0)>=$3 RETURNING qty`, [row.id, input.sourceCompanyId, quantity]);
    if (!removed.rowCount) fail('Available stock changed. Review the transfer again.');
    const added = await db.query(`UPDATE items SET qty=COALESCE(qty,0)+$3,transferred_in_qty=transferred_in_qty+$3,updated_at=now()
      WHERE id=$1 AND company_id=$2 AND barcode=$4 RETURNING qty`, [destinationItemId, input.destinationCompanyId, quantity, row.barcode]);
    if (!added.rowCount) fail('Destination stock changed. Review the transfer again.');
    lines.push({ ...publicItem(row), quantity, destinationItemId, unitCost: Number(row.variant.p_price || 0),
      sourceAfter: removed.rows[0].qty, destinationAfter: added.rows[0].qty });
  }
  const snapshot = { sourceName: plan.sourceName, destinationName: plan.destinationName,
    sourceCompanyId: input.sourceCompanyId, destinationCompanyId: input.destinationCompanyId, units: plan.units, lines };
  await db.query(`INSERT INTO stock_transfers(id,company_id,source_company_id,destination_company_id,request_key,signature,reference,note,created_by,snapshot)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)`, [id, actor.companyId, input.sourceCompanyId, input.destinationCompanyId,
    input.requestKey, signature, reference, input.note, actor.id, JSON.stringify(snapshot)]);
  await db.query('SELECT branch_stock_transfer_post($1)', [id]);
  return { id, reference, snapshot, replay: false };
}
