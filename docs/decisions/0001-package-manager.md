# ADR 0001：使用 npm 而非 pnpm

状态：已采纳

背景：方案目录示例写的是 pnpm-lock.yaml，但本机未安装 pnpm。

决定：M0 使用 npm + package-lock.json。Node >=20.19 满足 electron-vite 引擎要求。

影响：lockfile 文件名为 package-lock.json。若后续统一使用 pnpm，可执行
`corepack enable pnpm` 后迁移，需重做 lockfile 并回归验证。
