import { crmManager, crmStaff, type CrmKind } from './crm'

export const crmPermissions = {
  viewCrmOverview: 'View the CRM overview',
  viewCrmClients: 'View clients and leads',
  editCrmClients: 'Edit client identity, membership and CRM attributes',
  importCrmClients: 'Import client CRM attributes',
  viewCrmCommerce: 'View linked sales, orders and service history',
  viewCrmDeals: 'View deals and pipelines',
  editCrmDeals: 'Create and edit deals or move stages',
  linkCrmDocuments: 'Link sales documents to deals',
  viewCrmFunnel: 'View the sales funnel',
  viewCrmActivities: 'View tasks and activities',
  editCrmActivities: 'Create, edit and complete activities',
  viewCrmCalendar: 'View dated activities in the calendar',
  viewCrmSegments: 'View saved contact segments',
  manageCrmSegments: 'Create and remove saved segments',
  viewCrmReports: 'View forecasts and CRM reports',
  exportCrmRecords: 'Export CRM records',
  assignCrmRecords: 'Assign records to other staff',
  editCrmTeamRecords: 'Edit records owned by other staff',
  archiveCrmRecords: 'Archive and restore deals and activities',
  viewCrmSettings: 'View CRM settings',
  manageCrmSettings: 'Manage pipelines and CRM settings',
  runCrmSalesRules: 'Run CRM sales rules manually',
  viewCrmCampaigns: 'View marketing campaigns in CRM',
  manageCrmCampaigns: 'Create and manage marketing campaigns in CRM',
  sendCrmCampaigns: 'Queue marketing campaigns in CRM',
} as const

export type CrmPermission = keyof typeof crmPermissions
export const crmPermissionKeys = Object.keys(crmPermissions) as CrmPermission[]
export const crmPagePermissions: Readonly<Record<string, CrmPermission>> = {
  '': 'viewCrmOverview', overview: 'viewCrmOverview',
  clients: 'viewCrmClients', leads: 'viewCrmClients', deals: 'viewCrmDeals',
  funnel: 'viewCrmFunnel', activities: 'viewCrmActivities', calendar: 'viewCrmCalendar',
  segments: 'viewCrmSegments', reports: 'viewCrmReports', settings: 'viewCrmSettings',
  campaigns: 'viewCrmCampaigns',
}

export const crmRecordPermissions: Record<CrmKind, { view: CrmPermission; edit: CrmPermission }> = {
  clients: { view: 'viewCrmClients', edit: 'editCrmClients' },
  deals: { view: 'viewCrmDeals', edit: 'editCrmDeals' },
  activities: { view: 'viewCrmActivities', edit: 'editCrmActivities' },
}

const managerPermissions: readonly CrmPermission[] = [
  'viewCrmFunnel', 'viewCrmReports', 'assignCrmRecords', 'editCrmTeamRecords', 'archiveCrmRecords',
  'manageCrmSegments', 'viewCrmSettings', 'manageCrmSettings', 'runCrmSalesRules', 'viewCrmCampaigns',
  'manageCrmCampaigns', 'sendCrmCampaigns',
]
export function legacyCrmPermissions(role: string) {
  if (!crmStaff(role)) return []
  return crmPermissionKeys.filter(action => crmManager(role) || !managerPermissions.includes(action))
}
