# issue #272 — skill-toggle 混合换行下重复写入/漏改 + 丢行尾注释

grade: trivial

## 现象(splitFrontmatter 的两个缺陷)
1. **混合换行(F1·高)**:`eol` 取决于 `body.includes('\r\n')`——混合文件(部分 CRLF 部分 LF)下 `content.split(eol)` 把 LF 段整块当成一行,join 回去时行数错位,导致 flag 重复写入或漏改。
2. **丢行尾注释(F2·低)**:重写 flag 行 `${FLAG}: true` 丢掉原行的行尾注释。

## 修法(最小)
- splitFrontmatter 改为**逐行识别行结束符**:按 `\n` 分割,`\r` 作为行尾字符保留在行内容之外;记录每行的原始 EOL,join 时逐行恢复原 EOL(新行用文件主 EOL)。
- 重写 flag 行时保留 `:` 后注释(`true` 后面的 ` # ...` 原样接回)。
- `setSkillEnabled` 的写入走 #270 的 `atomicWrite`。

## 边界
- BOM/close/body 逐字节保留不变;纯 LF / 纯 CRLF 行为完全不变。
- 版本:dsh-inventory 0.15.0 → 0.15.1(若 #269 先合并则在其上;本分支基于 main)。

## 验收(反向验证)
- 混合换行(前半 CRLF 后半 LF)文件:开关后 flag 恰好一份、其余行字节不变;旧实现红。
- flag 行带注释时重写后注释仍在;旧实现红。
