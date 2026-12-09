import { previewBillsForReduction } from '~/apps/storefront/server/features/cleanup/shared/cleanUpGet'

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  return await previewBillsForReduction(body)
})
