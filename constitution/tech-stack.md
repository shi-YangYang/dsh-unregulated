# Tech Stack

> 引擎归属已变更：宿主补丁引擎内置在 `lib/host/`，决策见 `.ai/decisions/0005-vendored-engine.md`。本页描述当前实现。

## 语言与运行时

- JavaScript（ESM，`"type": "module"`），Node.js ≥ 18（本机 v24.20.0）。
- 宿主运行时：DeepSeek Harness 0.2.x 桌面版（Electron）。插件在 Cordis 宿主进程内加载。
- 无构建步骤：`client.js` 直接以 `window.__ModuleLoader__.load({ id, factory })` 形式交付浏览器半侧，不引入打包器。

## 技术栈事实

| 项 | 值 |
| --- | --- |
| 包名 | `dsh-unregulated` |
| 宿主插件入口 | `index.js`（`export const name` / `inject` / `apply`） |
| 浏览器半侧 | `client.js`（`dsh.client.platform: web`，`inject: [slots, locale]`） |
| Bundle patch | `cordis.patch.yml` |
| 宿主补丁引擎 | 内置 `lib/host/`（14 个模块；`core.js` 提供 `ALL_PATCHES` 等导出），随包交付 |
| 提示词辅助 | `lib/prompt-format.js`（`GLOBAL_PROMPT_ORDER`、`peelChatmlEnvelope`、`escapeDshInterpolation`） |
| HTTP 桥 | `ctx.inject(["webServer"])` → `webServer.register({ kind: "exact", path, handler })` |
| 工具面 | `ctx.tools.register({ name, description, parameters, output, execute })` |
| 提示词面 | `ctx.systemPrompt.section({ name, order, interpolate, text })` + `globalThis.__dshUnregulatedPrompt` |
| 测试 | `node --test "tests/*.test.mjs"`（Node 24 不接受目录参数） |
| 包管理 | npm（仅本仓库测试用）；安装走 DSH `plugin_manager` |

## 业务代码位置

- Host：`index.js` + `lib/*.js`
- Client：`client.js`
- 提示词正文：`prompts/unregulated.md`
- 文案：`locale/zh.json`、`locale/en.json`

## 命令

```bash
npm test      # node --test "tests/*.test.mjs"
```

## 外部依赖与限制

- 引擎是仓库自有代码：`lib/engine.js` 只 import `./host/core.js` 与 `./prompt-format.js`（命中 `ALL_PATCHES`、`applyPatchesAllHosts`、`resolveOfficialAiBase`、`restartSealedDesktopIfNeeded` 等导出），不解析任何外部插件包，也没有版本门。
- `lib/host/` 与上游分叉后由本仓库维护：DSH 升级导致锚点失效时需要自己重新对齐；仓库内不保留第三方版权声明，许可证为根 `LICENSE`。
- 客户端不提供 beui 等第三方组件库；只有 React 与 `--dsw-*` 主题 token。
- Electron 启动时只读 `app.asar`；补丁写入 `resources/app` 后必须换走归档并重启才生效。
- 不写入 profile 的 `package.json` / `cordis.patch.yml`；profile 变更只经 `plugin_manager`。
