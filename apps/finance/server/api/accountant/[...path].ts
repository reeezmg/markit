import { createError, defineEventHandler, getQuery, getRequestURL, readBody, setResponseStatus } from 'h3';
import { ZodError } from 'zod';
import { useCompanyRequestSession } from '../../../../../server/utils/companyRequestScope';
import { runAccountant, logActivity } from '../../features/accountant/shared/context';
import { accountingAccountRouter } from '../../features/accountant/shared/accounts';
import { manualJournalRouter } from '../../features/accountant/shared/journals';
import { accountTransferRouter } from '../../features/accountant/shared/transfers';
import { accountantManagementRouter } from '../../features/accountant/shared/management';
import { directoryRouter } from '../../features/accountant/shared/directories';
import { rbac } from '../../features/accountant/shared/router';
import { distributorAccountingRouter } from '../../features/accountant/shared/distributors';
import { moneyRouter } from '../../features/accountant/shared/money';
import { investorRouter } from '../../features/accountant/shared/investors';
import { investorProfitRouter } from '../../features/accountant/shared/investor-profits';
import { loanRouter } from '../../features/accountant/shared/loans';
import { userAccountingRouter } from '../../features/accountant/shared/users';
import { erpAccountingRouter } from '../../features/accountant/shared/erp';
import { ecommerceAccountingRouter } from '../../features/accountant/shared/ecommerce';
import { accountSettingsRouter } from '../../features/accountant/shared/account-settings';
import { financialYearRouter } from '../../features/accountant/shared/financial-years';
import { partyAccountsRouter } from '../../features/accountant/shared/party-accounts';
import { financeApiRule } from '../../../utils/finance-permissions';
import { requireSalesAction, readSalesGrants } from '~/apps/erp/server/features/erp/billing/sales-access';

export default defineEventHandler(async event => {
  const session = await useCompanyRequestSession(event);
  const user = { companyId: session.data.companyId, userId: session.data.id, role: session.data.role };
  const req = { user, financeAuthorized: false, body: ['GET', 'HEAD'].includes(event.method) ? {} : await readBody(event), query: getQuery(event), params: {} };
  let result: unknown;
  const res = { json: (data: any) => { result = data; return res; }, status: (code: number) => { setResponseStatus(event, code); return res; } };
  const path = getRequestURL(event).pathname.replace(/^\/api\/accountant\/?/, '');
  const [resource, ...parts] = path.split('/');
  const read = ['GET', 'HEAD'].includes(event.method);
  const segments = parts.filter(Boolean);
  if (resource === 'erp' && read && segments.length === 2 && segments[0] === 'customers') {
    await requireSalesAction(event, user.companyId, 'viewCredit', 'viewCreditLedger');
  } else if (resource === 'erp' && (read || event.method === 'PUT') && !segments.length) {
    await requireSalesAction(event, user.companyId, 'manageErpAccounts');
  } else if (resource === 'erp' && event.method === 'POST' && segments.length === 1 && segments[0] === 'enable') {
    await requireSalesAction(event, user.companyId, 'manageErpAccounts', 'enableErpAccounting');
  } else {
    const grant = (await readSalesGrants(event, [user.companyId])).get(user.companyId);
    if (!grant) throw createError({ statusCode: 403, statusMessage: 'Finance membership is required in this branch.' });
    user.role = grant.role;
    if (grant.apps?.includes('finance')) {
      const rule = financeApiRule(event.method, path, req.body);
      if (!rule || !rule.all.every(action => grant.actions.includes(action)) ||
          (rule.any && !rule.any.some(action => grant.actions.includes(action)))) {
        throw createError({ statusCode: 403, statusMessage: 'Your Finance permissions do not allow this action in this branch.' });
      }
      req.financeAuthorized = true;
    } else {
      await rbac('ACCOUNT', 'READ')(req, res);
    }
  }
  const routes = { 'financial-years': financialYearRouter, 'account-settings': accountSettingsRouter, 'accounting-accounts': accountingAccountRouter, 'manual-journals': manualJournalRouter,
    'account-transfers': accountTransferRouter, 'accountant-management': accountantManagementRouter, 'investor-profits': investorProfitRouter, 'party-accounts': partyAccountsRouter,
    parties: directoryRouter, projects: directoryRouter, loans: loanRouter, distributors: distributorAccountingRouter, erp: erpAccountingRouter, ecommerce: ecommerceAccountingRouter, users: userAccountingRouter, money: moneyRouter, investors: investorRouter };
  const router = routes[resource as keyof typeof routes];
  if (!router) throw createError({ statusCode: 404 });
  try {
    await runAccountant(user, async () => {
      await router.dispatch(event.method, resource === 'parties' || resource === 'projects' ? `/${resource}` : `/${parts.join('/')}`, req, res);
      if (!['GET', 'HEAD'].includes(event.method)) await logActivity({ ...user,
        action: event.method, resource, resourceId: parts.join('/') || (result as any)?.id || '', meta: {} });
    }, { readOnly: ['GET', 'HEAD'].includes(event.method), lockCompany: resource === 'users' && !['GET', 'HEAD'].includes(event.method), ...(['investor-profits', 'loans'].includes(resource) ? { transactionTimeoutMs: 120000 } : {}) });
    return result;
  } catch (error: any) {
    if (error instanceof ZodError) throw createError({ statusCode: 400, statusMessage: error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ') });
    if (error.code === 'P2002') throw createError({ statusCode: 409, statusMessage: 'A record with this name, code or posting period already exists' });
    if (error.code === 'P2025') throw createError({ statusCode: 404, statusMessage: 'Accounting record not found' });
    throw error;
  }
});
