# ADR 0003：M2 采集与解析依赖

状态：已采纳

新增依赖及理由：

- jsdom 31 + @mozilla/readability 0.6：HTTP 正文抽取与可读性提取，CJS 可打包。
- turndown 7.2 + @types/turndown：HTML→Markdown，fenced 代码块保留语言。
- pdfjs-dist 6.5：PDF 文本抽取，仅用于文本型 PDF；无文本层返回 NEEDS_OCR。
- marked 18 + dompurify 3.5：阅读器渲染与 XSS 清洗，渲染器侧使用。

许可证均为宽松/MIT 系。jsdom 传递引入 @napi-rs/canvas（N-API 原生模块，canvas 能力按需懒加载，
本项目不触发，无需 asarUnpack 重建）。打包产物 M2 PoC 已验证 pdfjs/jsdom 可用。
