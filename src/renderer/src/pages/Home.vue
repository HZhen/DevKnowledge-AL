<script setup lang="ts">
import { onMounted } from 'vue'
import { useAppStore } from '../stores/app'

const store = useAppStore()

onMounted(async () => {
  await store.checkHealth()
})
</script>

<template>
  <div>
    <h2>M0 · 可运行骨架</h2>
    <p>本页通过白名单 IPC 请求 Core utilityProcess 运行数据库自检，验证 Renderer / Main / Core 边界。</p>

    <el-card class="block">
      <template #header>Core 健康检查</template>
      <el-button type="primary" :loading="store.healthLoading" @click="store.checkHealth()">
        运行自检
      </el-button>
      <el-alert
        v-if="store.healthError"
        class="result"
        type="error"
        :title="store.healthError"
        :closable="false"
      />
      <pre v-if="store.health" class="result">{{ JSON.stringify(store.health, null, 2) }}</pre>
    </el-card>
  </div>
</template>

<style scoped>
.block {
  margin-top: 16px;
}

.result {
  margin-top: 12px;
}

pre.result {
  background: var(--el-fill-color-light);
  padding: 12px;
  overflow: auto;
  border-radius: 4px;
}
</style>
