export type RentalOrderSummary = {
  id: string
  number: string | number
  customer_name: string
  customer_phone: string
  currency: string
  issued_at: string
  due_at: string
  overdue: boolean
  pieces: string | number
  outstanding: string | number
  deposit_held: string | number
  refund_pending: string | number
  payment_method?: string | null
  paid?: string | number | null
}

export type RentalOrderPage = {
  rows: RentalOrderSummary[]
  hasMore: boolean
  total: number
  deposit_held: string
  deposits: string
  refunds_pending: number
  payments: Record<'total' | 'cash' | 'card' | 'upi' | 'other', number> | null
}

export type RentalDressLine = {
  id: string
  label: string
  barcode: string
  deposit: string
  retained: string
  returned_at: string | null
  refunded_at: string | null
  return_condition: string | null
  return_notes?: string | null
  refund_reference?: string | null
  refund_history?: { id: string; type: 'RENTAL_REFUND' | 'RENTAL_REFUND_REVERSAL'; date: string; amount: number; note?: string | null }[] | null
}

export function rentalHistory(order: RentalOrderSummary, dresses: RentalDressLine[]) {
  const events = [{ id: 'issued', date: order.issued_at, title: 'Rental issued', detail: '', note: '', amount: null as number | null }]
  for (const dress of dresses) {
    const detail = `${dress.label} · ${dress.barcode}`
    if (dress.returned_at) {
      events.push({ id: dress.id + ':return', date: dress.returned_at, title: 'Dress checked in', detail,
        note: [dress.return_condition?.toLowerCase(), dress.return_notes].filter(Boolean).join(' · '),
        amount: Number(dress.retained) ? -Number(dress.retained) : null })
    }
    if (dress.refund_history?.length) {
      for (const voucher of dress.refund_history) {
        const reversed = voucher.type === 'RENTAL_REFUND_REVERSAL'
        events.push({ id: voucher.id + (reversed ? ':reversal' : ':refund'), date: voucher.date,
          title: reversed ? 'Deposit refund reversed' : 'Deposit refunded', detail, note: voucher.note || '',
          amount: Number(voucher.amount) })
      }
    } else if (dress.refunded_at) {
      events.push({ id: dress.id + ':refund', date: dress.refunded_at, title: 'Deposit refunded', detail,
        note: dress.refund_reference || '', amount: (Math.round(Number(dress.deposit) * 100) - Math.round(Number(dress.retained) * 100)) / 100 })
    }
  }
  return events.sort((a, b) => Date.parse(b.date) - Date.parse(a.date)
    || Number(b.id.endsWith(':refund')) - Number(a.id.endsWith(':refund'))
    || a.id.localeCompare(b.id))
}
