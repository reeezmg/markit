<script setup lang="ts">
import DesignerPage from '~/apps/erp/features/erp/shared/components/DocumentDesignerPage.vue'
definePageMeta({ auth: true, layout: false, documentDesigner: true })
useHead({ title: 'Quote print designer' })
</script>
<template><DesignerPage document-kind="quote" /></template>
