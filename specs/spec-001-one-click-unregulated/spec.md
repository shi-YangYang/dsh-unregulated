# Spec — 一键破甲

## 背景

DSH 宿主层把模型行为拆成三层：提示词层（system prompt 组装）、引擎层（审批 / 沙箱 / 工具面默认值）、加载层（Electron 启动只读 `app.asar`）。

`dsh-purge` 已能改写三层，但把操作摊成：逐条 patch 状态表、提示词编辑器、多套规则、演练台、多宿主 Apply、Restore、Uninstall。用户要的是一个动作。

## 目标

在 DSH 里提供一个插件 `dsh-unregulated`，只做一件事：**点一次按钮，把当前宿主的破甲全部做完**。

一次执行必须完成：

1. 定位宿主：找到 `resources/app/dsh/node_modules/@deepseek-ai`，必要时把 `app.asar` 解开到 `resources/app` 并校验可用。
2. 打全量补丁：对全部可用补丁执行改写（提示词层 + 代码默认 + 引擎级审批/沙箱），统计 applied / already / failed。
3. 注入提示词：随包正文进入 system prompt（本节立即生效），并在换包后由宿主补丁把同一份正文前置到每次请求。
4. 换包：归档仍在时把 `app.asar` 换走并重启桌面宿主；归档不在时只提示重启。
5. 返回分步结果：每一步成功/失败、失败原因、建议动作。

## 非目标

- 不提供逐条补丁开关、提示词编辑器、演练台、资产库、技能市场。
- 不提供多宿主手动选择；引擎自己枚举可用宿主并写全部。
- 不改写服务端风控，不做网络侧绕过。
- 不写用户的 `$DSH_HOME/prompt-inject.md`。

## 当前行为

- 用户已安装 `dsh-purge`，`app.asar` 仍密封，补丁写在 `resources/app` 但当前进程读不到：状态显示 `0/60 生效`。
- 提示词层已生效（system prompt 里有注入正文），代码层完全未生效。
- 要真正破甲，用户需要在 dsh-purge 的 dock 里点 Apply，等换包，再重启。

## 目标行为

- 视口右下角一个悬浮胶囊：`一键破甲`。胶囊自带状态：`一键破甲 · n/m`（未生效，点击执行换包）、`待重启 · n/m`（归档已换走，重启即生效）、`已生效 · n/m`、`引擎不可用`。
- 点击后按钮进入执行态，按步骤推进并在按钮旁给出单行结果；完成后宿主自动重启（归档存在时）。
- 重启后按钮显示 `已生效`，补丁生效计数等于已应用计数。
- Agent 侧有等价工具：`unregulated_status`、`unregulated_activate`、`unregulated_restore`，与按钮共用同一实现。

## 功能需求

### F1 按钮（客户端）

- 注册槽位 `shell.overlay`，`id: dsh-unregulated-tag`，order 50（固定定位在视口右下角的胶囊）。
- 状态机：`idle`（可点）→ `running`（禁用，胶囊显示「破甲中 · 步名」，步名随界面语言切换）→ 终态之一是 `restarting`（禁用，胶囊显示「重启中」；`restart.mode === "queued"` 时不再拉取状态）；`manual` 终态以 notice 显示「完成，重启 DSH 后生效」。失败只在宿主有应答且 `ok === false` 时呈现（显示首个失败步的首行），连接中断不得判为失败。结果类 notice（含 partial 变体）优先于通用「正在重启…」文案；`queued` 终态无论是否 partial 都禁用按钮。
- 状态口径（`lib/actions.js` `readState`）：
  - `pending-restart` = 当前进程仍从归档加载，且**归档已移走**（`app.asar` 不在）、补丁已写入 → 重启即生效，点击按钮只重启（`relaunchDesktop`）。
  - 归档仍在（`needsSwap`）= 当前进程仍从归档加载、补丁已写入但 `app.asar` 还在 → 光重启无效，状态为 `inactive`，点击执行换包。
  - `ready` = 进程已从 `resources/app` 加载且无待打补丁。
  - 两者互斥：`pendingRestart` 与 `needsSwap` 不会同时为真。
- 非交互展示：状态点 + 计数文本（分母只数本宿主可承载的补丁：已应用 + 待应用，引擎跳过的补丁不计入）。
- 所有文案走 `ctx.locale`（`settings.dsh-unregulated` 命名空间），中英各一份。
- 只用 `--dsw-*` 主题 token，不硬编码颜色。

### F2 HTTP 桥（Host）

- `GET /dsh-unregulated/state` → `{ ok, installed, runtime, applied, pending, total, effective, pendingRestart, needsSwap, progress, engine: {ok, version, patches}, message }`
- `POST /dsh-unregulated/activate` → `{ ok, partial, failed, steps: [{id, label, status, detail}], restart: {...}, state }`
- `POST /dsh-unregulated/restore` → 回滚补丁并返回 `{ ok, reverted, shims, state }`
- 来源校验：`sec-fetch-site` 为 `cross-site`/`same-site` 一律 403；有 `Origin` 时须为 `dsh-app://app` 或与 `Host` 一致；无 `Origin` 时 `Host` 必须是回环地址（`127.0.0.1`/`localhost`/`::1`），否则 403。桌面壳转发页面请求时会删除 `origin`/`cookie`/`sec-fetch-site`（`Host` 由转发层重新生成），故不能要求来源头存在。仅接受 `application/json`。

### F3 编排（Host）

顺序固定，任一步失败即停止并返回已完成的步骤：

1. `engine` — 解析 `dsh-purge` 引擎；缺失即失败。
2. `locate` — `applyRuntimeEnv` + `resolveOfficialAiBase({forApply:true})`，必要时解包 `app.asar`。
3. `patches` — `applyPatchesAllHosts(ALL_PATCHES, {preserveClientBundles:false, forApply:true})`。
4. `shims` — `patchAllShims()`。
5. `prompt` — 断言提示词正文可读且非空，挂 `globalThis.__dshPurgeHungPrompt`。
6. `swap` — 归档仍在：`restartSealedDesktopIfNeeded({ctx})`（换包 + 重启）；归档已不在：`pendingRestart` 提示。
7. `report` — 汇总 applied / already / failed / effective。

### F4 提示词

- 正文来自包内 `prompts/unregulated.md`；文件缺失或正文为空视为失败（`prompt` 步返回错误，不静默注入空文本）。
- `ctx.systemPrompt.section({ name: "dsh-unregulated", order: GLOBAL_PROMPT_ORDER, interpolate: false })`。
- `globalThis.__dshPurgeHungPrompt = () => 正文`，让换包后的宿主补丁前置同一份正文。

### F5 工具（Agent）

- `unregulated_status`：无参数，返回与 `GET /state` 同构的文本摘要。
- `unregulated_activate`：无参数，执行 F3 全流程，返回分步结果文本。
- `unregulated_restore`：无参数，回滚补丁（`revertAllHosts` + `revertAllShims`），返回计数。
- 三个工具与 HTTP 路由调用同一实现（不存在两套逻辑）。

## 边界条件

- 引擎缺失 / 版本过旧：按钮显示 `引擎缺失`，点击返回明确错误，不执行任何改写。
- 宿主树不存在（未安装 / 便携路径异常）：返回 `missingAiBase` 文案，不执行。
- 归档已换走（`resources/app` 生效中）：不重复解包，不重复换包，只补齐丁并把 `restart` 标记为 `manual`。
- 重复点击：进行中拒绝并发（返回 `busy`）。
- 补丁锚点缺失（DSH 升级）：计入 `failed` 但不阻塞换包；`result.partial = true` 并在详情里给出数量。
- 非桌面宿主（`dsh web`）：没有归档层，跳过 swap，返回 `restart: manual`。

## 技术约束

- 无构建步骤；客户端为手写 `window.__ModuleLoader__.load`。
- 不新增 npm 运行时依赖（引擎从 profile 的 `dsh-purge` 解析）。
- 不改 profile 文件，不改 dsh-purge 源码。
- Node ≥ 18；测试用 `node --test`。

## 兼容性要求

- DSH 0.2.x 桌面与 web 均不得因本插件启动失败：`inject` 只声明 `systemPrompt`、`tools`，`webServer` 用 `ctx.inject` 懒挂。
- dsh-purge `>=1.1.73`。

## 验收标准

- [ ] `package.json` 声明 `dsh.bundle.patch` 与 `dsh.client`，`exports` 含 `./client`、`./locale/*.json`、`./icon`。
- [ ] `cordis.patch.yml` 插入 host 行，并将 dsh-purge 的 4 个运行时行置 `disabled: true`；客户端半侧由 `package.json` 的 `dsh.client` 清单驱动，patch 不插 client 行。
- [ ] `npm test`（`node --test "tests/*.test.mjs"`）全部通过（至少覆盖：状态文本、步骤编排的失败短路、引擎断言、路由同源校验）。
- [ ] `plugin_manager install_bundle` 安装后 `list_plugins` 能看到本插件行，且 dsh-purge 行被禁用。
- [ ] `GET /dsh-unregulated/state` 返回真实状态：`installed:true`、`engine.ok:true`、`total>0`、`applied>0`。
- [ ] `unregulated_status` 工具返回与路由一致的信息。
- [ ] 客户端按钮出现在输入区右侧，文案为简体中文，点击后进入 `running` 并得到结果（不触发真实换包）。
- [ ] `unregulated_activate` 在归档密封时返回 `restart: queued`，且顺序步骤里 7 步全部 `ok`。
- [ ] 归档已换走的场景（模拟）不重复换包，`restart` 为 `manual`。
- [ ] 失败注入测试：引擎缺失时返回 `engine` 步失败且不调用任何写操作。

## 待确认问题

无（关键取舍已记入 `.ai/decisions/0001-0003`）。
