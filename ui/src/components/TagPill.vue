<template>
  <v-chip class="tag-pill" variant="flat" :style="{ '--tag-color': color }">
    <slot />
  </v-chip>
</template>

<script setup lang="ts">
defineProps<{ color: string }>()
</script>

<style scoped>
.tag-pill {
  color: color-mix(in srgb, var(--tag-color) 30%, white);
  background-color: color-mix(in srgb, var(--tag-color) 15%, rgb(var(--v-theme-surface)));
  font-size: 12px;
}
</style>
