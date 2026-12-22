import { prisma } from '~/server/prisma';
import { getReadCompanyId } from '~/server/utils/organizationReadScope';
import { filterErpCompanies } from '../../features/erp/billing/sales-access';

export default defineEventHandler(async (event) => {
  const companyId = await getReadCompanyId(event);
  await filterErpCompanies(event, [companyId], 'viewDistributors', 'viewDistributorPayments', 'viewPurchaseOrders');

  const company = await prisma.company.findUnique({
    where: { id: companyId },
    select: {
      distributorCounter: true, distributorPrefix: true,
      distributorPaymentCounter: true, distributorPaymentPrefix: true,
      distributorCreditCounter: true, distributorCreditPrefix: true,
    },
  });

  if (!company) {
    throw createError({ statusCode: 404, statusMessage: 'Company not found' });
  }

  const distPrefix = company.distributorPrefix || 'DIST';
  const dpPrefix = company.distributorPaymentPrefix || 'DP';
  const dcPrefix = company.distributorCreditPrefix || 'DC';

  return {
    distributorNumber: distPrefix ? `${distPrefix}-${company.distributorCounter}` : company.distributorCounter,
    distributorPaymentNumber: dpPrefix ? `${dpPrefix}-${company.distributorPaymentCounter}` : company.distributorPaymentCounter,
    distributorCreditNumber: dcPrefix ? `${dcPrefix}-${company.distributorCreditCounter}` : company.distributorCreditCounter,
  };
});
