import { applyBillDeletionCleanup } from '~/apps/storefront/server/features/cleanup/shared/cleanUpDel'
import { applyBillReductionCleanup } from '~/apps/storefront/server/features/cleanup/shared/cleanUpReduce'
import { applySoftBillDeletionCleanup } from '~/apps/storefront/server/features/cleanup/shared/cleanUpSoftDel'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  if (body.deleteType === 'reduce') {
    return await applyBillReductionCleanup({
      companyId: body.companyId,
      reductions: body.reductionPlan || [],
    })
  }
  if (body.deleteType === 'soft') {
    return await applySoftBillDeletionCleanup(body)
  }
  return await applyBillDeletionCleanup(body)
})
