<script setup lang="ts">
const route = useRoute()
</script>

<template><RentalProductEditor :key="String(route.params.id)" :unit-id="String(route.params.id)" /></template>
