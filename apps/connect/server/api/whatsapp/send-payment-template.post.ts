import { sendWithWhatsAppUsage } from '../../features/connect/whatsapp/whatsapp-usage'
import { defineEventHandler, readBody, createError } from 'h3'
import { getReadCompanyId } from '~/server/utils/organizationReadScope'
import { verifyReceiptShare } from '~/apps/erp/server/features/receipt/shared/receiptShare'
import { pool } from '~/server/db'
import { randomUUID } from 'node:crypto'
import { requireManualWhatsAppOrigin } from '../../features/connect/whatsapp/whatsapp-send-policy'
import { requireSalesBill } from '~/apps/erp/server/features/erp/billing/sales-access'

// ✅ Safe date formatter (DD/MM/YYYY)
const formatDate = (date: string) => {
  if (!date) return ''

  try {
    const [year, month, day] = date.split('T')[0].split('-')
    return `${day}/${month}/${year}`
  } catch {
    return date // fallback if format unexpected
  }
}

export default defineEventHandler(async (event) => {
  requireManualWhatsAppOrigin(event)
  const body = await readBody(event)
  const companyId = await getReadCompanyId(event, body?.companyId)
  // Only send PDF links issued for a bill in the authorized company.
  const receiptPath = typeof body?.receiptId === 'string' ? body.receiptId : ''
  const [billId, query] = receiptPath.split('?')
  const params = new URLSearchParams(query)
  const share = verifyReceiptShare(params.get('share') || '')
  if (share.companyId !== companyId || encodeURIComponent(share.billId) !== billId || !share.documentKey || params.get('pdf') !== '1') {
    throw createError({ statusCode: 400, statusMessage: 'A stored receipt PDF link is required' })
  }
  await requireSalesBill(event, [companyId], share.billId, 'shareSalesReceipts')

  const {
    phone,
    name,
    billName,
    amount,
    paymentDate,
    receiptId
  } = body
  const source = (await pool.query(`SELECT invoice_code FROM bills WHERE id=$1 AND company_id=$2
    AND COALESCE(type::text,'BILL')='BILL' AND is_markit=false AND deleted=false`,[share.billId,companyId])).rows[0]
  let trackingWarning = false
  async function track(status: string, messageId?: string, usageId?: string) {
    if (!source?.invoice_code) return
    try {
      const session = await requireAuthSession(event)
      await pool.query(`INSERT INTO accountant_v2_accountant_audit(id,company_id,"userId",action,resource,"resourceId","after",updated_at)
        VALUES($1,$2,$3,'delivery','invoice-send',$4,$5::jsonb,now())`,
      [randomUUID(),companyId,session.data.id,share.billId,JSON.stringify({status,messageId:messageId||null,usageId:usageId||null})])
    } catch { trackingWarning = true }
  }

  // ❌ Validate phone
  if (!phone) {
    await track('Failed')
    return { success: false, message: 'Phone is required' }
  }

  // ✅ Clean + normalize phone number
  const cleaned = String(phone).replace(/\D/g, '')

  const formattedPhone = cleaned.startsWith('91')
    ? cleaned
    : `91${cleaned.slice(-10)}`

  try {
    const usage = await sendWithWhatsAppUsage({ companyId, actorId: (await requireAuthSession(event)).data.id, source: 'receipt', sourceId: share.billId, recipient: formattedPhone, template: 'invoice_1', senderPhoneId: process.env.WHATSAPP_PHONE_ID || '' }, () => $fetch(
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
            name: 'invoice_1',
            language: { code: 'en_US' },
            components: [
              {
                type: 'body',
                parameters: [
                  { type: 'text', text: String(name || '') },
                  { type: 'text', text: String(billName || '') },
                  { type: 'text', text: String(amount || '') },
                  { type: 'text', text: formatDate(paymentDate) } // ✅ formatted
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

    await track('Sent',res.messages?.[0]?.id,usage.usageId)
    return {
      success: true,
      usageId: usage.usageId,
      trackingWarning: trackingWarning || usage.trackingWarning,
      to: formattedPhone,
      data: res
    }
  } catch (error: any) {
    await track('Failed',undefined,error?.data?.usageId)
    console.error('WhatsApp receipt send failed', { usageId: error?.data?.usageId, status: error?.data?.status })

    return {
      success: false,
      error: error?.data || error.message
    }
  }
})
