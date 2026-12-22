export const accountantSections = [
  { id: 'accounts', label: 'Accounts', icon: 'i-heroicons-book-open', links: [
    ['chart-of-accounts', 'Chart of accounts'], ['account-details', 'Account details'], ['sub-accounts', 'Sub-accounts'],
    ['money', 'Receive / Pay money'], ['account-transactions', 'Account transactions'], ['account-transfers', 'Transfers'], ['opening-balances', 'Opening balances'], ['bulk-updates', 'Bulk updates'],
    ['ecommerce', 'Ecommerce accounting'],
  ] },
  { id: 'party-accounts', label: 'Party accounts', icon: 'i-heroicons-user-group', standalone: true, links: [
    ['party-accounts', 'Party accounts'],
  ] },
  { id: 'journals', label: 'Journals', icon: 'i-heroicons-document-text', links: [
    ['manual-journals', 'Manual journals'], ['journal-templates', 'Journal templates'], ['recurring-journals', 'Recurring journals'],
    ['reverse-journals', 'Reverse journals'], ['journal-credits', 'Journal credits'], ['thirteenth-month', 'Year-end adjustments'],
  ] },
  { id: 'planning-controls', label: 'Planning and controls', icon: 'i-heroicons-adjustments-horizontal', links: [
    ['year-end-closing', 'Year-end closing'],
    ['budgets', 'Budgets'], ['budget-actual', 'Budget versus actual'], ['transaction-locking', 'Transaction locking'],
    ['base-currency', 'Base-currency adjustments'], ['currency-adjustments', 'Currency adjustments'],
  ] },
  { id: 'fixed-assets', label: 'Fixed assets', icon: 'i-heroicons-building-office', links: [
    ['fixed-assets', 'Fixed assets'], ['asset-categories', 'Asset categories'], ['depreciation', 'Depreciation'], ['asset-disposal', 'Asset disposal'],
  ] },
  { id: 'setup', label: 'Setup', icon: 'i-heroicons-cog-6-tooth', links: [
    ['contacts', 'Contacts'], ['projects', 'Projects'], ['manage-clients', 'Client engagements'], ['preferences', 'Preferences'],
  ] },
];
