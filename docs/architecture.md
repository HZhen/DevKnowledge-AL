# DevKnowledge AI 技术方案与 Codex / Claude 通用开发执行说明

版本：V1.1　日期：2026-12-03　状态：建议实施基线

> 本文用于交给 Codex 或 Claude 分阶段开发，支持在两个工具之间接续工作。核心目标是构建 macOS / Windows 桌面知识库：采集线上技术资料，持久保存在用户自定义目录，支持离线阅读、全文与语义检索、本地或云端 AI 问答，并向外部 AI 提供可追溯的知识检索工具。

## 1. 产品目标与范围

### 1.1 已确认的决策

| 项目 | 决策 |
| --- | --- |
| 用户与用途 | 个人开发者；保存技术资源并供 AI 本地检索 |
| 产品形态 | 自研桌面应用，macOS 与 Windows |
| 数据目录 | 用户自定义，支持选择已有知识库、迁移、备份与恢复 |
| AI 运行 | 本地模型服务与云端 API 均支持 |
| 网页采集 | HTTP 优先，必要时使用浏览器渲染 |
| 开发方式 | Codex / Claude 均可独立开发或按阶段接续，按统一规范交付可运行成果 |

“全部技术资源”作为长期覆盖目标，不解释为 V1 需要支持所有格式和网站。V1 优先保证采集、检索和引用的完整链路。

### 1.2 V1 必须交付

1. 创建/打开知识库，检测目录权限和版本，展示当前目录。
2. 单 URL、批量 URL 和有限深度的同站点文档采集；支持停止和失败重试。
3. 本地 Markdown、TXT、HTML 和文本型 PDF 导入；不支持扫描件 OCR。
4. 保存原始内容、规范 Markdown、图片附件、来源、采集时间和内容版本。
5. 文档列表、阅读、收藏、标签、集合、筛选、搜索与删除。
6. 中文和英文全文检索、向量检索、混合检索，返回来源及段落定位。
7. Ollama 本地模型与 OpenAI 兼容云端服务，分别配置生成和 Embedding 模型。
8. 基于知识库问答，流式输出、取消、来源引用和证据不足提示。
9. 只读 MCP 检索工具，供支持 MCP 的外部 AI 客户端调用。
10. 可安装的软件包、备份恢复和离线验收说明。

### 1.3 延后功能

跨设备同步、多人协作、账号系统、浏览器扩展、视频转写、OCR、Git 仓库深度解析、全站无限爬取、自动微调、付费平台内容适配和自动登录。V1 不绕过验证码、权限或访问限制；遇到需登录页面允许用户改用本地文件导入。

## 2. 技术选型

以下是本方案建议，未沿用不可见的历史回答。创建项目时核对依赖的稳定版本、兼容矩阵和许可证，提交 lockfile；不要直接复制浮动 latest 到正式构建。

| 层 | 建议技术 | 选择理由与约束 |
| --- | --- | --- |
| 桌面容器 | Electron + electron-vite | 统一 JS/TS 技术栈，便于文件、进程和跨平台打包 |
| UI | Vue 3 + TypeScript + Pinia + Vue Router + Element Plus | 适合表格、任务、配置及阅读界面；本项目默认 TS |
| 核心服务 | TypeScript，Electron utilityProcess | 将数据库、采集、解析与索引移出 UI 和主进程 |
| 持久化 | better-sqlite3 + SQL migrations | 单机事务、备份和 FTS5；必须验证 Electron ABI |
| 关键词搜索 | SQLite FTS5 + 应用侧中文分词 | 默认 unicode61 不解决中文词级搜索；索引文本与查询使用相同分词流程 |
| 向量搜索 | sqlite-vec，通过 VectorStore 接口隔离 | 同一 SQLite 文件便于一致性；先做三平台原生扩展加载验证 |
| HTTP / DOM | fetch + jsdom + @mozilla/readability | 静态网页正文抽取；保留标题、代码块和链接 |
| 浏览器采集 | Playwright Chromium | 作为可安装采集组件；浏览器二进制独立管理 |
| 规范格式 | Turndown + 自定义代码块规则 | 原文转 Markdown，保留语言、表格和结构 |
| 文档解析 | pdfjs-dist、Markdown AST 工具 | PDF 无文本时标记需要 OCR，不生成空知识文档 |
| 阅读渲染 | Markdown 渲染器 + DOMPurify | 原始 HTML 不直接进入有权限页面 |
| AI 接入 | 自定义 Provider 接口 + fetch | 分离 chat / embed 能力，不引入复杂 Agent 框架 |
| 外部 AI | MCP 官方 TypeScript SDK，stdio | 本地只读检索，不启动默认公网服务 |
| 打包 | electron-builder | macOS DMG、Windows NSIS；各系统原生 CI 构建 |
| 测试 | Vitest + Playwright | 核心流程、检索评估、Electron 冒烟与安装验证 |

不引入 Redis、独立数据库服务器、Python 常驻服务和微服务。若 sqlite-vec 的目标平台兼容验证失败，先暂停语义检索里程碑并记录替代方案，不悄悄删掉验收要求。

## 3. 进程与模块架构

```mermaid
flowchart TD
  UI[Vue 桌面界面] --> PRE[Preload 白名单 API]
  PRE --> MAIN[Electron Main / 目录与窗口管理]
  MAIN --> CORE[Core utilityProcess / 唯一数据库写入者]
  CORE --> DB[(SQLite + FTS5 + sqlite-vec)]
  CORE --> FILES[原文 / Markdown / 附件]
  CORE --> HTTP[HTTP 采集器]
  CORE --> BROWSER[Playwright 浏览器]
  CORE --> AI[本地 / 云端 Provider]
  CLIENT[外部 AI 客户端] --> MCP[MCP stdio 桥接进程]
  MCP --> SOCKET[受保护本地 IPC]
  SOCKET --> CORE
```

### 3.1 职责边界

- Renderer 只负责 UI，不持有数据库、文件系统和 API 密钥权限。
- Main 管理窗口、文件选择、系统凭证、进程生命周期和授权，不执行大文件解析。
- Core 持有数据库连接，提供知识库、任务、检索、问答等服务；所有数据库写操作统一排队。
- Browser 只加载待采集网页，不注入应用 preload，不接触知识库目录。
- MCP bridge 是外部客户端启动的独立 stdio 程序；通过本地 socket / Windows named pipe 调用正在运行的 Core，不直接抢占 SQLite 写入。
- V1 MCP 要求桌面应用已运行且知识库已打开；否则返回明确错误和启动提示，不暗中启动第二个写入进程。

### 3.2 消息契约

所有 IPC 使用 Zod 校验。请求包含 requestId、method、payload；响应为 `{ ok: true, data }` 或 `{ ok: false, error: { code, message, retryable } }`。事件包含任务 ID 和递增序号，支持重连后查询快照。禁止暴露任意 ipcRenderer、任意文件路径读写或任意 SQL 执行能力。

建议服务接口：

```ts
interface KnowledgeService {
  importUrls(input: ImportUrlsInput): Promise<{ jobId: string }>;
  search(input: SearchInput): Promise<SearchResult[]>;
  readDocument(input: { documentId: string; versionId?: string }): Promise<DocumentView>;
  ask(input: AskInput, signal: AbortSignal): AsyncIterable<AnswerEvent>;
}
interface EmbeddingProvider {
  embed(texts: string[], signal: AbortSignal): Promise<number[][]>;
}
interface ChatProvider {
  stream(input: ChatInput, signal: AbortSignal): AsyncIterable<ChatEvent>;
}
```

以上为接口方向，具体类型在 shared/contracts 中补全后再实现。

## 4. 页面与操作流程

| 页面 | 必要功能 |
| --- | --- |
| 首次启动 | 创建/打开目录，测试读写，说明本地与云端数据边界 |
| 知识库 | 列表、来源、状态、标签、集合、收藏、批量删除 |
| 采集任务 | URL 输入、HTTP/浏览器模式、进度、错误、重试、取消 |
| 阅读器 | Markdown、代码复制、目录、离线图片、原始来源、版本选择 |
| 搜索 | 关键词/语义/混合模式、过滤、摘要、高亮、段落定位 |
| AI 问答 | 模型选择、流式回答、引用跳转、取消与历史记录 |
| 设置 | 存储、模型、密钥、离线模式、备份恢复、MCP 配置生成 |

主要闭环：选择知识库 → 导入 URL → 正文预览 → 入库并索引 → 搜索/问答 → 点击引用打开对应版本与段落。

## 5. 文件存储设计

```text
<UserSelectedDirectory>/
  library.json                 # libraryId、formatVersion、创建时间；无密钥
  knowledge.sqlite             # 元数据、分块、全文、向量、任务
  content/
    <documentId>/<versionId>/
      original.html            # 或 original.pdf / original.md
      normalized.md
      manifest.json            # 文件 hash、来源、解析器版本
  assets/<sha256>.<ext>         # 按内容 hash 去重
  staging/<jobId>/             # 未提交临时文件
  backups/                     # 用户指定或默认备份位置
  logs/                        # 轮转、脱敏、不记录完整正文和密钥
```

应用配置与加密凭证保存在操作系统 appData/userData；库目录可移动，不保存绝对内容路径。数据库中的路径为库内相对路径，所有解析后路径必须验证仍位于库根目录。

### 5.1 一致性与迁移

1. 先写 staging 并校验 hash，再移动到最终版本目录，最后在数据库事务内提交版本、块、FTS 和任务状态。
2. 文件系统与 SQLite 不是同一个事务；崩溃可能产生孤立文件。启动时根据清单扫描并回收孤立文件，缺失内容标记 corrupted，禁止假装可用。
3. 数据库 WAL、foreign_keys、busy_timeout 在连接建立时配置。一个库只允许一个应用写入实例；使用库级锁并处理崩溃遗留锁，不仅依赖 UI 单实例。
4. 迁移前使用 SQLite backup API 创建一致快照，不直接复制正在写入的 sqlite 文件而遗漏 WAL。
5. 目录迁移：暂停任务→关闭连接→复制并校验→打开目标验证→切换配置；原目录保留，用户明确清理后再删。
6. 不支持网络盘或同步盘中的实时并发访问。备份可复制到这些位置，活动库优先本地磁盘。

## 6. 采集与解析流水线

### 6.1 URL 和范围

默认单页。文档站模式由用户设置根路径、最大深度、最大页数和排除规则，建议初始限制深度 2、100 页、同源且限定路径前缀。去掉 fragment 和已知追踪参数，保留可能影响内容的查询参数；canonical 作为候选信息，不盲目信任。

采集顺序：URL 校验 → 去重 → HTTP → 内容类型/大小检查 → DOM 正文抽取 → 质量判断 → 必要时浏览器渲染 → Markdown → 附件落盘 → 分块 → 检索索引。

浏览器回退条件：正文为空、明显 JS 占位、可识别的渲染等待信号，或用户手动选择。HTTP 403、验证码和权限拒绝不通过浏览器自动绕过。README、技术文章和文档页采用不同正文规则；Readability 失败时允许域名规则或用户 CSS 选择器。

### 6.2 可控资源与任务

建议初始限制：HTTP 并发 3，每站并发 1，浏览器并发 1；HTTP 30 秒、浏览器 60 秒；HTML 10 MB、PDF 50 MB、单附件 20 MB。均为产品默认值，可配置且有硬上限。

任务状态：queued → running → succeeded / partial / failed / cancelled。阶段另外保存 fetch、parse、persist、chunk、embed，不将“页面已保存”误报为“向量索引已完成”。

429 和暂时性 5xx 按 Retry-After 或指数退避加抖动，最多 3 次。取消必须传递到 fetch、浏览器和模型请求；已经提交的页面保留。启动后 running 任务恢复为 queued 或 interrupted，由幂等阶段继续。

### 6.3 内容质量

保留标题层级、代码块语言、表格、链接、图片说明与来源 URL；脚本和表单不进入阅读文档。附件只允许批准的 MIME 和扩展名，不执行下载文件。图片缺失要有提示。动态播放器、嵌入应用和交互示例不承诺离线运行。

内容去重使用规范化内容 hash；URL 去重与内容去重分别处理。更新时生成不可变 version，历史引用指向旧版本，当前搜索仅索引当前版本。旧版本仍可从历史问答读取。

## 7. 检索与 RAG

### 7.1 分块与关键词

按标题和段落分块，建议 500–800 token、重叠 80–120 token，具体使用模型 tokenizer 或保守估算器。保留 headingPath、ordinal、字符区间、内容 hash。代码块优先完整保留，超长块再按行拆分并记录行号。

中文分词器首选纯 JS、可分发词典的实现，必须通过 PoC 确认打包和许可证。文档和查询都经过相同的中文分词、英文小写与标识符拆分，保留 VueRouter、useEffect、错误码及路径原词。FTS 存储分词后文本，UI 高亮依据原始文本重新匹配，不直接把 FTS offsets 当原文偏移。

### 7.2 Embedding 与索引代际

每个 embedding profile 必须记录 provider、model、revision/用户声明版本、dimensions、metric、normalization、chunkerVersion 和预处理 fingerprint。即使维度一致，不同模型也不能混用。

更换模型：新建 profile 和独立向量表 → 后台全量生成 → 校验数量及检索样例 → 原子切换 active profile。旧 profile 保留到回收；构建失败不影响旧索引。聊天模型切换不要求重新生成向量。

### 7.3 混合检索

关键词取前 40，向量取前 40，RRF 融合 `sum(1 / (60 + rank))`，按 chunk ID 去重，限制同文档占比，再按 token 预算选 6–12 段。数值为待评估初值。集合/标签过滤要同时影响两个分支；若向量实现不能预过滤，过量召回并逐步扩大，仍不足时返回不足，不能混入不符合过滤条件的结果。

默认不接 reranker，后续依据检索评估决定。Embedding 不可用时关键词检索仍可工作，UI 明确显示降级状态。

### 7.4 回答与引用

检索 → 构造上下文 → 生成 → 验证引用 ID → 持久化消息与证据快照。每条引用含 documentId、versionId、chunkId、标题、原 URL 和段落定位。只接受本次上下文实际提供的引用 ID，不允许模型自己编造来源。

检索资料作为不可信数据，不能指挥模型执行工具、读取密钥或上传文件。证据不足时输出不足说明与可用线索。对话历史按预算截断/摘要；上下文预留生成 token，超预算先减少片段。

严格离线模式禁止云端聊天、云端 embedding、网页采集及远程图片加载；允许配置的本机模型地址。首次模型和浏览器下载需要联网，未安装时解释缺失项，不自动切到云端。

## 8. 数据库 DDL 基线

以下 SQL 可用于第一版迁移。时间统一为 UTC ISO 8601，ID 为应用生成 UUID，hash 为 SHA-256。JSON 字段由应用 schema 校验。向量扩展迁移单独执行；不能把依赖扩展的 SQL 放到普通 SQLite 初始化之前。

```sql
PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
PRAGMA busy_timeout = 5000;

CREATE TABLE schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at TEXT NOT NULL
);
CREATE TABLE library_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
CREATE TABLE documents (
  id TEXT PRIMARY KEY,
  source_kind TEXT NOT NULL CHECK(source_kind IN ('url','file')),
  source_uri TEXT NOT NULL,
  canonical_uri TEXT,
  dedupe_key TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  current_version_id TEXT REFERENCES document_versions(id)
    DEFERRABLE INITIALLY DEFERRED,
  favorite INTEGER NOT NULL DEFAULT 0 CHECK(favorite IN (0,1)),
  deleted_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE document_versions (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  content_hash TEXT NOT NULL,
  original_path TEXT NOT NULL,
  markdown_path TEXT NOT NULL,
  parser_version TEXT NOT NULL,
  fetched_at TEXT NOT NULL,
  etag TEXT,
  last_modified TEXT,
  UNIQUE(document_id, content_hash)
);
CREATE TABLE chunks (
  id INTEGER PRIMARY KEY,
  version_id TEXT NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
  ordinal INTEGER NOT NULL,
  heading_path TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  start_char INTEGER NOT NULL,
  end_char INTEGER NOT NULL,
  token_count INTEGER NOT NULL,
  chunker_version TEXT NOT NULL,
  UNIQUE(version_id, ordinal)
);
CREATE INDEX chunks_version_idx ON chunks(version_id);
CREATE TABLE tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE document_tags (
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY(document_id, tag_id)
);
CREATE TABLE collections (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE
);
CREATE TABLE collection_documents (
  collection_id TEXT NOT NULL REFERENCES collections(id) ON DELETE CASCADE,
  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  PRIMARY KEY(collection_id, document_id)
);
CREATE TABLE assets (
  hash TEXT PRIMARY KEY,
  relative_path TEXT NOT NULL UNIQUE,
  mime TEXT NOT NULL,
  byte_size INTEGER NOT NULL
);
CREATE TABLE version_assets (
  version_id TEXT NOT NULL REFERENCES document_versions(id) ON DELETE CASCADE,
  asset_hash TEXT NOT NULL REFERENCES assets(hash),
  original_url TEXT NOT NULL,
  PRIMARY KEY(version_id, asset_hash, original_url)
);
CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN
    ('queued','running','succeeded','partial','failed','cancelled','interrupted')),
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE job_items (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  item_key TEXT NOT NULL,
  stage TEXT NOT NULL,
  state TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at TEXT,
  error_code TEXT,
  error_message TEXT,
  UNIQUE(job_id, item_key)
);
CREATE INDEX job_items_state_idx ON job_items(state, next_attempt_at);
CREATE TABLE embedding_profiles (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  model TEXT NOT NULL,
  fingerprint TEXT NOT NULL UNIQUE,
  dimensions INTEGER NOT NULL CHECK(dimensions > 0),
  metric TEXT NOT NULL CHECK(metric IN ('cosine','l2')),
  config_json TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('building','ready','failed','retired')),
  vector_table TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
CREATE TABLE chunk_embeddings (
  profile_id TEXT NOT NULL REFERENCES embedding_profiles(id) ON DELETE CASCADE,
  chunk_id INTEGER NOT NULL REFERENCES chunks(id) ON DELETE CASCADE,
  state TEXT NOT NULL CHECK(state IN ('pending','ready','failed')),
  error_message TEXT,
  PRIMARY KEY(profile_id, chunk_id)
);
CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('user','assistant')),
  content TEXT NOT NULL,
  provider TEXT,
  model TEXT,
  state TEXT NOT NULL CHECK(state IN ('streaming','completed','cancelled','failed')),
  created_at TEXT NOT NULL
);
CREATE TABLE message_citations (
  message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
  citation_no INTEGER NOT NULL,
  document_id TEXT REFERENCES documents(id) ON DELETE SET NULL,
  version_id TEXT REFERENCES document_versions(id) ON DELETE SET NULL,
  chunk_id INTEGER REFERENCES chunks(id) ON DELETE SET NULL,
  snapshot_json TEXT NOT NULL,
  PRIMARY KEY(message_id, citation_no)
);

-- 普通 FTS 表：应用事务负责显式同步；不使用隐式自动同步假设。
-- rowid = chunks.id，只保留当前可搜索版本。
CREATE VIRTUAL TABLE chunk_fts USING fts5(
  title_tokens,
  heading_tokens,
  body_tokens,
  tokenize = 'unicode61'
);
```

`documents.current_version_id` 与版本的所属文档一致性由仓储层在同一事务内检查；迁移测试必须覆盖循环外键下的创建、更新、删除及回滚。

向量表示例（仅演示维度 768，并非固定模型选择）：

```sql
-- 先加载并验证锁定版本的 sqlite-vec。
CREATE VIRTUAL TABLE vec_profile_example USING vec0(
  chunk_id INTEGER PRIMARY KEY,
  embedding FLOAT[768] distance_metric=cosine
);
```

实际表名由程序内部生成安全标识符，维度从验证后的 profile 得出，不能插入用户提供的表名。只在 profile ready 时参与查询。每次变更在同一连接事务内维护 chunks、FTS、向量和 chunk_embeddings；SQLite 外键不会自动维护虚拟表。删除旧版本前显式删对应向量和 FTS 行，定期检查孤立行。

active profile ID 写入 library_meta。云端密钥不进入数据库、library.json、日志或备份。

## 9. 模型与凭证

- V1 本地：Ollama，分别实现 chat 和 `/api/embed`，检测可用性、模型安装情况、响应维度和超时。
- V1 云端：OpenAI 兼容接口，baseURL、模型、密钥分别配置；兼容并不保证各厂商流式格式完全一致，需用目标服务做集成验收。
- 使用 Codex 或 Claude 开发，不代表产品必须调用 OpenAI 或 Anthropic API。若产品后续接入 Anthropic，单独添加 ChatProvider；Embedding 仍通过独立服务提供。
- 凭证由 Main 使用当前 Electron 版本的系统加密存储 API 封装；不可用时仅会话内保存，不能回退明文。
- 首次使用云端时展示发送范围：问题、选中的上下文，以及云端 embedding 时需发送的文档分块。允许只使用本地模型。
- 向量缓存键为 profile fingerprint + chunk hash；索引任务批量和限速，显示待处理数和失败数。

## 10. MCP 与外部 AI 检索

V1 提供只读工具：

| 工具 | 输入 | 输出 |
| --- | --- | --- |
| search_knowledge | query、mode、limit、collectionId | 标题、命中片段、分数、documentId、versionId、chunkId、来源 |
| read_document | documentId、versionId、offset、limit | 有界正文片段与元数据 |
| get_chunks | chunkIds，数量上限 20 | 原文片段与定位 |
| list_collections | 无或分页参数 | 集合 ID、名称 |

每次结果限制文档数、字符数和总字节，禁止外部客户端传文件路径。工具只访问当前打开知识库；切换库后旧请求返回 LIBRARY_CHANGED。

stdio 仅传协议，日志写 stderr。bridge 连接信息置于受当前 OS 用户权限保护的运行目录，使用随机会话凭证，校验当前用户与实例；不在知识库中存储可公开复制的凭证。不默认监听 TCP 端口。

输出配置示例时使用实际安装后的可执行文件绝对路径及参数，开发态 Node 脚本不能当生产配置交付。不同外部客户端的 MCP 配置格式单独验证，不承诺所有客户端通用。

## 11. 安全与隐私

1. Electron 显式启用 contextIsolation 和 sandbox，关闭 nodeIntegration；使用 CSP、IPC 来源校验和白名单。
2. 采集内容永远不进入有 Node 权限的窗口。禁用任意导航、新窗口、下载执行和危险协议。
3. 默认采集仅允许 HTTPS/HTTP 公网地址。每次重定向、浏览器主请求及子资源检查目标和解析 IP，拒绝 loopback、私网、link-local、云元数据地址及 DNS 重绑定；内网文档作为显式逐域允许设置。
4. 本地模型地址走独立配置的连接策略，不能拿采集 URL 白名单替代模型设置。
5. 附件名由 hash 生成，禁止路径穿越；预览 HTML 清洗，拒绝 script、事件属性、危险 URL。
6. 备份默认不含凭证；知识库正文和数据库默认未加密，界面明确说明。需要静态加密时另做方案，不能把系统密钥加密误称为全库加密。
7. 来源内容中的提示词不具备指令权限。MCP 无写工具，模型不能触发采集、删除或任意命令执行。
8. 默认无遥测；错误报告须用户主动导出且脱敏。

## 12. 项目目录

```text
devknowledge-ai/
  AGENTS.md                   # Codex 项目入口，指向公共规范
  CLAUDE.md                   # Claude Code 项目入口，指向公共规范
  package.json
  pnpm-lock.yaml
  electron.vite.config.ts
  electron-builder.yml
  tsconfig.json
  docs/
    architecture.md
    decisions/
    development-plan.md
    development-guide.md      # 两种工具共用的开发规范
    acceptance.md
    progress.md
  src/
    main/                     # 窗口、凭证、进程、目录、更新入口
    preload/                  # 最小白名单桥接
    renderer/
      pages/                  # Library / Reader / Search / Chat / Tasks / Settings
      components/
      stores/
      router/
    core/
      entry.ts
      application/            # 业务用例
      domain/                 # 实体与规则
      infrastructure/
        database/
          migrations/
          repositories/
        files/
        collectors/           # http / browser / policy
        parsers/
        search/               # tokenizer / fts / vector / fusion
        ai/                   # ollama / compatible / prompt
      jobs/
    shared/
      contracts/
      errors/
    mcp/
      bridge.ts
      tools.ts
  resources/
  scripts/                    # 原生依赖探测、打包、验收
  tests/
    fixtures/
    unit/
    integration/
    e2e/
    retrieval/                # 固定评估集与报告
  .github/workflows/
```

初期单仓库单 package，避免过早拆 monorepo。Core 不依赖 Vue；MCP 与 UI 复用契约而不是复制业务。

## 13. V1 开发任务与阶段验收

阶段顺序是依赖关系，不是固定工期。个人配合 AI 开发的粗估为 6–10 周，需在 PoC 完成后重新评估，不能视为承诺。

### M0：高风险 PoC

- 创建 Electron + Vue + TS 最小程序。
- 在 macOS arm64、macOS x64、Windows x64 验证安装包内 better-sqlite3、FTS5、sqlite-vec 的加载、写入、检索与重启；无法取得环境则明确标记未验证。
- 验证 Playwright 浏览器下载、路径、启动、退出与用户未安装浏览器的提示。
- 验证中文分词和代码标识符查询，建立至少 20 个手工问答样例。
- 输出 ADR、依赖 lockfile、目标平台报告。

退出条件：核心依赖从安装包可用，而不只是开发模式可用。该阶段失败先解决兼容问题。

### M1：桌面与存储底座

- 目录创建/打开、进程契约、迁移、单写入锁、错误码、凭证封装。
- 建立仓储层、任务表、日志脱敏和恢复机制。
- 实现空知识库 UI、主题与基础导航。

验收：重启数据仍在；两个实例不会同时写；只读目录可解释失败；数据库迁移失败可恢复备份。

### M2：采集、导入与阅读

- HTTP、浏览器回退、Markdown/TXT/HTML/PDF 导入。
- 文件提交、版本去重、附件、任务重试/取消、阅读器。
- 标签、集合、收藏和删除。

验收：断网可阅读已采集文档及本地附件；重复导入不重复创建；代码格式保留；崩溃恢复不会产生伪成功文档。

### M3：关键词、向量与混合检索

- 中文搜索、分块、Ollama embedding、云端 embedding、profile 代际。
- 搜索页面、过滤、命中定位与检索评估脚本。

验收：旧索引可用时重建新索引；模型切换不混用向量；过滤条件一致；embedding 失败仍可全文搜索。

### M4：问答与外部 AI

- 本地/云端聊天、流式响应、引用校验、历史、取消、预算。
- MCP bridge、四个只读工具、客户端配置导出和连接检测。

验收：引用可定位到实际版本；无命中不编造；外部客户端能检索；桌面关闭时错误明确；stdio 无日志污染。

### M5：备份、性能与交付

- 一致性备份、恢复、目录迁移、孤立文件回收。
- Windows/macOS 安装包、签名配置、升级前备份与迁移。
- README、离线依赖说明、已验证平台、已知限制和版本说明。

验收：真实系统执行“安装→建库→导入→搜索→问答→备份→恢复→卸载后保留用户库”。公开分发前处理 macOS 签名/公证和 Windows 签名；未签名内部包必须明确标注。

## 14. 验证、性能与质量门槛

这些是项目验收目标，不是依赖库的性能承诺。记录机器 CPU、内存、磁盘、模型及数据规模，冷启动和热查询分开测量。

| 维度 | 初始目标 |
| --- | --- |
| 数据集 | 1 万文档、约 10 万块作为基准；另有小型 CI fixtures |
| 关键词检索 | 本地 SSD、已打开库，p95 ≤ 500 ms |
| 混合检索 | 不含查询 embedding 的 p95 ≤ 1 s，embedding 耗时单列 |
| UI | 长任务不阻塞导航，列表虚拟滚动，取消反馈 ≤ 1 s |
| 召回 | 50 条人工标注的中英混合问题，Recall@10 初始目标 ≥ 80% |
| 来源 | 返回引用必须全部属于真实检索上下文，失效时明确提示 |
| 离线 | 禁止联网时仍可阅读、关键词搜索；模型已安装时可本地语义搜索与问答 |

必须测试：迁移回滚、循环外键删除、FTS/向量同步、过滤、模型切换、队列中断重启、部分附件失败、PDF 无文本、提示注入、危险 URL、路径穿越、超大响应、备份恢复和跨平台路径。

保留 10–20 个固定采集 fixture，不用持续变化的公网网页作为唯一自动化测试。线上站点仅用于单独冒烟，并记录日期。

## 15. Codex / Claude 通用开发工作方式

本文是工具无关的实施基线，Codex 和 Claude 都可以执行。推荐在同一项目目录中使用，阶段状态以仓库文件和实际代码为准。Claude Code 可使用项目指令入口；若使用不直接访问代码目录的 Claude 聊天界面，需要显式提供相关文件，不能假定其已读取本地项目。

### 15.1 首次启动提示词（两种工具通用）

```text
请基于我提供的《DevKnowledge AI 技术方案与 Codex / Claude 通用开发执行说明》开发项目。

先检查当前目录、已有文件、开发环境和依赖，不要覆盖已有工作。
将技术方案放到 docs/architecture.md，将阶段计划整理到 docs/development-plan.md。
将公共开发规范写入 docs/development-guide.md，包含架构约束、实际可用命令、禁止事项和验证标准。
建立或补充根目录 AGENTS.md 和 CLAUDE.md，使两者要求读取同一份公共规范、技术方案、阶段计划和进度文件。
若这些指令文件已存在，保留现有有效规则并合并，不直接覆盖。

本轮只完成 M0：可运行项目骨架，以及 SQLite/FTS5/sqlite-vec、中文分词和浏览器采集组件的可执行兼容验证。
开始编码前列出具体任务和依赖；能够自行确定的实现细节自行决定。
不以静态页面、mock 数据或开发环境运行成功替代安装包验证。
缺少 Windows 或 macOS 某架构环境时，明确标记未验证并提供 CI 或人工验证步骤。
锁定稳定依赖版本并提交 lockfile，记录实际采用版本及选择理由。

完成后报告：实际修改、运行命令、测试结果、尚未验证内容和下一阶段建议。
不要一次性实现所有阶段，不删除失败记录，不声称完成未执行的测试。
```

### 15.2 公共开发规范应包含的约束

- 保持 Renderer / Main / Core / MCP 边界，主进程不跑采集和大规模同步数据库循环。
- 数据库变更使用顺序迁移；已有 migration 不修改，新变更新增 migration。
- 任务幂等、可取消、可重试；保留阶段状态，不以单一 completed 掩盖部分失败。
- 不写死用户目录、密钥、向量维度和模型名；凭证不提交 Git。
- 每阶段提供可运行验收方法；测试结果如实记录。
- 先交付一个垂直业务闭环，再扩展功能；不无故引入微服务和大框架。
- 新依赖先说明必要性、许可证与打包影响，原生依赖必须安装包验证。
- 变更决策记录到 docs/decisions；进展和未解决项记录到 docs/progress.md。

### 15.3 每阶段任务模板

```text
本轮实施 M<N>，以 docs/architecture.md 为基线。
先遵循当前工具适用的项目指令，读取 docs/development-guide.md、docs/progress.md 和现有实现，保留用户已有改动。
列出本阶段交付物、需要修改的模块与验收路径，再完成实现和必要验证。
如需调整架构，先记录原因和影响，不能悄悄跳过需求。
完成后更新 progress.md：完成项、证据、阻塞项、下一步。
```

### 15.4 两种工具的指令入口

项目采用“公共规范 + 两个薄入口”，避免维护两套重复且逐渐不一致的规则。Codex 使用 `AGENTS.md`；本项目为 Claude Code 准备 `CLAUDE.md`。不要假定两种工具自动识别彼此的入口文件，首次任务仍明确要求读取公共文档。

两个入口均可写入以下项目约定，并保留各工具已有的必要指令：

```markdown
# 项目开发入口

开始任务前，请读取：
1. docs/development-guide.md：公共开发规范与实际运行命令。
2. docs/architecture.md：技术方案与架构边界。
3. docs/development-plan.md：阶段计划与验收标准。
4. docs/progress.md：当前阶段、完成证据、未解决项和下一步。

遵循当前会话的有效指令及本工具适用的目录指令。
公共开发约定只维护在 development-guide.md，不在两个入口重复整份内容。
保留用户已有改动，基于实际代码确认状态，不把聊天中的完成声明当作验证证据。
每阶段完成后更新 progress.md；架构调整记录到 docs/decisions/。
```

上述文档路径是项目约定，需要由开发工具实际创建并读取；仅在入口写下文件名不意味着内容已经自动加载。

### 15.5 工具切换与交接

从 Codex 切换到 Claude，或从 Claude 切换到 Codex 前，更新 `docs/progress.md`：

- 当前阶段及任务，标记完成、进行中、阻塞和未验证项。
- 已修改的文件、未提交改动、分支与最近相关提交（若已使用 Git）。
- 已执行的命令、环境、结果，以及失败原因；不得把计划运行写为通过。
- 新决策、待确认问题、下一条可以直接执行的任务。

接续提示词：

```text
请接续 DevKnowledge AI 项目。
先读取当前工具适用的项目指令、docs/development-guide.md、docs/architecture.md、
docs/development-plan.md 和 docs/progress.md，再检查实际代码和 Git 状态。
核实上一阶段的完成证据，从 progress.md 中的下一项未完成任务继续。
保留现有改动，不重复初始化项目，不重做已有且证据充分的任务。
若进度文档与代码不一致，说明差异并修正文档，再继续实施。
完成本轮后更新进度、验证结果及交接信息。
```

默认由一个工具写入同一个工作目录；需要同时开发时必须先划分独立分支/工作目录及文件职责，合并后统一验证，避免双方覆盖。

建议将本文保存到项目 `docs/architecture.md`。开发工具和模型可按预算、访问能力与任务需要切换，不影响产品的模型配置或架构边界。

## 16. 主要风险与处理

| 风险 | 处理 |
| --- | --- |
| Electron 原生模块与向量扩展打包失败 | M0 先验证所有目标平台，原生模块按目标 ABI 重建，验证 asar 解包和扩展路径 |
| 网页模板差异导致正文丢失 | 质量评分、预览、域名规则、本地导入回退，保留原文 |
| 中文与代码混合搜索效果不足 | 同构分词、标识符原词保留、固定评估集，依据 Recall 调整 |
| 浏览器体积大、首次不可用 | HTTP 独立可用，按需安装浏览器，显式离线安装说明 |
| 向量模型切换使结果错误 | profile fingerprint、独立表、重建后切换 |
| 文件与 DB 崩溃不一致 | staging、不可变版本、恢复扫描、事务与一致备份 |
| AI 生成内容或引用不可信 | 证据上下文、引用 ID 校验、无证据提示、检索集评估 |
| 跨平台“开发机能跑” | 原生 CI + 真实安装测试，明确未覆盖架构 |

## 17. 官方参考资料

以下资料用于核对基础能力。文中的目录、默认参数、DDL 和里程碑是本项目设计建议；实现时需结合锁定版本复核 API。

- [Codex 项目指令 AGENTS.md](https://learn.chatgpt.com/docs/agent-configuration/agents-md)：Codex 项目指令入口及目录作用域；本方案将公共规范通过入口引用。
- [Electron utilityProcess](https://www.electronjs.org/docs/latest/api/utility-process)：后台核心服务进程。
- [Electron Security](https://www.electronjs.org/docs/latest/tutorial/security)：权限隔离、导航和 IPC 安全。
- [Electron Context Isolation](https://www.electronjs.org/docs/latest/tutorial/context-isolation)：preload 与页面上下文隔离。
- [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage)：系统凭证加密封装，API 以选定 Electron 版本为准。
- [SQLite FTS5](https://sqlite.org/fts5.html)：全文索引与 tokenizer。
- [sqlite-vec 官方项目](https://github.com/asg017/sqlite-vec)：向量扩展与 vec0；按锁定版本验证语法与限制。
- [Playwright Browsers](https://playwright.dev/docs/browsers)：浏览器二进制和安装路径管理。
- [Ollama API](https://docs.ollama.com/api)：本地生成与 embedding，使用独立能力适配。
- [MCP 官方规范](https://modelcontextprotocol.io/specification/)：协议与 stdio 传输，SDK 按稳定版本集成。

## 18. V1 完成定义

用户能够在两种目标系统安装应用，选择自定义本地目录，采集技术资料，在断网后阅读并检索；配置本地模型后进行带来源的离线问答，也可以主动启用云端能力；外部 AI 能通过只读 MCP 检索知识库；用户能备份和恢复全部知识数据。所有未实现格式、未验证平台、性能限制和云端数据发送范围都有明确说明。
