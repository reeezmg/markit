import { filterErpCompanies } from '../../features/erp/billing/sales-access';
import { prisma } from '~/server/prisma';
import { getReadCompanyIds } from '~/server/utils/organizationReadScope';

export default defineEventHandler(async (event) => {
  const companyIds = await filterErpCompanies(event, await getReadCompanyIds(event), 'viewStock');
  const categories = await prisma.category.findMany({
    where: { 
      status: true,
      companyId: { in: companyIds },
    },
    select: { id: true, name: true },
    orderBy: { name: 'asc' }
  })
  return categories
})
