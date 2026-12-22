import { randomUUID } from 'node:crypto'
import type { PoolClient } from 'pg'
import { saveSourceRequest } from '../../../../server/utils/source-save-request'
import { programCustomer } from '../../../erp/server/features/erp/billing/invoice-programs'
import { reserveRentalBarcodes } from './rental-barcode-sequence'
import { nextRentalFeeCents } from '../../utils/rental-fee-depreciation'
import { rentalDiscountCents } from '../../utils/rental-checkout-totals'
import { resolveRentalDepreciation, writeRentalDepreciation } from './rental-fee-policy'
import { netRentalFees, recordRentalCoupon, rentalCoupon, rentalTenders } from './rental-checkout-payment'
import { postRentalJournal, rentalAccount } from './rental-posting'
import { rentalCatalogItem } from './rental-reads'
import { rentalCents, rentalCondition, rentalDue, rentalFailure, rentalText } from './rental-input'
import type { RentalContext } from './rental-route'

type WriteContext = RentalContext & { currency: string; date: string; now: Date }

async function unitForWrite(db: PoolClient, ctx: WriteContext, value: unknown) {
  const id = rentalText(value, 'dress')
  const { rows: [unit] } = await db.query(`SELECT u.*, EXISTS (SELECT 1 FROM rental_lines l WHERE
    l.company_id=u.company_id AND l.unit_id=u.id AND l.returned_at IS NULL) AS is_out
    FROM rental_units u WHERE u.company_id=$1 AND u.id=$2 FOR UPDATE OF u`, [ctx.companyId, id])
  if (!unit) throw rentalFailure(404, 'Dress not found.')
  if (unit.currency !== ctx.currency) throw rentalFailure(409, 'This dress uses an earlier company currency.')
  return unit
}

async function registerDress(db: PoolClient, ctx: WriteContext, body: any) {
  const catalog = await rentalCatalogItem(db, ctx.companyId, rentalText(body.catalogItemId, 'catalog item'))
  const id = randomUUID()
  const feeCents = rentalCents(body.rentalFee, 'rental fee')
  const depreciation = resolveRentalDepreciation(body.depreciation, feeCents)
  const barcode = rentalText(body.barcode, 'barcode', 64, false).toUpperCase() ||
    (await reserveRentalBarcodes(db, ctx.companyId, 1))[0]!
  if (!/^[A-Z0-9][A-Z0-9_.-]{0,63}$/.test(barcode)) throw rentalFailure(400, 'Use letters, digits, dots, underscores or hyphens for the barcode.')
  // A dedicated piece label should never resolve to a normal POS catalog item.
  const { rowCount } = await db.query('SELECT id FROM items WHERE company_id=$1 AND upper(barcode)=$2 LIMIT 1', [ctx.companyId, barcode])
  if (rowCount) throw rentalFailure(409, 'This barcode belongs to a Products item. Use a separate barcode for this dress.')
  await db.query(`INSERT INTO rental_units
    (id,company_id,catalog_item_id,product_id,product_name,label,barcode,currency,purchase_cost,rental_fee,deposit,created_by)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
  [id, ctx.companyId, catalog.id, catalog.product_id, catalog.product_name, catalog.label, barcode, ctx.currency,
    rentalCents(body.purchaseCost, 'purchase cost') / 100, feeCents / 100,
    rentalCents(body.deposit, 'deposit') / 100, ctx.userId])
  if (depreciation) await writeRentalDepreciation(db, ctx.companyId, [id], depreciation)
  return { id, barcode }
}

async function checkout(db: PoolClient, ctx: WriteContext, body: any) {
  const due = rentalDue(body.dueAt, ctx.now)
  const customer = await programCustomer(db, ctx.companyId, rentalText(body.clientId, 'customer'))
  const { rowCount } = await db.query('SELECT 1 FROM company_clients WHERE company_id=$1 AND client_id=$2 AND status', [ctx.companyId, customer.id])
  if (!rowCount) throw rentalFailure(409, 'Choose an active company customer.')
  if (!Array.isArray(body.lines) || !body.lines.length || body.lines.length > 30) throw rentalFailure(400, 'Scan between 1 and 30 dresses.')
  const lines = body.lines.map((line: any) => ({
    id: rentalText(line?.id, 'dress'),
    fee: rentalCents(line?.fee, 'rental fee'),
    expectedFee: line?.expectedFee == null ? null : rentalCents(line.expectedFee, 'quoted rental fee'),
    deposit: rentalCents(line?.deposit, 'deposit'),
    tax: rentalCents(line?.tax ?? 0, 'tax'),
  }))
  if (new Set(lines.map(line => line.id)).size !== lines.length) throw rentalFailure(400, 'Each dress can appear only once.')
  const nextFees = new Map<string, number>()
  for (const line of lines.sort((a, b) => a.id.localeCompare(b.id))) {
    const unit = await unitForWrite(db, ctx, line.id)
    if (unit.is_out || unit.condition !== 'AVAILABLE') throw rentalFailure(409, `${unit.barcode} is unavailable.`)
    const currentFee = rentalCents(unit.rental_fee, 'current rental fee')
    if (line.expectedFee != null && line.expectedFee !== currentFee) {
      throw rentalFailure(409, `The fee for ${unit.barcode} changed. Remove the dress and scan it again.`)
    }
    if (unit.fee_depreciation) {
      const next = nextRentalFeeCents(currentFee, unit.fee_depreciation)
      if (next !== currentFee) nextFees.set(line.id, next / 100)
    }
    await rentalCatalogItem(db, ctx.companyId, unit.catalog_item_id)
  }
  const total = lines.reduce((sum, line) => ({
    fee: sum.fee + line.fee, deposit: sum.deposit + line.deposit, tax: sum.tax + line.tax,
  }), { fee: 0, deposit: 0, tax: 0 })
  if (!total.fee && total.tax) throw rentalFailure(400, 'Tax requires a rental fee.')
  const reference = rentalText(body.reference, 'payment reference', 200, false)
  const payNow = body.paymentMethod != null
  const method = payNow ? rentalText(body.paymentMethod, 'payment method', 16) : ''
  const customerNotes = payNow ? rentalText(body.customerNotes, 'customer notes', 5000, false) : ''
  const termsAndConditions = payNow ? rentalText(body.termsAndConditions, 'terms and conditions', 10000, false) : ''
  const discountType = payNow ? (body.discountType ?? 'amount') : 'amount'
  if (discountType !== 'amount' && discountType !== 'percent') throw rentalFailure(400, 'Choose a rental discount type.')
  const discountValue = payNow ? rentalCents(body.discount ?? 0, 'rental discount') : 0
  if (discountType === 'percent' && discountValue > 10000) throw rentalFailure(400, 'A percentage discount cannot exceed 100%.')
  const manualDiscount = rentalDiscountCents(total.fee, discountValue, discountType)
  const adjustmentValue = payNow ? (body.adjustment ?? 0) : 0
  const adjustmentText = typeof adjustmentValue === 'number' || typeof adjustmentValue === 'string' ? String(adjustmentValue) : ''
  const adjustment = adjustmentText.startsWith('-')
    ? -rentalCents(adjustmentText.slice(1), 'adjustment')
    : rentalCents(adjustmentText, 'adjustment')
  const coupon = payNow ? await rentalCoupon(db, ctx.companyId, customer.id, body.couponCode, total.fee, true) : null
  const couponCents = coupon?.cents || 0
  if (manualDiscount + couponCents > total.fee) throw rentalFailure(400, 'Discounts cannot exceed the rental fees.')
  const adjustedFee = total.fee - manualDiscount - couponCents + adjustment
  if (adjustedFee < 0 || (adjustment && !total.fee)) {
    throw rentalFailure(400, 'The adjustment requires a rental fee and cannot make the remaining fee negative.')
  }
  const pointsRedeemed = payNow ? Number(body.redeemedPoints ?? 0) : 0
  if (!Number.isSafeInteger(pointsRedeemed) || pointsRedeemed < 0 ||
      pointsRedeemed > Math.floor(adjustedFee / 100)) {
    throw rentalFailure(400, 'Points can only be applied to the remaining rental fee.')
  }
  const netFee = adjustedFee - pointsRedeemed * 100
  const collected = netFee + total.deposit + total.tax
  if (payNow && rentalCents(body.expectedTotal, 'quoted total') !== collected) {
    throw rentalFailure(409, 'The checkout total changed. Review your coupon and payment amounts.')
  }
  let pointsEarned = 0
  if (payNow) {
    const { rows: [loyalty] } = await db.query(`SELECT cc.points,c.points_value FROM company_clients cc
      JOIN companies c ON c.id=cc.company_id WHERE cc.company_id=$1 AND cc.client_id=$2 AND cc.status FOR UPDATE OF cc`,
      [ctx.companyId, customer.id])
    if (!loyalty || pointsRedeemed > loyalty.points || (pointsRedeemed && loyalty.points_value <= 0)) {
      throw rentalFailure(409, 'This customer has insufficient available points.')
    }
    if (loyalty.points_value > 0 && body.skipPoints !== true) {
      pointsEarned = Math.round(netFee / (100 * loyalty.points_value))
    }
    if (pointsEarned || pointsRedeemed) {
      await db.query('UPDATE company_clients SET points=points+$3 WHERE company_id=$1 AND client_id=$2',
        [ctx.companyId, customer.id, pointsEarned - pointsRedeemed])
    }
  }
  const tenders = payNow ? await rentalTenders(db, ctx.companyId, ctx.currency, body, collected) : [{
    method: '', accountId: await rentalAccount(db, ctx.companyId, ctx.currency, body.paymentAccountId, 'tender'), cents: collected,
  }]
  const income = await rentalAccount(db, ctx.companyId, ctx.currency, body.incomeAccountId, 'income')
  const deposit = total.deposit ? await rentalAccount(db, ctx.companyId, ctx.currency, body.depositAccountId, 'liability') : ''
  const tax = total.tax ? await rentalAccount(db, ctx.companyId, ctx.currency, body.taxAccountId, 'liability') : ''
  if (tax && tax === deposit) throw rentalFailure(400, 'Choose separate accounts for tax and refundable deposits.')
  const { rows: [{ number }] } = await db.query('SELECT COALESCE(max(number),0)+1 AS number FROM rental_orders WHERE company_id=$1', [ctx.companyId])
  const id = randomUUID()
  await db.query(`INSERT INTO rental_orders (id,company_id,client_id,customer_name,customer_phone,number,currency,
    income_account_id,deposit_account_id,payment_account_id,payment_reference,issued_at,due_at,created_by)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
  [id, ctx.companyId, customer.id, customer.name || customer.phone || 'Customer', customer.phone || '', number, ctx.currency,
    income, deposit || null, tenders[0]!.accountId, reference, ctx.now, due, ctx.userId])
  if (payNow) {
    try {
      await db.query('UPDATE rental_orders SET checkout_details=$3::jsonb WHERE company_id=$1 AND id=$2',
        [ctx.companyId, id, JSON.stringify({ method, payments: tenders.map(({ cents, ...tender }) => ({ ...tender, amount: cents / 100 })),
          couponCode: coupon?.code ?? null, couponDiscount: couponCents / 100, pointsRedeemed, pointsEarned,
          ...(manualDiscount ? { rentalDiscount: manualDiscount / 100 } : {}),
          ...(adjustment ? { adjustment: adjustment / 100 } : {}),
          ...(customerNotes ? { customerNotes } : {}), ...(termsAndConditions ? { termsAndConditions } : {}),
        })])
    } catch (error: any) {
      if (error.code === '42703' && /checkout_details/.test(error.message)) throw rentalFailure(503, 'Pay Now requires the prepared Rentals checkout migration.')
      throw error
    }
  }
  if (coupon) await recordRentalCoupon(db, customer.id, coupon)
  const netFees = netRentalFees(lines.map(line => line.fee), total.fee - netFee)
  for (const [index, line] of lines.entries()) {
    await db.query(`INSERT INTO rental_lines (id,company_id,order_id,unit_id,rental_fee,deposit,tax)
      VALUES($1,$2,$3,$4,$5,$6,$7)`, [randomUUID(), ctx.companyId, id, line.id, netFees[index]! / 100, line.deposit / 100, line.tax / 100])
  }
  if (nextFees.size) {
    await db.query(`UPDATE rental_units u SET rental_fee=next.fee
      FROM unnest($2::text[],$3::numeric[]) AS next(id,fee) WHERE u.company_id=$1 AND u.id=next.id`,
    [ctx.companyId, [...nextFees.keys()], [...nextFees.values()]])
  }
  await postRentalJournal(db, ctx, { id, currency: ctx.currency, type: 'CHECKOUT', reference: 'RENT-' + number, date: ctx.date,
    customer: { id: customer.id, name: customer.name || customer.phone || 'Customer' }, lines: [
      ...tenders.map(tender => ({ account: tender.accountId, side: 'DEBIT' as const, cents: tender.cents })),
      { account: income, side: 'CREDIT', cents: netFee },
      { account: deposit, side: 'CREDIT', cents: total.deposit },
      { account: tax, side: 'CREDIT', cents: total.tax },
    ] })
  return { id, number }
}

async function refund(db: PoolClient, ctx: WriteContext, line: any, body: any) {
  const balance = rentalCents(line.deposit, 'deposit') - rentalCents(line.retained, 'deduction')
  if (!line.returned_at || line.refunded_at || balance <= 0) throw rentalFailure(409, 'There is no refundable balance on this dress.')
  const account = await rentalAccount(db, ctx.companyId, ctx.currency, body.refundAccountId, 'tender')
  const liability = await rentalAccount(db, ctx.companyId, ctx.currency, line.deposit_account_id, 'liability')
  const reference = rentalText(body.refundReference, 'refund reference', 200, false)
  await postRentalJournal(db, ctx, { id: line.id, currency: ctx.currency, type: 'REFUND', reference: 'RENT-' + line.number,
    date: ctx.date, note: reference, customer: { id: line.client_id, name: line.customer_name }, lines: [
      { account: liability, side: 'DEBIT', cents: balance }, { account, side: 'CREDIT', cents: balance },
    ] })
  await db.query(`UPDATE rental_lines SET refunded_at=$3,refunded_by=$4,refund_account_id=$5,refund_reference=$6
    WHERE company_id=$1 AND id=$2`, [ctx.companyId, line.id, ctx.now, ctx.userId, account, reference])
}

async function reverseRefund(db: PoolClient, ctx: WriteContext, line: any, body: any) {
  if (!line.refunded_at || new Date(body.refundedAt).getTime() !== new Date(line.refunded_at).getTime()) {
    throw rentalFailure(409, 'The recorded refund changed. Reload the rental before reversing it.')
  }
  const note = rentalText(body.reason, 'reason for reversing the refund', 500)
  const { rows: originals } = await db.query(`SELECT j.id FROM accountant_v2_manual_journals j
    WHERE j.company_id=$1 AND j.source_type='RENTAL_REFUND' AND j.source_id=$2
      AND j.status='PUBLISHED' AND j.deleted_at IS NULL
      AND NOT EXISTS (SELECT 1 FROM accountant_v2_manual_journals r
        WHERE r.company_id=j.company_id AND r.reversed_from_id=j.id AND r.deleted_at IS NULL)`, [ctx.companyId, line.id])
  if (originals.length !== 1) throw rentalFailure(409, 'Review the original refund journal before reversing it.')
  const { rows: legs } = await db.query(`SELECT account_id,side,amount FROM accountant_v2_manual_journal_lines
    WHERE company_id=$1 AND journal_id=$2 AND deleted_at IS NULL`, [ctx.companyId, originals[0].id])
  const amount = rentalCents(line.deposit, 'deposit') - rentalCents(line.retained, 'deduction')
  if (amount <= 0 || legs.length !== 2 || !legs.some(leg => leg.side === 'DEBIT' && leg.account_id === line.deposit_account_id)
    || !legs.some(leg => leg.side === 'CREDIT' && leg.account_id === line.refund_account_id)
    || legs.some(leg => rentalCents(leg.amount, 'refund') !== amount)) {
    throw rentalFailure(409, 'Review the original refund journal before reversing it.')
  }
  const customer = { id: line.client_id, name: line.customer_name }
  await postRentalJournal(db, ctx, {
    id: line.id, currency: ctx.currency, type: 'REFUND_REVERSAL', reference: 'RENT-' + line.number,
    date: ctx.date, customer, reversedFrom: originals[0].id,
    note: line.refund_reference ? `${note} (refund reference ${line.refund_reference})` : note,
    lines: legs.map(leg => ({ account: leg.account_id, side: leg.side === 'DEBIT' ? 'CREDIT' : 'DEBIT', cents: amount })),
  })
  await db.query(`UPDATE rental_lines SET refunded_at=NULL,refunded_by=NULL,refund_account_id=NULL,refund_reference=''
    WHERE company_id=$1 AND id=$2`, [ctx.companyId, line.id])
}

async function settleDress(db: PoolClient, ctx: WriteContext, body: any) {
  const id = rentalText(body.id, 'rental dress')
  const { rows: [line] } = await db.query(`SELECT l.*,o.currency,o.number,o.income_account_id,o.deposit_account_id,
    o.client_id,o.customer_name FROM rental_lines l JOIN rental_orders o ON (o.company_id,o.id)=(l.company_id,l.order_id)
    WHERE l.company_id=$1 AND l.id=$2 FOR UPDATE OF l`, [ctx.companyId, id])
  if (!line) throw rentalFailure(404, 'Rental dress not found.')
  if (line.currency !== ctx.currency) throw rentalFailure(409, 'This rental uses an earlier company currency.')
  if (body.action === 'refund') {
    await refund(db, ctx, line, body)
    return { id: line.order_id }
  }
  if (body.action === 'reverse-refund') {
    await reverseRefund(db, ctx, line, body)
    return { id: line.order_id }
  }
  if (line.returned_at) throw rentalFailure(409, 'This dress was already returned.')
  const condition = rentalCondition(body.condition)
  const retained = rentalCents(body.retained, 'deduction')
  if (retained > rentalCents(line.deposit, 'deposit')) throw rentalFailure(400, 'The deduction exceeds the deposit.')
  const notes = rentalText(body.notes, retained ? 'reason for the deposit deduction' : 'return notes', 500, retained > 0)
  if (retained) {
    const liability = await rentalAccount(db, ctx.companyId, ctx.currency, line.deposit_account_id, 'liability')
    const income = await rentalAccount(db, ctx.companyId, ctx.currency, line.income_account_id, 'income')
    await postRentalJournal(db, ctx, { id, currency: ctx.currency, type: 'DEDUCTION', reference: 'RENT-' + line.number,
      date: ctx.date, customer: { id: line.client_id, name: line.customer_name }, lines: [
        { account: liability, side: 'DEBIT', cents: retained }, { account: income, side: 'CREDIT', cents: retained },
      ] })
  }
  await db.query(`UPDATE rental_lines SET returned_at=$3,returned_by=$4,return_condition=$5,retained=$6,return_notes=$7
    WHERE company_id=$1 AND id=$2`, [ctx.companyId, id, ctx.now, ctx.userId, condition, retained / 100, notes])
  await db.query('UPDATE rental_units SET condition=$3 WHERE company_id=$1 AND id=$2', [ctx.companyId, line.unit_id, condition])
  if (body.refundNow === true && retained < rentalCents(line.deposit, 'deposit')) {
    await refund(db, ctx, { ...line, returned_at: ctx.now, retained: retained / 100 }, body)
  }
  return { id: line.order_id }
}

async function updateDress(db: PoolClient, ctx: WriteContext, body: any) {
  const unit = await unitForWrite(db, ctx, body.id)
  if (body.action === 'condition') {
    if (unit.is_out) throw rentalFailure(409, 'Check this dress back in before updating its condition.')
    await db.query('UPDATE rental_units SET condition=$3 WHERE company_id=$1 AND id=$2',
      [ctx.companyId, unit.id, rentalCondition(body.condition)])
    return { id: unit.id }
  }
  if (body.action === 'pricing') {
    const feeCents = rentalCents(body.rentalFee, 'rental fee')
    const depreciation = resolveRentalDepreciation(body.depreciation, feeCents, unit.fee_depreciation)
    await db.query('UPDATE rental_units SET rental_fee=$3,deposit=$4 WHERE company_id=$1 AND id=$2',
      [ctx.companyId, unit.id, feeCents / 100, rentalCents(body.deposit, 'deposit') / 100])
    if (depreciation || unit.fee_depreciation) await writeRentalDepreciation(db, ctx.companyId, [unit.id], depreciation)
    return { id: unit.id }
  }
  const kind = rentalText(body.kind, 'cost type')
  if (!['CLEANING', 'REPAIR'].includes(kind)) throw rentalFailure(400, 'Choose cleaning or repair.')
  const cents = rentalCents(body.amount, 'cost', true)
  const notes = rentalText(body.notes, 'cost notes', 500, false)
  const tender = await rentalAccount(db, ctx.companyId, ctx.currency, body.paymentAccountId, 'tender')
  const expense = await rentalAccount(db, ctx.companyId, ctx.currency, body.expenseAccountId, 'expense')
  const id = randomUUID()
  await postRentalJournal(db, ctx, { id, currency: ctx.currency, type: 'COST', reference: unit.barcode, date: ctx.date,
    lines: [{ account: expense, side: 'DEBIT', cents }, { account: tender, side: 'CREDIT', cents }] })
  await db.query(`INSERT INTO rental_costs (id,company_id,unit_id,amount,kind,notes,created_at,created_by)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8)`, [id, ctx.companyId, unit.id, cents / 100, kind, notes, ctx.now, ctx.userId])
  return { id }
}

const writers = { register: registerDress, checkout, return: settleDress, refund: settleDress, 'reverse-refund': settleDress,
  condition: updateDress, pricing: updateDress, cost: updateDress }

export async function rentalWrite(db: PoolClient, ctx: RentalContext, body: any) {
  const action = rentalText(body.action, 'rental action')
  if (!Object.hasOwn(writers, action)) throw rentalFailure(400, 'Choose a valid rental action.')
  const { rows: [company] } = await db.query('SELECT currency FROM companies WHERE id=$1 AND status FOR UPDATE', [ctx.companyId])
  if (!company) throw rentalFailure(404, 'Active company not found.')
  return saveSourceRequest(db, ctx.companyId, ctx.userId, 'rental:' + action, body.requestId, body, async () => {
    await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['accountant-v2:' + ctx.companyId])
    const { rows: [clock] } = await db.query(`SELECT statement_timestamp() AS instant,
      to_char(statement_timestamp() AT TIME ZONE 'Asia/Kolkata','YYYY-MM-DD') AS date`)
    return writers[action as keyof typeof writers](db, { ...ctx, currency: company.currency, date: clock.date, now: clock.instant }, body)
  })
}
