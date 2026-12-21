<template>
  <v-dialog v-model="open" max-width="320" aria-label="Create tag" :persistent="saving">
    <v-card>
      <v-card-title>Create tag</v-card-title>
      <form @submit.prevent="create">
        <v-card-text>
          <v-text-field v-model="name" label="Tag name" density="compact" autofocus
            :counter="40" :maxlength="40" :error-messages="error" :disabled="saving" />
          <TagColorPicker v-model="color" />
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <v-btn variant="text" :disabled="saving" @click="open = false">Cancel</v-btn>
          <v-btn type="submit" color="primary" :loading="saving" :disabled="!name.trim()">Create</v-btn>
        </v-card-actions>
      </form>
    </v-card>
  </v-dialog>
</template>

<script setup lang="ts">
import { TagNameTakenError, useTagStore } from '@/stores/tags'
import { ref, watch } from 'vue'
import TagColorPicker from './TagColorPicker.vue'

const props = defineProps<{ initialName: string }>()
const emit = defineEmits<{ created: [tagID: string] }>()
const open = defineModel<boolean>({ required: true })
const tagStore = useTagStore()
const name = ref('')
const color = ref('')
const error = ref('')
const saving = ref(false)

watch(open, value => {
  if (!value) return
  name.value = props.initialName
  color.value = tagStore.nextColor
  error.value = ''
})

async function create() {
  if (saving.value || !name.value.trim()) return
  saving.value = true
  error.value = ''
  try {
    const tag = await tagStore.createTag({ name: name.value.trim(), color: color.value })
    emit('created', tag.id)
    open.value = false
  } catch (cause) {
    console.error('Failed to create tag:', cause)
    error.value = cause instanceof TagNameTakenError ? 'A tag with this name already exists.' : 'Unable to create tag.'
  } finally {
    saving.value = false
  }
}
</script>
