<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useDocumentsStore } from '../stores/documents'

const documentsStore = useDocumentsStore()
const query = ref('')
const mode = ref<'keyword' | 'vector' | 'hybrid'>('keyword')
const collectionId = ref<string>()
const tagId = ref<string>()
const results = ref<
  { chunkId: number; documentId: string; title: string; headingPath: string; snippet: string; sourceUri: string }[]
>([])
const degraded = ref(false)
const searched = ref(false)

onMounted(() => {
  void documentsStore.load()
})

async function runSearch(): Promise<void> {
  if (!query.value.trim()) return
  const data = (await window.api.search.search(query.value, {
    mode: mode.value,
    collectionId: collectionId.value,
    tagId: tagId.value
  })) as { hits: typeof results.value; degraded: boolean }
  results.value = data.hits
  degraded.value = data.degraded
  searched.value = true
}
</script>

<template>
  <div>
    <h2>搜索</h2>

    <el-card class="block">
      <div class="toolbar">
        <el-input v-model="query" placeholder="输入关键词" style="width: 360px" @keyup.enter="runSearch()" />
        <el-radio-group v-model="mode">
          <el-radio-button value="keyword">关键词</el-radio-button>
          <el-radio-button value="vector">语义</el-radio-button>
          <el-radio-button value="hybrid">混合</el-radio-button>
        </el-radio-group>
        <el-select v-model="collectionId" placeholder="集合过滤" clearable style="width: 160px">
          <el-option v-for="c in documentsStore.collections" :key="c.id" :label="c.name" :value="c.id" />
        </el-select>
        <el-select v-model="tagId" placeholder="标签过滤" clearable style="width: 160px">
          <el-option v-for="t in documentsStore.tags" :key="t.id" :label="t.name" :value="t.id" />
        </el-select>
        <el-button type="primary" @click="runSearch()">搜索</el-button>
      </div>
    </el-card>

    <el-alert
      v-if="searched && degraded"
      type="warning"
      title="语义检索不可用，已降级为关键词检索"
      :closable="false"
      class="block"
    />

    <el-empty v-if="searched && results.length === 0" description="无结果" />

    <el-card v-for="hit in results" :key="hit.chunkId" class="block">
      <router-link :to="`/reader/${hit.documentId}`" class="title">{{ hit.title }}</router-link>
      <div v-if="hit.headingPath" class="heading">{{ hit.headingPath }}</div>
      <div class="snippet">{{ hit.snippet }}</div>
      <div class="muted">{{ hit.sourceUri }}</div>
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
  flex-wrap: wrap;
}

.title {
  font-weight: 600;
  color: var(--el-text-color-primary);
  text-decoration: none;
}

.heading {
  font-size: 13px;
  color: var(--el-color-primary);
  margin-top: 4px;
}

.snippet {
  margin-top: 6px;
  white-space: pre-wrap;
}

.muted {
  color: var(--el-text-color-secondary);
  font-size: 12px;
  margin-top: 4px;
}
</style>
