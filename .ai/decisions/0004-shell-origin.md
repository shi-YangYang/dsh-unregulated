# Decision 0004 — 来源校验必须放行桌面壳转发（无来源头 + 回环 Host）

## Context

DSH 桌面版的页面来源是 `dsh-app://app`。它把页面请求转发给本地 Host 时，`forwardWebRequest` 会主动删除 `host`、`origin`、`cookie`、`sec-fetch-site` 四个头，再以 Host 自己的认证 cookie 重新发一次（证据：`/Applications/DeepSeek Harness.app/Contents/Resources/app/lib/main.js:15396-15410`）。

第一版实现按"缺 `sec-fetch-site` 且缺 `Origin` → 403"收紧，导致桌面版点击「一键破甲」全部返回 `cross-origin blocked`；浏览器 http 面（`http://127.0.0.1:<port>`）正常，所以问题只在桌面壳上暴露。

## Decision

来源校验只针对**浏览器跨站请求**：

1. `sec-fetch-site` 为 `cross-site` / `same-site` → 403。
2. 有 `Origin`：`dsh-app://app` 放行；否则须与 `Host`（含端口）一致，`null` 与解析失败一律 403。
3. 无 `Origin`：要求 `Host` 去端口后是回环地址（`127.0.0.1` / `localhost` / `::1`），否则 403。

## Reason

- 桌面壳是插件的正常调用方，不能因它删头就拒绝。
- 本机进程本来就能直接 import 引擎、调用 `lib/core.js`，把它们纳入威胁模型没有收益；真正的风险是用户访问的第三方页面借浏览器发跨站请求，这条被 1、2 两条覆盖。
- 保留"回环 Host"条件，避免把检查放宽成"无头一律放行"。

## Alternatives

1. 要求桌面壳携带认证 cookie：壳会替换 cookie 为 Host 自己的认证串，与浏览器 cookie 不同源，无法稳定区分。
2. 让客户端改走 `dsh-app://app` 之外的绝对 http URL：等于绕开壳的转发与认证，改动面更大且依赖端口发现。

## Consequences

- 桌面版与浏览器版共用同一套路由与同一套校验。
- 任何本机进程都能调用 `/activate`；这与"本机进程可直接调用引擎"的既有事实一致，不作为防护目标。
- 相关回归用例：无来源头 + 回环 Host → 200；`Host: evil.example` → 403；`Origin: dsh-app://app` → 200；`cross-site`/`same-site` → 403。
