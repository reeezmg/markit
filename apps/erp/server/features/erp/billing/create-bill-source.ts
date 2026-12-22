import { companyBillPolicy, requireBillAmounts } from './bill-policy'
import { sourceRequestAuditId } from '../../../../../../server/utils/source-save-request'
import { registerBillServices, returnBillServices } from '../../after-sales/shared/after-sales-lifecycle'
import { randomUUID } from 'node:crypto'
import { serviceToday } from '../../../../features/after-sales/shared/utils/after-sales'
import { createError } from 'h3'
import { applyBillStock } from './bill-stock'
import { generateCouponsForBill } from '../../coupon/shared/generatedCoupons'
import { creditAmountFromBill, upsertUserLedgerEntry } from '../../../../../payroll/server/features/users/shared/user-ledger'
import { validateInvoiceSource, writeInvoiceDetails } from './invoice-flow'
import { documentNotes } from '../../../../features/erp/sales/shared/utils/document-notes'
import { billAdjustmentValue } from '../../../../features/erp/billing/shared/utils/bill-adjustments'
import { setStockMovementContext } from '../../../../../../server/utils/stock-movement-context'

/** Source writes only. Caller owns the transaction, ownership locks and retry receipt.
 * Invoice numbering and native accounting remain owned by the installed triggers.
 */
export async function createBillSource(db: any, body: any, options: { allowZeroTotal?: boolean; hasBillSaveReceipt?: boolean } = {}) {
  const payload = body.payload || {}
  const companyId = body.companyId
  const billId = body.uuid
  try {
    Object.assign(payload, documentNotes(payload))
    payload.adjustment = billAdjustmentValue(payload.adjustment)
  }
  catch (error: any) { throw createError({ statusCode: 400, statusMessage: error.message }) }
  if (payload.billingMode && !['paynow','invoice'].includes(payload.billingMode)) throw createError({statusCode:400,statusMessage:'Select a valid billing mode.'})
  if (!billId || !companyId || (payload.company?.connect?.id && payload.company.connect.id !== companyId))
    throw createError({ statusCode: 400, statusMessage: 'A bill ID and matching company are required' })
  requireBillAmounts(await companyBillPolicy(db, companyId), payload, payload.entries?.create || [])
  const invoice = payload.billingMode === 'invoice' ? await validateInvoiceSource(db, companyId, payload, options) : null
  if (invoice) { payload.type = 'BILL'; payload.paymentStatus = 'PENDING' }

  const requestedClientId = payload.client?.connect?.id || null
  const redeemedPoints = requestedClientId ? Number(payload.redeemedPoints || 0) : 0
  const billPoints = requestedClientId ? Number(body.billPoints || 0) : 0
  const inserted = await db.query(`
    WITH p AS (SELECT $1::jsonb AS data, (SELECT id FROM clients WHERE id=$4) AS client_id)
    INSERT INTO bills (
      id, invoice_number, subtotal, discount, discount_type, grand_total, return_amt,
      payment_method, redeemed_points, bill_points, created_at, payment_status,
      type, split_payments, company_id, account_id, credit_user_id, client_id,
      user_id, updated_at, coupon_value, notes, terms_and_conditions, adjustment
    ) SELECT $2, NULL,
      COALESCE(NULLIF(data->>'subtotal','')::numeric,0),
      COALESCE(NULLIF(data->>'discount','')::numeric,0),
      COALESCE(NULLIF(data->>'discountType',''),'percentage'),
      COALESCE(NULLIF(data->>'grandTotal','')::numeric,0),
      COALESCE(NULLIF(data->>'returnAmt','')::numeric,0),
      COALESCE(NULLIF(data->>'paymentMethod',''),'Cash'),
      CASE WHEN p.client_id IS NULL THEN 0 ELSE $5 END,
      CASE WHEN p.client_id IS NULL THEN 0 ELSE $6 END,
      COALESCE(NULLIF(data->>'createdAt','')::timestamp,now()),
      COALESCE(NULLIF(data->>'paymentStatus',''),'PAID')::"PaymentStatus",
      COALESCE(NULLIF(data->>'type',''),'BILL')::"OrderType",
      CASE WHEN jsonb_typeof(data->'splitPayments')='array' THEN data->'splitPayments' END,
      $3, NULLIF(data #>> '{account,connect,id}',''), NULLIF(data->>'creditUserId',''), p.client_id,
      NULLIF(data #>> '{companyUser,connect,companyId_userId,userId}',''), now(),
      NULLIF(data->>'couponValue','')::integer, data->>'notes', data->>'termsAndConditions',
      COALESCE(NULLIF(data->>'adjustment','')::numeric,0)
    FROM p RETURNING invoice_number, created_at, client_id`,
    [JSON.stringify(payload), billId, companyId, requestedClientId, redeemedPoints, billPoints])
  const bill = inserted.rows[0]
  const clientId = bill.client_id
  const couponId = clientId ? body.couponId || null : null
  if (!options.hasBillSaveReceipt) {
    await db.query(`INSERT INTO accountant_v2_accountant_audit(id,company_id,"userId",action,resource,"resourceId","after",updated_at)
      VALUES($1,$2,$3,'created','bill-issued',$4,'{}'::jsonb,now())`,
      [sourceRequestAuditId(companyId, 'bill-issued', billId), companyId, body.userId || payload.companyUser?.connect?.companyId_userId?.userId || 'sale', billId])
  }
  if (invoice) await writeInvoiceDetails(db, companyId, billId, invoice)

  const sourceEntries=(payload.entries?.create||[]).map((entry:any,index:number)=>({...entry,id:randomUUID(),serviceLineKey:body.items?.[index]?.serviceLineKey}))
  const insertedEntries = await db.query(`INSERT INTO entries (
      id, name, qty, rate, discount, tax, value, size, barcode, return,
      variant_id, item_id, category_id, company_id, user_id, bill_id, user_name
    ) SELECT entry->>'id', COALESCE(entry->>'name',''),
      COALESCE(NULLIF(entry->>'qty','')::numeric,1),
      COALESCE(NULLIF(entry->>'rate','')::numeric,0),
      COALESCE(NULLIF(entry->>'discount','')::numeric,0),
      COALESCE(NULLIF(entry->>'tax','')::numeric,0),
      COALESCE(NULLIF(entry->>'value','')::numeric,0),
      NULLIF(entry->>'size',''), NULLIF(entry->>'barcode',''),
      COALESCE((entry->>'return')::boolean,false),
      NULLIF(entry #>> '{variant,connect,id}',''), NULLIF(entry #>> '{item,connect,id}',''),
      NULLIF(entry #>> '{category,connect,id}',''), $2,
      NULLIF(entry #>> '{companyUser,connect,companyId_userId,userId}',''), $3,
      NULLIF(entry->>'userName','')
    FROM jsonb_array_elements($1::jsonb) AS e(entry)
    RETURNING item_id, qty, return`,
    [JSON.stringify(sourceEntries), companyId, billId])

  if (payload.creditUserId) await upsertUserLedgerEntry(db, {
    companyId, userId: payload.creditUserId, type: 'USER_CREDIT_BILL', direction: 'DEBIT',
    amount: creditAmountFromBill(payload), sourceType: 'BILL', sourceId: billId,
    note: 'Bill credit' + (bill.invoice_number != null ? ` #${bill.invoice_number}` : ''),
    createdAt: bill.created_at,
  })

  if (clientId && (billPoints || redeemedPoints)) {
    const updated = await db.query(`UPDATE company_clients SET points=COALESCE(points,0)+$3-$4
      WHERE company_id=$1 AND client_id=$2 AND COALESCE(points,0)>=$4 RETURNING client_id`,
      [companyId, clientId, billPoints, redeemedPoints])
    if (!updated.rowCount) throw createError({ statusCode: 409, statusMessage: 'Insufficient points or client not found' })
  }

  // Derive physical stock effects from the entries actually saved, as delete/restore do.
  await setStockMovementContext(db, { kind: 'bill', id: billId, actorId: body.userId,
    reference: bill.invoice_number != null ? `Bill ${bill.invoice_number}` : undefined })
  await applyBillStock(db, billId, companyId, true, insertedEntries.rows)

  if (couponId && clientId) {
    const coupon = (await db.query('SELECT audience_type FROM coupons WHERE id=$1 AND company_id=$2 FOR UPDATE',
      [couponId, companyId])).rows[0]
    if (!coupon) throw createError({ statusCode: 409, statusMessage: 'Coupon not found in this company' })
    if (coupon.audience_type === 'GENERATE') {
      const voucher = await db.query(`UPDATE coupon_clients SET usage_limit=COALESCE(usage_limit,0)-1
        WHERE id=(SELECT id FROM coupon_clients WHERE coupon_id=$1 AND client_id=$2
          AND COALESCE(usage_limit,0)>0 ORDER BY "createdAt" ASC LIMIT 1) RETURNING id`, [couponId, clientId])
      if (!voucher.rowCount) throw createError({ statusCode: 409, statusMessage: 'No remaining uses for this generated coupon' })
    }
    await db.query(`WITH used AS (INSERT INTO coupon_usages(id,coupon_id,client_id,bill_id,used_at)
      VALUES(gen_random_uuid()::text,$1,$2,$3,now()))
      UPDATE coupons SET times_used=times_used+1 WHERE id=$1`, [couponId, clientId, billId])
  }

  const generatedCoupons = await generateCouponsForBill(db, {
    companyId, clientId, billId, grandTotal: Number(payload.grandTotal || 0), billDate: bill.created_at,
  })
  const serviceUnits=(body.serviceUnits||[]).map((d:any)=>({...d,...(d.lineKey?{entryId:sourceEntries.find((e:any)=>e.serviceLineKey===d.lineKey)?.id}: {})}))
  await registerBillServices(db, companyId, billId, serviceUnits, body.userId || 'sale', payload.createdAt ? serviceToday(new Date(payload.createdAt)) : serviceToday())
  const returnedUnitIds = body.returnedServiceUnitIds || []
  if (!Array.isArray(returnedUnitIds) || returnedUnitIds.length || insertedEntries.rows.some((entry: { return: boolean }) => entry.return)) {
    await returnBillServices(db, companyId, billId, returnedUnitIds, body.userId || 'sale')
  }
  return { success: true, billId, invoiceNumber: bill.invoice_number, generatedCoupons }
}
