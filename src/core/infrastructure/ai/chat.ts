export type ChatKind = 'ollama' | 'openai' | 'fake'

export interface ChatConfig {
  kind: ChatKind
  baseUrl: string
  model: string
  apiKey?: string
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant'
  content: string
}

export type ChatEvent =
  | { type: 'delta'; text: string }
  | { type: 'done'; text: string }
  | { type: 'error'; message: string }

export interface ChatProvider {
  kind: ChatKind
  model: string
  stream(messages: ChatMessage[], signal: AbortSignal): AsyncIterable<ChatEvent>
}

async function* ollamaStream(response: Response): AsyncGenerator<ChatEvent> {
  const reader = response.body?.getReader()
  if (!reader) return
  const decoder = new TextDecoder()
  let buffer = ''
  let full = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed) continue
      try {
        const json = JSON.parse(trimmed) as { message?: { content?: string }; done?: boolean }
        const text = json.message?.content ?? ''
        if (text) {
          full += text
          yield { type: 'delta', text }
        }
        if (json.done) return
      } catch {
        // 忽略非法行
      }
    }
  }
  yield { type: 'done', text: full }
}

async function* openAiStream(response: Response): AsyncGenerator<ChatEvent> {
  const reader = response.body?.getReader()
  if (!reader) return
  const decoder = new TextDecoder()
  let buffer = ''
  let full = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      const trimmed = line.trim()
      if (!trimmed.startsWith('data:')) continue
      const payload = trimmed.slice(5).trim()
      if (payload === '[DONE]') return
      try {
        const json = JSON.parse(payload) as { choices?: { delta?: { content?: string } }[] }
        const text = json.choices?.[0]?.delta?.content ?? ''
        if (text) {
          full += text
          yield { type: 'delta', text }
        }
      } catch {
        // 忽略非法 data 行
      }
    }
  }
  yield { type: 'done', text: full }
}

export function createChatProvider(config: ChatConfig): ChatProvider {
  switch (config.kind) {
    case 'ollama':
      return {
        kind: 'ollama',
        model: config.model,
        async *stream(messages, signal) {
          const response = await fetch(`${config.baseUrl.replace(/\/$/, '')}/api/chat`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ model: config.model, messages, stream: true }),
            signal
          })
          if (!response.ok) throw new Error(`Ollama 聊天失败：HTTP ${response.status}`)
          yield* ollamaStream(response)
        }
      }
    case 'openai':
      return {
        kind: 'openai',
        model: config.model,
        async *stream(messages, signal) {
          const response = await fetch(`${config.baseUrl.replace(/\/$/, '')}/chat/completions`, {
            method: 'POST',
            headers: {
              'content-type': 'application/json',
              ...(config.apiKey ? { authorization: `Bearer ${config.apiKey}` } : {})
            },
            body: JSON.stringify({ model: config.model, messages, stream: true }),
            signal
          })
          if (!response.ok) throw new Error(`OpenAI 兼容聊天失败：HTTP ${response.status}`)
          yield* openAiStream(response)
        }
      }
    case 'fake':
      return {
        kind: 'fake',
        model: config.model,
        async *stream(messages) {
          const query = messages.filter((m) => m.role === 'user').map((m) => m.content).join(' ')
          const answer = `根据知识库，关于「${query.slice(0, 40)}」的回答见引用 [1]。`
          const chunks = answer.match(/.{1,8}/g) ?? [answer]
          for (const chunk of chunks) {
            yield { type: 'delta', text: chunk }
            await new Promise((resolve) => setTimeout(resolve, 5))
          }
          yield { type: 'done', text: answer }
        }
      }
  }
}
