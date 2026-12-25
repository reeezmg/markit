import { appSidebar, staffAppSettings, type AppPermission, type StaffAccessApp } from '../../../../../../utils/app-settings'

export type { StaffAccessApp } from '../../../../../../utils/app-settings'
export const staffAccessApps = staffAppSettings.map(app => app.id)
export const staffAppPermissions = Object.fromEntries(staffAppSettings.map(app => [app.id, Object.keys(app.staff.permissions)])) as Record<StaffAccessApp, AppPermission[]>

const erpActions = {
  viewParties: 'View the ERP Party directory',
  createOtherParties: 'Add other parties to the ERP Party directory',
  payNow: 'Create pay-now sales',
  issueInvoice: 'Issue unpaid invoices',
  sellOnCredit: 'Sell on credit from Pay now',
  processReturn: 'Process item returns',
  adjustBill: 'Enter a bill adjustment',
  editBill: 'Edit issued bills',
  correctPayment: 'Change a bill’s payment method or status',
  deleteBill: 'Delete or restore bills',
  shareSalesReceipts: 'Share receipts or send issued invoices',
  viewOnlineSales: 'View online bills within your sales history scope',
  viewOfflineSales: 'Open the simplified Offline Sales page',
  recordOfflineSales: 'Record offline stock sales and returns',
  viewOrderPickups: 'View carrier pickup locations and requests',
  scheduleOrderPickups: 'Raise, update, cancel and assign carrier pickups',
  managePickupLocations: 'Manage and register carrier pickup locations',
  viewDeliveryExceptions: 'View failed-delivery shipments and action status',
  resolveDeliveryExceptions: 'Submit carrier actions for failed deliveries',
  viewOrderReturns: 'View customer return requests',
  manageOrderReturns: 'Create, decide and ship customer returns',
  viewOrderExchanges: 'View customer exchange requests',
  manageOrderExchanges: 'Create, decide and ship customer exchanges',
  viewOrderRequests: 'Open the general order Requests page',
  viewPayments: 'View customer payment history',
  collectPayment: 'Record customer payments',
  reversePayment: 'Reverse recorded payments',
  viewQuotes: 'View quotes',
  editQuotes: 'Create and edit quotes',
  changeQuoteStatus: 'Change quote status',
  shareQuotes: 'Share quotes and send quote-linked invoices',
  convertQuotes: 'Convert accepted quotes to invoice drafts',
  deleteQuotes: 'Delete quotes',
  manageQuotePreferences: 'Manage company quote preferences and design',
  viewSalesOrders: 'View sales orders',
  editSalesOrders: 'Create and edit sales orders',
  changeSalesOrderStatus: 'Confirm, close or cancel sales orders',
  deleteSalesOrders: 'Delete sales orders',
  manageSalesOrderPreferences: 'Manage company sales order preferences and design',
  viewRecurring: 'View recurring invoices',
  editRecurring: 'Create and edit recurring profiles',
  pauseRecurring: 'Pause or resume recurring profiles',
  generateRecurring: 'Generate due recurring invoices',
  issueRecurring: 'Issue recurring invoices automatically or manually',
  viewRetainers: 'View retainer invoices',
  editRetainers: 'Create and edit retainer requests',
  sendRetainers: 'Mark retainers as sent',
  voidRetainers: 'Void unpaid retainers',
  collectRetainers: 'Collect retainer advances',
  applyRetainers: 'Apply advances to invoices',
  refundRetainers: 'Refund unused advances',
  reverseRetainers: 'Remove invoice applications',
  viewCredit: 'View credit accounts and balances',
  editCredit: 'Create and edit credit accounts',
  deleteCredit: 'Delete credit accounts',
  remindCredit: 'Send customer payment reminders',
  viewCreditLedger: 'View posted customer ledgers',
  viewExpenses: 'View daily expenses',
  createExpenses: 'Create pending expenses',
  editExpenses: 'Edit expenses',
  deleteExpenses: 'Delete expenses',
  settleExpenses: 'Record or remove expense payments and manage approval status',
  manageExpenseCategories: 'Create and delete expense categories',
  viewRecurringExpenses: 'View recurring expense schedules',
  editRecurringExpenses: 'Create and edit recurring expense schedules',
  toggleRecurringExpenses: 'Pause and resume recurring expense schedules',
  generateRecurringExpenses: 'Generate pending expenses from due schedules',
  viewAfterSales: 'View service work, claims and registered products',
  manageServiceJobs: 'Create, assign, update and complete service jobs',
  manageServiceUnits: 'Register and update customer service products',
  issueServiceInvoice: 'Issue completed service job invoices',
  processAfterSales: 'Refresh service schedules and reminders',
  viewServicePlans: 'View maintenance, warranty and guarantee plans',
  manageServicePlans: 'Create and amend service plans',
  archiveServicePlans: 'Archive and restore service plans',
  viewServiceCatalog: 'View service charges and service products',
  manageServiceCharges: 'Create, edit, archive and restore service charges',
  viewDailyReport: 'View the Daily report',
  viewSummaryReport: 'View the Business Summary report',
  viewProfitReport: 'View the Profit report',
  viewAccountsReport: 'View the Accounts report',
  viewGstReport: 'View GST returns',
  viewOnlineReport: 'View the Online Sales report',
  viewStaffReport: 'View the Staff Activity report',
  viewDashboard: 'View the ERP dashboard',
  exportErpReports: 'Export or print ERP reports',
  viewProducts: 'View the product catalog',
  editProducts: 'Create and edit products and variants',
  deleteProducts: 'Delete products',
  viewCategories: 'View categories and subcategories',
  manageCategories: 'Create, edit and delete categories',
  viewBrands: 'View brands',
  manageBrands: 'Create, edit and delete brands',
  viewCollections: 'View collections',
  manageCollections: 'Create, edit and delete collections',
  viewBoxes: 'View package dimensions',
  manageBoxes: 'Create, edit and delete package dimensions',
  viewStock: 'View stock levels',
  viewStockAdjustments: 'View stock adjustment history',
  recordStockAdjustments: 'Post a stock adjustment with a reason',
  adjustStock: 'Save stock adjustments or change initial quantities',
  viewStockTransfers: 'View stock transfers as a head-office administrator',
  transferStock: 'Commit branch stock transfers as a head-office administrator',
  viewDistributors: 'View distributors and their credit ledgers',
  editDistributors: 'Create and edit distributors',
  deleteDistributors: 'Remove distributors from the company',
  manageDistributorCredits: 'Create, edit and delete distributor credits',
  viewPurchaseOrders: 'View purchase orders',
  editPurchaseOrders: 'Create and edit purchase orders',
  deletePurchaseOrders: 'Delete purchase orders',
  viewPurchaseReturns: 'View purchase returns',
  editPurchaseReturns: 'Create and edit purchase returns',
  deletePurchaseReturns: 'Delete purchase returns',
  viewDistributorPayments: 'View distributor payments',
  recordDistributorPayments: 'Record and edit distributor payments',
  deleteDistributorPayments: 'Delete distributor payments',
  exportPurchasing: 'Export distributor, purchase order, return and payment records',
  viewCoupons: 'View coupon setup and usage',
  manageCoupons: 'Create, edit, activate and deactivate coupons',
  deleteCoupons: 'Delete coupons',
  assignCoupons: 'Assign and remove customer coupons',
  applyCoupons: 'Apply coupons during billing',
  manageBillingPricing: 'Manage company billing, tax and loyalty settings',
  manageProductSettings: 'Manage product fields and input options',
  manageErpWorkflows: 'Manage invoicing and after-sales workflows',
  manageErpAccounts: 'Manage ERP accounting mappings',
  enableErpAccounting: 'Enable ERP accounting posting',
  managePrinterSettings: 'Manage company print designs and print settings',
  manageNumbering: 'Manage company document numbering',
  manageCustomerProductNumbering: 'Manage customer product reference numbering',
  manageSalesPreferences: 'Manage billing preferences and invoice payment terms',
} as const

const appPermissions = Object.assign({}, ...staffAppSettings.map(app => app.staff.permissions)) as Record<AppPermission, string>
export const salesActions = { ...erpActions, ...appPermissions }
export type SalesAction = keyof typeof salesActions
export type SalesAccess = { sales: 'none' | 'own' | 'branch'; actions: SalesAction[]; apps?: StaffAccessApp[]; inheritErp?: boolean }
export type ErpAccessProfile = { name: string; access: SalesAccess }
export type ErpAccessPolicy = {
  revision?: string
  assignments?: Record<string, SalesAccess>
  profiles?: Record<string, ErpAccessProfile>
  profileAssignments?: Record<string, string>
}
export const salesActionKeys = Object.keys(salesActions) as SalesAction[]
const erpAccessGroups: Readonly<Record<string, readonly SalesAction[]>> = {
  Party: ['viewParties', 'createOtherParties'],
  'Billing and Sales': ['payNow', 'issueInvoice', 'sellOnCredit', 'processReturn', 'adjustBill', 'editBill', 'correctPayment', 'deleteBill', 'shareSalesReceipts'],
  'Online and Offline Sales': ['viewOnlineSales', 'viewOfflineSales', 'recordOfflineSales'],
  'Order fulfilment shortcuts': ['viewOrderPickups', 'scheduleOrderPickups', 'managePickupLocations',
    'viewDeliveryExceptions', 'resolveDeliveryExceptions', 'viewOrderReturns', 'manageOrderReturns',
    'viewOrderExchanges', 'manageOrderExchanges', 'viewOrderRequests'],
  'Payments received': ['viewPayments', 'collectPayment', 'reversePayment'],
  Quotes: ['viewQuotes', 'editQuotes', 'changeQuoteStatus', 'shareQuotes', 'convertQuotes', 'deleteQuotes', 'manageQuotePreferences'],
  'Sales orders': ['viewSalesOrders', 'editSalesOrders', 'changeSalesOrderStatus', 'deleteSalesOrders', 'manageSalesOrderPreferences'],
  'Recurring invoices': ['viewRecurring', 'editRecurring', 'pauseRecurring', 'generateRecurring', 'issueRecurring'],
  'Retainer invoices': ['viewRetainers', 'editRetainers', 'sendRetainers', 'voidRetainers', 'collectRetainers', 'applyRetainers', 'refundRetainers', 'reverseRetainers'],
  Credit: ['viewCredit', 'editCredit', 'deleteCredit', 'remindCredit', 'viewCreditLedger'],
  Expense: ['viewExpenses', 'createExpenses', 'editExpenses', 'deleteExpenses', 'settleExpenses', 'manageExpenseCategories'],
  'Recurring expense': ['viewRecurringExpenses', 'editRecurringExpenses', 'toggleRecurringExpenses', 'generateRecurringExpenses'],
  'After-sales workspace': ['viewAfterSales', 'manageServiceJobs', 'manageServiceUnits', 'issueServiceInvoice', 'processAfterSales'],
  'Service plans': ['viewServicePlans', 'manageServicePlans', 'archiveServicePlans'],
  'Service items': ['viewServiceCatalog', 'manageServiceCharges'],
  Reports: ['viewDailyReport', 'viewSummaryReport', 'viewProfitReport', 'viewAccountsReport', 'viewGstReport',
    'viewOnlineReport', 'viewStaffReport', 'viewDashboard', 'exportErpReports'],
  'Product catalog': ['viewProducts', 'editProducts', 'deleteProducts', 'viewCategories', 'manageCategories',
    'viewBrands', 'manageBrands', 'viewCollections', 'manageCollections', 'viewBoxes', 'manageBoxes'],
  Stock: ['viewStock', 'viewStockAdjustments', 'recordStockAdjustments', 'adjustStock', 'viewStockTransfers', 'transferStock'],
  Distributor: ['viewDistributors', 'editDistributors', 'deleteDistributors', 'manageDistributorCredits', 'exportPurchasing'],
  'Purchase orders': ['viewPurchaseOrders', 'editPurchaseOrders', 'deletePurchaseOrders'],
  'Purchase returns': ['viewPurchaseReturns', 'editPurchaseReturns', 'deletePurchaseReturns'],
  'Distributor payments': ['viewDistributorPayments', 'recordDistributorPayments', 'deleteDistributorPayments'],
  Coupons: ['viewCoupons', 'manageCoupons', 'deleteCoupons', 'assignCoupons', 'applyCoupons'],
  Settings: ['manageBillingPricing', 'manageProductSettings', 'manageErpWorkflows', 'manageErpAccounts',
    'enableErpAccounting', 'managePrinterSettings', 'manageNumbering', 'manageCustomerProductNumbering', 'manageSalesPreferences'],
}
export const staffAccessCatalog = [
  { id: 'erp' as const, label: appSidebar.erp.label, groups: erpAccessGroups },
  ...staffAppSettings.map(app => ({
    id: app.id,
    label: app.staff.label,
    groups: app.staff.groups as Readonly<Record<string, readonly AppPermission[]>>,
  })),
]
export const salesAccessGroups: Readonly<Record<string, readonly SalesAction[]>> =
  Object.assign({}, ...staffAccessCatalog.map(app => app.groups))
const managerRoles = ['admin', 'manager', 'accountant']
const documentWriteActions: SalesAction[] = [
  'editQuotes', 'changeQuoteStatus', 'shareQuotes', 'convertQuotes', 'deleteQuotes',
  'editSalesOrders', 'changeSalesOrderStatus', 'deleteSalesOrders',
  'editRecurring', 'pauseRecurring', 'generateRecurring', 'issueRecurring',
  'editRetainers', 'sendRetainers', 'voidRetainers', 'collectRetainers', 'applyRetainers', 'refundRetainers', 'reverseRetainers',
  ...salesAccessGroups['After-sales workspace']!,
  ...salesAccessGroups['Service plans']!,
  ...salesAccessGroups['Service items']!,
]
const managerActions: SalesAction[] = ['reversePayment', 'manageQuotePreferences', 'manageSalesOrderPreferences', 'viewCreditLedger',
  'manageErpWorkflows', 'manageErpAccounts', 'enableErpAccounting', 'manageSalesPreferences', 'manageCustomerProductNumbering',
  'viewParties', 'createOtherParties']

export function legacySalesAccess(role: string): SalesAccess {
  return {
    sales: 'branch',
    actions: (Object.keys(erpActions) as SalesAction[]).filter(action => {
      if (managerActions.includes(action)) return managerRoles.includes(role)
      if (action === 'managePrinterSettings') return ['admin', 'manager'].includes(role)
      if (['viewStockAdjustments', 'recordStockAdjustments'].includes(action)) return role === 'admin'
      if (documentWriteActions.includes(action)) return [...managerRoles, 'biller', 'user'].includes(role)
      return true
    }).concat(staffAppSettings.flatMap(app => [...app.staff.roleDefaults(role)] as AppPermission[])),
  }
}

export function resolveStaffAccess(role: string, stored: SalesAccess | null): SalesAccess {
  const defaults = legacySalesAccess(role)
  if (!stored) return defaults
  const access = normalizeSalesAccess(stored)
  const useRole = new Set<SalesAction>([
    ...(access.inheritErp ? Object.keys(erpActions) as SalesAction[] : []),
    ...staffAccessApps.filter(app => !access.apps?.includes(app)).flatMap(app => staffAppPermissions[app]),
  ])
  return {
    ...access,
    sales: access.inheritErp ? defaults.sales : access.sales,
    actions: [...access.actions.filter(action => !useRole.has(action)), ...defaults.actions.filter(action => useRole.has(action))],
  }
}

export const salesProfiles: Record<string, SalesAccess> = {
  Cashier: { sales: 'own', actions: ['payNow', 'shareSalesReceipts', 'applyCoupons'] },
  'Sales Desk': {
    sales: 'branch',
    actions: ['viewQuotes', 'editQuotes', 'shareQuotes', 'viewSalesOrders', 'editSalesOrders'],
  },
  'Collections Clerk': { sales: 'branch', actions: ['viewPayments', 'collectPayment', 'viewCredit', 'remindCredit'] },
  'Sales Manager': {
    sales: 'branch',
    actions: ['payNow', 'issueInvoice', 'sellOnCredit', 'processReturn', 'adjustBill', 'editBill', 'correctPayment', 'shareSalesReceipts',
      'viewPayments', 'collectPayment', 'viewQuotes', 'editQuotes', 'changeQuoteStatus', 'shareQuotes', 'convertQuotes',
      'viewSalesOrders', 'editSalesOrders', 'changeSalesOrderStatus'],
  },
  'Inventory Clerk': {
    sales: 'none',
    actions: ['viewProducts', 'viewCategories', 'viewBrands', 'viewCollections', 'viewBoxes', 'viewStock', 'viewStockAdjustments', 'recordStockAdjustments'],
  },
  'Purchasing Clerk': {
    sales: 'none',
    actions: ['viewProducts', 'editProducts', 'viewCategories', 'viewBrands', 'viewDistributors',
      'viewPurchaseOrders', 'editPurchaseOrders', 'viewPurchaseReturns', 'editPurchaseReturns'],
  },
  'Service Desk': {
    sales: 'none',
    actions: ['viewAfterSales', 'manageServiceJobs', 'manageServiceUnits', 'viewServicePlans', 'viewServiceCatalog'],
  },
  'Report Viewer': {
    sales: 'none',
    actions: ['viewDailyReport', 'viewSummaryReport', 'viewProfitReport', 'viewAccountsReport', 'viewGstReport', 'viewOnlineReport', 'viewStaffReport', 'viewDashboard'],
  },
  ...Object.fromEntries(staffAppSettings.flatMap(app => {
    if (!('presets' in app.staff)) return []
    const presets = app.staff.presets as Readonly<Record<string, { actions: readonly AppPermission[] }>>
    return Object.entries(presets).map(([name, preset]) => [name, {
      sales: 'none', inheritErp: true, apps: [app.id], actions: [...preset.actions],
    } satisfies SalesAccess])
  })),
}

export const recurringActionPermissions = {
  pause: 'pauseRecurring', resume: 'pauseRecurring', generate: 'generateRecurring', issue: 'issueRecurring',
} as const satisfies Record<string, SalesAction>

export const retainerActionPermissions = {
  sent: 'sendRetainers', void: 'voidRetainers', collect: 'collectRetainers',
  apply: 'applyRetainers', refund: 'refundRetainers', unapply: 'reverseRetainers',
} as const satisfies Record<string, SalesAction>

export function normalizeSalesAccess(input: unknown): SalesAccess {
  const value = input as Partial<SalesAccess> | null
  if (!value || (value.sales !== 'none' && value.sales !== 'own' && value.sales !== 'branch') ||
      !Array.isArray(value.actions) || value.actions.some(action => !salesActionKeys.includes(action)) ||
      (value.apps !== undefined && (!Array.isArray(value.apps) || value.apps.some(app => !staffAccessApps.includes(app)))) ||
      (value.inheritErp !== undefined && typeof value.inheritErp !== 'boolean')) {
    throw new Error('Select valid ERP permissions.')
  }
  return { sales: value.sales, actions: salesActionKeys.filter(action => value.actions!.includes(action)),
    ...(value.apps?.length ? { apps: staffAccessApps.filter(app => value.apps!.includes(app)) } : {}),
    ...(value.inheritErp ? { inheritErp: true } : {}),
  }
}

export function assignedErpAccess(policy: ErpAccessPolicy | undefined, userId: string): SalesAccess | null {
  const profileId = policy?.profileAssignments?.[userId]
  if (profileId) return policy?.profiles?.[profileId]?.access ?? { sales: 'none', actions: [], apps: [...staffAccessApps] }
  return policy?.assignments?.[userId] ?? null
}

export function billingAccessActions(payload: {
  billingMode?: string; paymentMethod?: string; splitPayments?: unknown; creditUserId?: string;
  returnAmt?: unknown; adjustment?: unknown; entries?: { create?: unknown };
}): SalesAction[] {
  const invoice = payload.billingMode === 'invoice'
  const required: SalesAction[] = [invoice ? 'issueInvoice' : 'payNow']
  if (!invoice && (payload.paymentMethod === 'Credit' || payload.creditUserId ||
      (Array.isArray(payload.splitPayments) && payload.splitPayments.some(part => part?.method === 'Credit')))) {
    required.push('sellOnCredit')
  }
  if (Number(payload.returnAmt ?? 0) !== 0 ||
      (Array.isArray(payload.entries?.create) && payload.entries.create.some(row => row?.return))) {
    required.push('processReturn')
  }
  if (Number(payload.adjustment ?? 0) !== 0) required.push('adjustBill')
  return required
}
