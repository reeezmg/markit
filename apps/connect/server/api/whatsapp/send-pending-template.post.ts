import { sendWithWhatsAppUsage } from '../../features/connect/whatsapp/whatsapp-usage'
import { defineEventHandler, readBody, createError } from 'h3'
import { getReadCompanyId } from '../../../../../server/utils/organizationReadScope'
import { pool } from '../../../../../server/db'
import { requireManualWhatsAppOrigin } from '../../features/connect/whatsapp/whatsapp-send-policy'
import { requireSalesAction } from '~/apps/erp/server/features/erp/billing/sales-access'

const formatDate = (date: string) => {
  if (!date) return ''
  try {
    const [year, month, day] = date.split('T')[0].split('-')
    return `${day}/${month}/${year}`
  } catch {
    return date
  }
}

export default defineEventHandler(async (event) => {
  requireManualWhatsAppOrigin(event)
  const body = await readBody(event)
  const companyId = await getReadCompanyId(event, body?.companyId)
  const grant = await requireSalesAction(event, companyId, 'viewCredit', 'remindCredit')
  if (typeof body?.receiptId !== 'string' || !body.receiptId) throw createError({ statusCode: 400, statusMessage: 'A bill is required' })
  const source = (await pool.query('SELECT id FROM bills WHERE id=$1 AND company_id=$2 AND NOT deleted', [body.receiptId, companyId])).rows[0]
  if (!source) throw createError({ statusCode: 404, statusMessage: 'Bill not found' })
  const {
    phone,
    name,
    billName,
    amount,
    receiptId,
    } = body || {}

  if (!phone) {
    return { success: false, message: 'Phone is required' }
  }

  const cleaned = String(phone).replace(/\D/g, '')
  const formattedPhone = cleaned.startsWith('91')
    ? cleaned
    : `91${cleaned.slice(-10)}`

  try {
    const usage = await sendWithWhatsAppUsage({ companyId, actorId: grant.userId, source: 'payment-reminder', sourceId: body.receiptId, recipient: formattedPhone, template: 'pending_invoice_1', senderPhoneId: process.env.WHATSAPP_PHONE_ID || '' }, () => $fetch(
      `https://graph.facebook.com/v25.0/${process.env.WHATSAPP_PHONE_ID}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`,
          'Content-Type': 'application/json'
        },
        body: {
          messaging_product: 'whatsapp',
          to: formattedPhone,
          type: 'template',
          template: {
            name: 'pending_invoice_1',
            language: { code: 'en' },
            components: [
              {
                type: 'body',
                parameters: [
                  { type: 'text', text: String(name || '') },
                  { type: 'text', text: String(billName || '') },
                  { type: 'text', text: String(amount || '') },
                ]
              },
              {
                type: 'button',
                sub_type: 'url',
                index: '0',
                parameters: [
                  {
                    type: 'text',
                    text: String(receiptId || '')
                  }
                ]
              }
              ]
          }
        }
      }
    ))
    const res = usage.response

    return { success: true, to: formattedPhone, data: res, usageId: usage.usageId, trackingWarning: usage.trackingWarning }
  } catch (error: any) {
    console.error('WhatsApp payment reminder failed', { usageId: error?.data?.usageId, status: error?.data?.status })
    return { success: false, error: error?.data || error.message }
  }
})

