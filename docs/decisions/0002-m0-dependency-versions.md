# ADR 0002：M0 依赖版本选择

状态：已采纳

说明：以下为 2026-12-03 通过 `npm view <pkg>@latest version` 查询到的稳定版本，
在 package.json 中以兼容范围声明，实际精确版本由 package-lock.json 锁定。

- electron 45.6.0：满足 Node 22+ 运行时与 utilityProcess 需求。
- electron-vite 6.0.0：peer 依赖 vite ^6||^7||^8 与 @swc/core ^1。
- better-sqlite3 13.2.0：FTS5 基础，需按 Electron ABI 重建。
- sqlite-vec 0.1.9：加载式 SQLite 扩展，用于向量检索。
- segmentit 2.0.3：纯 JS 中文分词，MIT 许可，避免原生分词器打包负担。
- playwright 1.65.2：浏览器采集组件，浏览器二进制独立安装。
- vue 3.5.46 / vue-router 5.6.1 / pinia 4.1.0 / element-plus 2.14.9：UI 栈。
- typescript 5.9.x / vue-tsc 3.3.x：类型检查。

影响：electron-vite 需 @swc/core；better-sqlite3 声明 engines >=22，本机以
Electron 运行时加载；开发安装与脚本统一使用 Node 24.14.0（PATH 前置），
因 electron-builder / electron / vitest 均要求 Node >=22.12。
