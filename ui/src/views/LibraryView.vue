<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'
import AudioUploader from '@/components/AudioUploader.vue'
import FileList from '@/components/FileList.vue'
import TagManager from '@/components/TagManager.vue'
import { useAppBar } from '@/composables/useAppBar'
import { usePageLoading } from '@/composables/pageLoading'
import { useAuthStore } from '@/stores/auth'
import { useWebSocketStore } from '@/stores/websocket'

const auth = useAuthStore()
const wsStore = useWebSocketStore()
const loading = ref(true)
const tab = ref('tracks')
const { setTitle, setActions } = useAppBar()
const page = usePageLoading()

onMounted(async () => {
  setTitle('Track library')
  setActions([])
  await auth.checkAuthStatus()
  loading.value = false
  if (auth.role !== 'gm') {
    page.finish()
    return
  }
  try {
    await wsStore.connect()
  } catch (error) {
    console.error('Failed to connect for track updates:', error)
  }
})

onUnmounted(() => wsStore.disconnect())
</script>

<template>
  <v-container>
    <template v-if="!loading && auth.role === 'gm'">
      <v-tabs v-model="tab" aria-label="Library sections">
        <v-tab value="tracks">Tracks</v-tab>
        <v-tab value="tags">Tags</v-tab>
      </v-tabs>
      <div v-show="tab === 'tracks'">
        <div class="d-flex justify-end mt-4 px-4">
          <AudioUploader>
            <template #activator="{ props: activatorProps }">
              <v-btn v-bind="activatorProps" color="primary" prepend-icon="$upload" width="160">Upload Track</v-btn>
            </template>
          </AudioUploader>
        </div>
        <FileList library @loaded="page.finish()" />
      </div>
      <TagManager v-if="tab === 'tags'" />
    </template>
    <p v-else-if="!loading">Please <router-link to="/login">log in as GM</router-link> to manage the library.</p>
  </v-container>
</template>
