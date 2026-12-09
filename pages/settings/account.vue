<script setup lang="ts">
definePageMeta({ auth: true });
const to = useRoute()
await navigateTo({ path: '/accountant/settings', query: { ...to.query, section: 'accounts' }, hash: to.hash }, { replace: true })
</script>
<template><div /></template>
