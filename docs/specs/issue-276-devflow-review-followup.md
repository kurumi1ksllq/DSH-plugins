# issue #276 — dev-flow 面板五条(远程分支/缓存上限/计数一致性/statusSha/href 协议)

grade: standard

## 现状核对(开工时逐条复核)
1. **remote 恒 false(R3 F1)**:`git branch -a --format=%(refname:short)` 对远程分支输出 `origin/main`,而判定是 `name.startsWith('remotes/')` → 恒 false。改按 `origin/` 等远程前缀判定(取 remotes 列表比对,或 'remotes/' 前缀或含首个远程名前缀)。最小修法:输出改用 `%(refname)`(完整 refs/remotes/...)或双判定。
2. **snapshot 缓存无上限(R3 F2)**:`cache` Map 无上限;`invalidateSnapshot` 存在但无调用方。修:LRU 上限(如 32);不强接 invalidate(无明确失效事件),留待后续 issue。
3. **staged/unstaged 截断不一致(R3 F3)**:统计来自截断后的 `changes`,>`maxChanges` 时与 dirty/total 不一致。修:统计在 pushChange 时累加,不依赖截断数组。
4. **statusSha 未透传(R11 F1)**:开工核对发现 **client.js:733 已经取 `snap.git?.statusSha` 并传到 ChangeGroup/ChangeRow/DiffView** —— 该条已在先前的 review 收尾中修掉,本 issue 里做的是验证 + (如确有断链再补)。以测试锁定。
5. **href 未限协议(R11 F2)**:`pr.url`/`it.url`/`card.url` 直接作 href。修:渲染前校验 http/https 白名单。

## 验收(反向验证)
- remote 判定:`origin/main` → remote=true;旧实现红。
- 缓存:>上限后最旧被逐出;旧实现红。
- 超过 maxChanges 时 staged/unstaged 计数仍等于真实数;旧实现红。
- statusSha 链路:snapshot 带 statusSha 时 DiffView 请求带 statusSha 参数(以公开渲染测试锁定)。
- `javascript:alert(1)` 不得成为 href;旧实现红。
