# 验收说明

M0 验收方法（本阶段）：

1. `npm install` 成功并提交 package-lock.json。
2. `npm run rebuild` 成功，better-sqlite3 以 Electron ABI 编译。
3. `npm run poc:all` 全部通过：
   - SQLite 打开、PRAGMA、FTS5 建表/写入/中文与代码标识符检索；
   - sqlite-vec 扩展加载、向量表建表/写入/最近邻检索；
   - 关闭并重开数据库后数据仍在；
   - 中文分词器返回中文词，标识符拆分保留原词；
   - 20 个手工问答样例命中符合预期；
   - Playwright 检测到浏览器缺失时给出安装提示；已安装时能启动并退出。
4. `npm run package:mac` 产出未签名 .app，并用打包产物重复运行 DB PoC，
   证明原生依赖从安装包可用（macOS arm64）。
5. macOS x64 与 Windows x64 在本机无法验证，提供 CI 步骤（见 .github/workflows）。

后续阶段验收标准见 docs/development-plan.md。
