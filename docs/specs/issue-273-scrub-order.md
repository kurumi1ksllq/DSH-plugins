# issue #273 — scrub-session-secrets 替换顺序与性能

grade: trivial

## 现象(scripts/scrub-session-secrets.mjs scrubText)
1. **F1(中)**:密钥按 vault 顺序逐个 split/join,短密钥先替换会截断长密钥(短是长的前缀时,长密钥残留可见片段)。
2. **F2(低·性能)**:逐密钥 O(k·n) 反复重建大字符串。

## 修法
scrubText 先把 secrets 按值长度降序排序再替换(一次遍历结构不变);同值去重。

## 验收(反向验证)
- 「短密钥是长密钥前缀」样本:脱敏后长密钥无残留;旧实现红。
- hits 计数与去重后语义一致。
