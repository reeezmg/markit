import { createError, defineEventHandler, readBody } from 'h3';
import { pool } from '~/server/db';
import { commitStockTransfer, previewStockTransfer, stockTransferCompanies, stockTransfersReady } from '../../features/products/transfers/stock-transfers';
import { assertSalesActions, readSalesGrants } from '../../features/erp/billing/sales-access';

export default defineEventHandler(async event => {
  const { data } = await requireAuthSession(event);
  const companies = await stockTransferCompanies(pool, data);
  const body = await readBody(event);
  const ids = [body?.sourceCompanyId, body?.destinationCompanyId];
  if (ids.some(id => typeof id !== 'string' || !companies.some(branch => branch.id === id))) {
    throw createError({ statusCode: 403, statusMessage: 'Choose two accessible branches in this organization.' });
  }
  const preview = body.preview === true;
  const scoped = [...new Set([data.companyId, ...ids])];
  const grants = await readSalesGrants(event, scoped);
  for (const id of scoped) {
    const grant = grants.get(id);
    assertSalesActions(grant, 'viewStockTransfers');
    if (!preview) assertSalesActions(grant, 'transferStock');
  }
  if (!await stockTransfersReady(pool)) throw createError({ statusCode: 503, statusMessage: 'Stock transfers are awaiting database setup.' });
  const db = await pool.connect();
  try {
    await db.query(preview ? 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY' : 'BEGIN ISOLATION LEVEL SERIALIZABLE');
    const result = preview ? await previewStockTransfer(db, data, body) : await commitStockTransfer(db, data, body);
    await db.query('COMMIT');
    return result;
  } catch (error: any) {
    await db.query('ROLLBACK');
    if (['40001', '40P01'].includes(error.code)) throw createError({ statusCode: 409, statusMessage: 'Stock changed during transfer. Review and try again.' });
    if (['23505', '23514', '22003'].includes(error.code)) throw createError({ statusCode: 409, statusMessage: 'Stock or barcode conflict. Refresh and review the transfer.' });
    if (error.code === 'P0001') throw createError({ statusCode: 409, statusMessage: error.message });
    throw error;
  } finally { db.release(); }
});
