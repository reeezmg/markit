import { defineAppSettings } from '../../utils/app-settings-contract'
import { crmManager } from '../crm/utils/crm'

export const connectSettings = defineAppSettings({
  id: 'connect',
  sidebar: {
    label: 'Connect',
    icon: 'i-heroicons-link',
    order: 60,
    defaultEnabled: false,
    matchesRoute: path => path.startsWith('/connect'),
    menu: ({ session }) => crmManager(String(session.role ?? '')) ? [
      { id: 'connect-whatsapp', label: 'WhatsApp Business', to: '/connect/whatsapp', icon: 'i-heroicons-chat-bubble-left-right' },
      { id: 'connect-settings', label: 'Settings', to: '/connect/settings', icon: 'i-heroicons-cog-6-tooth' },
      { id: 'connect-instagram', label: 'Instagram', to: '/connect/instagram', icon: 'i-heroicons-camera' },
    ] : [],
  },
})
