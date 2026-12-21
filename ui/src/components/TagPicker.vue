<template>
  <div>
    <form class="pa-3 pb-0" @submit.prevent="submitSearch">
      <v-text-field v-model="search" label="Find or create a tag" density="compact" autofocus hide-details
        :maxlength="40" :disabled="disabled" />
    </form>
    <v-list density="compact" role="menu" aria-label="Tags">
      <v-list-item v-for="tag in matchingTags" :key="tag.id" role="menuitemcheckbox"
        :aria-checked="checked(tag.id)" :disabled="disabled" @click="emit('toggle', tag.id)">
        <template #prepend>
          <v-icon :icon="icon(tag.id)" />
        </template>
        <TagPill :color="tag.color" size="small">{{ tag.name }}</TagPill>
      </v-list-item>
      <v-list-item v-if="canCreate" :disabled="disabled" :title="`Create “${search.trim()}”`"
        prepend-icon="$plus" @click="create" />
      <v-list-item v-if="!matchingTags.length && !canCreate" disabled title="Type a name to create a tag" />
    </v-list>
    <CreateTagDialog v-model="creating" :initial-name="search.trim()" @created="tagCreated" />
  </div>
</template>

<script setup lang="ts">
import type { Tag } from '@/client/apiClient'
import { computed, ref, watch } from 'vue'
import CreateTagDialog from './CreateTagDialog.vue'
import TagPill from './TagPill.vue'

export type TagSelection = 'all' | 'some'

const props = defineProps<{ tags: Tag[], selections: Map<string, TagSelection>, disabled?: boolean, active?: boolean }>()
const emit = defineEmits<{ toggle: [tagID: string], created: [tagID: string] }>()
const search = ref('')
const creating = ref(false)
watch(() => props.active, active => { if (active) search.value = '' })
const matchingTags = computed(() => {
  const query = search.value.trim().toLocaleLowerCase()
  return props.tags.filter(tag => tag.name.toLocaleLowerCase().includes(query))
})
const canCreate = computed(() => {
  const name = search.value.trim().toLocaleLowerCase()
  return !!name && !props.tags.some(tag => tag.name.toLocaleLowerCase() === name)
})

function checked(tagID: string) {
  const selection = props.selections.get(tagID)
  return selection === 'all' ? 'true' : selection === 'some' ? 'mixed' : 'false'
}

function icon(tagID: string) {
  const selection = props.selections.get(tagID)
  return selection === 'all' ? '$checkboxOn' : selection === 'some' ? '$checkboxIndeterminate' : '$checkboxOff'
}

function submitSearch() {
  if (canCreate.value) return create()
  const exact = matchingTags.value.find(tag => tag.name.toLocaleLowerCase() === search.value.trim().toLocaleLowerCase())
  if (exact) emit('toggle', exact.id)
}

function create() {
  creating.value = true
}

function tagCreated(tagID: string) {
  emit('created', tagID)
  search.value = ''
}
</script>
