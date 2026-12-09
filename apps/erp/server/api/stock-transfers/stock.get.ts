import { createError, defineEventHandler, getQuery } from 'h3';
import { pool } from '~/server/db';
import { searchTransferStock, stockTransferCompanies } from '../../features/products/transfers/stock-transfers';

export default defineEventHandler(async event => {
  const { data } = await requireAuthSession(event);
  const companies = await stockTransferCompanies(pool, data);
  const query = getQuery(event);
  if (typeof query.sourceCompanyId !== 'string' || !companies.some(c => c.id === query.sourceCompanyId)) {
    throw createError({ statusCode: 403, statusMessage: 'Choose an active branch in this organization.' });
  }
  for (const key of ['q', 'barcode']) if (query[key] !== undefined && typeof query[key] !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'Invalid search.' });
  }
  return searchTransferStock(pool, query.sourceCompanyId, { q: query.q as string, barcode: query.barcode as string });
});
