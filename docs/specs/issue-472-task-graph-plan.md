# issue-472:dsh-task-graph 并行任务拆分插件开发方案(文档)

- 日期:2026-12-02
- 级别:standard
- issue:#472

## 目标

把 #472 的调研与设计结论落成仓库文档 `docs/plan-task-graph.md`,并在 `docs/README.md` 文档地图登记,作为后续实施 dsh-task-graph 插件的设计依据。

## 边界

- 只新增/修改文档:`docs/plan-task-graph.md`(新增)、`docs/README.md`(现行文档表加一行)、本 spec、`docs/specs/.flow/472.json` 状态文件。
- 不改 `packages/` 下任何文件——依据 `docs/README.md` 维护规则,只改仓库级文档不需要升包版本、不需要写 CHANGELOG 条目。
- 不实施插件本身:实施是后续独立 issue。

## 裁剪

- 依据「纯文档改动,且 `docs/` 不在 `test/docs-contract.test.mjs` 契约钉住范围」不新增测试;四件套仍跑全量(`pnpm test` / `pnpm verify`)。
- TDD 红绿循环不适用(无可执行单元),以全量测试回归代替;此裁剪写入 commit 信息。

## 验收

- `docs/plan-task-graph.md` 自包含:不依赖会话上下文即可读懂;宿主行为断言全部带证据来源(文件:行号,标注调研基线)。
- `docs/README.md` 现行文档表新增该文档一行,标明「方案,未实施」。
- `pnpm test`、`pnpm verify` 全绿;CI 绿。
