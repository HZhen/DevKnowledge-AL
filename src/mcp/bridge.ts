import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js'
import { callCore, MCP_TOOL_DEFS, readRuntimeInfo } from './tools'

const server = new Server({ name: 'devknowledge-ai', version: '0.1.0' }, { capabilities: { tools: {} } })

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: MCP_TOOL_DEFS as never
}))

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  try {
    const info = readRuntimeInfo()
    const result = await callCore(request.params.name, request.params.arguments ?? {}, info)
    return { content: [{ type: 'text' as const, text: JSON.stringify(result, null, 2) }] }
  } catch (err) {
    return {
      content: [{ type: 'text' as const, text: `错误：${err instanceof Error ? err.message : String(err)}` }],
      isError: true
    }
  }
})

async function main(): Promise<void> {
  const transport = new StdioServerTransport()
  await server.connect(transport)
}

main().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`)
  process.exit(1)
})
