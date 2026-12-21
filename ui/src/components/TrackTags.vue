<template>
  <div class="track-tags" role="group" :aria-label="`Tags for ${track.name}`">
    <template v-for="tag in trackTags" :key="tag.id">
      <TagPill v-if="readonly" :color="tag.color" size="x-small">{{ tag.name }}</TagPill>
      <TagPill v-else tag="button" type="button" class="track-tag-remove" :color="tag.color" size="x-small"
        :aria-label="`Remove tag ${tag.name} from ${track.name}`" :disabled="disabled || saving"
        @click.stop="toggle(tag.id)" @keydown.stop>
        <span class="track-tag-name">{{ tag.name }}</span>
      </TagPill>
    </template>
    <v-menu v-if="!readonly" v-model="addMenu" :close-on-content-click="false" location="bottom start">
      <template #activator="{ props: menuProps }">
        <v-btn v-bind="menuProps" icon="$plus" size="x-small" variant="text" density="comfortable"
          :aria-label="`Add tag to ${track.name}`" title="Add tag" :disabled="disabled"
          @click.stop @keydown.stop />
      </template>
      <v-card min-width="260">
        <TagPicker :active="addMenu" :tags="tagStore.tags" :selections="tagSelections" :disabled="saving"
          @toggle="toggle" @created="applyCreatedTag" />
      </v-card>
    </v-menu>
  </div>
</template>

<script setup lang="ts">
import type { Track } from '@/client/apiClient'
import { useFileStore } from '@/stores/files'
import { useTagStore } from '@/stores/tags'
import { computed, ref } from 'vue'
import TagPicker, { type TagSelection } from './TagPicker.vue'
import TagPill from './TagPill.vue'

const props = defineProps<{ track: Track, disabled?: boolean, readonly?: boolean }>()
const emit = defineEmits<{ error: [message: string] }>()
const tagStore = useTagStore()
const fileStore = useFileStore()
const saving = ref(false)
const addMenu = ref(false)
const trackTags = computed(() => tagStore.tags.filter(tag => hasTag(tag.id)))
const tagSelections = computed(() => new Map<string, TagSelection>(
  (props.track.tagIDs ?? []).map(id => [id, 'all']),
))

function hasTag(tagID: string) {
  return props.track.tagIDs?.includes(tagID) ?? false
}

async function toggle(tagID: string) {
  await save(async () => {
    const trackIDs = [props.track.id]
    if (hasTag(tagID)) await fileStore.editTracks({ trackIDs, removeTagIDs: [tagID] })
    else await fileStore.editTracks({ trackIDs, addTagIDs: [tagID] })
  }, 'Unable to update tags.')
}

async function applyCreatedTag(tagID: string) {
  await save(async () => {
    await fileStore.editTracks({ trackIDs: [props.track.id], addTagIDs: [tagID] })
  }, 'Unable to apply tag.')
}

async function save(action: () => Promise<void>, message: string) {
  saving.value = true
  try {
    await action()
  } catch (cause) {
    console.error(message, cause)
    emit('error', message)
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.track-tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px;
}

.track-tag-remove:hover:not(:disabled),
.track-tag-remove:focus-visible {
  opacity: 0.75;
}

.track-tag-remove:hover:not(:disabled) .track-tag-name,
.track-tag-remove:focus-visible .track-tag-name {
  text-decoration: line-through 2px rgb(244, 67, 54);
}
</style>
