# 进度记录

## 当前状态

- 阶段：M0、M1 完成（macOS arm64 已验证；macOS x64、Windows x64 待 CI / 人工验证）。
- 环境：Node 24.14.0（npm 11.9.0），macOS arm64，Electron 45.6.0。

## M0 完成项与证据（保留）

- 工程骨架、文档、依赖 lockfile、SQLite/FTS5/sqlite-vec 与浏览器组件 PoC、macOS arm64 打包验证。
- 详见提交 3e9aaaa。

## M1 完成项与证据

1. 库目录与元数据：`library.json`（libraryId / formatVersion / createdAt / title）、
   content / assets / staging / backups / logs 目录结构；格式版本校验。
2. 单写入锁：库级 `.devknowledge.lock`（独占创建 + PID 存活性回收），不依赖 UI 单实例。
3. 迁移：顺序迁移运行器，schema_migrations 由运行器维护（001 不再重复建表）；
   迁移前用 SQLite backup API 生成一致快照，失败自动恢复。
4. 错误码与进程契约：补齐 LIBRARY_NOT_FOUND / LIBRARY_NOT_OPEN / LIBRARY_EXISTS /
   INVALID_LIBRARY / LIBRARY_LOCKED / MIGRATION_FAILED 等；IPC 沿用 requestId/method/payload + Zod 契约方向。
5. 凭证封装：Main 使用 safeStorage 异步能力判断，系统加密不可用时仅会话内保存，不落明文。
6. 仓储层：LibraryMetaRepository、JobRepository、CollectionRepository。
7. 脱敏日志：`logs/app.log`，对 api_key/token/secret/password/authorization 做脱敏，不记正文。
8. UI：首次启动创建/打开知识库、当前库信息（目录/库ID/格式/Schema版本/文档/标签/集合/创建时间）、
   备份与关闭、最近使用列表、主题（浅色/深色/跟随系统）与凭证存储自检。

### 验证证据（`npm run poc:m1`，Electron 运行时 + 打包产物均通过）

- create：formatVersion=1、schemaVersion=1。
- restart：写入 library_meta 后关闭重开，值仍在（重启数据不丢）。
- lock：第二个实例打开同一库返回 LIBRARY_LOCKED。
- staleRecovery：死 PID 遗留锁可回收并正常打开。
- readonly：只读目录返回 PERMISSION_DENIED（可解释失败）。
- migrationRestore：注入非法迁移 v999 失败后，从快照恢复到 schemaVersion=1。

其他：`npm run typecheck` 通过；`npm test` 通过（9/9）；`npm run package:mac` 通过；
打包产物正常模式窗口冒烟存活且无错误日志。

## 未验证 / 已知限制

- macOS x64、Windows x64：本机无对应环境；CI 矩阵见 .github/workflows/ci.yml。
- 应用图标与签名/公证未配置；打包为未签名内部包。
- 凭证 UI 仅自检，真实模型密钥接入在 M3/M4 与 Provider 一起完成。
- 库级锁与“两个实例”在同一进程内验证（两个 LibraryService 实例），跨进程锁走同一文件机制。
- 主题“跟随系统”在渲染层用 matchMedia 判定，Main 侧 nativeTheme 同步设置了 themeSource。

## 下一步

- 进入 M2：HTTP/浏览器回退采集、Markdown/TXT/HTML/PDF 导入、文件提交与版本去重、
  附件落盘、任务重试/取消、阅读器，以及标签/集合/收藏/删除。
