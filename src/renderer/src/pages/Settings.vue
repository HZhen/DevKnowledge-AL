<script setup lang="ts">
import { ref } from 'vue'
import { useSettingsStore } from '../stores/settings'

const settings = useSettingsStore()
const selfTest = ref('')

async function runCredentialSelfTest(): Promise<void> {
  const key = 'settings-self-test'
  const value = 'devknowledge-roundtrip'
  try {
    await window.api.credential.set(key, value)
    const got = await window.api.credential.get(key)
    await window.api.credential.delete(key)
    selfTest.value =
      got === value
        ? `读写与删除成功（存储方式：${settings.credentialMode}）`
        : '读写结果不一致'
  } catch (err) {
    selfTest.value = err instanceof Error ? err.message : String(err)
  }
}
</script>

<template>
  <div>
    <h2>设置</h2>

    <el-card class="block">
      <template #header>外观</template>
      <el-radio-group :model-value="settings.theme" @update:model-value="settings.setTheme($event)">
        <el-radio-button value="light">浅色</el-radio-button>
        <el-radio-button value="dark">深色</el-radio-button>
        <el-radio-button value="system">跟随系统</el-radio-button>
      </el-radio-group>
    </el-card>

    <el-card class="block">
      <template #header>凭证存储</template>
      <p>
        凭证通过系统加密存储封装，当前方式：
        <el-tag>{{ settings.credentialMode === 'encrypted' ? '系统加密落盘' : '仅会话内保存' }}</el-tag>
      </p>
      <el-button @click="runCredentialSelfTest()">自检</el-button>
      <el-alert v-if="selfTest" type="info" :title="selfTest" :closable="false" class="block" />
    </el-card>
  </div>
</template>

<style scoped>
.block {
  margin-top: 16px;
}
</style>
