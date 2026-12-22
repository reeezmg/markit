<script setup lang="ts">
import { onBeforeRouteUpdate } from 'vue-router'

const route = useRoute()
function staffAccessRedirect(to: Pick<typeof route, 'query' | 'hash'>) {
  if (to.query.section !== 'sales-access') return
  const query = { ...to.query }
  delete query.section
  return { path: '/settings/staff-access', query, hash: to.hash, replace: true }
}

onBeforeRouteUpdate(staffAccessRedirect)
const redirect = staffAccessRedirect(route)
if (redirect) await navigateTo(redirect)
</script>

<template><SalesSettingsPage v-if="!redirect" /></template>
