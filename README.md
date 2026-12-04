# DevKnowledge AI

本地技术知识库桌面应用（macOS / Windows）。采集线上技术资料并持久化在用户自定义目录，
支持离线阅读、关键词/向量/混合检索、本地或云端 AI 问答，并向外部 AI 提供只读 MCP 检索工具。

## 当前阶段

M0–M5 已实现并通过 macOS arm64 验证。各阶段进度与验证证据见 [docs/progress.md](docs/progress.md)。

## 环境要求

- Node >= 22.12（推荐 24.14，本机 nvm 提供）。项目根 `.nvmrc` 已指定 24.14.0。
- 运行 npm 脚本前请保证 node 24 的 bin 目录在 PATH 最前，避免 `.bin` shim 通过
  `#!/usr/bin/env node` 解析到系统默认的旧版 node。

```bash
nvm use 24.14.0
npm install          # postinstall 会用 electron-builder 重建 better-sqlite3
```

## 常用命令

```bash
npm run dev           # 开发模式
npm run build         # 构建 main/preload/renderer 到 out/
npm run typecheck     # tsc + vue-tsc
npm test              # vitest 单元测试
npm run poc:m1        # 各阶段端到端 PoC：m1/m2/m3/m4/m5/mcp（或 poc:all）
npm run package:mac   # macOS 解包 .app（未签名）
npm run package:mac:dmg
npm run package:win   # Windows NSIS
```

## 新建 Markdown 文档

打开知识库后，在「文档」页点击「新建 Markdown」，填写标题与正文，点击「保存到知识库」。
内容以 `.md` 原文和规范正文保存在当前库，并建立关键词索引，可阅读、收藏、添加标签和集合。

## 数据目录

用户选择的自定义目录内包含 `library.json`、`knowledge.sqlite`、`content/`（原文/规范化 Markdown）、
`assets/`（按内容 hash 去重）、`staging/`、`backups/`、`logs/`。数据库与正文默认未加密；
云端密钥只存系统凭证库，不进入库目录、日志或备份。

## 备份 / 恢复 / 迁移

- 完整备份：设置→知识库→维护→完整备份（SQLite backup API 快照 + content/assets/library.json）。
- 恢复：维护区选择备份恢复，会覆盖当前库内容。
- 目录迁移：维护区输入目标绝对路径，复制并校验后打开目标，原目录保留。
- 启动时自动回收崩溃遗留的孤儿版本目录与 staging 临时文件。

## MCP 只读检索

四个工具：`search_knowledge`、`read_document`、`get_chunks`、`list_collections`。
开发态启动 bridge：

```bash
./node_modules/.bin/tsx src/mcp/bridge.ts
```

bridge 通过 Core 的本地 socket + 随机会话凭证访问正在运行且已打开知识库的应用；应用未运行时
返回明确错误。生产态可执行文件打包与各客户端配置格式验证见后续交付说明。

## 已验证平台

- macOS arm64：本地开发机已验证（类型检查、13 项单测、M1–M5 与 MCP 端到端 PoC、打包产物 PoC 与窗口冒烟）；
  CI 用 `macos-15`（arm64）回归。
- Windows x64：由 CI 的 `windows-latest`（x64）验证。
- macOS x64：GitHub 已于 2026-11-02 下线全部 Intel macOS 托管 runner（macos-13 更早下线），
  无托管环境可验证，需自建 Intel Mac runner 后自行跑 CI 矩阵。

## 已知限制

- 应用图标与 macOS 签名/公证、Windows 签名未配置；当前打包为未签名内部包。
- 真实 Ollama/OpenAI 的聊天与 embedding 未做集成验收（本机无对应服务），流程用 fake 提供者覆盖。
- 中文分词用纯 JS 词典（segmentit）；混合检索参数为方案初值，Recall@10 目标需真实 embedding
  与固定评估集最终确认。
- MCP bridge 生产态打包、Windows named pipe 替代 Unix socket 尚未完成。

## 版本

0.1.0（M0–M5 基线）。
