import { requireSalesBill } from '../../features/erp/billing/sales-access'
import { getReadCompanyId } from '~/server/utils/organizationReadScope'
import { requireBillEdit } from '../../features/erp/billing/bill-policy'
import { defineEventHandler, readBody, createError } from 'h3'
import { lockCompanyRequest } from '~/server/utils/lockCompanyRequest'
import { pool } from '~/server/db'
import { useCompanyRequestSession } from '~/server/utils/companyRequestScope'
import { assertNoBillReceipts } from '~/apps/erp/server/features/erp/billing/bill-receipts'
import { billCreditCents } from '~/apps/erp/features/erp/billing/shared/utils/bill-credit'

export default defineEventHandler(async (event) => {
  const { billId, companyId, paymentMethod, splitPayments } = await readBody(event)
  const session = await useCompanyRequestSession(event)
  if (companyId !== session.data.companyId) throw createError({statusCode:403,statusMessage:'Company access denied'})

  if (!billId || !companyId || !paymentMethod) {
    throw createError({
      statusCode: 400,
      statusMessage: 'billId, companyId and paymentMethod are required',
    })
  }

  const owner = await getReadCompanyId(event, companyId)
  const { grant } = await requireSalesBill(event, [owner], billId, 'correctPayment')
  const client = await pool.connect()

  try {
    await client.query('BEGIN')
    await lockCompanyRequest(event, client)
    if (!grant.actions.includes('sellOnCredit') && (paymentMethod === 'Credit' ||
      (Array.isArray(splitPayments) && splitPayments.some(part => part?.method === 'Credit')))) {
      throw createError({ statusCode: 403, statusMessage: 'Your Sales access does not allow selling on credit.' })
    }
    const old = (await client.query('SELECT * FROM bills WHERE id=$1 AND company_id=$2 AND deleted=false FOR UPDATE', [billId,companyId])).rows[0]
    if (!old) throw createError({statusCode:404,statusMessage:'Bill not found'})
    if (!old.is_markit) await requireBillEdit(client, companyId, grant.role, billId)
    // Fully reversed collections remain in history and no longer block correction.
    await assertNoBillReceipts(client,companyId,billId)
    if (old.credit_user_id) throw createError({statusCode:409,statusMessage:'Edit staff credit through the bill editor or settle it through Staff Accounting'})
    if (billCreditCents(old) > 0 && !['PAID','PENDING'].includes(old.payment_status)) throw createError({statusCode:409,statusMessage:'Only active paid or pending credit bills support payment-method corrections'})
    if (!['Cash','UPI','Card','Bank','Cheque','Credit','Split'].includes(paymentMethod)) throw createError({statusCode:400,statusMessage:'Invalid payment method'})
    const credit = billCreditCents({grandTotal:old.grand_total,paymentMethod,splitPayments})
    if ((credit > 0) !== (billCreditCents(old) > 0)) {
      throw createError({statusCode:409,statusMessage:'Use the payment actions to collect or remove a payment.'})
    }
    const res = await client.query(
      `
      UPDATE bills
      SET
        payment_method = $3,
        split_payments = $4::jsonb,
        updated_at = now()
      WHERE id = $1
        AND company_id = $2
        AND deleted = false
      RETURNING invoice_number, payment_method
      `,
      [
        billId,
        companyId,
        paymentMethod,
        paymentMethod === 'Split' ? JSON.stringify(splitPayments || []) : null,
      ]
    )

    if (!res.rowCount) {
      throw createError({
        statusCode: 404,
        statusMessage: 'Bill not found or deleted',
      })
    }

    await client.query('COMMIT')
    return {
      success: true,
      invoiceNumber: res.rows[0].invoice_number,
      paymentMethod: res.rows[0].payment_method,
    }
  } catch (err) {
    await client.query('ROLLBACK')
    throw err
  } finally {
    client.release()
  }
})
