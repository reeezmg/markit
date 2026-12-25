import { getStorefrontDesignProfile } from '~/apps/storefront/server/features/storefront/editor/storefrontDesign'
import { getStorefrontInteraction } from '~/apps/storefront/server/features/storefront/editor/storefrontAgent'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  let profile = await getStorefrontDesignProfile(session.data.companyId)
  if (profile.status === 'GENERATING' && 'conversationId' in profile && profile.conversationId) {
    const interaction = await getStorefrontInteraction({
      runtime: useRuntimeConfig(event), companyId: session.data.companyId, conversationId: profile.conversationId,
    }).catch(() => null)
    profile = await getStorefrontDesignProfile(session.data.companyId)
    return { ...profile, statusDelayed: !interaction || interaction.stage === 'waiting_for_agent_status' }
  }
  return profile
})
