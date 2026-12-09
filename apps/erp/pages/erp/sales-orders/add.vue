<script setup lang="ts">
import Editor from '~/apps/erp/features/erp/shared/components/QuotesEditor.vue'
definePageMeta({ auth: true })
useHead({ title: 'Add sales order · ERP' })
</script>
<template><Editor document-kind="sales-order" /></template>
