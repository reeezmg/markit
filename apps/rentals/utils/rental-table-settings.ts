export const rentalStatusOptions = [
  { value: 'all', label: 'All rentals' }, { value: 'out', label: 'Out' },
  { value: 'today', label: 'Due today' }, { value: 'overdue', label: 'Overdue' },
  { value: 'returned', label: 'Returned' }, { value: 'refund', label: 'Refund pending' },
] as const
export const rentalPageSizes = [3, 5, 10, 20, 25, 30, 40] as const
export const rentalPaymentMethods = ['Cash', 'Card', 'UPI', 'Bank', 'Split', 'Other'] as const
export const rentalSortKeys = ['receipt', 'issued', 'customer', 'due', 'paid', 'deposit_held'] as const
export const rentalColumnKeys = ['issued', 'customer', 'due', 'payment_method', 'paid', 'deposit_held', 'status'] as const
export const rentalTableDefaults = { method: '', from: '', to: '', filter: 'all', pageSize: '5', sort: '', direction: 'desc' } as const

export const rentalStatus = (value: unknown) => rentalStatusOptions.find(option => option.value === value)?.value
export const isRentalPageSize = (value: number) => rentalPageSizes.some(size => size === value)
export const isRentalSort = (value: unknown): value is typeof rentalSortKeys[number] =>
  rentalSortKeys.some(key => key === value)

export function rentalTableSettings(value: unknown, canViewSales: boolean) {
  const saved = value && typeof value === 'object' ? value as Record<string, unknown> : {}
  const date = (input: unknown) => typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input) &&
    Number.isFinite(Date.parse(input)) && new Date(input).toISOString().slice(0, 10) === input ? input : ''
  const from = date(saved.from)
  const to = date(saved.to)
  const validRange = !!from && !!to && from <= to
  return {
    search: typeof saved.search === 'string' ? saved.search.slice(0, 128) : '',
    filter: rentalStatus(saved.filter) ?? 'all',
    method: canViewSales && typeof saved.method === 'string' && rentalPaymentMethods.some(method => method === saved.method) ? saved.method : '',
    from: validRange ? from : '',
    to: validRange ? to : '',
    pageSize: typeof saved.pageSize === 'string' && isRentalPageSize(Number(saved.pageSize)) ? String(Number(saved.pageSize)) : rentalTableDefaults.pageSize,
    sort: isRentalSort(saved.sort) && (canViewSales || saved.sort !== 'paid') ? saved.sort : '',
    direction: saved.direction === 'asc' ? 'asc' : 'desc',
    page: typeof saved.page === 'number' && Number.isInteger(saved.page) && saved.page >= 1 && saved.page <= 10000 ? saved.page : 1,
    columns: Array.isArray(saved.columns) ? rentalColumnKeys.filter(key => (saved.columns as unknown[]).includes(key)) : [...rentalColumnKeys],
  }
}
