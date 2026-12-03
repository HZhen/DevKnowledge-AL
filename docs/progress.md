# 进度记录

## 当前状态

- 阶段：M0（高风险 PoC）完成（macOS arm64 已验证；macOS x64、Windows x64 待 CI / 人工验证）。
- 环境：Node 24.14.0（npm 11.9.0），macOS arm64，Electron 45.6.0。

## M0 完成项与证据

1. 工程骨架：electron-vite 6 + Vue 3.5 + TypeScript 5.9 + Pinia 4 + Vue Router 5 +
   Element Plus 2.14；Renderer / Main / Preload / Core(utilityProcess) 边界已建立。
   - `npm run typecheck`：tsc + vue-tsc 均通过。
   - `npm test`：vitest 5 用例通过（tokenizer、buildFtsQuery，共 5 个）。
2. 文档：docs/architecture.md（技术方案原文归档）、development-guide.md、
   development-plan.md、acceptance.md、AGENTS.md、CLAUDE.md、decisions/0001、0002。
3. 依赖与 lockfile：package-lock.json 已锁定。关键版本：electron 45.6.0、
   electron-vite 6.0.0、better-sqlite3 13.2.0、sqlite-vec 0.1.9、segmentit 2.0.3、
   playwright 1.65.2、vue 3.5.46、vue-router 5.6.1、pinia 4.1.0、element-plus 2.14.9、
   typescript 5.9.3、vite 8.4.1、vitest 5.1.2、electron-builder 26.18.0。
4. 数据库 PoC（`npm run poc:db`，Electron 运行时 + 打包产物均通过）：
   - PRAGMA journal_mode=wal、foreign_keys=ON；基线迁移 1 个应用成功。
   - FTS5：中文查询「中文 检索」命中预期文档。
   - sqlite-vec：扩展加载成功，vec0 建表、3 条向量写入、KNN 最近邻正确。
   - 重启持久化：关闭重开后 FTS 命中数与向量行数不变。
5. 分词 PoC（`npm run poc:tokenizer`）：中文分词正常，标识符保留原词并拆分
   （VueRouter→vuerouter/vue/router；useEffect→useeffect/use/effect；E11000→e11000/e/11000；
   /api/v1/users 保留路径原词）。22 条手工问答样例（20 正例 + 2 负例）准确率 1.0。
6. 浏览器 PoC（`npm run poc:browser`）：
   - 未安装时：正确返回缺失提示（npx playwright install chromium）。
   - 已安装：Chromium 159（playwright v1255）启动、about:blank 求值、退出均正常。
7. 打包验证（`npm run package:mac`）：
   - 产出 dist/mac-arm64/DevKnowledge AI.app（未签名，默认图标）。
   - app.asar.unpacked 正确解包 better-sqlite3 / sqlite-vec / segmentit。
   - 用打包二进制运行 DB PoC 与全量 PoC 全部通过（原生依赖从安装包可用）。
   - 正常模式窗口冒烟：3 秒存活、无报错后关闭。

## 未验证 / 已知限制

- macOS x64、Windows x64：本机无对应环境，未验证；已提供 .github/workflows/ci.yml
  矩阵（macos-13 x64、macos-14 arm64、windows-latest x64）执行 typecheck / test /
  rebuild / poc:db / 打包。
- 未配置应用图标与签名/公证；打包输出为未签名内部包（electron-builder 已明确警告）。
- 向量 PoC 使用固定 8 维演示表，真实 embedding profile 与维度在 M3 实现。
- 中文分词器 segmentit 为纯 JS 词典方案，M3 需结合检索评估验证 Recall@10 ≥ 80%。
- 浏览器二进制默认走用户缓存目录，M2 需确定独立安装/离线分发策略。

## 下一步

- 进入 M1：目录创建/打开、单写入锁、迁移、错误码、凭证封装、空知识库 UI。
- 若需先覆盖 macOS x64 / Windows x64，跑 CI 矩阵并回填本文件。
