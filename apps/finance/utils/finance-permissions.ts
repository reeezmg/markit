const sections = {
  accounts: { view: 'View chart, account details and sub-accounts', edit: 'Manage accounts and sub-accounts' },
  transactions: { view: 'View account transactions' },
  partyAccounts: { view: 'View party statements and vouchers' },
  money: { view: 'View receipts and payments', edit: 'Record and edit receipts or payments', reverse: 'Withdraw, remove or reverse receipts and payments' },
  transfers: { view: 'View account transfers', edit: 'Record, edit or remove account transfers' },
  opening: { view: 'View opening balances', post: 'Post opening balances' },
  bulk: { view: 'Open bulk account updates', edit: 'Apply bulk account updates' },
  ecommerce: { view: 'View ecommerce accounting', edit: 'Configure ecommerce posting', post: 'Post ecommerce events' },
  journals: { view: 'View manual journals', edit: 'Create, edit and withdraw journal drafts', post: 'Approve and post journals', reverse: 'Reverse posted journals' },
  templates: { view: 'View journal templates', edit: 'Manage journal templates' },
  recurring: { view: 'View recurring journals', edit: 'Manage recurring journals', post: 'Generate recurring journals' },
  reverse: { view: 'View journal reversals' },
  credits: { view: 'View journal credits' },
  adjustments: { view: 'View year-end adjustments', edit: 'Create year-end adjustments' },
  years: { view: 'View fiscal years and close checklist', prepare: 'Prepare and review a fiscal year', close: 'Close a financial year', reopen: 'Reopen a closed financial year' },
  budgets: { view: 'View budgets', edit: 'Create budgets', compare: 'View budget versus actual' },
  locks: { view: 'View transaction locks', edit: 'Lock or unlock accounting transactions' },
  currency: { view: 'View currency adjustments', edit: 'Create currency adjustment drafts', post: 'Post currency adjustments' },
  assets: { view: 'View fixed assets', edit: 'Create fixed assets' },
  assetCategories: { view: 'View fixed asset categories', edit: 'Manage fixed asset categories' },
  depreciation: { view: 'View depreciation', post: 'Post depreciation' },
  disposal: { view: 'View asset disposals', post: 'Dispose of assets' },
  contacts: { view: 'View financial contacts', edit: 'Manage financial contacts' },
  projects: { view: 'View accounting projects', edit: 'Manage accounting projects' },
  engagements: { view: 'View client engagements', edit: 'Manage client engagements' },
  preferences: { view: 'View accounting preferences', edit: 'Change accounting preferences' },
  settings: { view: 'View account mappings and banking settings', edit: 'Change account mappings and banking settings' },
  investments: { view: 'View investments and investor balances', edit: 'Manage investor records and terms', capital: 'Post investment capital or share movements', distribute: 'Approve and post profit allocations', payout: 'Post profit payouts', reverse: 'Reverse investment events', settings: 'Manage investment settings' },
  loans: { view: 'View loans and repayment history', edit: 'Create, validate or update loans', post: 'Post scheduled loan entries', repay: 'Record and settle loan repayments', reverse: 'Reverse repayments or cancel loans', settings: 'Manage lending settings' },
  archives: { view: 'View historical account and loan records' },
  statements: { view: 'View statement batches and bank choices', edit: 'Upload, classify and edit bank statements', post: 'Post statement rows and batches' },
  distributors: { view: 'View distributor accounting', edit: 'Map distributor accounts and import balances' },
  payroll: { view: 'View payroll accounting', edit: 'Configure payroll accounting' },
} as const
type Section = keyof typeof sections
export type FinancePermission = { [S in Section]: `finance.${S}.${keyof typeof sections[S] & string}` }[Section]
export const financePermissions = Object.fromEntries(Object.entries(sections).flatMap(([section, actions]) =>
  Object.entries(actions).map(([action, label]) => [`finance.${section}.${action}`, label]))) as Record<FinancePermission, string>
export const financePermissionKeys = Object.keys(financePermissions) as FinancePermission[]
export function legacyFinancePermissions(role: string) {
  return ['admin', 'manager', 'accountant'].includes(role)
    ? financePermissionKeys.filter(action => (role === 'admin' || !['finance.years.reopen', 'finance.preferences.edit'].includes(action)) &&
      (role !== 'accountant' || action !== 'finance.years.close'))
    : []
}
export function financeManagementAction(resource: string) { return managementRules[resource]?.[1] }
function needs<S extends Section>(section: S, ...actions: (keyof typeof sections[S])[]): FinancePermission[] {
  return [`finance.${section}.view`, ...actions.map(action => `finance.${section}.${String(action)}`)] as FinancePermission[]
}
const views: Record<string, FinancePermission[]> = {
  'chart-of-accounts': needs('accounts'), 'account-details': needs('accounts'), 'sub-accounts': needs('accounts'),
  money: needs('money'), 'account-transactions': needs('transactions'), 'party-accounts': needs('partyAccounts'),
  'account-transfers': needs('transfers'), 'opening-balances': needs('opening'),
  'bulk-updates': needs('bulk'), ecommerce: needs('ecommerce'), 'manual-journals': needs('journals'),
  'journal-templates': needs('templates'), 'recurring-journals': needs('recurring'), 'reverse-journals': needs('reverse'),
  'journal-credits': needs('credits'), 'thirteenth-month': needs('adjustments'), 'year-end-closing': needs('years'),
  budgets: needs('budgets'), 'budget-actual': needs('budgets', 'compare'), 'transaction-locking': needs('locks'),
  'base-currency': needs('currency'), 'currency-adjustments': needs('currency'), 'fixed-assets': needs('assets'),
  'asset-categories': needs('assetCategories'), depreciation: needs('depreciation'), 'asset-disposal': needs('disposal'),
  contacts: needs('contacts'), projects: needs('projects'), 'manage-clients': needs('engagements'),
  preferences: needs('preferences'), settings: needs('settings'),
}
export function financePageActions(path: string): FinancePermission[] | undefined {
  const [, root, section, detail] = path.replace(/\/$/, '').split('/')
  if (root === 'accountant') {
    if (section === 'investors') return needs('investments')
    if (section === 'manual-journals' && detail) return needs('journals', 'edit')
    return views[section ?? 'chart-of-accounts']
  }
  if (root === 'loans') return section === 'history' ? needs('archives') : section === 'settings' ? needs('loans', 'settings') : needs('loans')
  if (root === 'investments') {
    if (section === 'loans') return detail === 'history' ? needs('archives') : needs('loans')
    return section === 'settings' ? needs('investments', 'settings') : needs('investments')
  }
  if (root === 'accounts') return needs('archives')
  if (root === 'statement') return needs('statements')
}
const managementRules: Record<string, FinancePermission[]> = {
  'account-details': needs('accounts'), 'sub-accounts': needs('accounts'),
  'account-transactions': needs('transactions'), 'journal-credits': needs('credits'), 'reverse-journals': needs('reverse'),
  'journal-templates': needs('templates', 'edit'), 'recurring-journals': needs('recurring', 'edit'),
  budgets: needs('budgets', 'edit'), 'transaction-locks': needs('locks', 'edit'),
  'opening-balances': needs('opening', 'post'), 'asset-categories': needs('assetCategories', 'edit'),
  'fixed-assets': needs('assets', 'edit'), depreciation: needs('depreciation'),
  'asset-disposals': needs('disposal'), 'currency-adjustments': needs('currency', 'edit'),
  'thirteenth-month-journals': needs('adjustments', 'edit'), preferences: needs('preferences', 'edit'),
  clients: needs('engagements', 'edit'), 'bulk-update': needs('bulk', 'edit'),
}
export type FinanceApiRule = { all: FinancePermission[]; any?: FinancePermission[] }
export function financeApiRule(method: string, path: string, payload?: any): FinanceApiRule | undefined {
  const read = method === 'GET' || method === 'HEAD'
  const [resource, entry, operation] = path.split('/').filter(Boolean)
  const rule = (all: FinancePermission[]): FinanceApiRule => ({ all })
  if (resource === 'accountant-management') {
    if (read && entry === 'bootstrap') return { all: [], any: [...Object.values(managementRules).map(actions => actions[0]!),
      'finance.bulk.view'] }
    if (operation === 'actual' && entry === 'budgets') return rule(needs('budgets', 'compare'))
    if (operation === 'generate' && entry === 'recurring-journals') return rule(needs('recurring', 'post'))
    if (operation === 'publish' && entry === 'currency-adjustments') return rule(needs('currency', 'post'))
    if (operation === 'depreciate' && entry === 'fixed-assets') return rule(needs('depreciation', 'post'))
    if (operation === 'dispose' && entry === 'fixed-assets') return rule(needs('disposal', 'post'))
    const actions = managementRules[entry ?? '']
    return actions ? rule(read ? actions.slice(0, 1) : actions) : undefined
  }
  switch (resource) {
    case 'accounting-accounts':
      if (read && !operation) return { all: [], any: ['finance.accounts.view', 'finance.journals.view', 'finance.money.view', 'finance.transfers.view', 'finance.settings.view', 'finance.investments.view', 'finance.loans.view', 'finance.ecommerce.view', 'finance.bulk.view'] }
      return rule(read ? needs('accounts') : needs('accounts', 'edit'))
    case 'manual-journals':
      return rule(read ? needs('journals') : operation === 'reverse' ? needs('journals', 'reverse') :
        ['publish', 'approve'].includes(operation ?? '') || String(payload?.status).toUpperCase() === 'PUBLISHED' ? needs('journals', 'post') : needs('journals', 'edit'))
    case 'account-transfers': return rule(read ? needs('transfers') : needs('transfers', 'edit'))
    case 'money': return rule(read ? needs('money') : method === 'DELETE' || operation ? needs('money', 'reverse') : needs('money', 'edit'))
    case 'party-accounts':
      if (entry === 'entry-options' && read) return {
        all: [...needs('partyAccounts'), ...needs('journals')],
        any: ['finance.journals.edit', 'finance.journals.post'],
      }
      if (entry === 'entries' && method === 'POST') return rule([
        ...needs('partyAccounts'), ...needs('journals', payload?.status === 'PUBLISHED' ? 'post' : 'edit'),
      ])
      return read ? rule(needs('partyAccounts')) : undefined
    case 'parties': return rule(read ? needs('contacts') : needs('contacts', 'edit'))
    case 'projects': return rule(read ? needs('projects') : needs('projects', 'edit'))
    case 'ecommerce': return rule(read ? needs('ecommerce') : operation === 'events' || path.endsWith('/events') ? needs('ecommerce', 'post') : needs('ecommerce', 'edit'))
    case 'account-settings':
      if (entry === 'investment-defaults') return { all: [], any: [
        'finance.investments.settings', 'finance.loans.settings',
      ] }
      if (entry === 'loans') return rule(read ? needs('loans') : needs('loans', 'settings'))
      if (entry === 'investments' && !read) return rule(needs('investments', 'settings'))
      if (entry === 'defaults' && read) return { all: [], any: [...financePermissionKeys.filter(action => action.endsWith('.view'))] }
      return rule(read ? needs('settings') : needs('settings', 'edit'))
    case 'financial-years':
      return rule(read ? needs('years') : operation === 'close' ? needs('years', 'close') : operation === 'reopen' ? needs('years', 'reopen') : needs('years', 'prepare'))
    case 'investor-profits':
      return rule(entry === 'settings' ? needs('investments', 'settings') : entry === 'approve' ? needs('investments', 'distribute') : needs('investments'))
    case 'investors':
      if (entry === 'share-settings') return rule(read ? needs('investments') : needs('investments', 'settings'))
      if (read) return rule(needs('investments'))
      if (operation === 'reverse') return rule(needs('investments', 'reverse'))
      if (operation === 'events') return rule(payload?.kind === 'PROFIT_PAY' ? needs('investments', 'payout') :
        payload?.kind === 'PROFIT_ALLOCATE' ? needs('investments', 'distribute') : needs('investments', 'capital'))
      return rule(needs('investments', 'edit'))
    case 'loans':
      return rule(read || entry === 'preview' ? needs('loans') : operation === 'pay' || operation === 'settle' ? needs('loans', 'repay') :
        operation === 'reverse-payment' || operation === 'cancel' ? needs('loans', 'reverse') :
        operation === 'post-due' ? needs('loans', 'post') : needs('loans', 'edit'))
    case 'distributors': return rule(read ? needs('distributors') : needs('distributors', 'edit'))
    case 'users': return rule(read ? needs('payroll') : needs('payroll', 'edit'))
  }
}

export function financeStatementActions(path: string, method: string) {
  if (method === 'GET' || method === 'HEAD') return needs('statements')
  return /\/execute(?:-row)?$/.test(path) ? needs('statements', 'post') : needs('statements', 'edit')
}

