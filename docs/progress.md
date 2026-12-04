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
