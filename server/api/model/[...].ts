import { enhance } from '@zenstackhq/runtime' 
import { createEventHandler } from '@zenstackhq/server/nuxt';
import { prisma } from '~/server/prisma';
import type { UserRole } from '@prisma/client';
import { authorizedCompanyIds } from '~/server/utils/companyRequestScope';
import { scopeOrganizationModelReads } from '~/server/utils/organizationModelScope';
import { readSalesGrants, salesAccessKey, type SalesGrant } from '~/apps/erp/server/features/erp/billing/sales-access';
import type { SalesAction } from '~/apps/erp/features/erp/shared/utils/sales-access';

import { storefrontPreferenceActions, storefrontPreferenceSections } from '~/apps/storefront/utils/storefront-permissions';

const protectedStorefrontPreferences = Object.keys(storefrontPreferenceSections) as (keyof typeof storefrontPreferenceSections)[];
const storefrontDataActions: Record<string, SalesAction> = {
    EcommOrder: 'storefront.orders.view', EcommOrderStatusHistory: 'storefront.orders.view',
    Trynbuy: 'storefront.bookings.view', TrynbuyCartItem: 'storefront.bookings.view', TrynbuyReturnedItem: 'storefront.bookings.view',
    EcommFaq: 'storefront.faq.view', EcommBlog: 'storefront.blogs.view', EcommGallery: 'storefront.gallery.view',
    EcommFeedback: 'storefront.feedback.view', EcommProductReview: 'storefront.reviews.view',
    EcommContactMessage: 'storefront.messages.view', EcommCrmActivity: 'storefront.customers.view',
    EcommMarketingCampaign: 'storefront.marketing.view', EcommMarketingAutomation: 'storefront.marketing.view',
    EcommMarketingAudit: 'storefront.marketing.view', EcommMarketingJob: 'storefront.marketing.view',
    EcommCheckout: 'storefront.orders.view', EcommPaymentIntent: 'storefront.orders.view', EcommPaymentVerification: 'storefront.orders.view',
    EcommCart: 'storefront.customers.view', EcommWishlist: 'storefront.customers.view',
};

const erpNumberingFields = new Set([
    'billPrefix', 'expensePrefix', 'distributorPrefix', 'distributorPaymentPrefix', 'distributorCreditPrefix',
    'clientPrefix', 'userPrefix', 'accountPrefix', 'quotePrefix', 'salesOrderPrefix',
    'billCounter', 'expenseCounter', 'distributorCounter', 'distributorPaymentCounter', 'distributorCreditCounter',
    'accountCounter', 'quoteCounter', 'salesOrderCounter',
]);

function erpModelActions(model: string, operation: string, args?: any): SalesAction[] | undefined {
    const write = /^(create|update|upsert|delete)/.test(operation);
    if (model === 'Company' && write) {
        const fields = [...Object.keys(args?.data ?? args?.create ?? {}), ...Object.keys(args?.update ?? {})];
        const actions = new Set<SalesAction>();
        for (const field of fields) {
            if (erpNumberingFields.has(field)) actions.add('manageNumbering');
            if (['isTaxIncluded', 'isCostIncluded', 'isAiImage', 'pointsValue'].includes(field)) actions.add('manageBillingPricing');
            if (['productinput', 'variantinput'].includes(field)) actions.add('manageProductSettings');
            if (field === 'printerLabelSize') actions.add('managePrinterSettings');
        }
        if (actions.size) return [...actions];
    }
    if (model === 'Account') {
        if (operation.startsWith('delete')) return ['viewCredit', 'deleteCredit'];
        if (/^(create|update|upsert)/.test(operation)) return ['viewCredit', 'editCredit'];
        return ['viewCredit'];
    }
    if (['Quote','QuoteItem','QuoteCustomFieldValue'].includes(model)) return ['viewQuotes'];
    if (['SalesOrder','SalesOrderItem'].includes(model)) return ['viewSalesOrders'];
    if (['RecurringInvoice','RecurringInvoiceOccurrence'].includes(model)) return ['viewRecurring'];
    if (['RetainerInvoice','RetainerEvent'].includes(model)) return ['viewRetainers'];
    if (model === 'Expense') return ['viewExpenses'];
    if (['RecurringExpense', 'RecurringExpenseOccurrence'].includes(model)) return ['viewRecurringExpenses'];
    if (['ProductInput', 'VariantInput', 'ProductCustomField'].includes(model) && write) return ['manageProductSettings'];
    if (['Product', 'Variant'].includes(model)) {
        if (operation.startsWith('delete')) return ['viewProducts', 'deleteProducts'];
        return write ? ['viewProducts', 'editProducts'] : ['viewProducts'];
    }
    if (model === 'Item') return write ? ['viewStock', 'adjustStock'] : ['viewProducts'];
    if (['Category', 'Subcategory'].includes(model)) return write ? ['viewCategories', 'manageCategories'] : ['viewCategories'];
    if (model === 'Brand') return write ? ['viewBrands', 'manageBrands'] : ['viewBrands'];
    if (model === 'Collection') return write ? ['viewCollections', 'manageCollections'] : ['viewCollections'];
    if (model === 'ShippingBox') return write ? ['viewBoxes', 'manageBoxes'] : ['viewBoxes'];
    if (['Distributor', 'DistributorCompany'].includes(model)) {
        if (operation.startsWith('delete')) return ['viewDistributors', 'deleteDistributors'];
        return write ? ['viewDistributors', 'editDistributors'] : ['viewDistributors'];
    }
    if (model === 'DistributorCredit') return write ? ['viewDistributors', 'manageDistributorCredits'] : ['viewDistributors'];
    if (model === 'PurchaseOrder') {
        if (operation.startsWith('delete')) return ['viewPurchaseOrders', 'deletePurchaseOrders'];
        return write ? ['viewPurchaseOrders', 'editPurchaseOrders'] : ['viewPurchaseOrders'];
    }
    if (['PurchaseReturn', 'PurchaseReturnItem'].includes(model)) {
        if (operation.startsWith('delete')) return ['viewPurchaseReturns', 'deletePurchaseReturns'];
        return write ? ['viewPurchaseReturns', 'editPurchaseReturns'] : ['viewPurchaseReturns'];
    }
    if (['DistributorPayment', 'DistributorPaymentAllocation'].includes(model)) {
        if (operation.startsWith('delete')) return ['viewDistributorPayments', 'deleteDistributorPayments'];
        return write ? ['viewDistributorPayments', 'recordDistributorPayments'] : ['viewDistributorPayments'];
    }
    if (model === 'Coupon') {
        if (operation.startsWith('delete')) return ['viewCoupons', 'deleteCoupons'];
        return write ? ['viewCoupons', 'manageCoupons'] : ['viewCoupons'];
    }
    if (model === 'CouponClient') return write ? ['viewCoupons', 'assignCoupons'] : ['viewCoupons'];
    if (model === 'CouponUsage') return ['viewCoupons'];
    if (model === 'EcommPickupLocation') return write ? ['viewOrderPickups', 'managePickupLocations'] : ['viewOrderPickups'];
    if (model === 'EcommPickupRequest') return ['viewOrderPickups'];
}

function billModelScope(model: string, operation: string, grants: Map<string, SalesGrant>) {
    const write = operation.startsWith('update');
    const eligible = [...grants].filter(([, grant]) => grant.sales !== 'none' && (!write || grant.actions.includes('editBill')));
    const where = {
        OR: eligible.map(([companyId, grant]) => ({
            companyId,
            ...(grant.sales === 'own' && { userId: grant.userId }),
            ...(!grant.actions.includes('viewOnlineSales') && { isMarkit: false }),
        })),
    };
    return {
        companyIds: eligible.map(([companyId]) => companyId),
        where: model === 'Bill' ? where : model === 'Entry'
            ? { OR: [{ bill: { is: where } }, { billId: null, companyId: { in: eligible.filter(([, grant]) => grant.sales === 'branch').map(([id]) => id) } }] }
            : { bill: { is: where } },
    };
}

export default createEventHandler({
    getPrisma: async (event) => {
        const session = await requireAuthSession(event);
        const client = enhance(
            prisma,
            {
                user: session.data.id
                    ? {
                          id: session.data.id,
                          role: session.data.role as UserRole,
                      }
                    : undefined,
            },
            {
                transactionTimeout: 3000000, 
                transactionMaxWait: 3000000,
            }
        );
        const companyIds = await authorizedCompanyIds(event);
        let grantRequest: ReturnType<typeof readSalesGrants> | undefined;
        return scopeOrganizationModelReads(client, session.data.companyId, companyIds, async (model, operation, args) => {
            if (model === 'GeneralPreference') {
                const grants = await (grantRequest ??= readSalesGrants(event, companyIds));
                const write = /^(create|update|upsert|delete)/.test(operation);
                const canAccess = (companyId: string, page: typeof protectedStorefrontPreferences[number]) => {
                    const grant = grants.get(companyId);
                    return grant && (!grant.apps?.includes('storefront') ||
                        storefrontPreferenceActions(page, write).every(action => grant.actions.includes(action)));
                };
                const forms = [args?.data, args?.create, args?.update].flat().filter(Boolean);
                const newPages = forms.map(form => form.pageName?.set ?? form.pageName)
                    .filter(page => protectedStorefrontPreferences.includes(page));
                const permittedIds = companyIds.filter(id => newPages.every(page => canAccess(id, page)));
                if (operation.startsWith('create')) return { companyIds: permittedIds };
                return { companyIds: permittedIds, where: { AND: [
                    { NOT: { pageName: 'sales', key: salesAccessKey } },
                    { OR: [
                        { pageName: { notIn: protectedStorefrontPreferences } },
                        ...protectedStorefrontPreferences.map(pageName => ({
                            pageName, companyId: { in: companyIds.filter(id => canAccess(id, pageName)) },
                        })),
                    ] },
                ] } };
            }
            const storefrontView = storefrontDataActions[model];
            if (storefrontView) {
                const grants = await (grantRequest ??= readSalesGrants(event, companyIds));
                const write = /^(create|update|upsert|delete)/.test(operation);
                return { companyIds: companyIds.filter(id => {
                    const grant = grants.get(id);
                    if (!grant?.apps?.includes('storefront')) return Boolean(grant);
                    if (!grant.actions.includes(storefrontView)) return false;
                    if (!write) return true;
                    if (model === 'EcommOrder') {
                        return grant.actions.includes('storefront.orders.edit') && operation === 'update' &&
                            Object.keys(args?.data ?? {}).length === 1 && args?.data?.status === 'PACKED';
                    }
                    if (['EcommCheckout', 'EcommOrderStatusHistory', 'EcommPaymentIntent', 'EcommPaymentVerification'].includes(model) || model.startsWith('EcommMarketing')) return false;
                    return grant.actions.includes(storefrontView.replace(/\.view$/, '.edit') as SalesAction);
                }) };
            }
            if (['StatementBatch', 'StatementRow', 'StatementMapping', 'BankAccount', 'CashAccount', 'Investment', 'MoneyTransaction', 'AccountLedgerEntry', 'AccountTransfer'].includes(model)) {
                const grants = await (grantRequest ??= readSalesGrants(event, companyIds));
                const write = /^(create|update|upsert|delete)/.test(operation);
                return { companyIds: companyIds.filter(id => {
                    const grant = grants.get(id);
                    if (!grant?.apps?.includes('finance')) return Boolean(grant);
                    if (!model.startsWith('Statement')) return grant.actions.includes('finance.archives.view');
                    return grant.actions.includes('finance.statements.view') &&
                        (!write || (model === 'StatementRow' && operation === 'delete' && grant.actions.includes('finance.statements.edit')));
                }) };
            }
            if (['Client', 'CompanyClient', 'Pipeline'].includes(model)) {
                const grants = await (grantRequest ??= readSalesGrants(event, companyIds));
                const write = /^(create|update|upsert|delete)/.test(operation);
                const permitted = companyIds.filter(id => {
                    const grant = grants.get(id);
                    return grant && (!grant.apps?.includes('crm') || (grant.actions.includes('viewCrmClients') &&
                        (!write || grant.actions.includes('editCrmClients'))));
                });
                if (permitted.length === companyIds.length) return;
                // A shared identity write must originate from a branch allowed to edit it.
                if (model === 'Client' && write && !permitted.includes(session.data.companyId)) return { companyIds: [] };
                return { companyIds: permitted, ...(model === 'Client' && !operation.startsWith('create') && {
                    where: { companies: { some: { companyId: { in: permitted } } } },
                }) };
            }
            if (['Bill', 'BillHistory', 'Entry'].includes(model)) {
                return billModelScope(model, operation, await (grantRequest ??= readSalesGrants(event, companyIds)));
            }
            if (model === 'Payment' && /^(find|count|aggregate|groupBy)/.test(operation)) {
                const grants = await (grantRequest ??= readSalesGrants(event, companyIds));
                const permitted = companyIds.filter(id => grants.get(id)?.actions.some(action => action === 'viewPayments' || action === 'reversePayment'));
                return { companyIds, where: {
                    OR: [{ status: { notIn: ['POS_CREDIT_RECEIPT', 'POS_CREDIT_REVERSED'] } }, { companyId: { in: permitted } }],
                } };
            }
            if (model === 'EcommOrderRequest') {
                const grants = await (grantRequest ??= readSalesGrants(event, companyIds));
                const types = [
                    { type: 'return', companyId: { in: companyIds.filter(id => grants.get(id)?.actions.includes('viewOrderReturns')) } },
                    { type: 'exchange', companyId: { in: companyIds.filter(id => grants.get(id)?.actions.includes('viewOrderExchanges')) } },
                    { type: { notIn: ['return', 'exchange'] }, companyId: { in: companyIds.filter(id => grants.get(id)?.actions.includes('viewOrderRequests')) } },
                ];
                return { companyIds, where: { OR: types } };
            }
            const required = erpModelActions(model, operation, args);
            if (!required) return;
            const grants = await (grantRequest ??= readSalesGrants(event, companyIds));
            return { companyIds: companyIds.filter(id => required.every(action => grants.get(id)?.actions.includes(action))) };
        });
    },
});
