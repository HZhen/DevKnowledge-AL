// MCP 只读检索 bridge（M4 实现）。
// 当前占位：桌面应用运行且知识库已打开时，外部 AI 客户端通过 stdio 启动本 bridge，
// 经受保护本地 socket / named pipe 调用正在运行的 Core，不直接抢占 SQLite 写入。
export const MCP_IMPLEMENTED = false
