<script setup lang="ts">
definePageMeta({ auth: true });
const to = useRoute()
await navigateTo({ path: '/storefront/settings', query: { ...to.query, section: 'requests' }, hash: to.hash }, { replace: true })
</script>
<template><div /></template>
