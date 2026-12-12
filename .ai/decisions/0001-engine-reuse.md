# Decision 0001 — 复用 dsh-purge 的补丁引擎，而不是重写或复制

> **已被 [0005](0005-vendored-engine.md) 取代（2026-12）**：引擎已内置到 `lib/host/`，不再以外部依赖方式复用。以下原文作为历史结论保留。

## Context

"一键破甲"需要三件事：把 `resources/app` 下的 `@deepseek-ai` 包按 82 条规则改写、把 `app.asar` 换走、重启桌面宿主。dsh-purge 已把这套做稳（解包校验、多宿主、shim、换包账本、失败回滚）。重写等于重做 355KB 的补丁表与 2.7k 行的 apply 编排，且失去上游维护。

复制源码进本仓库同样不可取：一份 3MB 的快照会与上游分叉，DSH 升级时两边都要修。

## Decision

`dsh-unregulated` 把 `dsh-purge` 声明为 profile 依赖，通过 `createRequire(import.meta.url).resolve("dsh-purge/package.json")` 定位包目录，再按绝对路径 `import()` 其 `lib/core.js` / `lib/identity.js`。本插件只负责：提示词正文、编排顺序、失败判定、一个按钮、一份状态。

同时在本包 `cordis.patch.yml` 里把 dsh-purge 的运行时行 `disabled: true`——引擎保留，UI / 工具 / 演练台全部下线，用户只看到一个插件。

## Reason

- 补丁表与换包逻辑属于"已解决的难题"，重复实现只会引入新的不一致。
- 上游升级（新 DSH 版本锚点）自动惠及本插件。
- 断开的只是**界面与激活**，引擎函数不依赖插件是否激活（`lib/core.js` 无 Cordis 依赖）。
- 已验证：从 profile 目录解析 `dsh-purge/package.json` 成功，`lib/core.js` 导入得到 138 个导出、`ALL_PATCHES.length === 82`。

## Alternatives

1. 复制引擎源码到本仓库：可脱离 dsh-purge，但形成双维护分叉，且 3MB 快照无法按需更新。
2. 自己实现补丁表：工作量为周级，且换包 / 回滚细节容易漏。
3. 继续让用户在 dsh-purge UI 里逐项操作：正是本次要消除的现状。

## Consequences

- 安装本插件必须同时存在 `dsh-purge`（`>=1.1.73`）。缺失时按钮与工具明确报"引擎缺失"，不做半套降级。
- dsh-purge 若改变 `lib/core.js` 的导出名，本插件会失败；`lib/engine.js` 在导入后立即断言所需导出，失败信息指出缺失项。
- dsh-purge 的 bundle patch（`system-prompt` 配置覆盖）仍然生效，因为 patch 层与行开关相互独立。
- 署名：引擎与提示词来源为 [YuJunZhiXue/dsh-purge](https://github.com/YuJunZhiXue/dsh-purge)（MIT），见 `NOTICE.md`。
