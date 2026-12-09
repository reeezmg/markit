<script setup lang="ts">
const to = useRoute()
await navigateTo({ path: '/erp/settings', query: { ...to.query, section: 'numbering' }, hash: to.hash }, { replace: true })
</script>
<template><div /></template>
