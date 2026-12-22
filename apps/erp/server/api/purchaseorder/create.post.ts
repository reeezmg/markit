import { requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'
import { useCompanyRequestSession } from '~/server/utils/companyRequestScope';
import { prisma } from '~/server/prisma';

export default eventHandler(async (event) => {
    const session = await useCompanyRequestSession(event);
  await requireSalesAction(event, session.data.companyId, 'viewPurchaseOrders', 'editPurchaseOrders');

      const res = await prisma.purchaseOrder.create({        
       data:{
            company: {
            connect: { id: session.data.companyId },
                    },
                },
                select: { id: true }
            })


        console.log('res', res);

 

   return res;
});
