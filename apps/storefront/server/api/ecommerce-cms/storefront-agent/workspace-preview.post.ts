import { storefrontTransport, storefrontUsesAws } from '~/apps/storefront/server/features/storefront/editor/storefrontTransport'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const { conversationId } = await readBody<{ conversationId?: string }>(event) || {}
  if (typeof conversationId !== 'string' || !/^[A-Za-z0-9_-]{8,100}$/.test(conversationId)) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid conversation' })
  }
  const companyId = session.data.companyId
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  if (!await storefrontUsesAws(companyId)) return { url: null, supported: false }

  return storefrontTransport<{ url: string | null }>('/agent/workspace-preview', {
    method: 'POST',
    body: JSON.stringify({ companyId, userId: session.data.id, conversationId }),
    signal: AbortSignal.timeout(6500),
  }, companyId, true)
})
