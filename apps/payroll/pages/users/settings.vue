<script setup lang="ts">
import AppSettingsPanel from '~/features/settings/shared/components/AppSettingsPanel.vue'
import CompanyStoreSettings from '~/features/settings/shared/components/CompanyStoreSettings.vue'
definePageMeta({ auth: true })
const sections = [
  { key: 'tracking', label: 'Staff sales tracking' },
]
</script>
<template>
  <AppSettingsPanel title="Payroll settings" :sections="sections">
      <CompanyStoreSettings area="payroll" />
    </AppSettingsPanel>
</template>
