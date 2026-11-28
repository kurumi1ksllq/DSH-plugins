# issue #275 — 暂停守卫可被带值选项前缀 / GNU timeout 绕过

grade: standard

## 现象(packages/dsh-deep-ptc-mode/lib/sleep-lint.mjs)
1. 带值选项的前缀命令(`sudo -u user sleep 60`、`nice -n 10 sleep 60`)——选项的取值被当成命令名,真正的 `sleep` 藏在后面,守卫漏判。
2. GNU `timeout DURATION COMMAND` 未被识别(只认 Windows `timeout /t` 形态),`timeout 60 sleep 30` 漏判。

## 修法(最小)
命令解析时维护「该选项带一个值」的常见表(-u/-g/-n/--user/-C/-D/-o/-t 等),跳过「选项 + 其值」token;识别 `timeout`/`sudo`/`nice`/`env`/`nohup` 等 wrapper:剥壳后取第一个非选项 token 判命令名;GNU `timeout` 的第一参数是时长。

## 验收(反向验证,全部旧实现红)
- `sudo -u x sleep 60`、`nice -n 10 sleep 60`、`timeout 60 sleep 30` 必须被拒。
- `timeout /t 60`(Windows 形态)行为保持。
- `sleep 1` 就绪循环仍放行;`sudo ls` 这类非 sleep 命令不受影响(不误伤)。
