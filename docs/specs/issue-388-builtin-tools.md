# spec: 内置工具清单覆盖宿主实际注册面(#388)

> 分级 **standard**。issue 原文即验收口径。

## 1. 目标

`BUILTIN_TOOLS` 覆盖宿主（deepseek-harness）实际注册的第一方工具：补齐当前安装上已注册、
但清单里缺失的 17 个名字。这些名字既不再被显示为 `unknown`,也不会被插件扫描的弱匹配
（只凭文档里出现引号就认领）归给第三方包。

## 2. 方案

`packages/dsh-inventory/lib/tool-owners.js`:`BUILTIN_TOOLS` 增加
`apply_patch`、`cordis_inspect_list`、`cordis_inspect_query`、`greet`、`list_subagent_models`、
`my_cap`、`office_convert`、`office_recalculate`、`office_render`、`plugin_manager`、`plugin_market`、
`read_file`、`schedule_edit`、`schedule_view`、`str_replace_editor`、`user_terminal_list`、`user_terminal_read`。

## 3. 边界

- 只增名,不改归属推导、`ownerOf`、插件扫描的强弱匹配语义。
- 不把插件注册的工具加入清单（清单只代表宿主注册面）。

## 4. 验收

1. 测试夹具里的宿主注册名单全部出现在 `BUILTIN_TOOLS`(红:缺 17 个)。
2. 一个只在文档里提到 `plugin_manager/schedule_view/read_file` 的第三方包,不把这些名字归走。
3. 包内测试除与 main 基线相同的环境性失败外全绿。
