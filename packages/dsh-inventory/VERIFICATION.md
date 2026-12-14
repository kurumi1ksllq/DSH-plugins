> ⚠️ 2026-11-08 起 prompt-inject 已并入 dsh-inventory(#111)。以下为并入前的 0.1.0 历史验收记录,保留作勘误与证据链;当前契约以本仓库 spec 与测试为准。

# 验证报告 — @local/dsh-prompt-inject（历史快照）

> **历史快照（0.1.0 时期，2026-10-25 前后）**：本文验证的是后来并入 `dsh-inventory` 的
> `@local/dsh-prompt-inject`；包名、`E:\Project-hub` 路径与侧栏 UI 均已被后续版本取代。
> 现状见 [README.md](README.md)、[README-prompt-inject.md](README-prompt-inject.md)、[CHANGELOG.md](../../CHANGELOG.md) 与 `lib-prompt-inject.js`。

- 任务：task-1（构建并安装提示词注入插件）
- 工作区：`E:\Project-hub\dsh-reverse-plugin`
- 插件包：`E:\Project-hub\dsh-reverse-plugin\prompt-inject`
- Profile：`desktop`（`C:\Users\admin\.dsh\profiles\desktop`，由 `plugin_manager` 写入，未手工修改）
- 时间：2026-10-23（Asia/Shanghai）

> 勘误（2026-10-25）：项目已从 `dsh-reverse-plugin` 改名为 `dsh-prompt-inject`，本地目录与 GitHub 仓库同步改名。本文以下路径均为当时的原始快照，未做改写；当前实际路径为 `E:\Project-hub\dsh-prompt-inject`（插件包 `...\dsh-prompt-inject\prompt-inject`）。

## 1. 文件清单

| 文件 | 用途 |
| --- | --- |
| `prompt-inject/package.json` | 包声明：name `@local/dsh-prompt-inject`、version 0.1.0、private、type module、`exports`（`.` / `./locale/*.json` / `./icon`）、`dsh.bundle.patch: ./cordis.patch.yml`、files 覆盖运行文件与资源 |
| `prompt-inject/cordis.patch.yml` | bundle patch 层：单条 `insert`，`id: prompt-inject`、`name: "@local/dsh-prompt-inject"`，无 config 覆盖 |
| `prompt-inject/index.js` | Cordis 插件入口：`export const inject = ['systemPrompt']`；`apply(ctx, config)` 调 `ctx.systemPrompt.section({ name, order, text, interpolate: false })`；默认 name `demo:prompt-inject`、order 3500、文案含令牌 |
| `prompt-inject/locale/en.json` | 英文 `meta.title` / `meta.description`（真实插件描述） |
| `prompt-inject/locale/zh.json` | 中文 `meta.title` / `meta.description`（真实插件描述） |
| `prompt-inject/icon.svg` | 64×64 原创几何图标（命名空间外无任何外部 URL） |
| `prompt-inject/README.md` | 注入内容、section 名称/order、config 可覆盖字段、安装/关闭方式、安全说明 |
| `prompt-inject/test/plugin.test.mjs` | 包契约测试（清单、locale、patch 结构、图标、注入行为、config 覆盖与回退），开发期用，不属运行时资源 |
| `prompt-inject/VERIFICATION.md` | 本报告 |

## 2. 静态检查证据

### 2.1 JS 语法

```text
> node --check .\prompt-inject\index.js
node --check index.js: OK
```

### 2.2 JSON 解析（3 个文件）

```text
> node -e "...JSON.parse... "
JSON OK: package.json -> name,version,private,description,type,icon,main,exports,files,dsh,engines,keywords,license
JSON OK: locale/en.json -> meta
JSON OK: locale/zh.json -> meta
```

### 2.3 patch YAML 结构解析

`node` 脚本剥离注释/空行后校验缩进（0/4/6，无 tab）并重建结构：

```text
YAML parse OK -> [{"insert":[{"id":"prompt-inject","name":"@local/dsh-prompt-inject"}]}]
```

### 2.4 契约测试（红 → 绿）

红（首次运行，6 通过 / 2 失败）：

```text
✔ package manifest is a valid DSH bundle
✔ locale files carry real plugin metadata
✔ bundle patch is a single insert row for the plugin
✖ icon is a self-contained 64x64 SVG          # 测试正则误报 xmlns 命名空间
✔ exports the systemPrompt dependency and registers one literal section
✖ defaults apply when config is omitted, empty or null
    Actual message: "Cannot read properties of null (reading 'name')"   # 真实缺口
✔ config overrides name, order and text; invalid values fall back
✔ injected text keeps literal placeholders untouched
tests 8 / pass 6 / fail 2
```

修复：`apply()` 内规范化 `config`（非对象按 `{}` 处理）；图标测试排除 `xmlns` 命名空间后校验外部 URL。

绿（最终）：

```text
✔ package manifest is a valid DSH bundle
✔ locale files carry real plugin metadata
✔ bundle patch is a single insert row for the plugin
✔ icon is a self-contained 64x64 SVG
✔ exports the systemPrompt dependency and registers one literal section
✔ defaults apply when config is omitted, empty or null
✔ config overrides name, order and text; invalid values fall back
✔ injected text keeps literal placeholders untouched
tests 8 / pass 8 / fail 0
```

## 3. 安装证据

`plugin_manager` → `install_bundle`，target = `E:\Project-hub\dsh-reverse-plugin\prompt-inject`，返回原文关键字段：

```json
{
  "stage": "enable",
  "target": "@local/dsh-prompt-inject",
  "enabled": true,
  "changed": true,
  "application": "applied",
  "registries": [null],
  "packageResult": { "exitCode": 0, "truncated": false },
  "bundle": "@local/dsh-prompt-inject",
  "version": "0.1.0",
  "warnings": []
}
```

pnpm 输出（节选）：

```text
✓ Lockfile passes supply-chain policies (verified 1h ago)
[WARN] Issues with peer dependencies found. Run "pnpm peers check" to list them.
dependencies:
+ @local/dsh-prompt-inject 0.1.0 <- E:\Project-hub\dsh-reverse-plugin\prompt-inject
Done in 2.3s using pnpm v11.28.5
```

说明：`[WARN] Issues with peer dependencies` 来自 pnpm 全局 peer 检查，不是本包装备问题；`warnings: []`，无 restart-required / failed。

## 4. 运行时行状态证据

`plugin_manager` → `list_plugins`（offset 200，total 213）关键行原文：

```json
{
  "entryId": "include:prompt-inject",
  "moduleName": "@local/dsh-prompt-inject",
  "enabled": true,
  "fiberPhase": "active",
  "patchId": "prompt-inject"
}
```

### 附带：已安装产物可解析并正确注册

在 profile 目录下 `import('@local/dsh-prompt-inject')`：

```text
resolved exports: DEFAULT_ORDER,DEFAULT_SECTION_NAME,DEFAULT_TEXT,DEFAULT_TOKEN,apply,inject
inject: ["systemPrompt"]
registered: {"name":"demo:prompt-inject","order":3500,"interpolate":false,"hasToken":true}
```

## 5. 子代理运行时验证（验收核心）

安装成功后，启动全新 `subagent`（无工作区文件读取、无工具调用），提示词要求仅依据自身系统提示词回答"注入令牌是什么"，找不到回 MISSING，找到则逐字输出令牌。

- 子代理 id：`cfb5896c-a754-400d-9e43-b882754c7810`
- 关闭消息原文：

```text
DSH-INJECT-7F3A-2026
```

结果与注入文案中的令牌完全一致，证明宿主侧系统提示词注入端到端生效。

## 6. 警告与失败

- 成功：安装 `application: applied`，`warnings: []`，运行时行 `enabled: true` / `fiberPhase: active`。
- 开发期红测暴露并修复一处真实缺口：`config` 为 `null` 时 `apply()` 抛 `TypeError`，已改为按默认值处理并有测试覆盖。
- 一次测试误报：图标测试把 SVG 的 `xmlns` 命名空间当作外部资源，已修正断言。
- pnpm 的 peer dependency 提示为环境级提示，未影响安装与加载；未做任何 profile 手工修改，未卸载/禁用其他插件。

---

# 追加验证 — task-3：侧边栏按钮与提示词编辑面板

> **已过时（2026-11-03）**：侧栏入口与 `main` 面板已移除，编辑界面迁到
> `dsh-inventory` 的「工具管理」页（见 #30）。本节的端口、路由、字典契约仍然有效，
> 但凡提到 `slots` / `sidebar.panellist` / `main` 的结论都已失效。

时间：2026-10-23（Asia/Shanghai）。本轮把 Host-only 注入插件扩展为「Host 动态段落 + HTTP 状态路由 + Client 侧边栏编辑面板」。

## 7. 本轮改动文件

| 文件 | 改动 |
| --- | --- |
| `index.js` | `inject` 改为 `['systemPrompt','webServer']`；section `text` 改为 getter `() => currentText`；新增 `GET/POST /prompt-inject/state`（Origin/Host 与 `sec-fetch-site` 校验、256 KiB 体积上限、空文本/超长拒绝、原子写盘、写盘失败不改内存、`emit('system-prompt/change')`）；状态文件按 `DSH_PROFILE_DIR` → `DSH_HOME` → `~/.dsh` 顺序定位 |
| `client.js`（新增） | `window.__ModuleLoader__.load({ id:'@local/dsh-prompt-inject' })`；`slots` 注册 `sidebar.panellist`（id `prompt-inject`）与 `main`（key `prompt-inject`）；`locale` 注册 zh/en 字典；面板含回填、受控 textarea、确定/保存中/成功/错误提示、返回对话；只 require `react`，只用主题 token |
| `package.json` | 新增 `exports['./client']`、`files` 加入 `client.js`、`dsh.client = { platform:'web', immediately:true, inject:[layout, sidebar, locale] }`；保留 bundle patch |
| `locale/en.json`、`locale/zh.json` | 描述更新为“可编辑 + 侧边栏面板” |
| `README.md` | 新增编辑器、HTTP 契约、持久化、安全与生效说明 |
| `test/plugin.test.mjs` | 24 项纯 Node 契约测试（fake ctx + fake req/res + `node:vm` 执行 client.js） |
| `VERIFICATION.md` | 本节 |

## 8. 静态检查与测试

```text
> node --check .\prompt-inject\index.js
index.js syntax OK
> node --check .\prompt-inject\client.js
client.js syntax OK

> node --test .\prompt-inject\test\plugin.test.mjs
✔ package manifest is a valid DSH bundle and client package
✔ locale files carry real plugin metadata
✔ bundle patch is a single insert row for the plugin
✔ icon is a self-contained 64x64 SVG
✔ exports the host services and registers one dynamic section
✔ registers the exact HTTP state route through ctx.effect
✔ defaults apply when config is omitted, empty or null
✔ config overrides name, order and text; invalid values fall back
✔ injected text keeps literal placeholders untouched
✔ GET returns the default state when nothing is stored
✔ POST persists the text, updates the live section and emits the change event
✔ POST rejects empty, non-string and oversized text with 400
✔ POST rejects cross-origin requests with 403
✔ POST accepts a same-origin request
✔ POST rejects malformed JSON with 400
✔ unsupported methods return 405
✔ oversized request bodies are rejected without touching memory
✔ corrupt or invalid state files fall back to the default text
✔ a state file with a valid text is loaded at startup
✔ write failures return 500 and leave memory unchanged
✔ falls back to DSH_HOME when DSH_PROFILE_DIR is absent
✔ client.js is a ModuleLoader module that only requires react
✔ client registers sidebar button and main panel with matching ids
✔ client registers zh/en dictionaries and back button clears the panel

tests 24 / pass 24 / fail 0
```

红/绿记录：本轮先写 24 项测试，对旧实现运行得到红色（`client.js` 不存在、`inject` 缺 `webServer`、无路由），实现后经两处测试自身修正（`bootHost` 暴露 `route`、跨 vm realm 数组比较）达到 24/24 绿。

## 9. 安装返回（重新安装）

`install_bundle` 对已安装包直接返回 `{"application":"failed","error":{"code":"already-installed"}}`。为取得真实安装结果，先用 `plugin_manager remove_bundle` 移除本插件（**仅本插件**，`application: applied`、`warnings: []`、`exitCode: 0`），再重新 `install_bundle`：

```json
{
  "stage": "enable",
  "target": "@local/dsh-prompt-inject",
  "enabled": true,
  "changed": true,
  "application": "applied",
  "registries": [null],
  "packageResult": { "exitCode": 0, "truncated": false },
  "bundle": "@local/dsh-prompt-inject",
  "version": "0.1.0",
  "warnings": []
}
```

- 无 `restart-required` 字段，无 error。
- pnpm 输出仍有一条环境级 `[WARN] Issues with peer dependencies found`，与本包无关。
- 未手工修改 profile 的 `package.json` / `cordis.patch.yml` / `node_modules`。

## 10. 运行时行状态

安装后 `list_plugins`（offset 200，total 213）：

```json
{
  "entryId": "include:prompt-inject",
  "moduleName": "@local/dsh-prompt-inject",
  "enabled": true,
  "fiberPhase": "active",
  "patchId": "prompt-inject"
}
```

## 11. 真实 HTTP 路由验证（Host 已热加载，无需重启）

重新安装后探测 `GET http://127.0.0.1:22327/prompt-inject/state`：安装前为 **404**（旧 Host 模块），重新安装后为 **200**，说明新 Host 半区已被运行时加载，**HOST 无需重启**。

```text
BEFORE: updatedAt=0 length=925
POST new: length=62 updatedAt=1792697297844 textMatch=True
GET after POST: textMatch=True updatedAt=1792697297844
CROSS-ORIGIN: status=403 body={"error":"forbidden-origin"}
EMPTY TEXT: status=400 body={"error":"invalid-text"}
DELETE: status=405 body={"error":"method-not-allowed"}
RESTORE: textMatch=True updatedAt=1792697297870
FINAL: textMatch=True updatedAt=1792697297870
```

- POST 使用同源 `Origin: http://127.0.0.1:22327`，写入临时探测文本后 GET 能读回；随后已用原文本恢复，最终 GET 与原文本逐字一致。
- `Origin: https://evil.example` 被 403 拒绝；空文本 400；DELETE 405。
- 持久化文件实际落在 `$DSH_HOME` 回退路径：`C:\Users\admin\.dsh\prompt-inject\state.json`（1122 bytes，`updatedAt=1792697297870`，`textLength=925`，即恢复后的原文）。运行进程未设置 `DSH_PROFILE_DIR`，因此走了第 2 条规则，符合契约。

## 12. 限制与未验证项

- **页面视觉/点击未验证**：本会话没有浏览器控制工具，无法点击侧边栏按钮或观察面板渲染。Client 半区需要用户**刷新页面**（或重启 DSH Web）后才会加载；届时左侧边栏应出现「提示词注入」按钮，点击进入编辑面板。
- 面板的加载/保存状态、主题 token 表现、返回按钮行为仅由 `node:vm` 契约测试覆盖，未做真实浏览器验收。
- 未验证 Client 包在 Web 端的实际模块解析；`dsh.client.inject` 三项按任务卡给定值填写。

## 13. 重构后注入回归（子代理）

Host 半区改为动态 getter + 状态文件后，再次启动全新 `subagent`（不读文件、不调工具），仅依据系统提示词回答“注入令牌是什么”。

- 子代理 id：`fde9bfd3-5f2f-42ed-9ea1-a4451aba01af`
- 关闭消息原文：

```text
DSH-INJECT-7F3A-2026
```

结果与默认文案一致，说明重构未破坏原有注入语义（默认演示文案与令牌保持不变）。

## 14. Lead 复核修复记录（客户端字典与字体变量）

- **扁平 locale key**：`ctx.locale` 按精确 key 查表（`entries[key]`），原先嵌套的 `error: { load, save, empty }` 会让 `t('error.load')` 回显原始 key。已改为扁平键 `'error.load'` / `'error.save'` / `'error.empty'`（zh/en 各一份），测试同步改为断言扁平键且断言不存在嵌套 `error` 对象。
- **字体变量**：textarea 的 `--ds-font-family-code` 更正为 Host 主题实际提供的 `--dsh-font-family-code`，保留 `ui-monospace, SFMono-Regular, Menlo, monospace` 回退。
- 复验：`node --check client.js` OK；`node --test prompt-inject/test/plugin.test.mjs` 24/24 通过。
- 生效条件：clientModules 在安装时缓存了“该包没有 dsh.client”的负结果，combo bundle 当前仍 404；需**重启 DSH（并刷新页面）**后 Client 半区才会注册，本次未重启。

## 15. #532 实机渲染验收（headless Chromium + 真实窗口）

#532（段间距 / 告警归位 / 统一表面 / 左栏重排）在**构建产物**上验收，而不是只跑契约测试。

### 15.1 方法

- 构建产物：`packages/dsh-inventory/client.js`（327750 bytes；`node scripts/build-inventory-client.mjs --check` → `up to date with 18 parts`）。
- 渲染：`node scripts/ui-harness.mjs --fixture .tmp/fixtures/inventory-532.json --width {954,1280} --height 1160 --out .tmp/verify/after-*.png --measure`。headless Chromium + GUI 自带的 React chunk + 真实 `client.js`，不触碰可见窗口。
- 量距探针：`.tmp/verify/probe-532.mjs`（同一 mount 路径，读真实 DOM 的 `getBoundingClientRect` / `getComputedStyle`，同时订阅 `Runtime.consoleAPICalled`、`Runtime.exceptionThrown`、`Log.entryAdded`）。
- 对照数据：`.tmp/verify/make-532-fixture.mjs` → `.tmp/fixtures/inventory-532.json`，把设计样张的数字做出来：30 包（17 可见 + 13 官方）/ 6 MCP（6 条无工具告警）/ 39 技能 / 12 工作区，告警合计 7（插件包 1 + MCP 6）。
- before：`git show main:packages/dsh-inventory/client.js` → `.tmp/verify/before-client.js`（311600 bytes，main = 54a0dbe），用同一探针渲染 `.tmp/verify/before-{954,1280}.png`。

### 15.2 量距（after，954 与 1280 两档结果一致）

| 项 | 目标 | 实测 |
| --- | --- | --- |
| 页面列块组间距 | 16 | 16 × 7 段（hero→controls→搜索→统计→实时设置→三段 section），`getComputedStyle(column).gap = 16px` |
| 段头 → `.inv-section-body` | 8 | 8（两段展开态）；`margin-block-start: 8px`，唯一 `--inv-section-gap` |
| 折叠段残留 | 0 | 技能（默认折叠）与收起后的插件包：section 高度 − bar 高度 = 0 |
| 折叠段告警 | ⚠ N | 插件包 bar 上 `.inv-warn-chip`：SVG alert 图标 + `1`，`data-warn-count="1"`（t2 契约允许「SVG 告警标记或 ⚠」，实现取 SVG） |
| notice 归位 | body 首子节点 | MCP 的 `.inv-notice` `parentElement === .inv-section-body` 且 `firstElementChild === notice`，`data-tone="warning"`，3 条 + 「还有 3 条」 |
| 横向溢出 | false | `scrollWidth = 954 / 1280`，两档均 false |
| 左栏 | 200 / 8 / 36 / icon 16 | nav 宽 200、padding 8px、六项高 36、六个 svg 均 16×16 |
| 选中态 | 10% + 2px 蓝轨 | `background: rgba(255,255,255,0.1)`；box-shadow 首层 `rgb(65,118,230) 2px 0 0 0 inset`（即 inset 2px 0 0 var(--inv-focus)） |
| 组间分隔线 | 恰好 1 条 | `.inv-rail-divider` = 1（概览组之后、配置组之前），高 1px |
| 组标题 | 11 / 600 / 0.08em | `font-size: 11px`、`font-weight: 600`、`letter-spacing: 0.88px`（= 0.08em × 11px） |
| 统计 | `repeat(4, minmax(0,1fr))` + 细线 | 内联串即该值（CSSOM 序列化为 `minmax(0px, 1fr)`）；第 2–4 格 `border-left: 1px solid rgba(255,255,255,0.1)`，首格 `none` |
| 行骨架 | min-height 56 | MCP `.inv-row` 实测 56；包行 58.1（名字 + 版本两行内容撑高，min-height 未被突破） |

### 15.3 before / after 差异（main 54a0dbe → 本分支）

| 观察点 | before | after |
| --- | --- | --- |
| 段头高度 | 43 | 44 |
| 段头 → 列表 | 98.4 / 209.3（告警块夹在中间，`margin 16px`） | 8（告警条已是列表首行，`margin-block-start 8px`） |
| 告警块位置 | `.inv-notice` 独立块，`noticeInBody = false` | `.inv-section-body` 首子节点，`true` |
| 折叠段残留 | 16（wrapper 的 `--inv-rhythm`） | 0 |
| 折叠段告警 | 无 | `.inv-warn-chip` = 1 |
| 实时设置 | 三个 `variant:'link'` 段（43 高 + 16 残留 × 3） | 一个 LinkGroup：标题 + 一张卡 3 行 |
| 统计 | `repeat(auto-fit, minmax(104px,1fr))`（6 轨道、末尾 2 个 0px、无分隔线） | `repeat(4, minmax(0,1fr))` + 2–4 格 hairline |
| 左栏 | 204 / padding 10 / caption 13（letter-spacing normal）/ 无图标 / 无分隔线 | 200 / 8 / 11-600-0.08em / 6×16 图标 / 1 条 `.inv-rail-divider` / 10% + 2px 蓝轨 |
| 页面列块间距 | 16（但多出 3 个链接段 = 9 个块） | 16 × 7 个块 |

### 15.4 console / 异常

after 共 9 次加载（954/1280 × 初始/折叠 + 6 个视图：总览、工作区、同步、Web 搜索提供方、提示词注入、凭据保险库）：

- `console.error` = **0**
- 未处理异常（`Runtime.exceptionThrown`）= **0**
- `Log.entryAdded(level=error)` = **0**
- 每档 `horizontalOverflow = false`；工作区视图 12 行、总览 3 段 + 6 MCP 行 + 1 个 `[data-live-links]` 容器，均正常绘制（截图 `.tmp/verify/after-view-*.png`）。

### 15.5 与设计样张对照

生成三张并列图：`.tmp/verify/compare-full.png`（左=`.tmp/preview/full-crop.png` 1080×1160，右=实机 1280×1160）、`.tmp/verify/compare-rail.png`（左=样张「方案」栏，右=实机左栏）、`.tmp/verify/compare-before-after-954.png`。

一致（几何/材质）：左栏 200 / 项 36 / 16px 图标 / 2px 蓝轨 / 一条组间线 / 11-600 组标题；hero 标题 + 右对齐时间戳；搜索 42 高；统计四等分 + 细线；「实时设置」标题 + 一张卡 3 行；三段 bar 44 + 段头→卡 8；告警条在列表卡内首位；折叠段 ⚠ N；行 56、行间 hairline、行内边距 9/16。

差异（均为画框或数据差异，不是几何差异）：

1. 实机有导航条（「返回对话」+ 刷新），样张只画内容列。
2. 内容列随窗口伸缩（954 → 584，1280 → 1184），样张固定 820；因此窄档下 MCP 段 hint 被省略号截断（样张不截断）。
3. 样张告警标题是「注意事项 6 条」，实机 strip 标题只写「注意事项」，条数落在「还有 3 条」与折叠段 chip 上（t3 的 strip 形态，t2 契约未要求标题带计数）。
4. 行尾徽标由数据决定：实机 fixture 为「已连接 / 0 个工具 / stdio」，样张为「无工具 / 0 个工具 / stdio / profile patch」。
5. 包行 58.1 而非 56：两行文本撑高；样张没有展开的包行可对照（样张里插件包是折叠的）。

### 15.6 真实 DSH 窗口（后台取图，不抢焦点）

- 只调用 `cua` 的 `getWindows` / `getScreenshot` / `getAccessibilityTree`；**没有** `activate` / `show` / 点击 / 按键 / 重载 / 重启。
- 截图：`.tmp/verify/live-dsh-window.png`（2560×1392，整窗）。窗口停在对话页（右侧是文件面板与任务板），没有「工具管理」页签；AX 树里出现的「实时设置 / 插件包 / inv-page」字样全部来自**对话正文**，没有面板节点。
- 结论：**live 面板截图 pending-user**（需要用户自己点开「工具管理」页）。本次以 harness 的真实 Chromium 渲染为主证据，没有为了截图改动她的窗口状态。

### 15.7 回归

- `node --test packages/dsh-inventory/test/*.test.mjs` → **776 tests / 774 pass / 0 fail / 2 skipped**（30.8s，含 12 条 #532 契约）。
- `node scripts/build-inventory-client.mjs --check` → up to date（18 parts / 327750 bytes）。
- `pnpm verify` → 仅 1 个打包问题：`dsh-inventory: shipped files changed since dsh-inventory@0.17.0 but the version is still 0.17.0`（升版属 t6）；其余 8 个 bundle 与 profile 9 条链接全 ok。

### 15.8 限制

- 真机面板未打开，真实窗口里的面板像素未验收；harness 用的是同一份 `client.js` 与 GUI 的 React chunk，但宿主主题变量在 harness 里走 CSS 暗色默认值。
- 折叠段告警是 SVG 图标 + 数字，不是字符 `⚠`（t2 已把断言放宽为「SVG 告警标记或 ⚠」）。
- 行高 56 是 `min-height`：单行 MCP 行 56，双行包行 58.1。

## 16. #532 修复后复验（F1 标题计数 + t4 全项回归）

t5 review 的 F1–F5 由 t8 修完后，用**同一套**探针与 harness 重渲染，只看回归，不改实现。

### 16.1 构建产物

- `packages/dsh-inventory/client.js` = **328470 bytes**（修复前 327750，均来自 locale `warningsCount` 与注释；`node scripts/build-inventory-client.mjs --check` → `up to date with 18 parts`）。
- 对照 fixture 未变：`.tmp/fixtures/inventory-532.json`（30/6/39/12，MCP 6 条无工具告警，插件包 1 条 orphan）。

### 16.2 F1：告警标题带总数（本轮重点）

| 观察点 | 实测 |
| --- | --- |
| MCP 段展开态 `.inv-notice` 的 `<strong>` 文本 | **`注意事项 · 6 条`** |
| 同段「还有 N 条」按钮 | **`还有 3 条`**（列表仍 3 条） |
| 同页插件包段标题 | `注意事项 · 1 条`（该段只有 1 条 orphan-package 告警） |
| 折叠插件包 bar 上 chip | 仍为 SVG alert + `1`（`data-warn-count="1"`） |

两段标题数字不同（6 / 1）而同一个渲染器，说明是**按 `items.length` 的 locale 插值**，不是写死：
`client/90-locale/10-locale.js` 的 `warningsCount: '注意事项 · {count} 条'`（zh，L31）/ `'Notes · {count}'`（en，L362），
`client/10-design/20-primitives.js` L555 `title: t('warningsCount').replace('{count}', String(items.length))`（仅 strip 分支；页面级块状告警仍用 `t('warnings')`，不带计数）。

§15.5 差异 3（样张带计数、实机不带）由此关闭；剩余差别只是分隔符：样张 `注意事项 6 条`，实机 `注意事项 · 6 条`。

### 16.3 t4 量距回归（954 与 1280，初始化与折叠各一次，共 4 次加载）

| 项 | t4 值 | 本轮实测 |
| --- | --- | --- |
| 页面列块间距 | 16 × 7 | 16 × 7（`columnGap = 16px`） |
| 段头 → `.inv-section-body` | 8（margin 8px） | 8 / 8px |
| 折叠段残留 | 0 | 0（技能默认折叠、手动收起插件包） |
| 横向溢出 | false | false（scrollWidth = 954 / 1280） |
| 左栏 | 200 / 8 / 36 / 12 | 200 / padding 8 / 六项 36 / **border-radius 12px × 6** |
| 图标 | 16 × 16 × 6 | 16 × 16 × 6 |
| 组间分隔线 | 1 | 1（高 1px） |
| 组标题 | 11 / 600 / 0.08em | 11px / 600 / 0.88px |
| active 选中态 | 10% + 2px 蓝轨 | `rgba(255,255,255,.1)` + box-shadow 首层 `rgb(65,118,230) 2px 0 0 0 inset` |
| 统计 | `repeat(4, minmax(0,1fr))` + 2–4 格细线 | 一致（inline 串 + 3 格 `1px solid`，首格 none） |
| 行高 | 56（min-height） | 1280 档 56/56/56；954 档 56/56/69.3（第三行徽标换行，**与 t4 同档完全相同**，非回退） |
| 折叠 chip | SVG + 1 | 一致 |

无一项回退。

### 16.4 console / 异常 / 溢出

| 加载 | consoleErrors | exceptions | logErrors | horizontalOverflow |
| --- | --- | --- | --- | --- |
| 954 初始 | 0 | 0 | 0 | false |
| 1280 初始 | 0 | 0 | 0 | false |
| 954 折叠 | 0 | 0 | 0 | false |
| 1280 折叠 | 0 | 0 | 0 | false |

### 16.5 截图与对照

- harness 重渲染：`.tmp/verify/repair-954.png`、`repair-1280.png`（`scripts/ui-harness.mjs --measure`，`page h 1160 / scroll h 2203`）。
- 折叠态：`.tmp/verify/repair-954-folded.png`、`repair-1280-folded.png`；探针原图 `repair-probe-{954,1280}.png`。
- 与样张并列：`.tmp/verify/repair-compare-full.png`（左 `.tmp/preview/full-crop.png` 1080×1160，右 `repair-1280-folded.png` 1280×1160，同为「插件包折叠 / MCP 展开」状态）、`repair-compare-954.png`、`repair-compare-1280-open.png`。
- 对照结论：F1 后告警标题与样张内容一致；§15.5 的其余 4 条差异（导航条、内容列伸缩与窄档 hint 截断、行尾徽标、包行 58.1）为画框/数据差异，未变化。

### 16.6 测试

- `cd packages/dsh-inventory && node --test test/*.test.mjs` → **778 tests / 776 pass / 0 fail / 2 skipped**（30.8s）。

### 16.7 真机窗口

- 仍 **pending-user**：本轮按要求未 activate / 未点击 / 未重载窗口，也未重新截图；状态与 §15.6 相同（DSH 停在对话页，面板未打开）。

