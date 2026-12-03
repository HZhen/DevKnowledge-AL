# 公共开发规范（Codex / Claude 共用）

本文是两种工具共用的开发规范。工具入口 AGENTS.md / CLAUDE.md 均指向本文，
重复规则只维护在这里。

## 1. 架构约束

- 保持 Renderer / Main / Core / MCP 边界。Renderer 不持有数据库、文件系统与密钥权限；
  Main 管理窗口、目录选择、系统凭证、进程生命周期；Core 是唯一数据库写入者。
- 主进程不跑采集和大规模同步数据库循环；大文件解析与索引放在 Core（utilityProcess）。
- 数据库变更使用顺序迁移；已有 migration 不修改，新变更新增 migration。
- 任务幂等、可取消、可重试；保留阶段状态，不以单一 completed 掩盖部分失败。
- 不写死用户目录、密钥、向量维度和模型名；凭证不提交 Git。
- 先交付一个垂直业务闭环，再扩展功能；不无故引入微服务和大框架。
- 新依赖先说明必要性、许可证与打包影响；原生依赖必须安装包验证。
- 变更决策记录到 docs/decisions；进展和未解决项记录到 docs/progress.md。

## 2. 环境与命令

- Node：>= 22.12.0（本机 nvm 提供 v24.14.0；v20 过旧，electron-vite 6 / electron 45 /
  electron-builder 26 / better-sqlite3 13 均要求 22.12+）。
- 包管理器：当前环境未安装 pnpm，本项目使用 npm + package-lock.json。
- 运行 npm 脚本前，请保证 PATH 中 node 24 的 bin 目录在最前，避免 .bin shim
  通过 `#!/usr/bin/env node` 解析到系统默认的旧版 node。

```bash
npm install                 # 安装依赖；postinstall 会用 electron-builder 重建原生依赖
npm run rebuild             # 手动对 Electron ABI 重建 better-sqlite3
npm run dev                 # 开发模式（electron-vite dev）
npm run build               # 构建 main/preload/renderer 到 out/
npm run typecheck           # Node 侧 + Web 侧类型检查
npm test                    # vitest 单元测试
npm run poc:db              # 打包进 Electron 运行 SQLite/FTS5/sqlite-vec PoC
npm run poc:tokenizer       # 中文分词 + 代码标识符 PoC
npm run poc:browser         # Playwright 浏览器 PoC
npm run poc:all             # 全部 PoC
npm run package:mac         # macOS 未签名解包目录（.app）
npm run package:mac:dmg     # macOS DMG
npm run package:win         # Windows NSIS
```

## 3. 验证标准

- 不以静态页面、mock 数据或开发环境运行成功替代安装包验证。
- 原生依赖（better-sqlite3、sqlite-vec 扩展）必须能从未签名的打包产物加载。
- 每阶段提供可运行验收方法；测试结果如实记录到 progress.md，不声称完成未执行的测试。
- 缺少 Windows / macOS 某架构环境时明确标记未验证，并提供 CI 或人工验证步骤。

## 4. 禁止事项

- 关闭 Electron contextIsolation / sandbox、打开 nodeIntegration。
- 在 Renderer 暴露任意 ipcRenderer、任意路径读写或任意 SQL 执行能力。
- 采集内容进入有 Node 权限的窗口；默认采集非公网地址；绕过验证码/权限限制。
- 将云端密钥写入数据库、library.json、日志或备份。
- 修改已应用的数据库 migration。
