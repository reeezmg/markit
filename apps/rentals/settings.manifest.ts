import { defineAppSettings } from '../../utils/app-settings-contract'
import { rentalDressesAccess, rentalPermissionKeys, rentalPermissions, legacyRentalPermissions, rentalPagePermissions, rentalReceiptAccess } from './utils/rental-permissions'
import { rentalPages } from './utils/rentals-navigation'

export const rentalsSettings = defineAppSettings({
  id: 'rentals',
  sidebar: {
    label: 'Rentals',
    icon: 'i-heroicons-calendar-days',
    order: 70,
    defaultEnabled: false,
    allowMissingOnSave: true,
    matchesRoute: path => /^\/rentals(?:\/|$)/.test(path),
    menu: ({ session, actions, catalog }) => {
      if (catalog) return rentalPages
      const effective = actions ?? legacyRentalPermissions(String(session.role ?? ''))
      const allows = (action: keyof typeof rentalPermissions) => effective.includes(action)
      return rentalPages.filter(page => {
        if (page.to === '/rentals') return rentalReceiptAccess(allows)
        if (page.to === '/rentals/dresses') return rentalDressesAccess(allows)
        return rentalPagePermissions(page.to)?.every(allows)
      })
    },
  },
  staff: {
    label: 'Rentals',
    permissions: rentalPermissions,
    groups: {
      'Rentals workspace': rentalPermissionKeys,
    },
    roleDefaults: legacyRentalPermissions,
  },
})
