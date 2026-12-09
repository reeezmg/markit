<script setup lang="ts">
import Editor from '~/apps/erp/features/erp/shared/components/QuotesEditor.vue'
definePageMeta({ auth: true })
useHead({ title: 'Edit sales order · ERP' })
const route = useRoute()
</script>
<template><Editor document-kind="sales-order" :saved-quote-id="String(route.params.orderId)" /></template>
