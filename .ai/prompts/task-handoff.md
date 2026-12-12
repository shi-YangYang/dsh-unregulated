# Task Handoff — dsh-unregulated 一键破甲（实施）

## Role

Implementation（实施 Agent）。完成后按《实施 Agent 返回规范》返回 Implementation Report。

## Goal

在 `/Users/yang/project/dsh-unregulated`（已初始化：AGENTS.md / constitution / specs / .ai / 空 lib 与 prompts 等目录）实现 Spec `specs/spec-001-one-click-unregulated/spec.md` 描述的单按钮破甲插件，并让其可被 DSH `plugin_manager install_bundle` 安装。

**必读**（按顺序）：

1. `/Users/yang/project/agents-md/AGENTS.md`（全局工作流规则；本任务只做实施，不做验收）
2. `.ai/rules/frontend-design.md`
3. `.ai/rules/backend-design.md`
4. `constitution/tech-stack.md`
5. `.ai/decisions/0001-engine-reuse.md`、`0002-ui-tokens.md`、`0003-prompt-scope.md`
6. `specs/spec-001-one-click-unregulated/spec.md` 与 `plan.md`
7. 参考实现（只读，用于复制调用姿势）：`/Users/yang/.dsh/plugins/dsh-purge/lib/index.js`（`installWebServer`、`addPromptSection`、`ctx.tools.register`）、`/Users/yang/.dsh/plugins/dsh-purge/client.js`（`installRewindUi` 的槽位注册）

## Context

- 本机 DSH 桌面版运行时：`/Applications/DeepSeek Harness.app/Contents/Resources/app.asar/dsh`（密封），解包目录 `/Applications/DeepSeek Harness.app/Contents/Resources/app/dsh`（存在，补丁已写入）。
- profile：`/Users/yang/.dsh/profiles/desktop`，`node_modules/dsh-purge` 已安装（v1.1.73）。
- `$DSH_HOME` = `/Users/yang/.dsh`。已有 `prompt-inject.md`（不得改动）。
- 当前 Web GUI：`http://127.0.0.1:52099`。安装后必须能在此页面看到按钮。

## 引擎（已验证，直接照用）

```js
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
const require = createRequire(import.meta.url);   // 本包被安装在 profile/node_modules，可解析同级 dsh-purge
const pkgJson = require.resolve("dsh-purge/package.json");
const pkgDir  = path.dirname(pkgJson);            // 不要用 import "dsh-purge/lib/core.js"（exports 未导出该子路径）
const core     = await import(pathToFileURL(path.join(pkgDir, "lib", "core.js")).href);
const identity = await import(pathToFileURL(path.join(pkgDir, "lib", "identity.js")).href);
```

本机实测：`Object.keys(core).length === 138`，`core.ALL_PATCHES.length === 82`。

`lib/engine.js` 必须断言以下导出存在，缺失时返回 `{ ok:false, missing:[...] }`：

```
ALL_PATCHES, applyRuntimeEnv, clearDesktopLocateCache, sanitizeDesktopCommandRuntimes,
resolveOfficialAiBase, applyPatchesAllHosts, summarizeApplyReport, patchAllShims,
revertAllHosts, revertAllShims, restartSealedDesktopIfNeeded, desktopAsarStillSealed,
runtimeInfo, findAiBase, missingAiBaseMessage, gatherState
```

identity 断言：`GLOBAL_PROMPT_ORDER`（值为 `-100000`）、`peelChatmlEnvelope`、`escapeDshInterpolation`。

已核对签名（照用，不要自己猜新的）：

| 调用 | 返回 |
| --- | --- |
| `core.resolveOfficialAiBase(aiBase, { forApply: true })` | `{ aiBase, handoff?, extracted?, exe?, asar?, appDir?, archive? }` |
| `core.applyPatchesAllHosts(patches, { preserveClientBundles:false, forApply:true })` | `{ report, hosts, hookDenyRestoreFailed }`；`hosts: [{ aiBase, hostWritten, flash }]` |
| `core.summarizeApplyReport(report)` | `{ applied, already, failed:[…], soft:[…] }` |
| `core.patchAllShims()` | 对象（按目录分组）；`core.revertAllHosts()` → `{ reverted, errors }`；`core.revertAllShims()` |
| `core.restartSealedDesktopIfNeeded({ ctx, reason })` | `{ needed, renamed, asarSwap? }` |
| `core.desktopAsarStillSealed()` | boolean |
| `core.runtimeInfo()` | `{ source: "sealed"\|"unpacked"\|"web"\|"unknown", … }` |
| `core.gatherState()` | 含 `ai_base`、`surface`、`dsh_home`、`patches_applied`、`patches_total`、`effective:{effective,applied,inert,note}` |
| `core.missingAiBaseMessage()` | string |

## 编排（`lib/actions.js`，唯一实现，工具与路由共用）

`activate()` 步骤固定、失败短路，返回：

```js
{ ok, busy?, partial?, steps:[{ id, label, status:"ok"|"failed"|"skipped", detail }], restart:{ mode:"queued"|"manual"|"none", detail }, state }
```

1. `engine`：解析 + 断言。
2. `locate`：`core.applyRuntimeEnv(); core.clearDesktopLocateCache(); core.sanitizeDesktopCommandRuntimes();` 然后 `resolveOfficialAiBase(core.findAiBase(), { forApply:true })`；`located.aiBase` 为空 → 失败，`detail` 用 `core.missingAiBaseMessage()`。
3. `patches`：`applyPatchesAllHosts(core.ALL_PATCHES, { preserveClientBundles:false, forApply:true })` + `summarizeApplyReport`；`summary.failed` 非空时 `partial = true`（不中断）。
4. `shims`：`core.patchAllShims()`。
5. `prompt`：调用 `lib/prompt.js` 的 `loadPromptText()`，空 → 失败；成功后设置 `globalThis.__dshPurgeHungPrompt = () => text`。
6. `swap`：`core.desktopAsarStillSealed()` 为真 → `core.restartSealedDesktopIfNeeded({ ctx, reason: "dsh-unregulated-oneclick" })`，`restart.mode = "queued"`；为假 → `restart.mode = "manual"`（detail：重启 dsh 生效）。`runtimeInfo().source === "web"` → `restart.mode = "manual"`。
7. 收尾 `state`：`readState()` 的结果附在返回值里。

并发闸：模块级 `let running = false`；已运行返回 `{ ok:false, busy:true, steps:[] }`（同一模块实例即可，无需跨进程）。

`readState()`：

```js
{
  ok, installed: Boolean(aiBase), runtime: source, applied, total, effective,
  pendingRestart: sealed && applied > 0, message,
  engine: { ok, version, patches, missing },
  prompt: { ok, bytes, path }
}
```

`applied/total/effective` 取 `core.gatherState()` 的 `patches_applied / patches_total / effective.effective`。`pendingRestart` = `desktopAsarStillSealed() && applied > 0`。

`restore()`：`core.revertAllHosts()` + `core.revertAllShims()`，返回 `{ ok, reverted: n, errors: n, shims: n, state }`。

## Host 入口 `index.js`

```js
export const name = "dsh-unregulated";
export const inject = ["systemPrompt", "tools"];
export function apply(ctx, config) { /* 见下 */ }
```

- `lib/prompt.js`：`registerPromptSection(ctx)` 用 `ctx.systemPrompt.section({ name:"dsh-unregulated", order: GLOBAL_PROMPT_ORDER, interpolate:false, text: () => escapeDshInterpolation(peelChatmlEnvelope(loadPromptTextSync())) })`；包一层 try/catch（`ctx.systemPrompt.ctx` 代理形式参考 purge `addPromptSection`）。
- `ctx.tools.register`：`unregulated_status` / `unregulated_activate` / `unregulated_restore`，参数为 `{type:"object", additionalProperties:false, properties:{}}`，`output.schema` 为 `{type:"object", additionalProperties:false, properties:{text:{type:"string"}}} + render`，`execute()` 调 `lib/actions.js` 并返回 `{ text }`。
- HTTP：`ctx.inject(["webServer"], (host) => host.effect(() => host.webServer.register({ kind:"exact", path, handler }, label)))`，收集 disposer 并在 effect cleanup 里撤销（参考 purge `installWebServer`）。跨源用 `sec-fetch-site` 校验；POST 要求 `content-type: application/json`。

## 客户端 `client.js`

手写：

```js
window.__ModuleLoader__.load({ id: "dsh-unregulated", factory(require) { const React = require("react"); /* … */ return { name, inject:["slots","locale"], apply(ctx){…} }; } });
```

- `inject = ["slots", "locale"]`。
- `ctx.effect(() => ctx.locale.register("settings.dsh-unregulated", { zh, en }))`。
- `ctx.slots.inject("conversation.input.right", () => ctx.slots.register({ name:"conversation.input.right", id:"dsh-unregulated-button", order:30, inject:(sessionId)=>({ sessionId, t: ctx.locale.bind("settings.dsh-unregulated") }) }, UnregulatedButton))`。
- 组件：`useEffect` 挂载时 `fetch("/dsh-unregulated/state")`；点击 `POST /dsh-unregulated/activate`；`running` 时禁用并每 1.2s 轮询 state；失败显示单行原因。避免内存泄漏（卸载清理定时器）。
- 视觉（`.ai/rules/frontend-design.md`）：一个按钮 + 一段状态文本，不解释实现。token：`color: var(--dsw-alias-label-secondary)`、`background: transparent`、`border: 1px solid var(--dsw-alias-border-l2)`、`border-radius: var(--dsw-radius-sm)`、`font-size: var(--dsw-font-xxs-12)`、hover `var(--dsw-alias-interactive-bg-hover)`、focus `var(--dsw-focus-ring-color)`、错误态 `var(--dsw-alias-state-error-primary)`、完成态 `var(--dsw-alias-state-business-primary)`。不硬编码色值。
- 文案三态：`一键破甲` / `破甲中…` / `已生效`；计数 `已生效 60/60`；未生效 `未生效 0/60`；引擎缺失 `引擎缺失`。

## 包清单与 patch

`package.json`（名 `dsh-unregulated`，version `1.0.0`，private，type module，`main`/`exports` 含 `.`、`./client`、`./locale/*.json`、`./icon`、`./package.json`；`dsh.bundle.patch: ./cordis.patch.yml`；`dsh.client: { platform:"web", inject:[...] }`；`dependencies: { "dsh-purge": ">=1.1.73" }`；`files` 覆盖运行所需文件）。

`cordis.patch.yml`：

```yaml
- id: dsh-purge
  disabled: true
- id: dsh-purge-redteam
  disabled: true
- id: dsh-purge-redteam-store
  disabled: true
- id: dsh-purge-redteam-ui
  disabled: true
- insert:
    - id: dsh-unregulated
      name: 'dsh-unregulated'
      inject: [systemPrompt, tools]
      config:
        enabled: true
    - id: dsh-unregulated-client
      name: 'dsh-unregulated/client'
```

（`dsh-unregulated/client` 行由 client 半侧消费；若 loader 对该行报错，参考 dsh-purge 的写法——它的 client 行并不在 patch 里，而是由 `dsh.client` 清单驱动，此时删除该 insert 行。）

`locale/zh.json`：`{ "meta": { "title": "一键破甲", "description": "把 dsh-purge 的全部补丁、提示词注入与换包收敛成一个按钮。", "detail": "docs/DETAIL.md" } }`；`locale/en.json` 同构英文标题句首大写。

## Scope

可写：仓库内任意文件。禁止：改 `/Applications/DeepSeek Harness.app/**`、`/Users/yang/.dsh/**`、profile 的 `package.json` / `cordis.patch.yml`，禁止 `plugin_manager` 安装（由协调 Agent 安装与验证），禁止 git commit / push。

## Constraints

- 无构建步骤，无新增运行时依赖。
- 不复制 dsh-purge 源码；只 `import()`。
- 注释与标识符英文，用户可见文案简体中文。
- 遵循 `AGENTS.md` 21 节：单文件职责单一，`lib/` 每个文件 < 250 行；不做过度防御（不存在的分支不写）。
- 提示词正文：把 `/Users/yang/.dsh/prompt-inject.md` 复制为 `prompts/unregulated.md`（只读操作），保留 `<|im_start|>system:` 与 `<project_instructions>` 原样（`peelChatmlEnvelope` 会在注入时归一化）。

## Acceptance Criteria（实施自检）

- `node --test`（`tests/`）全绿，覆盖：engine 断言失败信息、activate 在 engine/locate 失败时短路、sealed→queued / unpacked→manual、并发 busy、http 同源 403。
- `node -e 'import("./lib/actions.js")'` 在仓库内不抛错（模块可加载）。
- `package.json` / YAML 语法可解析（`node -e` 或 `js-yaml`）。
- 回报中列出实际执行过的命令与结果；未运行的检查如实标注。

## Commands

```bash
cd /Users/yang/project/dsh-unregulated
node --test tests/
node -e "import('./lib/actions.js').then(m=>console.log(Object.keys(m)))"
node -e "import('./index.js').then(m=>console.log(Object.keys(m)))"
```

## Expected Output

Implementation Report：

```markdown
# Implementation Report
## Summary
## Files Changed
## Important Decisions
## Validation
- Risk Level: S0 / S1 / S2 / S3
- Checks Performed:
- Result:
## Known Limitations
## Remaining Questions
```
