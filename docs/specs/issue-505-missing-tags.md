# issue-505 — dsh-inventory 0.15.37/0.15.38/0.15.39 三个已合并版本没有 tag

## 来源

GitHub issue #505（[P2]）。

## 现象

`packages/dsh-inventory/package.json` 当前 `0.15.39`，tag 最高只到 `dsh-inventory@0.15.36`。
`0.15.37`（#499）、`0.15.38`（#500）、`0.15.39`（#501）三个已合并版本都没有 tag。

## 为什么绿灯没拦住

`scripts/check-bundle-versions.mjs` 规则 3 只做 tag → 版本的单向检查；「有版本、没 tag」
只被记为 `note`（不影响退出码），所以 `pnpm verify` 一直绿。

## 分级

trivial（补 tag + 一条检查规则升级）。

## 实现

### 补 tag

| tag | 指向提交 | 版本来源 |
| --- | --- | --- |
| `dsh-inventory@0.15.37` | `025994c` | #499 |
| `dsh-inventory@0.15.38` | `d0357f0` | #500 |
| `dsh-inventory@0.15.39` | `375ff91` | #501 |

三个 tag 已创建并推送到 origin，`git ls-remote` 校验通过。

### 检查脚本加规则 5

- 把「当前版本无同名 tag」从 `notes.push` 升级为 `problems.push`（影响退出码）。
- 顶部注释「Four rules」改为「Five rules」，补规则 5 说明。

## 测试（反向验证）

- `test/check-bundle-versions-rule3.test.mjs` 新增：
  - `a version with no tag fails rule 5 (#505)`：升版但不打 tag，断言退出码 1 且输出
    `has no tag`。把规则 5 改回 note 即变红（实测 `actual: 0, expected: 1`）。
  - `a tagged version passes rule 5`：对照组，已打 tag 时规则 5 静默。

## 变更点与理由

- **既有测试 `bumping without tagging passes with a note` 反转为 `bumping without tagging fails rule 5 (#505)`**：该测试原本断言「升版不打 tag = 通过 + note」，这正是规则 5 要改掉的旧契约。规则 5 把「当前版本无 tag」从 note 升级为 problem，故该测试改为断言退出码 1 且输出 `has no tag`。这是规则 5 的预期语义变更，不是回归。
- **规则 5 作用域限定为「合并线」**：CI 首轮红在 `dev-flow@0.9.2 has no tag`——PR 分支上版本先升、tag 合并后才打，规则 5 在分支上必然与规则 3（要求升版）自相矛盾。改为只在 `main` 分支、或可追溯到 `origin/main` 的 detached HEAD（合并后 CI checkout）上生效。测试 fixture 随之显式 `checkout -b main`，否则默认 `master` 会让规则 5 被静默跳过、用例假绿。
- **`dev-flow@0.9.2` 的 tag 在合并后打**，这是规则 5 与流程的正确顺序。

## 验收

- 三个 tag 已在本地与远程存在，指向正确提交。
- `node scripts/check-bundle-versions.mjs` 在当前仓库（所有 bundle 当前版本均有 tag）
  不再因规则 5 误红。
