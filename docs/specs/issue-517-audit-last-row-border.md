# issue-517 审计列表末行边框判断错误

分级:trivial(客户端 1 处边框条件修正,接口不变)

## 问题(来源 UI 审查)
`packages/dsh-inventory/client/70-vault.js`:
- `70-vault.js:618` `audit.slice(0, 40).map((record, index) => … borderBottom: index === audit.length - 1 ? 'none' : …)`。

触发:审计记录超过 40 条时,`audit.length - 1 >= 40`,而 `index` 最大为 39,条件 `index === audit.length - 1` 永不成立,第 40 行(最后可见行)仍带底边,多一条分隔线。

## 修法
末行判断改为对切片后的长度:`index === Math.min(audit.length, 40) - 1`(或用 `sliced.length - 1`)。

## 验收
- 审计记录 >40 条时,最后可见行(第 40 行)无底边。
- 反向验证:改回 `audit.length - 1`,断言末行仍带底边(变红)。

## 变更点
仅客户端边框条件,无接口变更。
