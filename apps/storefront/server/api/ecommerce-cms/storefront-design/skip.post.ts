import { skipDesignProfile } from '~/apps/storefront/server/features/storefront/editor/storefrontDesign'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  await skipDesignProfile(session.data.companyId)
  return { status: 'SKIPPED' as const }
})
