# spec: `- id:` 行内注释不污染 id(#380)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

patch 文件里 `- id: X   # 注释`(以及 `disabled: true  # 注释`)按 YAML 语义解析:
id 是 `X`、值是真/假;`definedIds` 能识别带注释的定义块,`setPatchEnabled` 对带注释的
`{id, disabled}` override 块**原位更新**而不是追加第二条;引号内的 `#` 属于值,不当注释。

## 2. 方案

`packages/dsh-inventory/lib/global-patch.js`:新增 `stripInlineComment(raw)`(按引号状态扫描,
只把引号外的 ` #…` 截掉),`inspectBlock` 的 id 与字段值、`definedIds` 的两处 id 解析都先过它。

## 3. 边界

- 只改解析;不改「定义块(带 name/config)不重写、只追加 override」的既有策略与写入格式。
- 不改 `patchLayerOf` 的层序、`insert:` 子项解析、原子写。
- 不新增依赖(仍为逐行解析,不引入 YAML 库)。

## 4. 验收

1. `definedIds` 认识 `- id: gateway   # gate row` 与 `- id: "quoted"  # …`(红:整行当 id)。
2. 带注释的 override 块(`- id: gateway # …` + `disabled: true`)被原位更新为 `disabled: false`,
   注释保留、文件里仍只有一条该 id 的 override(红:追加第二条)。
3. 带 `name` 的定义块仍不被重写,追加一条 override(行为不变)。
4. `disabled: true  # …` 仍被识别为 override 形态。
5. 包内测试除 与 main 基线逐条相同的环境性失败（不新增失败）外全绿。
