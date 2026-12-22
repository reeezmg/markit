export const rentalPermissions = {
  'rentals.activity.view': 'View rental activity',
  'rentals.activity.return': 'Check in dresses and record deposit deductions',
  'rentals.activity.refund': 'Record or reverse deposit refunds',
  'rentals.sales.view': 'View sales and receipts',
  'rentals.sales.checkout': 'Create rentals and collect payment',
  'rentals.dresses.view': 'View dresses and print barcodes',
  'rentals.dresses.manage': 'Link dresses and change their catalog, condition or pricing',
  'rentals.dresses.cost': 'Record cleaning and repair costs',
  'rentals.performance.view': 'View rental performance',
  'rentals.settings.view': 'View Rentals settings',
  'rentals.preferences.edit': 'Edit rental account and receipt defaults',
} as const

export type RentalPermission = keyof typeof rentalPermissions
export const rentalPermissionKeys = Object.keys(rentalPermissions) as RentalPermission[]
export const legacyRentalPermissions = (role: string) => ['admin', 'manager'].includes(role) ? rentalPermissionKeys : []

export const rentalCheckoutAccess = ['rentals.sales.view', 'rentals.sales.checkout'] as const
export const rentalDressAccess = ['rentals.dresses.view', 'rentals.dresses.manage'] as const
export const rentalPreferenceAccess = ['rentals.sales.view', 'rentals.preferences.edit'] as const
const rentalSalesAccess = ['rentals.sales.view'] as const
const rentalReturnAccess = ['rentals.activity.view', 'rentals.activity.return'] as const
const rentalRefundAccess = ['rentals.activity.view', 'rentals.activity.refund'] as const

export function rentalPagePermissions(path: string): readonly RentalPermission[] | undefined {
  if (path === '/rentals/new') return rentalCheckoutAccess
  if (path === '/rentals/dresses/add' || path.startsWith('/rentals/dresses/edit/')) return rentalDressAccess
  if (path === '/rentals/performance') return ['rentals.performance.view']
  if (path === '/rentals/reports') return rentalSalesAccess
  if (path === '/rentals/settings') return ['rentals.settings.view']
}

export const rentalReceiptAccess = (allows: (action: RentalPermission) => boolean) =>
  allows('rentals.sales.view') || allows('rentals.activity.view')

export const rentalDressesAccess = (allows: (action: RentalPermission) => boolean) =>
  allows('rentals.dresses.view') || allows('rentals.performance.view')

export const rentalReadPermissions: Partial<Record<string, readonly RentalPermission[]>> = {
  options: [],
  activity: ['rentals.activity.view'],
  customers: rentalCheckoutAccess, coupon: rentalCheckoutAccess, coupons: rentalCheckoutAccess,
  scan: rentalCheckoutAccess, available: rentalCheckoutAccess,
  catalog: rentalDressAccess, unit: rentalDressAccess, units: ['rentals.dresses.view'],
  'dress-list': [],
  receipt: [],
  orders: [], 'order-dresses': [],
  sales: rentalSalesAccess,
  'daily-report': rentalSalesAccess,
  performance: ['rentals.performance.view'],
}

export const rentalWritePermissions: Partial<Record<string, readonly RentalPermission[]>> = {
  register: rentalDressAccess, condition: rentalDressAccess, pricing: rentalDressAccess,
  checkout: rentalCheckoutAccess, return: rentalReturnAccess, refund: rentalRefundAccess, 'reverse-refund': rentalRefundAccess,
  cost: ['rentals.dresses.view', 'rentals.dresses.cost'],
}
