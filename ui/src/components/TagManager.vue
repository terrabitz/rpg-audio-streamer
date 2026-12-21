<template>
  <div class="mt-4">
    <div class="d-flex justify-end px-4">
      <v-btn prepend-icon="$plus" color="primary" width="160" @click="creating = true">Create tag</v-btn>
    </div>
    <v-list v-if="tagStore.tags.length" class="mt-4" aria-label="Library tags">
      <v-list-item v-for="tag in tagStore.tags" :key="tag.id">
        <TagPill :color="tag.color" size="small">{{ tag.name }}</TagPill>
        <template #append>
          <v-btn icon="$edit" size="small" variant="text" :aria-label="`Edit tag ${tag.name}`"
            @click="startEdit(tag)" />
          <v-btn icon="$delete" size="small" variant="text" :aria-label="`Delete tag ${tag.name}`"
            @click="startDelete(tag)" />
        </template>
      </v-list-item>
    </v-list>
    <p v-else class="mt-4">No tags yet.</p>

    <CreateTagDialog v-model="creating" initial-name="" />
    <v-dialog :model-value="!!editingTag" max-width="320" aria-label="Edit tag" :persistent="saving"
      @update:model-value="value => { if (!value) editingTag = null }">
      <v-card>
        <v-card-title>Edit tag</v-card-title>
        <form @submit.prevent="saveEdit">
          <v-card-text>
            <v-text-field v-model="editName" label="Tag name" density="compact" autofocus
              :counter="40" :maxlength="40" :error-messages="editError" :disabled="saving" />
            <TagColorPicker v-model="editColor" />
          </v-card-text>
          <v-card-actions>
            <v-spacer />
            <v-btn variant="text" :disabled="saving" @click="editingTag = null">Cancel</v-btn>
            <v-btn type="submit" color="primary" :loading="saving" :disabled="!editName.trim()">Save</v-btn>
          </v-card-actions>
        </form>
      </v-card>
    </v-dialog>
    <v-dialog :model-value="!!deletingTag" max-width="400" aria-label="Delete tag?" :persistent="saving"
      @update:model-value="value => { if (!value) deletingTag = null }">
      <v-card>
        <v-card-title>Delete tag?</v-card-title>
        <v-card-text>
          Delete {{ deletingTag?.name }} and remove it from all tracks?
          <p v-if="deleteError" role="alert" class="text-error mt-2">{{ deleteError }}</p>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn :disabled="saving" @click="deletingTag = null">Cancel</v-btn>
          <v-btn color="error" :loading="saving" @click="deleteTag">Delete tag</v-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </div>
</template>

<script setup lang="ts">
import type { Tag } from '@/client/apiClient'
import { TagNameTakenError, useTagStore } from '@/stores/tags'
import { ref } from 'vue'
import CreateTagDialog from './CreateTagDialog.vue'
import TagColorPicker from './TagColorPicker.vue'
import TagPill from './TagPill.vue'

const tagStore = useTagStore()
const creating = ref(false)
const editingTag = ref<Tag | null>(null)
const deletingTag = ref<Tag | null>(null)
const editName = ref('')
const editColor = ref('')
const editError = ref('')
const deleteError = ref('')
const saving = ref(false)

function startEdit(tag: Tag) {
  editingTag.value = tag
  editName.value = tag.name
  editColor.value = tag.color
  editError.value = ''
}

async function saveEdit() {
  if (!editingTag.value || saving.value || !editName.value.trim()) return
  saving.value = true
  editError.value = ''
  try {
    await tagStore.updateTag(editingTag.value.id, { name: editName.value.trim(), color: editColor.value })
    editingTag.value = null
  } catch (cause) {
    console.error('Failed to update tag:', cause)
    editError.value = cause instanceof TagNameTakenError ? 'A tag with this name already exists.' : 'Unable to save tag.'
  } finally {
    saving.value = false
  }
}

function startDelete(tag: Tag) {
  deletingTag.value = tag
  deleteError.value = ''
}

async function deleteTag() {
  if (!deletingTag.value || saving.value) return
  saving.value = true
  try {
    await tagStore.deleteTag(deletingTag.value.id)
    deletingTag.value = null
  } catch (cause) {
    console.error('Failed to delete tag:', cause)
    deleteError.value = 'Unable to delete tag.'
  } finally {
    saving.value = false
  }
}
</script>
