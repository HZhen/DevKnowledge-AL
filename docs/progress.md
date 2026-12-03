# 进度记录

## 当前状态

- 阶段：M0、M1、M2 完成（macOS arm64 已验证；macOS x64、Windows x64 待 CI / 人工验证）。
- 环境：Node 24.14.0（npm 11.9.0），macOS arm64，Electron 45.6.0。

## M0 / M1 完成项（保留）

- 工程骨架、文档、依赖 lockfile；SQLite/FTS5/sqlite-vec/浏览器组件 PoC；
  库目录、单写锁、迁移恢复、凭证封装、仓储层、空库 UI。详见提交 3e9aaaa、be9a4b3。

## M2 完成项与证据

1. 采集：HTTP（fetch + jsdom + @mozilla/readability + turndown），仅当 HTTP 成功但正文为空 /
   JS 占位时回退 Playwright Chromium；403/5xx 等错误不通过浏览器绕过。
2. 安全策略：默认拒绝 loopback/私网/link-local/云元数据/DNS 重绑定；仅测试显式 allowPrivate。
3. 解析：HTML→Markdown（保留代码块语言）、Markdown/TXT 直通、PDF 文本抽取（无文本层标记 NEEDS_OCR，
   不生成空文档）。
4. 入库：staging 写入 → hash 校验 → 移动到 content/<docId>/<versionId> → 数据库事务提交版本/分块/FTS；
   启动回收孤儿文件与 staging。URL 按 sourceUri、内容按 content_hash 去重，重复导入不重复创建。
5. 附件：图片按批准 MIME（png/jpeg/gif/webp，≤20MB）下载到 assets/<sha256>.<ext>，Markdown 改为本地相对路径。
6. 任务：jobs/job_items 状态机，自动重试（最多 3 次，可重试错误）、取消（AbortSignal 传到 fetch/浏览器）。
7. 文档服务：列表/读取/收藏/软删除/标签/集合；仓储层补齐 document/version/chunk/asset/tag。
8. UI：文档列表（筛选/收藏/导入 URL 与文件/标签/集合/删除）、阅读器（marked + DOMPurify、版本选择、
   点击代码块复制）、任务页（状态/取消/重试）。

### 验证证据（`npm run poc:m2`，Electron 运行时 + 打包产物均通过）

- markdown 重复导入：第二次 duplicate=true，版本数 1，代码块 ```js 保留。
- txt 导入成功；HTTP 采集成功，代码语言保留，图片附件落地为本地路径。
- 关闭重开后离线阅读正常；PDF 无文本返回 NEEDS_OCR；文本 PDF 抽取到正文。
- 500 错误自动重试 3 次后 failed；慢请求取消后 cancelled。

其他：`npm run typecheck` 通过；`npm test` 通过（9/9）；`npm run package:mac` 通过；
打包产物正常模式窗口冒烟存活且无错误日志。

## 未验证 / 已知限制

- macOS x64、Windows x64 未验证；CI 矩阵见 .github/workflows/ci.yml。
- 图标与签名/公证未配置。
- jsdom 31 声明 engines ^24.15，本机 24.14 仅 EBADENGINE 警告，PoC 已实测可用。
- 采集默认单页；文档站深度/范围控制、预览、域名规则在 M2 后继续细化。
- 图片附件仅 URL 采集时下载；本地 Markdown 内相对图片暂未复制进库。
- 任务队列重试定时器为进程内实现，重启后 running 任务恢复为 queued 待 M3 补。

## 下一步

- 进入 M3：中文全文/向量/混合检索、Ollama 与云端 embedding、profile 代际、搜索页与检索评估。
