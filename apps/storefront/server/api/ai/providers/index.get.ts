import { listAiProviders } from '~/apps/storefront/server/features/ai/shared/aiProviders'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  return { providers: await listAiProviders(session.data.companyId) }
})
