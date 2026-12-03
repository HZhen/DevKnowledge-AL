<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useSettingsStore } from '../stores/settings'

const settings = useSettingsStore()
const selfTest = ref('')
const embedKind = ref<'ollama' | 'openai'>('ollama')
const embedBaseUrl = ref('http://127.0.0.1:11434')
const embedModel = ref('')
const embedApiKey = ref('')
const embedStatus = ref('')
const chatKind = ref<'ollama' | 'openai'>('ollama')
const chatBaseUrl = ref('http://127.0.0.1:11434')
const chatModel = ref('')
const chatApiKey = ref('')
const chatStatus = ref('')

onMounted(async () => {
  await loadIndexStatus()
})

async function saveEmbedding(): Promise<void> {
  await window.api.embedding.configure({ kind: embedKind.value, baseUrl: embedBaseUrl.value, model: embedModel.value })
  if (embedApiKey.value) {
    await window.api.credential.set('embedding.apiKey', embedApiKey.value)
  }
  embedStatus.value = '配置已保存（密钥已加密存储）'
}

async function buildIndex(): Promise<void> {
  try {
    const result = await window.api.embedding.build({
      kind: embedKind.value,
      baseUrl: embedBaseUrl.value,
      model: embedModel.value
    })
    embedStatus.value = `索引构建完成：${JSON.stringify(result)}`
  } catch (err) {
    embedStatus.value = err instanceof Error ? err.message : String(err)
  }
}

async function loadIndexStatus(): Promise<void> {
  try {
    const status = (await window.api.search.indexStatus()) as { activeProfileId: string | null; profiles: { model: string; state: string }[] }
    embedStatus.value =
      status.profiles.length === 0
        ? '尚无向量索引'
        : `索引数 ${status.profiles.length}，当前激活：${status.activeProfileId ?? '无'}`
  } catch {
    // 忽略
  }
}

async function saveChat(): Promise<void> {
  await window.api.chat.configure({ kind: chatKind.value, baseUrl: chatBaseUrl.value, model: chatModel.value })
  if (chatApiKey.value) {
    await window.api.credential.set('chat.apiKey', chatApiKey.value)
  }
  chatStatus.value = '聊天模型配置已保存（密钥已加密存储）'
}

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

    <el-card class="block">
      <template #header>Embedding（向量检索）</template>
      <div class="form">
        <el-select v-model="embedKind" style="width: 160px">
          <el-option label="Ollama 本地" value="ollama" />
          <el-option label="OpenAI 兼容" value="openai" />
        </el-select>
        <el-input v-model="embedBaseUrl" placeholder="Base URL" style="width: 260px" />
        <el-input v-model="embedModel" placeholder="模型名" style="width: 200px" />
        <el-input v-model="embedApiKey" type="password" placeholder="API Key（云端）" style="width: 220px" show-password />
        <el-button type="primary" @click="saveEmbedding()">保存</el-button>
        <el-button @click="buildIndex()">构建索引</el-button>
      </div>
      <el-alert v-if="embedStatus" type="info" :title="embedStatus" :closable="false" class="block" />
    </el-card>

    <el-card class="block">
      <template #header>聊天模型（问答）</template>
      <div class="form">
        <el-select v-model="chatKind" style="width: 160px">
          <el-option label="Ollama 本地" value="ollama" />
          <el-option label="OpenAI 兼容" value="openai" />
        </el-select>
        <el-input v-model="chatBaseUrl" placeholder="Base URL" style="width: 260px" />
        <el-input v-model="chatModel" placeholder="模型名" style="width: 200px" />
        <el-input v-model="chatApiKey" type="password" placeholder="API Key（云端）" style="width: 220px" show-password />
        <el-button type="primary" @click="saveChat()">保存</el-button>
      </div>
      <el-alert v-if="chatStatus" type="info" :title="chatStatus" :closable="false" class="block" />
    </el-card>
  </div>
</template>

<style scoped>
.block {
  margin-top: 16px;
}

.form {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}
</style>
