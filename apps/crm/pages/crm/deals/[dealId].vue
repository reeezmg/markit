<script setup lang="ts">
import CRMWorkspace from '../../../features/crm/shared/components/CRMWorkspace.vue'
const route=useRoute();
</script>
<template><CRMWorkspace section="deals" :record-id="String(route.params.dealId)"/></template>
