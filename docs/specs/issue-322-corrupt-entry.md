# spec: 非对象 entry 不得拖垮 list()/listMeta()(#322)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`vault.json` 的 `entries` 里出现非对象值(手改/外部合并写成 `null`、标量、数组)时:

- `list()` 与 `listMeta()` 不抛异常;该条目降级为 `corrupt`(预览/`id` 为 `null`,其余字段取缺省),
  健康条目不受影响 —— 这是两个函数注释里已经写明的契约。
- `readVault` 拒绝**数组**形式的 `entries`(当前 `typeof [] === 'object'` 放行),报它自己的
  `has no entries object` 错误,而不是把它当作"没有条目"。

## 2. 方案

`packages/dsh-credential-vault`:

- `lib/store.js` `readVault`:在 `typeof parsed.entries !== 'object'` 判定里补 `Array.isArray` 拒绝。
- `lib/vault-store.js` `list()` / `listMeta()`:读取条目时把非对象值归一为 `{}` 再取字段;
  `list()` 对此类条目置 `corrupt: true`(与"密钥打不开"同一标记),`listMeta()` 的
  `hasSecret` 为 `false`、`id` 为 `null`。
- 磁盘上的原始值**原样保留**(沿用 #52 的"危险名字不删除"口径),不改写用户数据。

## 3. 边界

- 不改 `has()` / `delete()` / `exportEntries()` 对**非对象条目**的既有行为(`exportEntries` 已计入
  `corrupt` 并跳过)。
- **变更点(双轴 review)**:数组形式的 `entries` 由 §1 统一拒绝,因此 `has()`/`delete()`/`exportEntries()`
  在同一份文件上改为抛错(经 API 为 500),而不是像以前那样当作空表。这是 issue 明确要求的方向
  (「报错而不是当作没有条目」),spec 原文 §3 的「不改既有行为」与 §1 不能同时成立,以此为准。
- 顺带加固(review 提出,同类缺陷):`rotateKey()` 与创建期的 D4 canary 选择也跳过非对象条目——
  否则列表能打开、点「轮换密钥」仍 500;canary 那条此前是**顺序相关**的静默跳过。
- 不改 vault 版本号、不清洗数据、不新增依赖。

## 4. 验收

1. `entries.healthy` 正常 + `entries.broken = null`:`list()` 返回 2 行,`broken.corrupt === true`、
   `preview === null`,`healthy` 预览不变。
2. 同一文件 `listMeta()` 不抛错,`broken.id === null`、`hasSecret === false`。
3. `entries: []` → `readVault`(经 `list()`)抛 `/has no entries object/`。
4. 包内测试除 3 条 Windows 既存失败(#327)外全绿。
