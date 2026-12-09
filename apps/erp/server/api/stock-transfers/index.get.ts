import { defineEventHandler } from 'h3';
import { pool } from '~/server/db';
import { stockTransferCompanies, stockTransfersReady } from '../../features/products/transfers/stock-transfers';

export default defineEventHandler(async event => {
  const { data } = await requireAuthSession(event);
  const companies = await stockTransferCompanies(pool, data);
  const ready = await stockTransfersReady(pool);
  const history = ready ? (await pool.query(`SELECT id,reference,note,created_at AS "createdAt",snapshot
    FROM stock_transfers WHERE company_id=$1 ORDER BY created_at DESC,id DESC LIMIT 50`, [data.companyId])).rows : [];
  return { companies, ready, history, headOfficeId: data.companyId, draftKey: `${data.companyId}:${data.id}` };
});
