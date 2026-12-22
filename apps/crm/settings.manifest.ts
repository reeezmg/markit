import { defineAppSettings } from '../../utils/app-settings-contract'
import { crmPagePermissions, crmPermissionKeys, crmPermissions, legacyCrmPermissions } from './utils/crm-permissions'
import { crmManager, crmPages, crmStaff } from './utils/crm'

export const crmSettings = defineAppSettings({
  id: 'crm',
  sidebar: {
    label: 'CRM',
    icon: 'i-heroicons-user-group',
    order: 40,
    defaultEnabled: false,
    matchesRoute: (path, query) => path.startsWith('/crm') || path === '/client' && query.from === 'crm',
    menu: ({ session, actions, catalog }) => {
      const role = String(session.role ?? '')
      const custom = Boolean(session.crmAccessConfigured)
      if (!catalog && !custom && !crmStaff(role)) return []
      return crmPages.filter(([slug]) => {
        if (catalog) return true
        if (!custom && !crmManager(role) && ['reports', 'funnel', 'settings', 'campaigns'].includes(slug)) return false
        const permission = crmPagePermissions[slug || 'overview']
        return !actions || Boolean(permission && actions.includes(permission) &&
          (slug !== 'segments' || actions.includes('viewCrmClients')))
      }).map(([slug, label, icon]) => ({
        id: `crm-${slug || 'overview'}`, label, icon,
        to: slug === 'clients' ? '/client?from=crm' : '/crm' + (slug ? `/${slug}` : ''), exact: !slug,
      }))
    },
  },
  staff: {
    label: 'CRM',
    permissions: crmPermissions,
    groups: {
      CRM: crmPermissionKeys,
    },
    roleDefaults: legacyCrmPermissions,
    presets: {
      'CRM Agent': {
        actions: ['viewCrmOverview', 'viewCrmClients', 'editCrmClients', 'viewCrmDeals', 'editCrmDeals',
          'viewCrmActivities', 'editCrmActivities', 'viewCrmCalendar', 'viewCrmSegments'],
      },
      'CRM Manager': { actions: [...crmPermissionKeys] },
    },
  },
})
