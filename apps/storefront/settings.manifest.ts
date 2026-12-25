import { defineAppSettings } from '../../utils/app-settings-contract'
import { storefrontPermissionKeys, storefrontPermissions, legacyStorefrontPermissions } from './utils/storefront-permissions'

export const storefrontSettings = defineAppSettings({
  id: 'storefront',
  sidebar: {
    label: 'Storetools',
    icon: 'i-heroicons-globe-alt',
    order: 50,
    defaultEnabled: false,
    matchesRoute: path => ['/storefront/', '/ecommerce-cms/', '/ai/'].some(prefix => path.startsWith(prefix)),
  },
  staff: {
    label: 'Storefront',
    permissions: storefrontPermissions,
    groups: {
      'Storefront · Editor and content': storefrontPermissionKeys.filter(action => /^storefront\.(editor|faq|blogs|gallery|policies)\./.test(action)),
      'Storefront · Customers': storefrontPermissionKeys.filter(action => /^storefront\.(customers|marketing|messages|feedback|reviews)\./.test(action)),
      'Storefront · Commerce and fulfillment': storefrontPermissionKeys.filter(action => /^storefront\.(payment|shipping|orders|bookings|cleanup)\./.test(action)),
      'Storefront · AI and settings': storefrontPermissionKeys.filter(action => /^storefront\.(bots|models|usage|settings)\./.test(action)),
    },
    roleDefaults: legacyStorefrontPermissions,
    presets: {
      'Storefront Content Editor': { actions: ['storefront.editor.view', 'storefront.editor.edit', 'storefront.faq.view', 'storefront.faq.edit',
          'storefront.blogs.view', 'storefront.blogs.edit', 'storefront.gallery.view', 'storefront.gallery.edit',
          'storefront.policies.view'] },
      'Storefront Manager': { actions: [...storefrontPermissionKeys] },
    },
  },
})
