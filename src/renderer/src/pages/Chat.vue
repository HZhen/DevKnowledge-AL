<script setup lang="ts">
import { onMounted, onUnmounted, ref } from 'vue'

interface ChatMessageShape {
  id: string
  role: 'user' | 'assistant'
  content: string
  state: string
  citations: { no: number; documentId: string; title: string; sourceUri: string }[]
}

const conversations = ref<{ id: string; title: string }[]>([])
const activeConversation = ref<string>()
const messages = ref<ChatMessageShape[]>([])
const input = ref('')
const streaming = ref(false)
const chatConfig = ref<{ kind: string; baseUrl: string; model: string } | null>(null)
const embeddingConfig = ref<{ kind: string; baseUrl: string; model: string } | null>(null)
const notice = ref('')
let unsubscribe: (() => void) | null = null
let currentStreamId = ''

onMounted(async () => {
  unsubscribe = window.api.chat.onEvent(handleEvent)
  await loadConversations()
  const config = (await window.api.ai.config()) as {
    chat: { kind: string; baseUrl: string; model: string } | null
    embedding: { kind: string; baseUrl: string; model: string } | null
  }
  chatConfig.value = config.chat
  embeddingConfig.value = config.embedding
  if (!config.chat) notice.value = '尚未配置聊天模型，请到「设置」填写 Ollama 或 OpenAI 兼容模型。'
})

onUnmounted(() => {
  unsubscribe?.()
})

async function loadConversations(): Promise<void> {
  conversations.value = (await window.api.chat.conversations()) as { id: string; title: string }[]
}

async function openConversation(id: string): Promise<void> {
  activeConversation.value = id
  messages.value = (await window.api.chat.messages(id)) as ChatMessageShape[]
}

async function newConversation(): Promise<void> {
  activeConversation.value = undefined
  messages.value = []
}

async function send(): Promise<void> {
  const query = input.value.trim()
  if (!query || streaming.value) return
  input.value = ''
  messages.value.push({ id: 'u', role: 'user', content: query, state: 'completed', citations: [] })
  messages.value.push({ id: 'a', role: 'assistant', content: '', state: 'streaming', citations: [] })
  streaming.value = true
  const result = (await window.api.chat.ask(query, {
    conversationId: activeConversation.value,
    chat: chatConfig.value ?? undefined,
    embedding: embeddingConfig.value ?? undefined
  })) as { streamId: string }
  currentStreamId = result.streamId
}

function cancel(): void {
  if (currentStreamId) void window.api.chat.cancel(currentStreamId)
}

function handleEvent(data: unknown): void {
  const payload = data as { event: { type: string; text?: string; answer?: string; citations?: ChatMessageShape['citations']; conversationId?: string; message?: string } }
  const event = payload.event
  const assistant = messages.value[messages.value.length - 1]
  if (!assistant || assistant.role !== 'assistant') return
  if (event.type === 'start') {
    if (!activeConversation.value && event.conversationId) activeConversation.value = event.conversationId
  } else if (event.type === 'delta') {
    assistant.content += event.text ?? ''
  } else if (event.type === 'done') {
    assistant.content = event.answer ?? assistant.content
    assistant.citations = event.citations ?? []
    assistant.state = 'completed'
    streaming.value = false
    void loadConversations()
  } else if (event.type === 'error') {
    assistant.content = `[错误] ${event.message ?? ''}`
    assistant.state = 'failed'
    streaming.value = false
  }
}
</script>

<template>
  <div class="chat">
    <el-card class="side">
      <template #header>对话</template>
      <el-button size="small" @click="newConversation()">新对话</el-button>
      <div v-for="c in conversations" :key="c.id" class="conv" @click="openConversation(c.id)">
        {{ c.title }}
      </div>
    </el-card>

    <div class="main">
      <el-alert v-if="notice" type="info" :title="notice" :closable="false" />
      <div class="messages">
        <div v-for="m in messages" :key="m.id" :class="['msg', m.role]">
          <div class="bubble">{{ m.content || (m.state === 'streaming' ? '…' : '') }}</div>
          <div v-if="m.citations?.length" class="citations">
            <el-tag v-for="c in m.citations" :key="c.no" size="small">
              <router-link :to="`/reader/${c.documentId}`">[{{ c.no }}] {{ c.title }}</router-link>
            </el-tag>
          </div>
        </div>
      </div>
      <div class="input-bar">
        <el-input v-model="input" placeholder="向知识库提问" @keyup.enter="send()" />
        <el-button v-if="!streaming" type="primary" @click="send()">发送</el-button>
        <el-button v-else type="danger" @click="cancel()">停止</el-button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.chat {
  display: flex;
  gap: 16px;
  height: calc(100vh - 120px);
}

.side {
  width: 220px;
  flex-shrink: 0;
}

.conv {
  padding: 6px 0;
  cursor: pointer;
  color: var(--el-text-color-regular);
}

.main {
  flex: 1;
  display: flex;
  flex-direction: column;
}

.messages {
  flex: 1;
  overflow: auto;
  padding: 8px;
}

.msg {
  margin-bottom: 12px;
}

.msg.user {
  text-align: right;
}

.bubble {
  display: inline-block;
  padding: 8px 12px;
  border-radius: 8px;
  background: var(--el-fill-color-light);
  white-space: pre-wrap;
  max-width: 80%;
  text-align: left;
}

.citations {
  margin-top: 6px;
}

.input-bar {
  display: flex;
  gap: 8px;
}
</style>
