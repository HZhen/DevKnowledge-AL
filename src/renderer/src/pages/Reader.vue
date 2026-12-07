<script setup lang="ts">
import MarkdownEditor from '../components/MarkdownEditor.vue'
import { useLibraryStore } from '../stores/library'
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { useDocumentsStore, type DocItem, type DocVersion } from '../stores/documents'

const editing = ref(false)
const library = useLibraryStore()
const route = useRoute()
const documentsStore = useDocumentsStore()
const doc = ref<{ markdown: string; title: string; sourceUri: string; versionId: string } | null>(null)
const versions = ref<DocVersion[]>([])
const selectedVersion = ref<string>()

const html = computed(() => {
  if (!doc.value) return ''
  const raw = marked.parse(doc.value.markdown, { gfm: true, breaks: true }) as string
  return DOMPurify.sanitize(raw, {
    ALLOWED_URI_REGEXP: /^(?:(?:(?:f|ht)tps?|mailto|tel|callto|sms|file|data):|[^a-z]|[a-z+.\-]+(?:[^a-z+.\-:]|$))/i
  })
})

onMounted(async () => {
  await load()
})

async function load(): Promise<void> {
  const id = String(route.params.id)
  const items = (await window.api.document.list()) as DocItem[]
  const item = items.find((d) => d.id === id)
  versions.value = item?.versions ?? []
  doc.value = (await window.api.document.read(id, selectedVersion.value)) as typeof doc.value
}

async function onVersionChange(versionId: string): Promise<void> {
  selectedVersion.value = versionId
  await load()
}

async function exportMarkdown(): Promise<void> {
  try {
    const result = await window.api.document.export(String(route.params.id), doc.value?.versionId)
    if (!result.canceled) ElMessage.success('Markdown 正文已导出（未复制图片附件）')
  } catch (err) { ElMessage.error(String(err)) }
}

function onContentClick(event: MouseEvent): void {
  const target = event.target as HTMLElement
  const pre = target.closest('pre')
  if (!pre) return
  const code = pre.textContent ?? ''
  void navigator.clipboard.writeText(code).then(() => ElMessage.success('代码已复制'))
}
</script>

<template>
  <div>
    <div class="head">
      <el-button link @click="$router.back()">← 返回</el-button>
      <h2 v-if="doc">{{ doc.title }}</h2>
    </div>
    <div v-if="doc" class="meta">
      <div class="muted">来源：{{ doc.sourceUri }}</div>
      <div v-if="versions.length > 1" class="version">
        版本：
        <el-select :model-value="doc.versionId" size="small" style="width: 200px" @change="onVersionChange">
          <el-option v-for="v in versions" :key="v.id" :label="v.fetchedAt" :value="v.id" />
        </el-select>
      </div>
    </div>
    <el-button v-if="doc?.sourceUri.startsWith('local-markdown:')" @click="selectedVersion = undefined; load().then(() => editing = true)">编辑 Markdown</el-button>
    <el-dialog v-model="editing" title="编辑 Markdown" width="92vw" :close-on-click-modal="false" :show-close="false" :close-on-press-escape="false" destroy-on-close>
      <MarkdownEditor v-if="doc && editing" :draft-key="`md-draft:${library.info?.meta.libraryId}:${route.params.id}`" :title="doc.title" :markdown="doc.markdown" :document-id="String(route.params.id)" @close="editing = false" @saved="editing = false; selectedVersion = undefined; load()" />
    </el-dialog>
    <el-button v-if="doc" @click="exportMarkdown">导出 Markdown 正文</el-button>
    <el-card class="body">
      <div class="reader markdown-body" v-html="html" @click="onContentClick"></div>
    </el-card>
  </div>
</template>

<style scoped>
.head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.meta {
  margin: 8px 0;
}

.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
}

.version {
  margin-top: 6px;
  font-size: 13px;
}

.body {
  margin-top: 8px;
}

.reader :deep(pre) {
  background: var(--el-fill-color-light);
  padding: 12px;
  border-radius: 4px;
  overflow: auto;
  cursor: pointer;
}

.reader :deep(code) {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.reader :deep(img) {
  max-width: 100%;
}
</style>
