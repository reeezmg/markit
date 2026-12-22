import { prisma } from '~/server/prisma';
import { getReadCompanyId } from '~/server/utils/organizationReadScope';
import { requireSalesAction } from '../../features/erp/billing/sales-access';

export default defineEventHandler(async (event) => {
  const companyId = await getReadCompanyId(event);
  await requireSalesAction(event, companyId, 'viewExpenses');

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: { expenseCounter: true, expensePrefix: true },
  });

  if (!company) {
    throw createError({ statusCode: 404, statusMessage: 'Company not found' });
  }

  const prefix = company.expensePrefix || 'EXP';
  return { expenseNumber: prefix ? `${prefix}-${company.expenseCounter}` : company.expenseCounter };
});
