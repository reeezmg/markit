import { defineAppSettings } from '../../utils/app-settings-contract'
import { financePermissionKeys, financePermissions, legacyFinancePermissions } from './utils/finance-permissions'

export const financeSettings = defineAppSettings({
  id: 'finance',
  sidebar: {
    label: 'Finance',
    icon: 'i-heroicons-banknotes',
    order: 20,
    defaultEnabled: true,
    matchesRoute: path => /^\/(accountant|accounts|investments|loans)(\/|$)/.test(path),
    matchesLegacyErpPage: path => /^\/(accountant|accounts|investments|loans)(\/|$)/.test(path),
  },
  staff: {
    label: 'Finance',
    permissions: financePermissions,
    groups: {
      'Finance · Accounts': financePermissionKeys.filter(action => /^finance\.(accounts|transactions|partyAccounts|money|transfers|opening|bulk|ecommerce)\./.test(action)),
      'Finance · Journals and year end': financePermissionKeys.filter(action => /^finance\.(journals|templates|recurring|reverse|credits|adjustments|years)\./.test(action)),
      'Finance · Planning and assets': financePermissionKeys.filter(action => /^finance\.(budgets|locks|currency|assets|assetCategories|depreciation|disposal)\./.test(action)),
      'Finance · Setup and statements': financePermissionKeys.filter(action => /^finance\.(contacts|projects|engagements|preferences|settings|archives|statements|distributors|payroll)\./.test(action)),
      'Finance · Investments and loans': financePermissionKeys.filter(action => /^finance\.(investments|loans)\./.test(action)),
    },
    roleDefaults: legacyFinancePermissions,
    presets: {
      'Finance Reviewer': { actions: financePermissionKeys.filter(action => action.endsWith('.view') || action === 'finance.budgets.compare') },
      'Finance Clerk': { actions: ['finance.accounts.view', 'finance.transactions.view', 'finance.journals.view', 'finance.journals.edit',
          'finance.money.view', 'finance.partyAccounts.view', 'finance.statements.view', 'finance.statements.edit'] },
    },
  },
})
