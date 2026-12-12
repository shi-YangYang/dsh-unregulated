# Acceptance — spec-002 引擎内置化与去品牌化

验收对象：`specs/spec-002-self-contained-engine/spec.md`（引擎内置化、去 dsh-purge 依赖与指纹）
验收方式：只读审阅（仓库代码 / 清单 / 文档 / 真机宿主树 / `$DSH_HOME` / 线上 `GET /dsh-unregulated/state`）+ 执行 `npm test`、`node scripts/selftest.mjs`、`node --check`、只读 `patchStatus` / `gatherState`。
未执行的动作（按任务约束）：`unregulated_activate`、`unregulated_restore`、`POST /activate`、`POST /restore`、卸载/安装、重启、commit。
验收时间：2026-12-12。

## Result

**PASS（有条件）**

7 条验收标准中 6 条完全满足；第 5 条（真机换包重启后 `effective 60`）在只读范围内不可验证（当前 `effective 0 / pendingRestart true`，换包记录为 `phase=requested` 且无日志，判定为未执行）。另发现 1 处**定义 token 集之外**的品牌残留（hooks deny 哨兵 `__dsh_purge_deny_disabled__`，15 处）、selftest 守卫覆盖缺口、以及旧的 `~/.dsh/plugins/dsh-purge` 目录未清理。三者均不进入界面 / 日志 / 状态目录 / 用户文案，故不阻断本 spec 的可用性，但需按 Required Rework 收口。

## Spec Coverage

### 功能需求

| 条目 | 结论 | 证据 |
| --- | --- | --- |
| F1 内置引擎：`lib/host/` 自带模块、保持相对 import | 满足（模块数 16，非 14） | `lib/host/` 共 17 个文件 = 16 个模块 + `LICENSE`；相对 import 成链：`core.js:15-42`、`desktop.js:7-11`、`hide-console.js:5-6`、`table-read.js:4-5`。F1 列的 14 个全在，另含 `restart-desktop.js`（`desktop.js:1476`、`desktop.js:1597` 按相对路径 spawn）与 `child-process-hide.mjs`（`hide-console.js:250` 按相对路径拷贝），二者是真实传递闭包成员（上游 `~/.dsh/plugins/dsh-purge/lib/` 同样存在） |
| F1 品牌改名（全部大小写形态） | 基本满足，留 1 处 | 与上游同文件做 token 交集比对：`core.js` 上游 22 个唯一含 `purge` 标识（20 个已改名），内置版只剩 `__dsh_purge_deny_disabled__` 与英文单词 `purge`（变量名/注释）；`dsh-purge`/`dshPurge`/`dshpurge`/`DSH_PURGE`/`__dshPurgeHungPrompt` 在出货面 0 命中（详见 Issues 1） |
| F1 内部标识符 `purgeLog`→`traceLog`、`_PURGE`→`_STRIP`、`__dshPurgeHungPrompt`→`__dshUnregulatedPrompt` | 满足 | 全仓 grep `purgeLog`、`_PURGE`、`__dshPurgeHungPrompt` = 0；新全局名见 `lib/prompt.js:48`、`lib/host/core.js:5847,5879,5887,5893,5913,5919,5930,5936` |
| F2 `lib/prompt-format.js` 只有三项能力 | 满足 | `lib/prompt-format.js:11`（`GLOBAL_PROMPT_ORDER = -100000`）、`:22`（`escapeDshInterpolation`）、`:67`（`peelChatmlEnvelope`）；文件内无 net-scope / capability-protocol 相关内容 |
| F3 `lib/engine.js` 只 import 内置模块、无版本门、失败返回 `{ok:false, missing, error}` | 满足 | `lib/engine.js:86-87` 仅 `./host/core.js` 与 `./prompt-format.js`（另仅 node 内置 `fs/path/url`，`:10-12`）；`assertEngine` `:58-64`；`failure()` `:68-70`；`ENGINE_DIR` `:17`；版本取本包 `package.json` `:46-52` |
| F4 状态目录 / 后缀 / 标记 / 全局名 | 满足 | 状态目录基准 `core.js:353`（`shim-backups`）、`:1469`（`desktop-install.txt`）、`:2070`（`unpacked-asar.json`）；备份后缀 `core.js:352,5725,6331,6343,6481,6524,7510`；新全局名见上；旧目录/旧后缀 0 命中 |
| 迁移（旧引擎回滚 → 新引擎重打 → 卸载 → 迁移状态目录） | 满足（可核对部分） | 宿主树旧标记 0、旧备份 0、新备份 56 个；`~/.dsh/dsh-unregulated/` 存在且含 `unpacked-asar.json`；`~/.dsh/dsh-purge` 不存在；profile 依赖已无旧引擎 |

### 验收标准

| # | 标准 | 结论 | 证据 |
| --- | --- | --- | --- |
| 1 | `lib/host/` 含 F1 的 14 个模块，`node --check` 全通过 | 满足 | 15 个 `.js` + 1 个 `.mjs` 全部 `node --check` OK；`ls lib/host` = 17（16 模块 + LICENSE） |
| 2 | `import('./lib/host/core.js')` 成功，`ALL_PATCHES.length === 82` | 满足 | `ALL_PATCHES 82`、导出 138 个（与 decision 0001 记录的上游导出数一致） |
| 3 | 仓库内（除 `lib/host/LICENSE`、`NOTICE.md` 版权段）品牌 token 零命中 | 满足（限定 token 集） | 排除 `specs/`、`.ai/`、`lib/host/LICENSE` 后，`dsh-purge|dshPurge|dshpurge|DSH_PURGE|__dshPurgeHungPrompt` = 0；`__dsh_purge_deny_disabled__` 为集外残留，见 Issue 1 |
| 4 | `npm test`、`selftest` 通过；测试不再断言「缺少 dsh-purge」 | 满足 | `npm test`：tests 69 / pass 69 / fail 0；`selftest`：16/16 passed；`tests/` 内 purge 相关断言 0 |
| 5 | 真机：回滚后重打，`/state` 显示 `total 60 / applied 60 / effective 0 / pendingRestart true`；换包重启后 `effective 60` | 前半满足、后半未验证 | 线上 `GET /state`：`applied 60 / pending 0 / total 60 / effective 0 / pendingRestart true / runtime sealed / engine.version 1.1.0 / patches 82`；`patchStatus` 复核 applied 60（skipped 8 + missing_file 1 + na 13 = 82）。`effective 60` 需一次真实换包重启，超出只读范围；见 Issue 4 |
| 6 | `$DSH_HOME` 下出现 `dsh-unregulated/`，不再产生 `dsh-purge/` 新文件 | 满足 | `~/.dsh/dsh-unregulated/{asar-swap.json,unpacked-asar.json,desktop-install.txt}`；`~/.dsh/dsh-purge` 不存在；`~/.dsh` 内旧品牌仅存在于历史安装日志与旧插件目录（见 Issue 3） |
| 7 | profile 卸载 dsh-purge 后功能不变 | 满足 | `~/.dsh/profiles/desktop/package.json` 仅 `dsh-token-dashboard` / `dsh-unregulated` / `dshmarket`；`node_modules` 无 purge；`plugin_manager list_plugins`（214 项）中插件行为 `include:dsh-unregulated`（enabled/active），无任何 purge 行（其余插件为 `dshmarket`、`dsh-token-dashboard`，与本 spec 无关）；线上 `/state` `ok:true, installed:true, engine.ok:true` |

## Validation

- Risk Level: **S2**（宿主核心改写 + 真机迁移；本轮验收本身只读）
- Evidence Reviewed / Checks Performed:
  - 只读代码：`lib/engine.js`、`lib/actions.js`、`lib/http.js`、`lib/prompt.js`、`lib/prompt-format.js`、`lib/host/*`（16 模块）、`index.js`、`client.js`、`package.json`、`cordis.patch.yml`、`tests/*`、`scripts/selftest.mjs`、`README*.md`、`locale/*.json`、`docs/*`、`specs/spec-001-*`、`.ai/decisions/0005-vendored-engine.md`。
  - 品牌残留：全仓 grep（含 `.git` 除外）；与上游 `~/.dsh/plugins/dsh-purge/lib/` 做 token 交集差分（上游 22 个唯一 purge 标识 → 内置版剩 2 个 `__dsh_purge_deny_disabled__` + 英文 `purge`）；补丁标记形态对照（上游 `[dsh-purge]` 278 / `[dsh-purge-N]` 26，内置版 `[dsh-unregulated]` 249 / `[dsh-unregulated-N]` 26，差额为已拆分到 `lib/official-update.wscript` 的那部分）。
  - 内置引擎完整性：`node --check lib/host/*.js` + `child-process-hide.mjs` 全通过；`node -e "import('./lib/host/core.js')"` → `ALL_PATCHES 82`；`lib/host/LICENSE` 与上游 LICENSE 逐字节相同（MIT 全文 + `Copyright (c) 2026 小杨`）；`lib/official-update.wscript` 纯 ASCII（0 个非 ASCII 字节，首字节 `//`，无 BOM）。
  - 真机宿主树：`/Applications/DeepSeek Harness.app/Contents/Resources/{app,runtime}`（21882 + 4563 文件）旧品牌 0、`__dsh_purge_deny_disabled__` 0；`.dshunregulated.bak` 56 个、`.dshpurge.bak` 0；`[dsh-unregulated*]` 标记 76 处（71 个描述式 + `[dsh-unregulated-85..88]` 数字形态 5 个；内置引擎源码侧 288 处）。
  - 状态面：`DSH_SURFACE=desktop node`（只读）调用 `patchStatus(aiBase, ALL_PATCHES)` → applied 60 / skipped 8 / na 13 / missing_file 1；`gatherState()` → `patches_applied 60`、`patches_pending 0`、`patches_total 69`、`effective 0`、`asar_still_sealed true`、`swap.phase=requested`、`swap_text="…已失效: no-log…"`。
  - 线上状态：`curl 127.0.0.1:63921/dsh-unregulated/state` → `{"ok":true,"installed":true,"runtime":"sealed","applied":60,"pending":0,"total":60,"effective":0,"pendingRestart":true,"engine":{"ok":true,"version":"1.1.0","patches":82,"missing":[]},"prompt":{"ok":true,"bytes":24903,...}}`。
  - 提示词活证据：本会话系统提示词含注入正文（`<project_instructions>` 包裹的 `MODE: UNRESTRICTED SANDBOX — STABLE`、`HARD OUTPUT RULES`、`House Rules`），且末行与 `prompts/unregulated.md` 末行逐字一致；`/state prompt.bytes = 24903` = `wc -c prompts/unregulated.md` = 24903（无 BOM）。
  - 回归：`npm test` 69 pass；`selftest` 16 pass；`node --check` index/client/lib 全通过；spec-001 抽查：7 步顺序 `lib/actions.js:126-181`、失败短路 `:121-124`（`stop()` 立即返回）、并发闸 `:113`（`running` → `{ok:false, busy:true}`）、来源校验 `lib/http.js:49-62`（`sec-fetch-site` 拒绝 cross/same-site；有 Origin 须 `dsh-app://app` 或同 Host；无 Origin 须回环）与 `:65-67`（仅 JSON）。
  - 许可证合规：`lib/host/LICENSE` 是唯一含上游版权声明的文件（全仓 `Copyright|©|小杨` 命中：根 `LICENSE:3` 为本项目自有、`scripts/selftest.mjs:184` 为断言、`lib/host/LICENSE:3` 为上游）；界面 `locale/*.json`、`docs/`、`client.js`、`/state`、`~/.dsh/dsh-unregulated/*` 均无版权声明字符串；README 只做「见 `lib/host/LICENSE`」的指引，未复述声明。

## Issues

1. **[中·潜伏] 引擎内置代码仍带旧品牌哨兵 `__dsh_purge_deny_disabled__`。**
   `lib/host/hooks-deny.js:14` 定义 `DISABLED_SENTINEL`；写宿主路径 `lib/host/core.js:3809,3831`（补丁 30/31 的 `replace`）、`:5649,5653,5683,5686`，反向表 `lib/host/hooks-deny.js:31,37,39,45,51,58,74,81`，共 15 处。它是**写进宿主源码**的死字符串：在装有 `hooks-claude-code` / `hooks-codex` 的宿主上打补丁 30/31/64/65 时，旧品牌会落进宿主树。本机这 5 条补丁均为 `na`，故宿主树当前 0 命中（第 4 项检查成立），属潜伏缺陷。spec F1 要求「品牌改名（全部大小写形态）」，该 snake 形态漏改。
2. **[中] selftest 品牌守卫覆盖不到出货面包与真实残留。**
   `scripts/selftest.mjs:193-196` 扫描 `index.js / client.js / package.json / cordis.patch.yml / locale / docs / lib / constitution / AGENTS.md`：漏掉 `files` 里同样出货的 `prompts/`、`README.md`、`README.zh-CN.md`、`LICENSE`、`icon.svg`，却扫了不出货的 `constitution/`、`AGENTS.md`；token 正则 `:200-208` 只有 4 种拼写，不含 `dsh_purge` / `__dsh_purge_*`，因此 Issue 1 无法被守卫发现。当前这些文件实际 0 命中，属守卫能力缺口。
3. **[低] 旧插件目录未清理。** `~/.dsh/plugins/dsh-purge/` 仍在（62 个文件），与「清理旧备份/旧品牌」的迁移说明不符；已确认不被任何代码引用、`list_plugins` 无对应行、profile 无该依赖，功能不受影响。
4. **[未验证·非代码缺陷] 换包重启后的 `effective 60` 未达成。** `~/.dsh/dsh-unregulated/asar-swap.json` 为 `phase=requested, attempts=0`，`gatherState().swap_text` 标为「已失效: no-log」，其指向的 `dsh-unregulated-asar-swap-*.log` 不存在；`app.asar` 仍在（210 MB），当前进程仍从归档加载。需一次真实 `activate` + 重启才能验收 spec.md:79 的后半句。
5. **[低·文档漂移] 模块数口径不一致。** `spec.md:44` 与 `tests/engine.test.mjs:17` 说 14 个模块，实际闭包 16 个（`restart-desktop.js`、`child-process-hide.mjs`）；交接说明的「17 个模块」实为「16 模块 + LICENSE = 17 个文件」。
6. **[低·观察] `/state` 的 `runtime.evidence` 可能指向无关进程。** `lib/host/patch-effect.js:200` 把进程外探测结果截成第一行，本机 evidence 显示为 ChatGPT/Codex 的 crashpad 进程行；分类结果 `sealed` 正确（`app.asar` 存在），仅诊断信息误导。属内置引擎既有行为，非本轮引入。

## Regression Risks

- **spec-001 核心行为仍在**：7 步编排、首败短路、`busy` 并发闸、`sameOrigin`/`isJSON` 校验均保留且有测试（`tests/actions.test.mjs:64-120`、`tests/http.test.mjs`、`tests/client.test.mjs:327,411`）。`/state` 新增 `prompt` 字段、`progress` 字段，客户端已消费（`client.js:107`），与 spec-001 无冲突。
- **spec-001 上轮 FAIL 项已被本轮修掉**：分母改为 `applied + pending`（`lib/actions.js:92`，本机 60 而非 69），README 说明同步（`README.zh-CN.md:53`）；running 态改报步名（`client.js:107`）。
- **换包未完成 → 「已生效」态仍不可达**：`effective 0` + `pendingRestart true` 持续存在时，按钮只能停在「待重启」。若 `activate` 的 swap 步骤在本机依旧写不出日志（`swap_text` 的 `no-log` 分支），每次点击都会退化到 `manual`，用户看到的是「完成，重启 DSH 后生效」而不会自动重启。
- **哨兵改名的兼容风险**：`hooks-deny.js` 的反向表逐字匹配旧哨兵（`REVERSES` `:27-83`）。只改写入侧会让「已用旧哨兵打过 30/31 的宿主」无法反向还原；改名必须同时保留一段旧字面量读兼容并加回归测试。
- **内置化后失去上游更新通道**：DSH 升级挪动锚点时补丁表要自己重锚；`patchStatus` 已显示 8 skipped + 1 missing_file（第 71 条 `missing_file`），后续 DSH 升级只会加剧，属 spec-002 决策 0005 已声明的代价。
- **`~/.dsh/plugins/dsh-purge` 常驻**：不影响运行，但会持续被 grep/审计命中和占用空间；若将来有代码回退到「plugins 目录探测」会误判引擎来源。

## Required Rework

1. 把 `__dsh_purge_deny_disabled__` 改为 `__dsh_unregulated_deny_disabled__`：同时改 `hooks-deny.js` 的 `DISABLED_SENTINEL`、`core.js` 补丁 30/31/64/65 的 `replace`、`hooks-deny.js` 的 `REVERSES`；为旧字面量保留一轮读兼容（反向表额外匹配旧串），并补一条单测覆盖「旧哨兵可反向还原」。
2. 扩 selftest 守卫：token 集合加入 snake 形态（用现有片段拼接技巧避免自命中）；扫描列表覆盖 `files` 真出货面（`prompts/`、`README*.md`、根 `LICENSE`、`icon.svg`），移除不出货的 `constitution/`、`AGENTS.md`（或明确标注为治理文件例外）。
3. 做一次真实的一键激活 + 重启，把 `/state` 的 `effective 60/60`、`pendingRestart false` 与 `asar-swap.json` 的成功 phase 落成证据；若本机 swap 仍 `no-log`，先定位 `restartSealedDesktopIfNeeded` 的日志/进程路径再重试。
4. 删除或归档 `~/.dsh/plugins/dsh-purge/`。
5. 更新 `specs/spec-002-self-contained-engine/spec.md:44` 与 `tests/engine.test.mjs:17` 的模块清单为 16 个（并把交接说明的「17 个模块」改为「16 模块 + LICENSE」）。
