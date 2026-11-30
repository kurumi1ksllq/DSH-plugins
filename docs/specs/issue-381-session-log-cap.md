# spec: 会话日志先判大小再读(#381)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`readSessionEvents` 对超过 `maxBytes` 的会话日志**在读取之前**就抛 `SESSION_TOO_LARGE`,
不把文件读进内存;错误信息写明**本次实际生效**的 `maxBytes`(而不是常量);读取后再保留一次长度校验防 TOCTOU。

## 2. 方案

`packages/dsh-inventory/lib/decode-session.js`:`statSync(file)` → `size > maxBytes` 即抛
(`session log exceeds ${maxBytes} bytes`);`readFileSync` 之后保留同一判断(文件可能在两步之间增长)。

## 3. 边界

- 不改 `MAX_SESSION_BYTES`(512 MB)缺省值、`decodeSessionBuffer`、torn-frame 拒绝与事件解析。
- 不改 `collectSessionEdges` 的降级与警告文案。

## 4. 验收

1. 2 MB 文件 + `maxBytes: 1024` → `SESSION_TOO_LARGE`,消息含 `exceeds 1024 bytes`
   (红:旧实现读完整文件、消息写死 536870912)。
2. 空文件 + `maxBytes: 1024` → 正常解码、0 事件。
3. 包内测试除 与 main 基线逐条相同的环境性失败（不新增失败）外全绿。
