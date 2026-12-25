const sectionActions = {
  editor: { view: 'Open the Storefront editor', edit: 'Edit storefront drafts and design', publish: 'Publish storefront changes', ai: 'Run Storefront editor AI' },
  faq: { view: 'View FAQs', edit: 'Manage FAQs' },
  blogs: { view: 'View blog posts', edit: 'Manage blog posts' },
  gallery: { view: 'View the gallery', edit: 'Manage gallery items' },
  policies: { view: 'View policies', edit: 'Edit and publish store policies' },
  customers: { view: 'View storefront customers', edit: 'Record and update customer activity' },
  marketing: { view: 'View marketing and campaign history', edit: 'Manage campaigns and automations', send: 'Queue and cancel campaign delivery' },
  messages: { view: 'View customer messages', edit: 'Update and remove customer messages' },
  feedback: { view: 'View customer feedback', edit: 'Manage customer feedback' },
  reviews: { view: 'View product reviews', edit: 'Moderate and remove product reviews' },
  payment: { view: 'View payment settings', edit: 'Configure and test payment credentials' },
  shipping: { view: 'View shipping settings', edit: 'Configure and test shipping carriers' },
  orders: { view: 'View storefront orders', create: 'Create storefront orders', edit: 'Update storefront orders', cancel: 'Cancel storefront orders', ship: 'Create and cancel shipments', documents: 'Generate shipping labels and waybills' },
  bookings: { view: 'View bookings and try before buying orders', edit: 'Update, pack and fulfill bookings' },
  settings: { view: 'View storefront settings', edit: 'Edit storefront request settings' },
  models: { view: 'View AI models', edit: 'Configure and test AI providers' },
  bots: { view: 'Open the Markit Bots preview' },
  usage: { view: 'View AI usage and costs' },
  cleanup: { view: 'View storefront cleanup records', edit: 'Apply storefront cleanup changes' },
} as const
type Section = keyof typeof sectionActions
export type StorefrontPermission = { [S in Section]: `storefront.${S}.${keyof typeof sectionActions[S] & string}` }[Section]
export const storefrontPermissions = Object.fromEntries(Object.entries(sectionActions).flatMap(([section, actions]) =>
  Object.entries(actions).map(([action, label]) => [`storefront.${section}.${action}`, label]))) as Record<StorefrontPermission, string>
export const storefrontPermissionKeys = Object.keys(storefrontPermissions) as StorefrontPermission[]

export function legacyStorefrontPermissions(role: string) {
  return ['admin', 'manager', 'user', 'biller', 'accountant'].includes(role)
    ? storefrontPermissionKeys.filter(action => ['admin', 'manager'].includes(role) || !['storefront.marketing.edit', 'storefront.marketing.send'].includes(action))
    : []
}

function permissions<S extends Section>(section: S, ...actions: (keyof typeof sectionActions[S])[]): StorefrontPermission[] {
  return [`storefront.${section}.view`, ...actions.map(action => `storefront.${section}.${String(action)}`)] as StorefrontPermission[]
}

const cmsPages = ['faq', 'blogs', 'gallery', 'policies', 'customers', 'marketing', 'messages', 'feedback', 'reviews', 'payment', 'shipping'] as const
const pageRules: Record<string, StorefrontPermission[]> = {
  ...Object.fromEntries(cmsPages.map(section => [`/ecommerce-cms/${section}`, permissions(section)])),
  '/storefront/editor': permissions('editor'),
  '/storefront/settings': permissions('settings'),
  '/order': permissions('orders'),
  '/order/ecomorders': permissions('orders'),
  '/order/create': permissions('orders', 'create'),
  '/order/bookings': permissions('bookings'),
  '/order/trynbuy': permissions('bookings'),
  '/order/ready': permissions('bookings', 'edit'),
  '/order/pack': permissions('bookings', 'edit'),
  '/ai': permissions('usage'),
  '/ai/models': permissions('models'),
  '/ai/bots': permissions('bots'),
  '/ai/usage': permissions('usage'),
  '/cleanup': permissions('cleanup'),
}
export function storefrontPageActions(path: string) { return pageRules[path.replace(/\/$/, '')] }

export const storefrontPreferenceSections = {
  ecommerce_policies: 'policies', ecomm_payment: 'payment', ecomm_shipping: 'shipping', ecommerce_requests: 'settings',
} as const
export function storefrontPreferenceActions(page: keyof typeof storefrontPreferenceSections, write: boolean) {
  const section = storefrontPreferenceSections[page]
  // Provider configuration contains credentials.
  return permissions(section, ...(write || section === 'payment' || section === 'shipping' ? ['edit'] as const : []))
}

export function storefrontApiActions(path: string, method: string): StorefrontPermission[] | undefined {
  const read = method === 'GET' || method === 'HEAD'
  const [group, resource, action, , operation] = path.replace(/\/$/, '').split('/').slice(2)
  if (group === 'cleanup' && resource) return read || resource === 'getCleanupBill' ? permissions('cleanup') : permissions('cleanup', 'edit')
  if (group === 'pack') return read ? permissions('bookings') : permissions('bookings', 'edit')
  if (group === 'ai') {
    if (resource === 'usage') return permissions('usage')
    if (resource === 'providers') return read ? permissions('models') : permissions('models', 'edit')
    return undefined
  }
  if (group !== 'ecommerce-cms' || !resource) return undefined
  if (resource === 'configuration' && (action === 'payment' || action === 'shipping') && read) return permissions(action)
  if (resource === 'marketing') {
    if (action === 'process') return undefined
    return read ? permissions('marketing') : operation === 'queue' || operation === 'cancel'
      ? permissions('marketing', 'send') : permissions('marketing', 'edit')
  }
  if (resource === 'orders') {
    if (action === 'cancel') return permissions('orders', 'cancel')
    if (action === 'status') return permissions('orders', 'edit')
    return permissions('orders', 'create')
  }
  if (resource === 'shipping') {
    if (action === 'test' || action === 'update') return permissions('shipping', 'edit')
    if (action === 'providers') return permissions('shipping')
    if (action === 'track-bulk') return permissions('orders')
    if (action === 'pickup-locations' || action?.startsWith('ndr') || ['exchange', 'reverse'].includes(action ?? '')) return undefined
    if (action?.includes('label') || action === 'ewaybill') return permissions('orders', 'documents')
    return read || action === 'bulk-preview' ? permissions('orders') : permissions('orders', 'ship')
  }
  if (resource.startsWith('storefront-')) {
    if (resource === 'storefront-source' && action === 'publish') return permissions('editor', 'publish')
    if (resource === 'storefront-agent' || resource === 'storefront-chat' || resource === 'storefront-memory') return permissions('editor', 'ai')
    return read ? permissions('editor') : permissions('editor', 'edit')
  }
  if (cmsPages.some(section => section === resource)) {
    const section = resource as typeof cmsPages[number]
    return read ? permissions(section) : permissions(section, 'edit')
  }
}

