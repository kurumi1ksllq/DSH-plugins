# spec: `POST /set` 省略 `kind` 时保留已有条目的 kind(#329)

> 分级 **standard**。issue 原文即验收口径,无新增方向。

## 1. 目标

`POST <API_BASE>/set` 的 keep-secret 部分更新(典型:`{name, secret:''}`)在请求体**没提 `kind`** 时,
必须保留已存条目的 kind,而不是静默改成 `other`;请求体**显式带了** `kind` 时行为不变
(合法枚举值生效,非空非法值 400 `invalid-kind`)。

## 2. 方案

`packages/dsh-credential-vault/lib/api.mjs` 的 `/set` 路由:

- 把 `has()` 的定义提到 `kind` 计算之前。
- `kind` 改为:请求体未出现该键 → `undefined`(交给 `store.update`/`store.set` 的默认语义:
  update 保留原值、set 新建时取 `'other'`);出现且是合法枚举 → 该值;出现但不是合法枚举
  (含空串、非字符串) → 维持现状 `'other'`,非空非法字符串仍由紧随其后的 400 分支拒绝。

## 3. 边界

- 只改 `/set` 路由的 kind 归一,不动 store 的 `set`/`update` 契约、不动面板、不动 `ttlSeconds` 与其余元数据。
- 不新增依赖;不改变校验错误码。

## 4. 验收

1. 新建 `api-key` 条目后,用 `{name, secret:'', service:'Example'}` 更新 → 200,再次读取 `kind` 仍是 `api-key`。
2. 显式 `{kind:'token'}` 更新 → kind 变为 `token`。
3. `{kind:'not-a-kind'}` → 400 `invalid-kind`(与现状一致)。
4. 包内 `node --test test/*.test.mjs` 全绿;根 `pnpm test`、`pnpm verify` 全绿。
