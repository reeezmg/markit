<script setup lang="ts">
definePageMeta({ auth: true })
const to = useRoute()
await navigateTo({ path: '/erp/settings', query: { ...to.query, section: 'products' }, hash: to.hash }, { replace: true })
</script>
<template><div /></template>
