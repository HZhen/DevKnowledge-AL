<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { storeToRefs } from 'pinia'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useDocumentsStore, type DocItem } from '../stores/documents'
import { useLibraryStore } from '../stores/library'

const docStore = useDocumentsStore()
const libraryStore = useLibraryStore()
const libraryOpen = computed(() => libraryStore.isOpen)
const { items, tags, collections, query, favoriteOnly, loading, error, importText } =
  storeToRefs(docStore)

onMounted(() => {
  void reload()
})

const createVisible = ref(false)
const draftTitle = ref('')
const draftMarkdown = ref('')
const savingMarkdown = ref(false)
const createError = ref('')

async function saveMarkdown(): Promise<void> {
  if (savingMarkdown.value) return
  createError.value = ''
  if (!draftTitle.value.trim() || !draftMarkdown.value.trim()) {
    createError.value = '请填写标题和 Markdown 正文'
    return
  }
  savingMarkdown.value = true
  try {
    await window.api.import.markdown(draftTitle.value, draftMarkdown.value)
    createVisible.value = false
    draftTitle.value = ''
    draftMarkdown.value = ''
    docStore.query = ''
    docStore.favoriteOnly = false
    await reload()
    ElMessage.success('Markdown 文档已保存到知识库')
  } catch (err) {
    createError.value = err instanceof Error ? err.message : String(err)
  } finally {
    savingMarkdown.value = false
  }
}

function reload(): Promise<void> {
  return docStore.load()
}

function importUrls(text: string): Promise<void> {
  return docStore.importUrls(text)
}

function importFiles(): Promise<void> {
  return docStore.importFiles()
}

function toggleFavorite(item: DocItem): Promise<void> {
  return docStore.toggleFavorite(item)
}

function removeTag(item: DocItem, tagId: string): Promise<void> {
  return docStore.removeTag(item, tagId)
}

function onAddToCollection(item: DocItem, id: string): void {
  void docStore.addToCollection(item, id)
}

async function addTag(item: DocItem): Promise<void> {
  try {
    const { value } = await ElMessageBox.prompt('输入标签名', '添加标签')
    if (value) {
      await docStore.addTag(item, value)
      ElMessage.success('已添加标签')
    }
  } catch {
    // 取消
  }
}

async function addCollection(): Promise<void> {
  try {
    const { value } = await ElMessageBox.prompt('输入集合名', '新增集合')
    if (value) {
      await docStore.addCollection(value)
      ElMessage.success('已新增集合')
    }
  } catch {
    // 取消
  }
}

async function removeDocument(item: DocItem): Promise<void> {
  try {
    await ElMessageBox.confirm(`删除「${item.title}」？删除为软删除，可从数据库恢复。`, '确认删除')
    await docStore.remove(item)
  } catch {
    // 取消
  }
}
</script>

<template>
  <div>
    <h2>文档</h2>
    <el-button type="primary" :disabled="!libraryOpen" @click="createVisible = true; createError = ''">
      新建 Markdown
    </el-button>
    <el-dialog
      v-model="createVisible"
      title="新建 Markdown 文档"
      width="min(800px, 92vw)"
      :close-on-click-modal="false"
      :close-on-press-escape="!savingMarkdown"
      :show-close="!savingMarkdown"
    >
      <el-form label-position="top" @submit.prevent="saveMarkdown()">
        <el-form-item label="标题" required>
          <el-input v-model="draftTitle" maxlength="200" show-word-limit placeholder="例如：Vue 学习笔记" :disabled="savingMarkdown" />
        </el-form-item>
        <el-form-item label="Markdown 正文" required>
          <el-input
            v-model="draftMarkdown"
            type="textarea"
            :rows="16"
            placeholder="在这里填写 Markdown 内容，支持标题、列表、代码块等"
            :disabled="savingMarkdown"
          />
        </el-form-item>
      </el-form>
      <el-alert v-if="createError" type="error" :title="createError" :closable="false" />
      <template #footer>
        <el-button :disabled="savingMarkdown" @click="createVisible = false">取消</el-button>
        <el-button type="primary" :loading="savingMarkdown" @click="saveMarkdown()">保存到知识库</el-button>
      </template>
    </el-dialog>

    <el-card class="block">
      <template #header>导入</template>
      <el-input
        v-model="importText"
        type="textarea"
        :rows="3"
        placeholder="每行一个 URL，例如 https://example.com/doc"
      />
      <div class="toolbar">
        <el-button type="primary" @click="importUrls(importText)">导入 URL</el-button>
        <el-button @click="importFiles()">导入文件</el-button>
      </div>
    </el-card>

    <el-card class="block">
      <template #header>筛选与集合</template>
      <div class="toolbar">
        <el-input v-model="query" placeholder="按标题筛选" style="width: 240px" @keyup.enter="reload()" />
        <el-checkbox v-model="favoriteOnly" @change="reload()">只看收藏</el-checkbox>
        <el-button @click="reload()">刷新</el-button>
        <el-button @click="addCollection()">新增集合</el-button>
      </div>
      <div v-if="collections.length" class="toolbar">
        <el-tag v-for="c in collections" :key="c.id" type="info">{{ c.name }}</el-tag>
      </div>
    </el-card>

    <el-alert v-if="error" type="error" :title="error" :closable="false" class="block" />

    <el-empty
      v-if="!libraryOpen"
      description="尚未打开知识库，请先到「知识库」页创建或打开"
    />
    <el-empty v-else-if="!loading && items.length === 0" description="暂无文档，先导入 URL 或文件" />

    <el-card v-for="item in items" :key="item.id" class="block">
      <div class="doc-head">
        <router-link :to="`/reader/${item.id}`" class="title">{{ item.title }}</router-link>
        <el-tag size="small">{{ item.sourceKind === 'url' ? 'URL' : '文件' }}</el-tag>
        <el-tag size="small" type="info">{{ item.versions.length }} 个版本</el-tag>
      </div>
      <div class="muted">{{ item.sourceUri }}</div>
      <div class="tag-line">
        <el-tag v-for="tag in item.tags" :key="tag.id" closable size="small" @close="removeTag(item, tag.id)">
          {{ tag.name }}
        </el-tag>
        <el-tag v-for="c in item.collections" :key="c.id" size="small" type="success">{{ c.name }}</el-tag>
      </div>
      <div class="toolbar">
        <el-button size="small" @click="toggleFavorite(item)">
          {{ item.favorite ? '取消收藏' : '收藏' }}
        </el-button>
        <el-button size="small" @click="addTag(item)">加标签</el-button>
        <el-select
          v-if="collections.length"
          size="small"
          placeholder="加入集合"
          style="width: 160px"
          @change="onAddToCollection(item, $event)"
        >
          <el-option v-for="c in collections" :key="c.id" :label="c.name" :value="c.id" />
        </el-select>
        <el-button size="small" type="danger" @click="removeDocument(item)">删除</el-button>
      </div>
    </el-card>
  </div>
</template>

<style scoped>
.block {
  margin-top: 16px;
}

.toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
  flex-wrap: wrap;
}

.doc-head {
  display: flex;
  align-items: center;
  gap: 8px;
}

.title {
  font-weight: 600;
  font-size: 16px;
  color: var(--el-text-color-primary);
  text-decoration: none;
}

.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  margin-top: 4px;
}

.tag-line {
  display: flex;
  gap: 4px;
  margin-top: 8px;
  flex-wrap: wrap;
}
</style>
