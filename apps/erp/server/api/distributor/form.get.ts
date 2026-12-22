import { requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'
import { defineEventHandler, getQuery, createError } from 'h3';
import { useCompanyRequestSession } from '../../../../../server/utils/companyRequestScope';
import { runAccountant } from '../../../../finance/server/features/accountant/shared/context';
import { loadDistributorForm } from '../../features/distributor/shared/distributor-form';

export default defineEventHandler(async event => {
  const { data } = await useCompanyRequestSession(event);
  await requireSalesAction(event, data.companyId, 'viewDistributors');
  const id = getQuery(event).id;
  if (id !== undefined && typeof id !== 'string') throw createError({ statusCode: 400, statusMessage: 'Invalid distributor' });
  return runAccountant({ companyId: data.companyId, userId: data.id, role: data.role },
    () => loadDistributorForm(id as string | undefined), { readOnly: true });
});
