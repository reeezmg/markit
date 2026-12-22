import { defineEventHandler } from 'h3';
import { pool } from '~/server/db';
import { stockTransferCompanies, stockTransfersReady } from '../../features/products/transfers/stock-transfers';
import { requireSalesAction, readSalesGrants } from '../../features/erp/billing/sales-access';

export default defineEventHandler(async event => {
  const { data } = await requireAuthSession(event);
  const grant = await requireSalesAction(event, data.companyId, 'viewStockTransfers');
  const branches = await stockTransferCompanies(pool, data);
  const branchGrants = await readSalesGrants(event, branches.map(branch => branch.id));
  const companies = branches.filter(branch => branchGrants.get(branch.id)?.actions.includes('viewStockTransfers'));
  const transferCompanyIds = grant.actions.includes('transferStock')
    ? companies.filter(branch => branchGrants.get(branch.id)?.actions.includes('transferStock')).map(branch => branch.id) : [];
  const ready = await stockTransfersReady(pool);
  const history = ready ? (await pool.query(`SELECT id,reference,note,created_at AS "createdAt",snapshot
    FROM stock_transfers WHERE company_id=$1 ORDER BY created_at DESC,id DESC LIMIT 50`, [data.companyId])).rows : [];
  return { companies, ready, history, transferCompanyIds,
    headOfficeId: data.companyId, draftKey: `${data.companyId}:${data.id}` };
});
