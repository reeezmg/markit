import type { SidebarLink } from './sidebar-navigation'

type SidebarContext = {
  session: Record<string, unknown>
  actions?: readonly string[]
  catalog: boolean
}

export type AppSettings = {
  id: string
  sidebar: {
    label: string
    icon: string
    order: number
    defaultEnabled: boolean
    allowMissingOnSave?: boolean
    matchesRoute?: (path: string, query: Record<string, unknown>) => boolean
    matchesLegacyErpPage?: (path: string) => boolean
    menu?: (context: SidebarContext) => SidebarLink[]
  }
  staff?: {
    label: string
    permissions: Readonly<Record<string, string>>
    groups: Readonly<Record<string, readonly string[]>>
    roleDefaults: (role: string) => readonly string[]
    presets?: Readonly<Record<string, { actions: readonly string[] }>>
  }
}

export function defineAppSettings<const T extends AppSettings>(settings: T): T {
  return settings
}
