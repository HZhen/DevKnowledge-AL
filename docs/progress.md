# 进度记录

## 当前状态

- 阶段：M0–M4 完成（macOS arm64 已验证；macOS x64、Windows x64 待 CI / 人工验证）。
- 环境：Node 24.14.0（npm 11.9.0），macOS arm64，Electron 45.6.0。

## M0–M3 完成项（保留）

- 工程骨架、原生依赖 PoC、库底座、采集/导入/阅读、检索。详见提交 3e9aaaa、be9a4b3、28a8aae、99b8926。

## M4 完成项与证据

1. 聊天：ChatProvider 接口 + Ollama `/api/chat`、OpenAI 兼容 `/chat/completions` 流式（SSE/NDJSON）、测试 fake。
2. 问答：检索→构造上下文→生成→校验引用 ID→持久化；引用含 documentId/versionId/chunkId/标题/来源/段落定位；
   只接受上下文实际提供的引用号；检索片段按 token 预算截断；历史按预算截断。
3. 无命中不编造：检索为空时返回证据不足说明，不调用模型、不生成引用。
4. 流式与取消：Core 通过 utilityProcess 事件流式回传，AbortController 支持取消。
5. MCP：四个只读工具（search_knowledge / read_document / get_chunks / list_collections）；
   Core 本地 Unix socket + 随机会话凭证（0600）；stdio bridge 仅协议、日志走 stderr；
   应用未运行/库未打开时返回明确错误。

### 验证证据（PoC，Electron 运行时通过；打包产物通过 M4）

- `poc:m4`：流式 start/delta/done 正常；引用 [1] 校验并持久化到 message_citations；
  无命中 insufficient=true 且 citations=0；conversations/messages 持久化正确。
- `poc:mcp`：bridge 通过 stdio 完成 initialize + tools/list（4 个工具）+ tools/call
  search_knowledge（返回 documentId）；停止服务后返回“桌面应用未运行…”明确错误。

其他：`npm run typecheck` 通过；`npm test` 通过（13/13）；`npm run package:mac` 通过；
打包产物正常模式窗口冒烟存活且无错误日志。

## 未验证 / 已知限制

- macOS x64、Windows x64 未验证；CI 矩阵见 .github/workflows/ci.yml。
- 图标与签名/公证未配置。
- 真实 Ollama/OpenAI 聊天与 embedding 未做集成验收（本机无对应服务），流程用 fake 覆盖。
- MCP bridge 开发态用 tsx 运行；生产态可执行文件打包与客户端配置导出在 M5 完成。
- Windows named pipe 替代 Unix socket 未实现（当前仅 macOS 已验证）。

## 下一步

- 进入 M5：一致性备份/恢复、目录迁移、孤立文件回收、安装包与签名、README 与验收、
  检索评估脚本（Recall@10）。
