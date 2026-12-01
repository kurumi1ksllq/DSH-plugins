# spec: governor 钩子总是装配，档位运行期生效(#354)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`agent/pre-step`、`tools/pre-execute`、`agent/soft-cut-suppressed` 三条钩子**总是注册**，
不再因持久化档位是 `off` 而整体跳过；实际拦截仍由 `enforces()` 每次判定时读 `CONFIG.mode`
（off/shadow 不拦）。面板改档位立即生效，不再「显示已保存但不执行直到重启」。

## 2. 方案

`packages/dsh-deep-ptc-mode/lib/governor-apply.mjs`：

- `governorEnabled = true`（钩子总是装配）；
- `agent/soft-cut-suppressed` 的升级动作补 `if (!enforces("G1-B")) return;`——
  它是执法动作，off/shadow 下钩子在但不得升级。

## 3. 边界

- 不改 `enforces()` 的档位表、`applySettings`、设置持久化格式。
- off/shadow 下 `noteEvent` 观测与 shadow 日志照旧（与档位文案一致）。

## 4. 验收

1. 持久化 `mode: "off"` 装配后：三条钩子都存在（红：旧实现一条都没有）。
2. off 下 pre-step 运行但不 reject。
