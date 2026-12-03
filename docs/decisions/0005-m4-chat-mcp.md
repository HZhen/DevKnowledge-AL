# ADR 0005：M4 问答与 MCP 设计

状态：已采纳

决定：

- 聊天/embedding 密钥由 Main 凭证库保存，请求时注入 Core，不入库、不入备份。
- 检索无命中时不调用模型，返回证据不足说明；引用只接受本次上下文实际提供的编号。
- MCP 采用“Core 本地 socket + 随机会话凭证 + 独立 stdio bridge”，bridge 不直接写 SQLite；
  应用未运行/库未打开时返回明确错误，不暗中启动第二个写入进程。
- MCP bridge 开发态由 tsx 运行；生产可执行文件打包与配置导出留到 M5。

影响：MCP SDK 传递引入 express/ajv 等依赖（进入安装包体积），仅 bridge 使用，主进程不加载。
