<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useLibraryStore } from '../stores/library'

const store = useLibraryStore()
const backupPath = ref('')
const busy = ref('')

onMounted(async () => {
  await store.loadRecent()
  await store.refresh()
})

async function openRecent(path: string): Promise<void> {
  try {
    await store.open(path)
  } catch {
    // 错误已写入 store.error
  }
}

async function doBackup(): Promise<void> {
  busy.value = 'backup'
  try {
    backupPath.value = await store.backup()
  } finally {
    busy.value = ''
  }
}
</script>

<template>
  <div>
    <h2>知识库</h2>

    <el-alert v-if="store.error" type="error" :title="store.error" :closable="false" class="block" />

    <template v-if="store.info">
      <el-card class="block">
        <template #header>当前知识库</template>
        <el-descriptions :column="2" border>
          <el-descriptions-item label="目录">{{ store.info.path }}</el-descriptions-item>
          <el-descriptions-item label="库 ID">{{ store.info.meta.libraryId }}</el-descriptions-item>
          <el-descriptions-item label="格式版本">{{ store.info.meta.formatVersion }}</el-descriptions-item>
          <el-descriptions-item label="Schema 版本">{{ store.info.schemaVersion }}</el-descriptions-item>
          <el-descriptions-item label="文档">{{ store.info.counts.documents }}</el-descriptions-item>
          <el-descriptions-item label="标签 / 集合">
            {{ store.info.counts.tags }} / {{ store.info.counts.collections }}
          </el-descriptions-item>
          <el-descriptions-item label="创建时间">{{ store.info.meta.createdAt }}</el-descriptions-item>
        </el-descriptions>

        <div class="actions">
          <el-button type="primary" :loading="busy === 'backup'" @click="doBackup()">备份</el-button>
          <el-button @click="store.close()">关闭知识库</el-button>
        </div>
        <el-alert v-if="backupPath" type="success" :title="`已备份到 ${backupPath}`" :closable="false" class="block" />
      </el-card>
    </template>

    <template v-else>
      <el-card class="block">
        <template #header>首次使用</template>
        <p>
          知识库保存在你选择的本地目录中，数据默认不加密、不上传。选择目录后应用会检测读写权限并创建
          library.json、数据库与内容目录。
        </p>
        <div class="actions">
          <el-button type="primary" :loading="store.loading" @click="store.chooseAndCreate()">
            创建新知识库
          </el-button>
          <el-button :loading="store.loading" @click="store.chooseAndOpen()">
            打开已有知识库
          </el-button>
        </div>
      </el-card>
    </template>

    <el-card v-if="store.recent.length" class="block">
      <template #header>最近使用</template>
      <el-tag
        v-for="path in store.recent"
        :key="path"
        class="recent-tag"
        :disable-transitions="false"
        @click="openRecent(path)"
      >
        {{ path }}
      </el-tag>
    </el-card>
  </div>
</template>

<style scoped>
.block {
  margin-top: 16px;
}

.actions {
  margin-top: 12px;
  display: flex;
  gap: 8px;
}

.recent-tag {
  margin: 4px;
  cursor: pointer;
}
</style>
