import type { SidebarLink } from '~/utils/sidebar-navigation'
import type { SalesAccess, SalesAction } from './sales-access'

const pageActions: Record<string, readonly SalesAction[]> = {
  '/erp/party': ['viewParties'],
  '/dashboard': ['viewDashboard'],
  '/erp/billing': ['payNow', 'issueInvoice'],
  '/erp/online': ['viewOnlineSales'],
  '/offline': ['viewOfflineSales'],
  '/order/pickup': ['viewOrderPickups'],
  '/order/ndr': ['viewDeliveryExceptions'],
  '/order/returns': ['viewOrderReturns'],
  '/order/exchange': ['viewOrderExchanges'],
  '/order/requests': ['viewOrderRequests'],
  '/erp/quotes': ['viewQuotes'],
  '/erp/sales-orders': ['viewSalesOrders'],
  '/erp/recurring-invoices': ['viewRecurring'],
  '/erp/retainer-invoices': ['viewRetainers'],
  '/erp/payments': ['viewPayments'],
  '/erp/accounts': ['viewCredit'],
  '/erp/expenses': ['viewExpenses'],
  '/erp/recurring-expenses': ['viewRecurringExpenses'],
  '/after-sales': ['viewAfterSales'],
  '/after-sales/items': ['viewServiceCatalog'],
  '/after-sales/maintenance': ['viewServicePlans'],
  '/after-sales/warranty': ['viewServicePlans'],
  '/after-sales/guarantee': ['viewServicePlans'],
  '/reports/daily': ['viewDailyReport'],
  '/reports/summary': ['viewSummaryReport'],
  '/reports/profit': ['viewProfitReport'],
  '/reports/accounts': ['viewAccountsReport'],
  '/reports/gst': ['viewGstReport'],
  '/reports/online': ['viewOnlineReport'],
  '/reports/users': ['viewStaffReport'],
  '/products': ['viewProducts'],
  '/products/categories': ['viewCategories'],
  '/products/brands': ['viewBrands'],
  '/products/collections': ['viewCollections'],
  '/products/dimensions': ['viewBoxes'],
  '/products/stocks': ['viewStock'],
  '/products/stock-adjustment': ['viewStockAdjustments'],
  '/products/transfers': ['viewStockTransfers'],
  '/distributor': ['viewDistributors'],
  '/distributor/purchaseOrder': ['viewPurchaseOrders'],
  '/distributor/purchase-return': ['viewPurchaseReturns'],
  '/distributor/payments': ['viewDistributorPayments'],
  '/coupon': ['viewCoupons'],
  '/erp/settings': ['manageBillingPricing', 'manageProductSettings', 'manageErpWorkflows', 'manageErpAccounts',
    'managePrinterSettings', 'manageNumbering', 'manageCustomerProductNumbering', 'manageSalesPreferences',
    'manageQuotePreferences', 'manageSalesOrderPreferences'],
}

export function erpDirectPageActions(path: string, purchaseOrderFlow: boolean): readonly SalesAction[] | undefined {
  if (path === '/erp/party') return pageActions[path]
  if (['/order/pickup', '/order/ndr', '/order/returns', '/order/exchange', '/order/requests'].includes(path)) return pageActions[path]
  if (path === '/products/purchase') return ['viewPurchaseOrders', 'editPurchaseOrders']
  if (/^\/products\/(add|edit\/[^/]+)$/.test(path)) {
    return purchaseOrderFlow
      ? ['viewProducts', 'editProducts', 'viewPurchaseOrders', 'editPurchaseOrders'] : ['viewProducts', 'editProducts']
  }
  if (/^\/products\/brands\/(add|edit\/[^/]+)$/.test(path)) return ['viewBrands', 'manageBrands']
  if (/^\/products\/categories\/(add|edit\/[^/]+)$/.test(path)) return ['viewCategories', 'manageCategories']
  if (/^\/products\/collections\/(add|edit\/[^/]+)$/.test(path)) return ['viewCollections', 'manageCollections']
  if (/^\/distributor\/(add-purchase-return|edit-purchase-return\/[^/]+)$/.test(path)) return ['viewPurchaseReturns', 'editPurchaseReturns']
  if (path === '/erp/quotes/add') return ['viewQuotes', 'editQuotes']
  if (path === '/erp/sales-orders/add') return ['viewSalesOrders', 'editSalesOrders']
  if (path === '/erp/quotes/design') return ['viewQuotes', 'manageQuotePreferences']
  if (path === '/erp/sales-orders/design') return ['viewSalesOrders', 'manageSalesOrderPreferences']
}

export function filterErpSidebar(links: SidebarLink[], access: SalesAccess, canManage: boolean): SidebarLink[] {
  function allows(path?: string) {
    if (path === '/erp/sales') return access.sales !== 'none'
    if (path === '/erp/online' && access.sales === 'none') return false
    if (path === '/erp/settings' && canManage) return true
    const actions = path && pageActions[path]
    return !actions || actions.some(action => access.actions.includes(action))
  }

  return links.flatMap(link => {
    if (!link.children) return allows(link.to) ? [link] : []
    const children = filterErpSidebar(link.children, access, canManage)
    if (!children.length) return []
    return [{ ...link, children, to: children.some(child => child.to === link.to) ? link.to : children[0].to }]
  })
}
