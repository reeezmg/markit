export type RentalFeeDepreciation = { mode: 'percent' | 'fixed'; step: number; floorCents: number }

export type RentalDepreciationDraft = {
  mode: RentalFeeDepreciation['mode'] | 'none'
  amount: string | number
  minimumFee: string | number
}

export function rentalDepreciationDraft(rule?: RentalFeeDepreciation | null): RentalDepreciationDraft {
  return rule
    ? { mode: rule.mode, amount: rule.step / 100, minimumFee: rule.floorCents / 100 }
    : { mode: 'none', amount: '', minimumFee: '' }
}

export function rentalDepreciationDraftResult(draft: RentalDepreciationDraft, fee: string | number):
  { error: string } | { nextFeeCents: number | null } {
  if (draft.mode === 'none') return { nextFeeCents: null }
  const cents = (value: string | number) => /^\d{1,10}(\.\d{1,2})?$/.test(String(value))
    ? Math.round(Number(value) * 100) : NaN
  const feeCents = cents(fee)
  const step = cents(draft.amount)
  const floorCents = cents(draft.minimumFee)
  if (!Number.isFinite(feeCents)) return { error: 'Enter the current rental fee.' }
  if (!Number.isFinite(step) || step <= 0) return { error: 'Enter a positive decrease with up to two decimal places.' }
  if (draft.mode === 'percent' && step > 10_000) return { error: 'The decrease percentage must be at most 100%.' }
  if (!Number.isFinite(floorCents)) return { error: 'Enter a minimum rental fee with up to two decimal places.' }
  if (floorCents > feeCents) return { error: 'The minimum rental fee cannot exceed the current rental fee.' }
  return { nextFeeCents: nextRentalFeeCents(feeCents, { mode: draft.mode, step, floorCents }) }
}

export function nextRentalFeeCents(feeCents: number, rule: RentalFeeDepreciation) {
  if (feeCents <= rule.floorCents) return feeCents
  const next = rule.mode === 'fixed'
    ? feeCents - rule.step
    : Number((BigInt(feeCents) * BigInt(10_000 - rule.step) + 5_000n) / 10_000n)
  // A positive percentage still reaches the floor when rounding gives the same amount.
  return Math.max(rule.floorCents, Math.min(feeCents - 1, next))
}
