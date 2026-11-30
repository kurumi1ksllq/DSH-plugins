# spec: 预览卡片显示仓库解析错误(#370 review 收尾)

> 分级 **standard**(已合并改动的 review 跟进)。

## 1. 目标

`syncPreview` 返回 `previewError` 时,面板「将发布的内容」卡片把它显示出来(中英文标签各一条),
不再只给一份空仓库清单;同批把 #367 的测试断言收紧到「写出的清单体里 `ref` 也是 dev」并补普通仓库回归。

## 2. 方案

- `client/60-sync.js`:预览卡片在标题下渲染 `previewError`(有值才渲染)。
- `client/10-header.js`:加 `syncPreviewError`(zh/en),重跑 `node scripts/build-inventory-client.mjs`。
- `test/issue-367-ref-single-source.test.mjs`:解 base64 清单体断言 `machines.m1.ref === 'dev'`;新增 `repo:'o/r'` 仍写 `main` 的用例。

## 3. 边界

- 不改预览服务端逻辑(`syncPreview`)、发布、脱敏与既有卡片结构。
- 不改其它分段 UI。

## 4. 验收

1. 中文/英文字典都含 `syncPreviewError`,预览卡片读取 `preview.previewError`(静态接线契约;同步面板在本仓
   没有渲染 harness,故以「字典键 + 渲染引用 + client 产物一致」三条守卫)。
2. #367:普通仓库发布仍 `branch: 'main'`,清单体 `ref: 'main'`。
3. 包内测试除与 main 基线相同的环境性失败外全绿。
