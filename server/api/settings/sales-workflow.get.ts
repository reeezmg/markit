import { readSalesGrants } from '~/apps/erp/server/features/erp/billing/sales-access'
import { defineEventHandler, setHeader } from 'h3';
import { pool } from '../../db';
import { getReadCompanyId } from '../../utils/organizationReadScope';
import { readSalesWorkflow } from '../../utils/sales-workflow';
export default defineEventHandler(async event => {
    const companyId = await getReadCompanyId(event);
    const grant = (await readSalesGrants(event, [companyId])).get(companyId);
    setHeader(event, 'Cache-Control', 'no-store');
    return { preferences: await readSalesWorkflow(pool, companyId), canManage: grant?.actions.includes('manageErpWorkflows') === true };
});
