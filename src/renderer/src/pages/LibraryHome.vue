<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useLibraryStore } from '../stores/library'

const store = useLibraryStore()
const backupPath = ref('')
const busy = ref('')
const backups = ref<{ id: string; createdAt: string }[]>([])
const maintenanceMsg = ref('')

onMounted(async () => {
  await store.loadRecent()
  await store.refresh()
  if (store.isOpen) await loadBackups()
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

async function loadBackups(): Promise<void> {
  backups.value = (await window.api.backup.list()) as { id: string; createdAt: string }[]
}

async function doFullBackup(): Promise<void> {
  busy.value = 'backup'
  try {
    const dest = (await window.api.backup.create()) as string
    maintenanceMsg.value = `完整备份完成：${dest}`
    await loadBackups()
  } finally {
    busy.value = ''
  }
}

async function doRestore(backupId: string): Promise<void> {
  if (!backupId) return
  try {
    await ElMessageBox.confirm('恢复将覆盖当前知识库内容，确认继续？', '确认恢复')
    await window.api.backup.restore(backupId)
    await store.refresh()
    maintenanceMsg.value = '已恢复'
  } catch {
    // 取消
  }
}

async function doMigrate(): Promise<void> {
  try {
    const { value } = await ElMessageBox.prompt('输入目标目录绝对路径（原目录保留）', '目录迁移')
    if (value) {
      await window.api.maintenance.migrate(value)
      await store.refresh()
      maintenanceMsg.value = `已迁移到 ${value}`
    }
  } catch {
    // 取消
  }
}

async function doAudit(): Promise<void> {
  const report = (await window.api.maintenance.audit()) as { orphanVersions: string[]; cleanedStaging: number }
  maintenanceMsg.value = `回收孤儿版本 ${report.orphanVersions.length} 个，清理 staging ${report.cleanedStaging} 个`
  ElMessage.success(maintenanceMsg.value)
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

      <el-card class="block">
        <template #header>维护</template>
        <div class="actions">
          <el-button :loading="busy === 'backup'" @click="doFullBackup()">完整备份</el-button>
          <el-button @click="doAudit()">审计 / 回收</el-button>
          <el-button @click="doMigrate()">目录迁移</el-button>
        </div>
        <div v-if="backups.length" class="actions">
          <span>恢复：</span>
          <el-select size="small" style="width: 260px" placeholder="选择备份" @change="doRestore($event)">
            <el-option v-for="b in backups" :key="b.id" :label="b.createdAt" :value="b.id" />
          </el-select>
        </div>
        <el-alert v-if="maintenanceMsg" type="info" :title="maintenanceMsg" :closable="false" class="block" />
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
