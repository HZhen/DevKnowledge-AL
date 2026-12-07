<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { ElMessage } from 'element-plus'
const items = ref<{ id: string; title: string; sourceUri: string }[]>([])
const busy = ref(false)
const error = ref('')
async function load(): Promise<void> {
  error.value = ''
  try { items.value = await window.api.document.list({ deletedOnly: true }) as typeof items.value }
  catch (err) { error.value = String(err) }
}
async function restore(id: string): Promise<void> {
  if (busy.value) return
  busy.value = true
  try { await window.api.document.restore(id); await load(); ElMessage.success('已恢复到文档列表') }
  catch (err) { error.value = String(err) }
  finally { busy.value = false }
}
onMounted(load)
</script>
<template>
  <h2>回收站</h2>
  <p>删除的文档会保留在这里，可恢复正文、历史版本、标签和收藏。恢复后如需语义检索，请更新索引。</p>
  <el-button :disabled="busy" @click="load">刷新</el-button>
  <el-alert v-if="error" type="error" :title="error" :closable="false" />
  <el-empty v-if="!items.length && !error" description="回收站为空" />
  <el-card v-for="item in items" :key="item.id" style="margin-top: 12px">
    <strong>{{ item.title }}</strong>
    <p>{{ item.sourceUri }}</p>
    <el-button :disabled="busy" @click="restore(item.id)">恢复文档</el-button>
  </el-card>
</template>
