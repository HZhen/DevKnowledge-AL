# 进度记录

## 当前状态

- 阶段：M0–M5 全部完成（macOS arm64 已验证；macOS x64、Windows x64 待 CI / 人工验证）。
- 环境：Node 24.14.0（npm 11.9.0），macOS arm64，Electron 45.6.0。

## M0–M4 完成项（保留）

- 工程骨架、原生依赖 PoC、库底座、采集/导入/阅读、检索、问答与 MCP。
  详见提交 3e9aaaa、be9a4b3、28a8aae、99b8926、957ed0c。

## M5 完成项与证据

1. 完整备份/恢复：SQLite backup API 快照 + content/assets/library.json；恢复覆盖后重开并回收。
2. 目录迁移：关闭连接→复制→校验库 ID→打开目标验证；原目录保留。
3. 孤立文件回收：启动时与手动审计均回收孤儿版本目录与 staging。
4. 交付：README、离线依赖与已验证平台说明、签名配置注释与 `package:mac:unsigned`。
5. 检索评估：基于 22 条固定样例计算 Recall@10（关键词/混合）。

### 验证证据（`npm run poc:m5`，Electron 运行时通过）

- backupRestore：删除文档后从完整备份恢复，文档回来。
- migrate：迁移到新目录，路径切换且文档数保持。
- audit：人为制造的孤儿版本目录被回收（orphans=1）。
- recall：关键词与混合 Recall@10 均为 1.0（合成查询；真实语义 Recall 待真实 embedding 复测）。

其他：`npm run typecheck` 通过；`npm test` 通过（13/13）；`npm run package:mac` 通过；
打包产物正常模式窗口冒烟存活且无错误日志。

## CI 结果（2026-12-03）

- GitHub Actions run 47076749446：success。`macos-15`（arm64）与 `windows-latest`（x64）
  均通过 npm ci / typecheck / test / rebuild / poc:db / 打包。
- 修复项：poc 脚本跨平台（--poc 参数）、关闭 electron-builder 发布。

## 未验证 / 已知限制

- macOS x64：GitHub 已无 Intel macOS 托管 runner（macos-14 于 2026-11-02 下线、macos-13 更早下线），
  需自建 Intel Mac runner 验证。
- 应用图标与 macOS/Windows 签名、公证未配置；当前为未签名内部包。
- 真实 Ollama/OpenAI 集成验收未做（本机无服务）。
- MCP bridge 生产态打包与 Windows named pipe 未完成。
- Recall@10 的最终判定需 50 条固定中英混合评估集 + 真实 embedding。

## 下一步（收尾建议）

- 在 macOS x64 / Windows x64 跑 CI 矩阵并回填验证结果。
- 有真实 Ollama/OpenAI 环境后做聊天与 embedding 集成验收。
- 配置签名/公证与图标；打包 MCP bridge 可执行文件并输出各客户端配置。

## 新建 Markdown 文档（2026-12-03）

- 文档页新增「新建 Markdown」弹窗，填写标题、正文后直接保存到当前库。未开库禁用入口，保存失败保留草稿，保存期间防止重复提交。
- Preload / Main / Core 增加白名单 import.markdown 接口；Core 校验输入，沿用 staging、原文/正文持久化、分块与 FTS 索引流程，无新增依赖或数据库迁移。
- M2 Electron PoC 已通过：正文与代码块完整读回、标题保留、关键词可搜到、空正文被拒绝；现有采集/解析流程回归通过。

## Markdown 编辑与草稿（2026-12-07）

- 新建及编辑共用 Markdown 编辑器，提供净化后的实时预览。仅应用内新建文档提供编辑入口，正文修改保留历史版本，重复保存复用版本。标题为文档级元数据。
- 草稿存储于本机 localStorage，按知识库 ID 和文档 ID 隔离；关闭编辑保留，保存成功清除。草稿未加密，不随知识库备份迁移。
- 增加 M2 编辑、历史读取、重复版本切换验证。

## 模型配置与增量索引（2026-12-07）

- 设置页回显已保存配置，密钥只显示已保存提示；新增配置校验、15 秒连接测试和操作错误提示。连接测试使用简短请求，云端可能计费。
- 更新索引仅生成缺失分块，并清理删除文档和旧版本向量；向量暂存后原子提交，更新失败保留已有 ready 索引。构建期间内容变化会提示重试。
- 搜索读取已保存 embedding 配置并由 Main 注入凭证。新增/修改后可在设置点击更新索引，语义搜索也会检查增量。

验证：类型检查、13 项单元测试、M3 Electron PoC 均通过，macOS arm64 未签名应用已重新打包。真实云端/Ollama 模型连接与界面交互尚未人工验收。

## 回收站与 Markdown 正文导出（2026-12-07）

- 新增回收站页面，恢复软删除文档及原有版本、标签、集合和收藏；不提供永久删除。
- 阅读器可导出当前选中版本的 Markdown 正文，使用系统保存对话框选择位置；不复制图片附件，本地图片引用仍依赖原知识库。
- 修正文档读取时版本必须属于当前文档的校验。新增 M2 删除/恢复及正文和历史版本导出验证。

本批验证：类型检查、M2 Electron 开发构建与打包应用 PoC 通过，覆盖删除进入回收站、恢复后标签收藏和历史保留、当前及历史正文导出。macOS arm64 已打包；系统保存对话框及界面交互尚未人工验收。
