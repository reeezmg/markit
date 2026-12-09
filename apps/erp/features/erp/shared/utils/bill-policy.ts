export const billEditorRoles = ['admin', 'manager', 'biller', 'accountant', 'user', 'investor'] as const
export const billReceiptActions = ['none', 'send', 'print', 'download'] as const
export type BillReceiptAction = typeof billReceiptActions[number]
export type BillPolicy = {
  receiptActions: BillReceiptAction[]
  editMode: 'disabled' | 'forever' | 'limited'
  editHours: number
  editorRoles: string[]
  itemDiscountPercent: number
  billDiscountPercent: number
  positiveAdjustment: number | null
  negativeAdjustment: number | null
}

export function defaultBillPolicy(): BillPolicy {
  return { receiptActions: [...billReceiptActions], editMode: 'forever', editHours: 24, editorRoles: [...billEditorRoles].sort(), itemDiscountPercent: 100, billDiscountPercent: 100, positiveAdjustment: null, negativeAdjustment: null }
}

export function normalizeBillPolicy(value: BillPolicy): BillPolicy {
  if (!value || !['disabled', 'forever', 'limited'].includes(value.editMode)) throw Error('Choose a bill editing period.')
  if (!Number.isFinite(value.editHours) || value.editHours <= 0) throw Error('Enter a positive edit window in hours.')
  if (!Array.isArray(value.editorRoles) || value.editorRoles.some(role => !billEditorRoles.some(known => known === role))) throw Error('Choose valid bill editor roles.')
  for (const percent of [value.itemDiscountPercent, value.billDiscountPercent]) {
    if (!Number.isFinite(percent) || percent < 0 || percent > 100) throw Error('Discount limits must be between 0 and 100%.')
  }
  for (const amount of [value.positiveAdjustment, value.negativeAdjustment]) {
    if (amount !== null && (!Number.isFinite(amount) || amount < 0)) throw Error('Enter a nonnegative adjustment limit or leave it blank.')
  }
  const actions = value.receiptActions === undefined ? billReceiptActions : value.receiptActions
  if (!Array.isArray(actions) || !actions.length || actions.some(action => !billReceiptActions.includes(action)))
    throw Error('Select at least one after-save action.')
  return { receiptActions: billReceiptActions.filter(action => actions.includes(action)), editMode: value.editMode, editHours: value.editHours, editorRoles: [...new Set(value.editorRoles)].sort(), itemDiscountPercent: value.itemDiscountPercent, billDiscountPercent: value.billDiscountPercent, positiveAdjustment: value.positiveAdjustment, negativeAdjustment: value.negativeAdjustment }
}

export function canEditBill(policy: BillPolicy, role: string, issuedAt?: number, now = Date.now()) {
  return policy.editMode !== 'disabled' && policy.editorRoles.includes(role) &&
    (policy.editMode === 'forever' || (issuedAt !== undefined && now < issuedAt + policy.editHours * 3600000))
}

type DiscountRow = { name?: string; rate?: unknown; discount?: unknown; return?: boolean; value?: unknown }
function exceedsDiscount(discount: number, base: number, limit: number) {
  if (!Number.isFinite(discount) || !Number.isFinite(base)) return true
  return discount < 0 ? Math.abs(discount) > Math.max(0, base) * limit / 100 + 1e-8 : discount > limit
}
export function checkBillAmounts(policy: BillPolicy, bill: { discount?: unknown; discountType?: string; adjustment?: unknown }, rows: DiscountRow[]) {
  let base = 0
  for (const row of rows) {
    if (exceedsDiscount(Number(row.discount ?? 0), Number(row.rate ?? 0), policy.itemDiscountPercent))
      throw Error(`Discount on ${row.name || 'this item'} exceeds the ${policy.itemDiscountPercent}% per-unit limit.`)
    base += Number(row.value ?? 0) * (row.return ? -1 : 1)
  }
  const discount = Number(bill.discount ?? 0)
  if (exceedsDiscount(bill.discountType === 'flat' ? -Math.abs(discount) : discount, base, policy.billDiscountPercent))
    throw Error(`Overall discount exceeds the ${policy.billDiscountPercent}% bill limit.`)
  const adjustment = Number(bill.adjustment ?? 0)
  if (policy.positiveAdjustment !== null && adjustment > policy.positiveAdjustment)
    throw Error(`Positive adjustment cannot exceed ${policy.positiveAdjustment}.`)
  if (policy.negativeAdjustment !== null && -adjustment > policy.negativeAdjustment)
    throw Error(`Negative adjustment cannot exceed ${policy.negativeAdjustment} in magnitude.`)
}
