# ADR 0004：M3 检索与 embedding 设计

状态：已采纳

决定：

- FTS 存储应用侧分词结果，不依赖 unicode61 的中文词级切分；文档与查询同一分词流程。
- 向量索引按 profile 代际：fingerprint = hash(kind, baseUrl, model, dims, metric, chunkerVersion, normalization)；
  换模型新建独立 vec0 表，构建成功后原子切 active profile，旧索引保留到回收。
- 混合检索用 RRF，过滤条件作用于关键词与向量两个分支；向量分支无法预过滤，采用过量召回后过滤。
- 测试/CI 使用 fake 确定性 embedding provider；真实 Ollama/OpenAI 保持标准实现，待有环境时集成验收。

影响：embedding 不可用时 UI 明确降级为关键词检索；云端密钥只经 Main 凭证库注入，不落库。
