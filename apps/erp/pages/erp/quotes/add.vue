<script setup lang="ts">
import QuoteEditor from '~/apps/erp/features/erp/shared/components/QuotesEditor.vue'
definePageMeta({ auth: true })
useHead({ title: 'Add quote · ERP' })
</script>

<template><QuoteEditor /></template>
