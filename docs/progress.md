# 进度记录

## 当前状态

- 阶段：M0、M1、M2、M3 完成（macOS arm64 已验证；macOS x64、Windows x64 待 CI / 人工验证）。
- 环境：Node 24.14.0（npm 11.9.0），macOS arm64，Electron 45.6.0。

## M0–M2 完成项（保留）

- 工程骨架、原生依赖 PoC、库底座、采集/导入/阅读。详见提交 3e9aaaa、be9a4b3、28a8aae。

## M3 完成项与证据

1. 关键词检索：chunk_fts 存应用侧分词结果（中文分词 + 标识符原词），查询同一分词流程。
2. 向量检索：embedding_profiles 记录 provider/model/fingerprint/dimensions/metric；每个 profile 独立 vec0 表；
   profile 代际切换（换模型新建表并后台全量构建，校验数量后原子切 active，旧索引保留）。
3. 混合检索：关键词/向量各取候选，RRF `sum(1/(60+rank))` 融合、按 chunk 去重；集合/标签过滤同时作用于两个分支。
4. Embedding 提供者：Ollama `/api/embed`、OpenAI 兼容 `/embeddings`、测试用 fake（确定性单位向量）。
5. 降级：无 profile 或 embedding 失败时，混合/语义模式回退关键词并标记 degraded。
6. UI：搜索页（关键词/语义/混合、集合与标签过滤、命中片段与来源、降级提示）；设置页 Embedding 配置与构建索引。

### 验证证据（`npm run poc:m3`，Electron 运行时 + 打包产物均通过）

- keyword：中文查询命中预期文档。
- vector：fake 8 维索引后查询命中「向量数据库」。
- hybrid：融合有结果。
- filter：集合/标签过滤在关键词与向量分支均生效。
- modelSwitch：构建 2 个 profile（不同 model），旧 profile ready 保留，新 profile 为 active。
- fallback：embedding 失败时 degraded=true 且关键词仍返回命中。

其他：`npm run typecheck` 通过；`npm test` 通过（13/13）；`npm run package:mac` 通过；
打包产物正常模式窗口冒烟存活且无错误日志。

## 未验证 / 已知限制

- macOS x64、Windows x64 未验证；CI 矩阵见 .github/workflows/ci.yml。
- 图标与签名/公证未配置。
- 真实 Ollama/OpenAI 未做集成验收（本机无对应服务），提供者为标准实现 + fake PoC 覆盖流程。
- 混合检索参数（60/40/6–12 段）为方案初值，未做检索评估调优；Recall@10 目标待 M5 评估脚本。
- 向量过滤采用过量召回（knn 取 200 再过滤）后截断，未做逐步扩大的分页语义。
- 云端 embedding 密钥经 Main 凭证库注入，不入库/不入备份。

## 下一步

- 进入 M4：本地/云端聊天、流式输出、引用校验、对话历史与预算、MCP 只读检索 bridge。
