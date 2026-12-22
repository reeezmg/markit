export const rentalAccountTypes = {
  tender: ['CASH', 'BANK'],
  cash: ['CASH'],
  bank: ['BANK'],
  income: ['INCOME', 'OTHER_INCOME'],
  liability: ['OTHER_CURRENT_LIABILITY'],
  expense: ['EXPENSE', 'OTHER_EXPENSE'],
}

export const rentalPaymentMethods = ['Cash', 'UPI', 'Card', 'Bank'] as const
export type RentalPaymentMethod = typeof rentalPaymentMethods[number]
export const rentalPaymentAccountKind = (method: RentalPaymentMethod) => method === 'Cash' ? 'cash' : 'bank'
export const rentalPreferencePage = 'rentals'

export const rentalOtherAccountFields = [
  { key: 'income', label: 'Rental income account', kind: 'income' },
  { key: 'deposit', label: 'Refundable deposit account', kind: 'liability' },
  { key: 'tax', label: 'Output tax account', kind: 'liability' },
  { key: 'refund', label: 'Refund paid from', kind: 'tender' },
  { key: 'careExpense', label: 'Cleaning and repair expense account', kind: 'expense' },
  { key: 'carePayment', label: 'Cleaning and repair paid from', kind: 'tender' },
] as const

export const rentalPreferenceAccountFields = [
  ...rentalPaymentMethods.map(key => ({ key, label: `${key} received into`, kind: rentalPaymentAccountKind(key) })),
  ...rentalOtherAccountFields,
]

export type RentalPreferenceAccount = typeof rentalPreferenceAccountFields[number]['key']
export type RentalPreferences = {
  version: 1
  accounts: Record<RentalPreferenceAccount, string>
  customerNotes: string
  termsAndConditions: string
}

export function emptyRentalPreferences(): RentalPreferences {
  return {
    version: 1,
    accounts: { Cash: '', UPI: '', Card: '', Bank: '', income: '', deposit: '', tax: '', refund: '', careExpense: '', carePayment: '' },
    customerNotes: '',
    termsAndConditions: '',
  }
}
