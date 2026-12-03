# issue-488 · credential-vault POST /export 无鉴权（P2）

> 分级 standard。全 bundle 审查发现：credential-vault 的 POST /export 路由无鉴权，整库导出依赖调用方自律。

## 缺陷

**D1（中）** `dsh-credential-vault/lib/api.mjs:73-76` 的 `POST /export` 路由仅做 origin 校验，绕过宿主 `/api` 授权层，无额外鉴权。`lib/api.mjs:10-11` 自述为 known limitation。

后果：任何能访问该 HTTP 端点的调用方（同源或经 origin 校验）均可触发整库导出，凭据库内容可能被未授权导出。整库导出依赖调用方自律，无硬鉴权保障。

证据：`lib/api.mjs:73-76`（POST /export，仅 origin 校验）；`lib/api.mjs:10-11`（自述 known limitation）；`lib/http.mjs:25-44`（origin 校验逻辑）。

## 修法

- 为 `POST /export` 增加鉴权（如要求会话 token、API key 或宿主授权层介入）。
- 或将 `/export` 移入宿主 `/api` 授权层覆盖范围，复用宿主的鉴权机制。
- 若维持现状，在文档中明确标注该路由的鉴权边界与风险。

## 验收

| # | 验收 | 结果 |
| --- | --- | --- |
| F1 | POST /export 有有效鉴权，未授权调用被拒 | 待做 |
| F2 | 既有 /list/audit/entry 等路由不回归 | 待做 |
| F3 | credential 工具与 HTTP API 的密钥不泄露路径不受影响 | 待做 |

## 裁剪

无裁剪。

## 边界

- 只改 /export 路由的鉴权，不改凭据存储与加密逻辑。
- 不改 credential 工具的 action:use/reveal 语义。
