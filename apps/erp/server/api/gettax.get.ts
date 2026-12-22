import { prisma } from '~/server/prisma';
import { defineEventHandler } from 'h3';
import { requireRequestCompanyId } from '~/server/utils/companyRequestScope';
import { filterErpCompanies } from '../features/erp/billing/sales-access';

export default defineEventHandler(async (event) => {
  const companyId = await requireRequestCompanyId(event);
  await filterErpCompanies(event, [companyId], 'viewCategories', 'viewProducts', 'payNow', 'issueInvoice', 'editBill', 'viewOfflineSales');

  const category = await prisma.category.findMany({
    where: {
      companyId,
    },
    select: {
      id: true,
      shortCut: true,
      fixedTax: true,
      taxBelowThreshold: true,
      taxAboveThreshold: true,
      thresholdAmount: true,
      taxType: true,
      subcategories: {
        select: {
          id: true,
          shortCut: true,
          name: true,
          hsn: true,
          taxType: true,
          fixedTax: true,
          thresholdAmount: true,
          taxBelowThreshold: true,
          taxAboveThreshold: true,
          margin: true,
        },
      },
    },
  });

  if (!category) {
    throw createError({
      statusCode: 404,
      statusMessage: 'Category not found',
    });
  }

  return category;
});
