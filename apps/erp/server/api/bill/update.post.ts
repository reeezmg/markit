import { assertSalesActions, requireSalesBill } from '../../features/erp/billing/sales-access'
import { requireBillAmounts, requireBillEdit } from '../../features/erp/billing/bill-policy'
import { reconcileBillServices, returnBillServices, afterSalesAvailable } from '../../features/after-sales/shared/after-sales-lifecycle'
import { lockCompanyRequest } from '~/server/utils/lockCompanyRequest';
import { setDocumentStatusContext } from '~/server/utils/document-status-context'
import { setStockMovementContext } from '~/server/utils/stock-movement-context'
import { useCompanyRequestSession } from '~/server/utils/companyRequestScope';
import crypto from 'crypto'
import { createError, defineEventHandler, readBody } from 'h3'
import { pool } from '~/server/db'
import { billAdjustmentValue } from '../../../features/erp/billing/shared/utils/bill-adjustments'
import { billCreditCents, preserveCreditTender } from '~/apps/erp/features/erp/billing/shared/utils/bill-credit'
import { assertNoBillReceipts } from '~/apps/erp/server/features/erp/billing/bill-receipts'
import { generateCouponsForBill } from '~/apps/erp/server/features/coupon/shared/generatedCoupons'
import { creditAmountFromBill, deleteUserLedgerEntryForSource, upsertUserLedgerEntry } from '~/apps/payroll/server/features/users/shared/user-ledger'
import { validateInvoiceSource, writeInvoiceDetails } from '~/apps/erp/server/features/erp/billing/invoice-flow'
import { documentNotes } from '~/apps/erp/features/erp/sales/shared/utils/document-notes'



function toNumber(value: unknown) {
  const numeric = Number(value ?? 0)
  return Number.isFinite(numeric) ? numeric : 0
}

function toJson(value: unknown) {
  return value == null ? null : JSON.stringify(value)
}

function splitAllocation(parts: unknown) {
  if (!Array.isArray(parts)) return ''
  return parts.map(part => `${String(part?.method ?? '')}:${Math.round(toNumber(part?.amount) * 100)}`).sort().join(',')
}

async function applyPointsDelta(
  client: any,
  companyId: string,
  clientId: string,
  delta: number,
) {
  const amount = toNumber(delta)
  if (!clientId || amount === 0) return

  if (amount > 0) {
    const res = await client.query(
      `
      UPDATE company_clients
      SET points = COALESCE(points, 0) + $3
      WHERE company_id = $1
        AND client_id = $2
      RETURNING points
      `,
      [companyId, clientId, amount],
    )

    if (!res.rowCount) {
      throw new Error('Client not found while adding points')
    }
    return
  }

  const deduction = Math.abs(amount)
  const res = await client.query(
    `
    UPDATE company_clients
    SET points = COALESCE(points, 0) - $3
    WHERE company_id = $1
      AND client_id = $2
      AND points >= $3
    RETURNING points
    `,
    [companyId, clientId, deduction],
  )

  if (!res.rowCount) {
    throw new Error('Insufficient points or client not found')
  }
}

export default defineEventHandler(async (event) => {
  const body = await readBody(event)
  const requestSession = await useCompanyRequestSession(event)

  const {
    items = [],
    entriesToDelete = [],
    billPoints = 0,
    billData,
  } = body || {}

  if (typeof billData?.id !== 'string') throw createError({ statusCode: 400, statusMessage: 'Select a bill to edit.' })
  const { grant } = await requireSalesBill(event, [requestSession.data.companyId], billData.id, 'editBill')
  const client = await pool.connect()

  try {
    await client.query('BEGIN')
    await setDocumentStatusContext(event, client, 'bill.update')
      await lockCompanyRequest(event, client);

    const billResult = await client.query(
      `
      SELECT b.*, (SELECT id FROM clients WHERE id = $3) AS requested_client_id
      FROM bills b
      WHERE b.id = $1 AND b.company_id = $2
      FOR UPDATE OF b
      `,
      [billData.id, requestSession.data.companyId, billData.clientId || null],
    )

    if (!billResult.rowCount) {
      throw new Error('Bill not found')
    }

    const existingBill = billResult.rows[0]
    if (Number(billData.couponValue ?? 0) !== Number(existingBill.coupon_value ?? 0)) assertSalesActions(grant, 'applyCoupons')
    const policy = await requireBillEdit(client, existingBill.company_id, grant.role, existingBill.id)
    requireBillAmounts(policy, { ...billData, adjustment: billData.adjustment ?? existingBill.adjustment }, items)
    let savedNotes
    let savedAdjustment: number | null = null
    try {
      savedAdjustment = Object.prototype.hasOwnProperty.call(billData, 'adjustment') ? billAdjustmentValue(billData.adjustment) : null
      savedNotes = documentNotes({
        notes: billData.notes === undefined ? existingBill.notes : billData.notes,
        termsAndConditions: billData.termsAndConditions === undefined ? existingBill.terms_and_conditions : billData.termsAndConditions,
      })
    } catch (error: any) { throw createError({ statusCode: 400, statusMessage: error.message }) }
    const zeroServiceInvoice = Number(billData.grandTotal) === 0 && await afterSalesAvailable(client) &&
      (await client.query('SELECT id FROM service_jobs WHERE bill_id=$1 AND company_id=$2', [existingBill.id,existingBill.company_id])).rows.length > 0
    const invoice = existingBill.invoice_code && (!existingBill.type || existingBill.type==='BILL') && !existingBill.is_markit
      ? await validateInvoiceSource(client,existingBill.company_id,{...billData,
        dueDate:billData.dueDate ?? (existingBill.due_date ? new Date(existingBill.due_date).toISOString().slice(0,10) : ''),
        invoicePaymentTerms:billData.invoicePaymentTerms ?? existingBill.invoice_payment_terms,
        subject:billData.subject ?? existingBill.subject}, {allowZeroTotal:zeroServiceInvoice}) : null
    try { preserveCreditTender(existingBill,billData) }
    catch(e:any) { throw createError({statusCode:409,statusMessage:e.message}) }
    const nextCredit = billCreditCents(billData)
    if (billCreditCents(existingBill) > 0 && nextCredit <= 0) throw createError({statusCode:409,statusMessage:'Use a dated receipt to settle credit instead of changing the original payment method'})
    if (nextCredit > 0 && billCreditCents(existingBill) === 0 && !grant.actions.includes('sellOnCredit')) {
      throw createError({ statusCode: 403, statusMessage: 'Your Sales access does not allow selling on credit.' })
    }
    if ((nextCredit > 0) !== (billCreditCents(existingBill) > 0) ||
        (billData.paymentStatus && billData.paymentStatus !== existingBill.payment_status)) {
      throw createError({statusCode:409,statusMessage:'Use the payment actions to collect or remove a payment.'})
    }
    billData.paymentStatus = existingBill.payment_status
    if ((billData.paymentMethod || 'Cash') !== existingBill.payment_method ||
        (billData.paymentStatus || 'PAID') !== existingBill.payment_status ||
        splitAllocation(billData.splitPayments) !== splitAllocation(existingBill.split_payments) ||
        (billData.accountId || null) !== (existingBill.account_id ?? null) ||
        (billData.creditUserId || null) !== (existingBill.credit_user_id ?? null)) {
      assertSalesActions(grant, 'correctPayment')
    }
    await assertNoBillReceipts(client, existingBill.company_id, billData.id)
    if (existingBill.deleted) {
      throw createError({ statusCode: 409, statusMessage: 'Restore the deleted bill before editing it' })
    }
    const oldClientId = existingBill.client_id || null
    const oldBillPoints = toNumber(existingBill.bill_points)
    const oldRedeemedPoints = toNumber(existingBill.redeemed_points)
    const resolvedCompanyId = billData.companyId || existingBill.company_id
    const requestCompany = requestSession.data.companyId;
    if (existingBill.company_id !== requestCompany || resolvedCompanyId !== requestCompany) {
      throw createError({ statusCode: 409, statusMessage: 'Preview and confirm the company transfer first' });
    }

    const resolvedClientId = existingBill.requested_client_id

    const currentBillPoints = resolvedClientId ? oldBillPoints + toNumber(billPoints) : 0
    const currentRedeemedPoints = resolvedClientId ? toNumber(billData.redeemedPoints) : 0

    const itemsWithId = items.filter((item: any) => item.entryId)
    const itemsWithoutId = items.filter((item: any) => !item.entryId)

    // Update the bills row FIRST so the trigger_bill_update fires while entries are still
    // in their pre-edit state — this gives bill_history an accurate OLD-state snapshot.
    await client.query(
      `
      UPDATE bills
      SET
        subtotal = $2,
        discount = $3,
        discount_type = $4,
        grand_total = $5,
        redeemed_points = $6,
        bill_points = $19,
        coupon_value = $7,
        payment_method = $8,
        payment_status = $9,
        split_payments = $10::jsonb,
        account_id = $11,
        credit_user_id = $12,
        client_id = $13,
        created_at = $14,
        company_id = $15,
        notes = $16,
        terms_and_conditions = $17,
        adjustment = COALESCE($18, adjustment, 0),
        updated_at = now()
      WHERE id = $1
      `,
      [
        billData.id,
        billData.subtotal || 0,
        billData.discount || 0,
        billData.discountType || 'percentage',
        billData.grandTotal || 0,
        currentRedeemedPoints,
        billData.couponValue || 0,
        billData.paymentMethod || 'Cash',
        billData.paymentStatus || 'PAID',
        toJson(billData.splitPayments),
        billData.accountId || null,
        billData.creditUserId || null,
        resolvedClientId,
        billData.date,
        resolvedCompanyId,
        savedNotes.notes,
        savedNotes.termsAndConditions,
        savedAdjustment,
        currentBillPoints,
      ],
    )

    if (invoice) await writeInvoiceDetails(client,existingBill.company_id,billData.id,invoice)
    if (billData.creditUserId) {
      await upsertUserLedgerEntry(client, {
        companyId: resolvedCompanyId,
        userId: billData.creditUserId,
        type: 'USER_CREDIT_BILL',
        direction: 'DEBIT',
        sourceType: 'BILL',
        sourceId: billData.id,
        amount: creditAmountFromBill({
          paymentMethod: billData.paymentMethod || 'Cash',
          splitPayments: billData.splitPayments,
          grandTotal: billData.grandTotal || 0,
        }),
        note: `Bill credit${existingBill.invoice_number ? ` #${existingBill.invoice_number}` : ''}`,
        createdAt: billData.date,
      })
    } else {
      await deleteUserLedgerEntryForSource(client, {
        companyId: resolvedCompanyId,
        sourceType: 'BILL',
        sourceId: billData.id,
        type: 'USER_CREDIT_BILL',
      })
    }



    // Snapshot the pre-edit state of every edited entry in ONE query
    // (was one SELECT per edited row). Entries are still pre-edit here, which
    // is also what the trigger_bill_update snapshot above relied on.
    const editEntryIds = itemsWithId.map((i: any) => i.entryId).filter(Boolean)
    const oldEntryMap = new Map<string, { qty: any; return: boolean; item_id: string | null }>()
    const removedIds = entriesToDelete.map((entry: any) => entry.id)
    const referencedIds = [...editEntryIds, ...removedIds]
    if (referencedIds.length) {
      const oldEntriesRes = await client.query(
        `SELECT id, qty, return, item_id FROM entries WHERE id = ANY($1::text[]) AND bill_id=$2 FOR UPDATE`,
        [referencedIds, billData.id],
      )
      if (oldEntriesRes.rows.length !== referencedIds.length) throw createError({ statusCode: 409, statusMessage: 'Bill items changed. Reload the bill before editing.' })
      for (const row of oldEntriesRes.rows) {
        oldEntryMap.set(row.id, { qty: row.qty, return: row.return, item_id: row.item_id })
      }
    }

    if (!grant.actions.includes('adjustBill') && savedAdjustment !== null && savedAdjustment !== Number(existingBill.adjustment ?? 0)) {
      throw createError({ statusCode: 403, statusMessage: 'Your Sales access does not allow bill adjustments.' })
    }
    if (!grant.actions.includes('processReturn')) {
      const changesReturn = itemsWithId.some((item: any) => {
        const old = oldEntryMap.get(item.entryId)
        return Boolean(old?.return || item.return) && (
          Boolean(old?.return) !== Boolean(item.return) || old?.item_id !== (item.id?.trim() || null) ||
          Number(old?.qty) !== Number(item.qty || 1)
        )
      }) || itemsWithoutId.some((item: any) => item.return) ||
        removedIds.some((id: string) => oldEntryMap.get(id)?.return) ||
        Number(existingBill.return_amt ?? 0) !== Number(billData.returnAmt ?? 0) ||
        Boolean(body.returnedServiceUnitIds?.length)
      if (changesReturn) throw createError({ statusCode: 403, statusMessage: 'Your Sales access does not allow item returns.' })
    }

    // Accumulate every stock delta (edits reverse old + apply new, new rows,
    // deletes reverse) keyed by item id, applied in a single UPDATE at the end.
    const stockDeltas = new Map<string, { sold: number; qty: number }>()
    const addDelta = (id: string | null, sold: number, qty: number) => {
      if (!id) return
      const cur = stockDeltas.get(id) || { sold: 0, qty: 0 }
      cur.sold += sold
      cur.qty += qty
      stockDeltas.set(id, cur)
    }

    // edited entries: reverse the OLD effect, then apply the NEW effect
    for (const item of itemsWithId) {
      const oldEntry = oldEntryMap.get(item.entryId)
      if (oldEntry?.item_id) {
        const oldQty = toNumber(oldEntry.qty)
        if (oldEntry.return) addDelta(oldEntry.item_id, oldQty, -oldQty)
        else addDelta(oldEntry.item_id, -oldQty, oldQty)
      }
      const newItemId = item.id?.trim() || null
      if (newItemId) {
        const newQty = toNumber(item.qty || 1)
        if (item.return) addDelta(newItemId, -newQty, newQty)
        else addDelta(newItemId, newQty, -newQty)
      }
    }

    // brand-new entries: apply stock effect
    for (const item of itemsWithoutId) {
      if (!item.id) continue
      const q = toNumber(item.qty)
      if (item.return) addDelta(item.id, -q, q)
      else addDelta(item.id, q, -q)
    }

    // deleted entries: reverse their original effect
    for (const id of removedIds) {
      const item = oldEntryMap.get(id)!
      if (!item.item_id) continue
      const q = toNumber(item.qty)
      if (item.return) addDelta(item.item_id, q, -q)
      else addDelta(item.item_id, -q, q)
    }

    // Insert brand-new entries in ONE multi-row INSERT
    if (itemsWithoutId.length) {
      const COLS = 17
      const values: any[] = []
      const rows = itemsWithoutId.map((item: any, i: number) => {
        const base = i * COLS
        values.push(
          item.entryId = crypto.randomUUID(),
          item.name || '',
          item.qty || 1,
          item.rate || 0,
          item.discount || 0,
          item.tax || 0,
          item.value || 0,
          item.size || null,
          item.barcode || null,
          item.return || false,
          item.variantId?.trim() || null,
          item.id?.trim() || null,
          item.category?.[0]?.id?.trim() || null,
          resolvedCompanyId,
          item.userId?.trim() || null,
          billData.id,
          item.user || null,
        )
        const ph = Array.from({ length: COLS }, (_, k) => `$${base + k + 1}`)
        return `(${ph.join(', ')})`
      })
      await client.query(
        `
        INSERT INTO entries (
          id, name, qty, rate, discount, tax, value, size, barcode,
          return, variant_id, item_id, category_id, company_id, user_id, bill_id, user_name
        )
        VALUES ${rows.join(', ')}
        `,
        values,
      )
    }

    // Update edited entries in ONE bulk UPDATE (was one UPDATE per row)
    if (itemsWithId.length) {
      const ids: string[] = []
      const companyIds: (string | null)[] = []
      const barcodes: (string | null)[] = []
      const qtys: number[] = []
      const rates: number[] = []
      const names: string[] = []
      const discounts: number[] = []
      const taxes: number[] = []
      const valuesArr: number[] = []
      const returns: boolean[] = []
      const variantIds: (string | null)[] = []
      const categoryIds: (string | null)[] = []
      const itemIds: (string | null)[] = []
      const userIds: (string | null)[] = []
      const userNames: (string | null)[] = []
      for (const item of itemsWithId) {
        ids.push(item.entryId)
        companyIds.push(resolvedCompanyId)
        barcodes.push(item.barcode || null)
        qtys.push(toNumber(item.qty || 1))
        rates.push(toNumber(item.rate || 0))
        names.push(item.name || '')
        discounts.push(toNumber(item.discount || 0))
        taxes.push(toNumber(item.tax || 0))
        valuesArr.push(toNumber(item.value || 0))
        returns.push(item.return || false)
        variantIds.push(item.variantId?.trim() || null)
        categoryIds.push(item.category?.[0]?.id?.trim() || null)
        itemIds.push(item.id?.trim() || null)
        userIds.push(item.userId?.trim() || null)
        userNames.push(item.user || null)
      }
      await client.query(
        `
        UPDATE entries AS e
        SET company_id  = u.company_id,
            barcode     = u.barcode,
            qty         = u.qty,
            rate        = u.rate,
            name        = u.name,
            discount    = u.discount,
            tax         = u.tax,
            value       = u.value,
            return      = u.return,
            variant_id  = u.variant_id,
            category_id = u.category_id,
            item_id     = u.item_id,
            user_id     = u.user_id,
            user_name   = u.user_name
        FROM unnest(
          $1::text[], $2::text[], $3::text[], $4::float8[], $5::float8[],
          $6::text[], $7::float8[], $8::float8[], $9::float8[], $10::bool[],
          $11::text[], $12::text[], $13::text[], $14::text[], $15::text[]
        ) AS u(
          id, company_id, barcode, qty, rate, name, discount, tax, value,
          return, variant_id, category_id, item_id, user_id, user_name
        )
        WHERE e.id = u.id
        `,
        [
          ids, companyIds, barcodes, qtys, rates,
          names, discounts, taxes, valuesArr, returns,
          variantIds, categoryIds, itemIds, userIds, userNames,
        ],
      )
    }

    // Apply all accumulated stock deltas in ONE bulk UPDATE
    if (stockDeltas.size) {
      await setStockMovementContext(client, { kind: 'sale_edit', id: billData.id, actorId: grant.userId,
        reference: existingBill.invoice_number != null ? `Bill ${existingBill.invoice_number}` : undefined })
      const ids: string[] = []
      const soldDeltas: number[] = []
      const qtyDeltas: number[] = []
      for (const [id, d] of stockDeltas) {
        ids.push(id)
        soldDeltas.push(d.sold)
        qtyDeltas.push(d.qty)
      }
      await client.query(
        `UPDATE items AS i
         SET sold_qty = COALESCE(i.sold_qty, 0) + u.sold_delta,
             qty      = COALESCE(i.qty, 0) + u.qty_delta
         FROM unnest($1::text[], $2::numeric[], $3::numeric[]) AS u(id, sold_delta, qty_delta)
         WHERE i.id = u.id`,
        [ids, soldDeltas, qtyDeltas],
      )
    }

    if (removedIds.length) {
      await client.query(
        `DELETE FROM entries WHERE id = ANY($1::text[]) AND bill_id=$2`,
        [removedIds, billData.id],
      )
    }

    if (oldClientId && oldClientId === resolvedClientId) {
      const delta = (currentBillPoints - currentRedeemedPoints) - (oldBillPoints - oldRedeemedPoints)
      await applyPointsDelta(client, resolvedCompanyId, oldClientId, delta)
    } else {
      if (oldClientId) {
        await applyPointsDelta(
          client,
          resolvedCompanyId,
          oldClientId,
          -(oldBillPoints - oldRedeemedPoints),
        )
      }

      if (resolvedClientId) {
        await applyPointsDelta(
          client,
          resolvedCompanyId,
          resolvedClientId,
          currentBillPoints - currentRedeemedPoints,
        )
      }
    }

    const existingCouponUsageResult = await client.query(
      `
      SELECT cu.id, cu.coupon_id, cu.client_id, c.audience_type
      FROM coupon_usages cu
      INNER JOIN coupons c ON c.id = cu.coupon_id
      WHERE cu.bill_id = $1
      LIMIT 1
      `,
      [billData.id],
    )

    const existingCouponUsage = existingCouponUsageResult.rows[0] || null
    const nextCouponId = (Object.prototype.hasOwnProperty.call(body, 'couponId') ? body.couponId : billData.couponId) || null

    const shouldRemoveExistingCoupon =
      !!existingCouponUsage &&
      (!nextCouponId ||
        existingCouponUsage.coupon_id !== nextCouponId ||
        existingCouponUsage.client_id !== resolvedClientId)

    if (shouldRemoveExistingCoupon || (nextCouponId && !existingCouponUsage)) {
      assertSalesActions(grant, 'applyCoupons')
    }
    if (shouldRemoveExistingCoupon) {
      if (existingCouponUsage.audience_type === 'GENERATE' && existingCouponUsage.client_id) {
        const restoreRes = await client.query(
          `
          UPDATE coupon_clients
          SET usage_limit = COALESCE(usage_limit, 0) + 1
          WHERE id = (
            SELECT id
            FROM coupon_clients
            WHERE coupon_id = $1
              AND client_id = $2
            ORDER BY "createdAt" ASC
            LIMIT 1
          )
          RETURNING id
          `,
          [existingCouponUsage.coupon_id, existingCouponUsage.client_id],
        )

        if (!restoreRes.rowCount) {
          throw new Error('Failed to restore this generated coupon')
        }
      }

      // Remove the usage row + decrement the counter in one statement.
      await client.query(
        `
        WITH d AS (
          DELETE FROM coupon_usages WHERE id = $1
        )
        UPDATE coupons SET times_used = times_used - 1 WHERE id = $2
        `,
        [existingCouponUsage.id, existingCouponUsage.coupon_id],
      )
    }

    const shouldApplyNewCoupon =
      !!nextCouponId &&
      (!existingCouponUsage ||
        existingCouponUsage.coupon_id !== nextCouponId ||
        existingCouponUsage.client_id !== resolvedClientId)

    if (shouldApplyNewCoupon && resolvedClientId) {
      const selectedCouponRes = await client.query(
        `SELECT audience_type FROM coupons WHERE id = $1 AND company_id = $2 FOR UPDATE`,
        [nextCouponId, resolvedCompanyId],
      )
      const selectedCoupon = selectedCouponRes.rows[0]
      if (!selectedCoupon) throw createError({ statusCode: 409, statusMessage: 'Coupon not found in this company' })

      if (selectedCoupon?.audience_type === 'GENERATE') {
        const voucherRes = await client.query(
          `
          UPDATE coupon_clients
          SET usage_limit = COALESCE(usage_limit, 0) - 1
          WHERE id = (
            SELECT id
            FROM coupon_clients
            WHERE coupon_id = $1
              AND client_id = $2
              AND COALESCE(usage_limit, 0) > 0
            ORDER BY "createdAt" ASC
            LIMIT 1
          )
          RETURNING id
          `,
          [nextCouponId, resolvedClientId],
        )

        if (!voucherRes.rowCount) {
          throw new Error('No remaining uses for this generated coupon')
        }
      }

      // Record usage + bump the counter in one statement.
      await client.query(
        `
        WITH u AS (
          INSERT INTO coupon_usages (id, coupon_id, client_id, bill_id, used_at)
          VALUES ($1, $2, $3, $4, now())
        )
        UPDATE coupons SET times_used = times_used + 1 WHERE id = $2
        `,
        [crypto.randomUUID(), nextCouponId, resolvedClientId, billData.id],
      )
    }

    const generatedCoupons = await generateCouponsForBill(client, {
      clientId: resolvedClientId,
      companyId: resolvedCompanyId,
      grandTotal: billData.grandTotal || 0,
      billId: billData.id,
      billDate: billData.date,
    })

    const serviceUnits=(body.serviceUnits||[]).map((d:any)=>({...d,...(d.lineKey?{entryId:items.find((i:any)=>i.serviceLineKey===d.lineKey)?.entryId}:{})}))
    const hasReturns = await reconcileBillServices(client, resolvedCompanyId, billData.id, body.removedServiceUnitIds || [], requestSession.data.id, serviceUnits)
    const returnedUnitIds = body.returnedServiceUnitIds || []
    if (hasReturns || !Array.isArray(returnedUnitIds) || returnedUnitIds.length) {
      await returnBillServices(client, resolvedCompanyId, billData.id, returnedUnitIds, requestSession.data.id)
    }
    await client.query('COMMIT')

    return { success: true, generatedCoupons }
  } catch (error: any) {
    await client.query('ROLLBACK')

    console.error('❌ Transaction failed:', error.message)
    if(error.statusCode) throw error
    throw createError({
      statusCode: 500,
      statusMessage: 'Failed to update bill',
      data: {
        message: error.message,
        data: { items, entriesToDelete, billPoints, billData },
      },
    })
  } finally {
    client.release()
  }
})
