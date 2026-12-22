import { createError, defineEventHandler, getRouterParam, setHeader } from 'h3'
import { pool } from '~/server/db'

const preferences = {
  payment: ['ecomm_payment', 'gateway_config'],
  shipping: ['ecomm_shipping', 'provider_config'],
} as const

export default defineEventHandler(async event => {
  const section = getRouterParam(event, 'section')
  if (section !== 'payment' && section !== 'shipping') throw createError({ statusCode: 404 })
  const session = await requireAuthSession(event)
  setHeader(event, 'Cache-Control', 'private, no-store')
  const [page, key] = preferences[section]
  const { rows } = await pool.query(
    'SELECT preference_value AS value FROM general_preferences WHERE company_id=$1 AND page_name=$2 AND preference_key=$3 AND active',
    [session.data.companyId, page, key],
  )
  const config = rows[0]?.value
  if (!config || typeof config !== 'object') return null
  if (section === 'payment') {
    const gateway = ['razorpay', 'cashfree', 'phonepe'].includes(config.gateway) ? config.gateway : null
    return { value: { enabled: config.enabled === true, gateway } }
  }
  const providers = Object.fromEntries(Object.entries(config.providers ?? {}).map(([id, value]) =>
    [id, { enabled: (value as { enabled?: boolean } | null)?.enabled === true }]))
  const ids = Object.keys(providers)
  return { value: {
    providers,
    priority: Array.isArray(config.priority) ? config.priority.filter((value: unknown) => ids.includes(String(value))) : [],
    primary: ids.includes(config.primary) ? config.primary : null,
  } }
})

