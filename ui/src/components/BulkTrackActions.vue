<template>
  <div class="bulk-edit-bar" role="group" aria-label="Bulk track actions">
    <span class="bulk-edit-count" role="status">
      <span class="bulk-edit-badge">{{ count }}</span> <span class="bulk-edit-label">selected</span>
    </span>
    <template v-if="xs">
      <v-btn class="bulk-edit-button" variant="tonal" density="comfortable" prepend-icon="$edit"
        aria-label="Edit selected tracks" :disabled="disabled" @click="sheetOpen = true">Edit</v-btn>
      <v-bottom-sheet v-model="sheetOpen" aria-label="Edit selected tracks">
        <v-card class="bulk-edit-sheet">
          <v-card-title>Edit {{ count }} selected {{ count === 1 ? 'track' : 'tracks' }}</v-card-title>
          <div class="bulk-edit-sheet-content">
            <v-expansion-panels variant="accordion">
              <v-expansion-panel title="Track type" :disabled="disabled || !types.length">
                <v-expansion-panel-text>
                  <v-list density="compact" role="menu" aria-label="Track types">
                    <v-list-item v-for="type in types" :key="type.id" :title="type.name" role="menuitem"
                      :disabled="disabled" @click="emit('setType', type.id)" />
                  </v-list>
                </v-expansion-panel-text>
              </v-expansion-panel>
              <v-expansion-panel v-if="tags" title="Tags" :disabled="disabled">
                <v-expansion-panel-text>
                  <TagPicker :tags="tags" :selections="tagSelections ?? emptySelections" :disabled="disabled"
                    @toggle="emit('toggleTag', $event)" @created="emit('createdTag', $event)" />
                </v-expansion-panel-text>
              </v-expansion-panel>
            </v-expansion-panels>
            <v-list v-if="deletable" density="compact">
              <v-list-item title="Delete selected tracks" prepend-icon="$delete" base-color="error"
                :disabled="disabled || deleting" @click="deleteFromSheet" />
            </v-list>
          </div>
        </v-card>
      </v-bottom-sheet>
    </template>
    <template v-else>
      <v-menu location="top end">
        <template #activator="{ props: menuProps }">
          <v-btn v-bind="menuProps" class="bulk-edit-button" variant="tonal" density="comfortable"
            aria-label="Set track type" title="Set track type" :disabled="disabled || !types.length">
            <span class="bulk-edit-label">Set track type</span>
            <v-icon icon="$dropdown" />
          </v-btn>
        </template>
        <v-list role="menu" aria-label="Track types">
          <v-list-item v-for="type in types" :key="type.id" :title="type.name" role="menuitem"
            :disabled="disabled" @click="emit('setType', type.id)" />
        </v-list>
      </v-menu>
      <v-menu v-if="tags" location="top end" :close-on-content-click="false">
        <template #activator="{ props: menuProps }">
          <v-btn v-bind="menuProps" class="bulk-edit-button" variant="tonal" density="comfortable"
            aria-label="Tag selected tracks" title="Tag selected tracks" :disabled="disabled">
            <v-icon icon="$tag" />
            <span class="bulk-edit-label ml-1">Tags</span>
            <v-icon icon="$dropdown" />
          </v-btn>
        </template>
        <v-card min-width="260">
          <TagPicker :tags="tags" :selections="tagSelections ?? emptySelections" :disabled="disabled"
            @toggle="emit('toggleTag', $event)" @created="emit('createdTag', $event)" />
        </v-card>
      </v-menu>
      <v-btn v-if="deletable" icon="$delete" color="error" variant="tonal" density="comfortable"
        aria-label="Delete selected tracks" title="Delete selected tracks"
        :disabled="disabled" :loading="deleting" @click="emit('delete')" />
    </template>
  </div>
</template>

<script setup lang="ts">
import type { Tag } from '@/client/apiClient'
import { ref } from 'vue'
import { useDisplay } from 'vuetify'
import TagPicker, { type TagSelection } from './TagPicker.vue'

defineProps<{
  count: number
  types: { id: string, name: string }[]
  tags?: Tag[]
  tagSelections?: Map<string, TagSelection>
  deletable?: boolean
  deleting?: boolean
  disabled?: boolean
}>()
const emit = defineEmits<{ setType: [typeID: string], toggleTag: [tagID: string], createdTag: [tagID: string], delete: [] }>()
const { xs } = useDisplay()
const sheetOpen = ref(false)
const emptySelections = new Map<string, TagSelection>()

function deleteFromSheet() {
  sheetOpen.value = false
  emit('delete')
}
</script>

<style scoped>
.bulk-edit-bar {
  width: max-content;
  display: flex;
  align-items: center;
  gap: 8px;
  max-width: 100%;
  padding: 3px 6px;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  border-radius: 12px;
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
}

.bulk-edit-count {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  white-space: nowrap;
}

.bulk-edit-sheet {
  display: flex;
  flex-direction: column;
  max-height: 80dvh;
}

.bulk-edit-sheet-content {
  min-height: 0;
  overflow-y: auto;
}

.bulk-edit-badge {
  min-width: 1.5em;
  padding-inline: 5px;
  border-radius: 6px;
  background: rgb(var(--v-theme-primary));
  color: rgb(var(--v-theme-on-primary));
  text-align: center;
}

@container (max-width: 224px) {
  .bulk-edit-bar {
    gap: 4px;
    padding-inline: 4px;
  }

  .bulk-edit-label {
    position: absolute;
    clip-path: inset(50%);
    overflow: hidden;
    width: 1px;
    height: 1px;
  }

  .bulk-edit-button {
    min-width: 32px;
    padding-inline: 4px;
  }
}
</style>
