import { listStorefrontAgentSessions } from '~/apps/storefront/server/features/storefront/editor/storefrontAgent'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  return listStorefrontAgentSessions(session.data.companyId)
})
