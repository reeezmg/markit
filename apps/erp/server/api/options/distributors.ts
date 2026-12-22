import { filterErpCompanies } from '../../features/erp/billing/sales-access';
import { prisma } from '~/server/prisma';
import { getReadCompanyIds } from '~/server/utils/organizationReadScope';

export default defineEventHandler(async (event) => {
  const companyIds = await filterErpCompanies(event, await getReadCompanyIds(event), 'viewStock');
  const distributors = await prisma.distributor.findMany({
    where: { 
      status: true,
      companies:{
        some:{companyId: { in: companyIds }}
      }
      
    },
    select: { id: true, name: true },
    orderBy: { name: 'asc' }
  })

  return distributors
})
