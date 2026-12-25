import { storefrontTransport } from '../../features/storefront/editor/storefrontTransport'
import { hasStorefrontMcpAccess } from '../../features/storefront/editor/mcpAccess'

const consentPath = '/api/storefront-mcp/consent'
const signedPath = '/agent/storefront-mcp/consent'
type Approval = { ready?: boolean; revoked?: boolean; redirect?: string }

function html(title: string, body: string) {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title}</title><main><h1>${title}</h1>${body}</main></html>`
}

export default defineEventHandler(async event => {
  setHeader(event, 'Cache-Control', 'no-store')
  setHeader(event, 'Content-Type', 'text/html; charset=utf-8')
  setHeader(event, 'Content-Security-Policy', "default-src 'none'; form-action 'self' http://127.0.0.1:9898; frame-ancestors 'none'; base-uri 'none'")
  setHeader(event, 'Referrer-Policy', 'no-referrer')
  const isPost = event.method === 'POST'
  if (!isPost && event.method !== 'GET') throw createError({ statusCode: 405 })
  if (isPost && (!process.env.STOREFRONT_MCP_STORETOOLS_ORIGIN
    || getHeader(event, 'origin') !== process.env.STOREFRONT_MCP_STORETOOLS_ORIGIN)) {
    throw createError({ statusCode: 403, statusMessage: 'Open the approval form on Storetools' })
  }
  const session = await requireAuthSession(event).catch((error) => {
    if (!isPost && [401, 403].includes(error?.statusCode)) return null
    throw error
  })
  if (!session) return html('Sign in to Storetools', '<p><a href="/login" target="_blank" rel="noopener">Sign in</a> in a new tab, then reload this page.</p>')
  const actor = { userId: session.data.id, companyId: session.data.companyId }
  const input = isPost ? await readBody<{ request?: unknown; action?: unknown }>(event) : getQuery(event)
  if (!input) throw createError({ statusCode: 400 })
  const request = input.request
  const action = isPost ? input.action : 'view'
  const revoke = action === 'revoke'
  if ((!isPost || !revoke) && request !== undefined && (typeof request !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(request))) {
    throw createError({ statusCode: 400, statusMessage: 'Invalid storefront approval request' })
  }
  if (!revoke && request !== undefined && !await hasStorefrontMcpAccess(actor, true)) {
    throw createError({ statusCode: 403, statusMessage: 'Storefront edit access on the active AWS store is required' })
  }
  async function controller() {
    return storefrontTransport<Approval>(signedPath, { method: 'POST', body: JSON.stringify({ request, action, actor }) }, actor.companyId, true)
  }
  if (isPost) {
    if (!revoke && (!request || (action !== 'approve' && action !== 'deny'))) throw createError({ statusCode: 400 })
    const result = await controller()
    if (result.redirect) return sendRedirect(event, result.redirect, 303)
    return html('Storefront connection revoked', '<p>Sign in again from Codex to reconnect.</p>')
  }
  if (!request) return html('Storefront MCP connection', `<form action="${consentPath}" method="post">
<button name="action" value="revoke">Revoke Codex access to the active storefront</button></form>`)
  await controller()
  return html('Connect Codex to Storefront', `<p>Allow Codex to read and edit the active storefront’s code and save changes to its AWS preview.</p>
<form action="${consentPath}" method="post"><input type="hidden" name="request" value="${request}">
<button name="action" value="approve">Allow preview editing</button>
<button name="action" value="deny">Deny</button></form>`)
})
