export function rentalDiscountCents(fee: number, discount: number, type: 'amount' | 'percent') {
  if (type === 'amount') return discount
  // Percentage inputs use two decimal places, so 100% is 10,000 basis points.
  return Number((BigInt(fee) * BigInt(discount) + 5000n) / 10000n)
}
