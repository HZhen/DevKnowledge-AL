<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
const props = defineProps<{ draftKey: string; title?: string; markdown?: string; documentId?: string }>()
const emit = defineEmits<{ saved: []; close: [] }>()
const title = ref(props.title ?? '')
const markdown = ref(props.markdown ?? '')
const error = ref('')
const status = ref('')
const saving = ref(false)
try {
  const raw = localStorage.getItem(props.draftKey)
  if (raw) {
    const draft = JSON.parse(raw)
    title.value = draft.title
    markdown.value = draft.markdown
    status.value = '已恢复本地草稿'
  }
} catch { status.value = '无法读取草稿，请注意手动保存' }
watch([title, markdown], () => {
  try {
    localStorage.setItem(props.draftKey, JSON.stringify({ title: title.value, markdown: markdown.value }))
    status.value = '草稿已保存在本机'
  } catch { status.value = '草稿保存失败，请及时保存到知识库' }
}, { flush: 'sync' })
const preview = computed(() => DOMPurify.sanitize(marked.parse(markdown.value, { async: false }) as string))
async function save(): Promise<void> {
  if (saving.value) return
  error.value = ''
  saving.value = true
  try {
    await window.api.import.markdown(title.value, markdown.value, props.documentId)
    try { localStorage.removeItem(props.draftKey) } catch { /* 保存已成功 */ }
    emit('saved')
  } catch (err) { error.value = err instanceof Error ? err.message : String(err) }
  finally { saving.value = false }
}
</script>
<template>
  <el-input v-model="title" maxlength="200" placeholder="文档标题" :disabled="saving" />
  <div class="editor-grid">
    <el-input v-model="markdown" type="textarea" :rows="20" placeholder="Markdown 正文" :disabled="saving" />
    <div class="preview" v-html="preview"></div>
  </div>
  <p>{{ status }}</p>
  <el-alert v-if="error" :title="error" type="error" :closable="false" />
  <el-button :disabled="saving" @click="emit('close')">关闭（保留草稿）</el-button>
  <el-button type="primary" :loading="saving" @click="save">保存到知识库</el-button>
</template>
<style scoped>
.editor-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin-top: 16px; }
.preview { overflow: auto; max-height: 480px; overflow-wrap: anywhere; padding: 12px; border: 1px solid var(--el-border-color); }
.preview :deep(img) { max-width: 100%; }
.preview :deep(pre) { overflow: auto; }
@media (max-width: 700px) { .editor-grid { grid-template-columns: 1fr; } }
</style>
