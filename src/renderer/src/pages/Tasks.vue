<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { useTasksStore } from '../stores/tasks'

const store = useTasksStore()
let timer: ReturnType<typeof setInterval> | undefined

onMounted(() => {
  void store.load()
  timer = setInterval(() => void store.load(), 3000)
})

onUnmounted(() => {
  if (timer) clearInterval(timer)
})

function stateType(state: string): 'success' | 'info' | 'warning' | 'danger' {
  if (state === 'succeeded') return 'success'
  if (state === 'failed' || state === 'cancelled') return 'danger'
  if (state === 'partial') return 'warning'
  return 'info'
}
</script>

<template>
  <div>
    <h2>采集任务</h2>
    <el-button @click="store.load()">刷新</el-button>

    <el-table :data="store.jobs" class="block" border>
      <el-table-column prop="kind" label="类型" width="100" />
      <el-table-column label="状态" width="120">
        <template #default="{ row }">
          <el-tag :type="stateType(row.state)">{{ row.state }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="created_at" label="创建时间" />
      <el-table-column label="操作" width="180">
        <template #default="{ row }">
          <el-button size="small" @click="store.cancel(row.id)">取消</el-button>
          <el-button size="small" @click="store.retry(row.id)">重试</el-button>
        </template>
      </el-table-column>
    </el-table>

    <h3 class="block">任务项</h3>
    <el-table :data="store.items" border>
      <el-table-column prop="item_key" label="目标" />
      <el-table-column label="状态" width="120">
        <template #default="{ row }">
          <el-tag :type="stateType(row.state)">{{ row.state }}</el-tag>
        </template>
      </el-table-column>
      <el-table-column prop="attempts" label="尝试" width="80" />
      <el-table-column prop="error_message" label="错误" />
    </el-table>
  </div>
</template>

<style scoped>
.block {
  margin-top: 16px;
}
</style>
