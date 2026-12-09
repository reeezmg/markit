<script setup lang="ts">
import QuoteEditor from '~/apps/erp/features/erp/shared/components/QuotesEditor.vue'
definePageMeta({ auth: true })
useHead({ title: 'Edit quote · ERP' })
const route = useRoute()
</script>

<template><QuoteEditor :saved-quote-id="String(route.params.quoteId)" /></template>
