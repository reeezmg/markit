import { createHmac, timingSafeEqual } from 'node:crypto'
import { hasStorefrontMcpAccess } from '../../features/storefront/editor/mcpAccess'

export default defineEventHandler(async event => {
  const secret = process.env.AWS_ORCHESTRATOR_SHARED_SECRET
  const timestamp = getHeader(event, 'x-markit-timestamp') || ''
  const signature = getHeader(event, 'x-markit-signature') || ''
  if (!secret || !/^\d{13}$/.test(timestamp) || Math.abs(Date.now() - Number(timestamp)) > 60_000
    || !/^[a-f0-9]{64}$/.test(signature)) {
    throw createError({ statusCode: 401, statusMessage: 'Invalid AWS controller signature' })
  }
  const body = await readRawBody(event) || ''
  const expected = createHmac('sha256', secret).update(`${timestamp}\n/api/storefront-mcp/access\n${body}`).digest()
  if (!timingSafeEqual(Buffer.from(signature, 'hex'), expected)) {
    throw createError({ statusCode: 401, statusMessage: 'Invalid AWS controller signature' })
  }
  const actor = JSON.parse(body)
  if (!actor || typeof actor.userId !== 'string' || !actor.userId || typeof actor.companyId !== 'string'
    || !actor.companyId || typeof actor.write !== 'boolean') {
    throw createError({ statusCode: 400, statusMessage: 'Invalid storefront identity' })
  }
  return { allowed: await hasStorefrontMcpAccess(actor, actor.write) }
})
