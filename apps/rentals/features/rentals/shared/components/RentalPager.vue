<script setup lang="ts">
defineProps<{ page: number; hasMore?: boolean; busy?: boolean }>()
defineEmits<{ change: [page: number] }>()
</script>
<template>
  <div v-if="page > 1 || hasMore" class="flex items-center justify-end gap-3">
    <UButton color="gray" variant="outline" :disabled="page === 1 || busy" @click="$emit('change', page - 1)">Previous</UButton>
    <span class="text-sm">Page {{ page }}</span>
    <UButton color="gray" variant="outline" :disabled="!hasMore || busy" @click="$emit('change', page + 1)">Next</UButton>
  </div>
</template>
