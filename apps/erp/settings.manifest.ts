import { defineAppSettings } from '../../utils/app-settings-contract'

export const erpSettings = defineAppSettings({
  id: 'erp',
  sidebar: {
    label: 'ERP',
    icon: 'i-heroicons-credit-card',
    order: 10,
    defaultEnabled: true,
  },
})
