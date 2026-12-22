import { erpSettings } from '../apps/erp/settings.manifest'
import { crmSettings } from '../apps/crm/settings.manifest'
import { storefrontSettings } from '../apps/storefront/settings.manifest'
import { financeSettings } from '../apps/finance/settings.manifest'
import { payrollSettings } from '../apps/payroll/settings.manifest'
import { connectSettings } from '../apps/connect/settings.manifest'
import { rentalsSettings } from '../apps/rentals/settings.manifest'
import type { AppSettings } from './app-settings-contract'

export const appSettings = [erpSettings, crmSettings, storefrontSettings, financeSettings,
  payrollSettings, connectSettings, rentalsSettings] as const

type RegisteredApp = typeof appSettings[number]
type StaffManifest = Extract<RegisteredApp, { staff: unknown }>
type PermissionKey<T> = T extends StaffManifest ? keyof T['staff']['permissions'] : never

export type RegisteredAppId = RegisteredApp['id']
export type StaffAccessApp = StaffManifest['id']
export type AppPermission = PermissionKey<StaffManifest>

export const staffAppSettings = appSettings.filter((app): app is StaffManifest => 'staff' in app)
export const sidebarAppSettings = [...appSettings].sort((left, right) => left.sidebar.order - right.sidebar.order)
export const appSidebar = Object.fromEntries(appSettings.map(app => [app.id, app.sidebar])) as Record<RegisteredAppId, AppSettings['sidebar']>
