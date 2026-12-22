import { defineAppSettings } from '../../utils/app-settings-contract'

export const payrollSettings = defineAppSettings({
  id: 'payroll',
  sidebar: {
    label: 'Payroll',
    icon: 'i-heroicons-identification',
    order: 30,
    defaultEnabled: true,
    matchesRoute: path => /^\/users(\/|$)/.test(path),
    matchesLegacyErpPage: path => /^\/users(\/|$)/.test(path),
  },
})
