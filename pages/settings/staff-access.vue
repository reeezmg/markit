<script setup lang="ts">
import SalesAccessSettings from '../../features/settings/staff-access/components/SalesAccessSettings.vue'

definePageMeta({ auth: true })
const { scope } = await useSettingsCompany()
</script>

<template>
  <UDashboardPanelContent>
    <SalesAccessSettings :key="scope.companyId.value" :company-id="scope.companyId.value" />
  </UDashboardPanelContent>
</template>
