<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useSettingsStore } from '../stores/settings'

const settings = useSettingsStore()
const selfTest = ref('')
const busy = ref(false)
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
  try {
    const config = await window.api.ai.config() as { embedding?: { kind: 'ollama' | 'openai'; baseUrl: string; model: string }; chat?: { kind: 'ollama' | 'openai'; baseUrl: string; model: string } }
    if (config.embedding) { embedKind.value = config.embedding.kind; embedBaseUrl.value = config.embedding.baseUrl; embedModel.value = config.embedding.model }
    if (config.chat) { chatKind.value = config.chat.kind; chatBaseUrl.value = config.chat.baseUrl; chatModel.value = config.chat.model }
    if (await window.api.credential.has('embedding.apiKey')) embedStatus.value = '已保存 API Key，留空则保留'
    if (await window.api.credential.has('chat.apiKey')) chatStatus.value = '已保存 API Key，留空则保留'
  } catch (err) { chatStatus.value = String(err) }
  await loadIndexStatus()
})

function configFor(target: 'embedding' | 'chat'): { kind: string; baseUrl: string; model: string } {
  const config = target === 'embedding'
    ? { kind: embedKind.value, baseUrl: embedBaseUrl.value.trim(), model: embedModel.value.trim() }
    : { kind: chatKind.value, baseUrl: chatBaseUrl.value.trim(), model: chatModel.value.trim() }
  if (!config.model) throw new Error('请填写模型名')
  const url = new URL(config.baseUrl)
  if (!['http:', 'https:'].includes(url.protocol)) throw new Error('服务地址必须是 HTTP 或 HTTPS')
  return config
}
async function perform(target: 'embedding' | 'chat', action: 'save' | 'test' | 'build'): Promise<void> {
  if (busy.value) return
  busy.value = true
  const status = target === 'embedding' ? embedStatus : chatStatus
  const key = target === 'embedding' ? embedApiKey : chatApiKey
  try {
    const config = configFor(target)
    if (action === 'test') {
      await window.api.ai.test(target, { ...config, apiKey: key.value || undefined })
      status.value = '连接测试成功'
    } else {
      if (key.value) await window.api.credential.set(`${target}.apiKey`, key.value)
      if (target === 'embedding') await window.api.embedding.configure(config)
      else await window.api.chat.configure(config)
      key.value = ''
      if (action === 'build') {
        await window.api.embedding.build(config)
        status.value = '索引更新完成，新增内容已补齐，旧版本已清理'
      } else status.value = '配置已保存，已保存的密钥会继续使用'
    }
  } catch (err) { status.value = err instanceof Error ? err.message : String(err) }
  finally { busy.value = false }
}
async function saveEmbedding(): Promise<void> { await perform('embedding', 'save') }
async function buildIndex(): Promise<void> { await perform('embedding', 'build') }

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

async function saveChat(): Promise<void> { await perform('chat', 'save') }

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
      <fieldset class="form" :disabled="busy">
        <el-select v-model="embedKind" style="width: 160px">
          <el-option label="Ollama 本地" value="ollama" />
          <el-option label="OpenAI 兼容" value="openai" />
        </el-select>
        <el-input v-model="embedBaseUrl" placeholder="Base URL" style="width: 260px" />
        <el-input v-model="embedModel" placeholder="模型名" style="width: 200px" />
        <el-input v-model="embedApiKey" type="password" placeholder="API Key（云端）" style="width: 220px" show-password />
        <el-button type="primary" @click="saveEmbedding()">保存</el-button>
        <el-button @click="buildIndex()">更新索引</el-button>
        <el-button @click="perform('embedding', 'test')">测试连接</el-button>
      </fieldset>
      <el-alert v-if="embedStatus" type="info" :title="embedStatus" :closable="false" class="block" />
    </el-card>

    <el-card class="block">
      <template #header>聊天模型（问答）</template>
      <fieldset class="form" :disabled="busy">
        <el-select v-model="chatKind" style="width: 160px">
          <el-option label="Ollama 本地" value="ollama" />
          <el-option label="OpenAI 兼容" value="openai" />
        </el-select>
        <el-input v-model="chatBaseUrl" placeholder="Base URL" style="width: 260px" />
        <el-input v-model="chatModel" placeholder="模型名" style="width: 200px" />
        <el-input v-model="chatApiKey" type="password" placeholder="API Key（云端）" style="width: 220px" show-password />
        <el-button type="primary" @click="saveChat()">保存</el-button>
        <el-button @click="perform('chat', 'test')">测试连接</el-button>
      </fieldset>
      <el-alert v-if="chatStatus" type="info" :title="chatStatus" :closable="false" class="block" />
    </el-card>
  </div>
</template>

<style scoped>
.block {
  margin-top: 16px;
}

.form {
  border: 0;
  padding: 0;
  margin: 0;
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
  align-items: center;
}
</style>
