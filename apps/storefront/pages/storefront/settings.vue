<script setup lang="ts">
import StorefrontRequestSettings from '~/apps/storefront/features/storefront/settings/components/StorefrontRequestSettings.vue'
import AppSettingsPanel from '~/features/settings/shared/components/AppSettingsPanel.vue'
import CompanyStoreSettings from '~/features/settings/shared/components/CompanyStoreSettings.vue'
definePageMeta({ auth: true })
const sections = [
  { key: 'delivery', label: 'Delivery' },
  { key: 'requests', label: 'Order requests' },
]
</script>
<template>
  <UDashboardPage><UDashboardPanel grow><ErpPageNavbar title="Storefront" />
    <AppSettingsPanel :key="String($route.query.entryCompany || '')" title="Storefront settings" :sections="sections" v-slot="{ section }">
      <StorefrontRequestSettings v-if="section === 'requests'" />
      <CompanyStoreSettings v-else area="storefront" />
    </AppSettingsPanel>
  </UDashboardPanel></UDashboardPage>
</template>
