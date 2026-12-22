import { requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'
import { defineEventHandler, readBody, createError } from 'h3';
import { ZodError } from 'zod';
import { useCompanyRequestSession } from '../../../../../server/utils/companyRequestScope';
import { runAccountant } from '../../../../finance/server/features/accountant/shared/context';
import { saveDistributorForm } from '../../features/distributor/shared/distributor-form';

export default defineEventHandler(async event => {
  const { data } = await useCompanyRequestSession(event);
  await requireSalesAction(event, data.companyId, 'viewDistributors', 'editDistributors');
  const body = await readBody(event);
  try {
    return await runAccountant({ companyId: data.companyId, userId: data.id, role: data.role },
      () => saveDistributorForm(body), { lockCompany: true, transactionTimeoutMs: 120000 });
  } catch (error: any) {
    if (error instanceof ZodError) throw createError({ statusCode: 400, statusMessage: error.issues.map(issue => issue.message).join('; ') });
    throw error;
  }
});
