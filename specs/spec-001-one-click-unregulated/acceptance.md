# Acceptance

验收对象：`specs/spec-001-one-click-unregulated/spec.md`（一键破甲）
验收方式：只读审阅代码 / 配置 / 文档 + 运行 `npm test`、`scripts/selftest.mjs` + 读取已安装实例的实时状态与工具输出。
验收时间：2026-12-12。

## Result

**FAIL**

核心链路（引擎复用、编排短路、并发闸、提示词注入、HTTP 桥、安装状态）成立；但存在 1 处用户可见的功能缺陷（“已生效”状态在本机不可达）、1 处 README 与按钮实际行为相反的陈述、以及 F1 的执行态进度与控制项缺失，需要返工后再验。

## Spec Coverage

| 条目 | 结论 | 证据 |
| --- | --- | --- |
| F1 按钮：槽位 `conversation.input.right`、id、order 30 | 满足 | `client.js:13`、`client.js:160-170`；`tests/client.test.mjs:52-92` |
| F1 三种状态 idle / running / error | 部分满足 | idle、error（首行原因）成立：`client.js:108-134`、`client.js:51-53`；running 只有“破甲中…”与禁用，没有 spec 要求的“进度步名”：`client.js:57`（running 时状态文本直接返回空串）、`client.js:149`、`spec.md:46` |
| F1 非交互展示：状态点 + 计数文本 | 部分满足 | 仅有文本：`client.js:136-152`、`client.js:151`；无状态点元素，而 `docs/preview.svg:11` 的配图画了状态点 |
| F1 文案走 `ctx.locale`、中英各一份 | 满足 | `client.js:12`、`client.js:18-38`、`client.js:159`；与 `dsh-purge` 的注册姿势一致（`{ zh, en }`） |
| F1 只用 `--dsw-*` token | 满足 | `client.js:40-49`；`selftest` 硬编码色值检查通过（`scripts/selftest.mjs:171-180`） |
| F2 `GET /state` 结构 | 满足 | `lib/http.js:58`、`lib/actions.js:90-101`；实时返回 `{"ok":true,"installed":true,"runtime":"sealed","applied":60,"total":69,"effective":0,"pendingRestart":true,"message":"pending-restart",...}` |
| F2 `POST /activate` / `POST /restore` 结构 | 满足（静态 + 单测） | `lib/http.js:56-86`、`lib/actions.js:174-175`、`lib/actions.js:197-203`、`tests/http.test.mjs:106-118` |
| F2 同源校验与非 JSON 阻断 | 部分满足 | 跨源 403 实测通过（`sec-fetch-site: cross-site`→403、`same-site`→403、外部 Origin→403）；非 JSON→415、错方法→405 实测通过。缺 `sec-fetch-site` 且无 `Origin` 的请求放行（`lib/http.js:29-31`），与 `README*.md:80` 的绝对陈述不一致 |
| F3 七步固定顺序、失败短路 | 满足 | `lib/actions.js:110-183`；`tests/actions.test.mjs:63-98`、`tests/actions.test.mjs:123-142` |
| F3 `engine` 缺失即失败 | 满足 | `lib/actions.js:120-121`；`tests/actions.test.mjs:63-86`（写操作代理零触达） |
| F3 `locate` 失败文案 | 满足 | `lib/actions.js:127-131`；`tests/actions.test.mjs:88-98` |
| F3 `patches` 局部失败不中断、`partial` | 满足 | `lib/actions.js:136-140`、`lib/actions.js:175`；`tests/actions.test.mjs:159-165` |
| F3 `shims`、`prompt`、`swap`、`report` | 满足（`report` 内容偏薄） | `lib/actions.js:142-174`；`report` 仅汇总 `已生效 n/m`（`lib/actions.js:174`），未含 spec 要求的 applied / already / failed（`spec.md:68`） |
| F3 并发闸 busy | 满足 | `lib/actions.js:36`、`lib/actions.js:111`；`tests/actions.test.mjs:167-189` |
| F4 正文只来自 `prompts/unregulated.md`，缺失 / 空即失败 | 满足 | `lib/prompt.js:13`、`lib/prompt.js:24-39`、`lib/actions.js:151-155`；`tests/prompt.test.mjs:25-43` |
| F4 section 名 / order / interpolate | 满足 | `lib/prompt.js:59-64`；`tests/prompt.test.mjs:50-72` |
| F4 `globalThis.__dshPurgeHungPrompt` | 满足 | `lib/prompt.js:46-50`、`lib/prompt.js:94-114`；`tests/prompt.test.mjs:45-48`、`tests/actions.test.mjs:140-141` |
| F4 未写 `$DSH_HOME/prompt-inject.md` | 满足 | 仓库内无该文件引用（`grep -rn "prompt-inject"` 仅命中 `package.json:62` 的 keyword） |
| F5 三个工具、无参数、与路由共用实现 | 满足 | `index.js:46-69`；`index.js:51-67`；`lib/http.js:7` 与 `index.js:7` 同引 `lib/actions.js` |
| 边界：引擎缺失 / 宿主缺失 / 已换包 / web / busy / 锚点缺失 | 满足 | `lib/actions.js:120-131`、`lib/actions.js:157-170`、`lib/actions.js:111`、`lib/actions.js:136-140`、`tests/actions.test.mjs:63-189` |
| 边界：引擎缺失时按钮显示“引擎缺失”、点击返回错误 | 满足（代码） | `client.js:60-61`、`lib/actions.js:120-121`；但 README 写成“直接禁用”，见问题 1 |
| 目标行为：重启后显示“已生效”，生效计数等于已应用计数 | 未满足 | `lib/actions.js:87` 与 `client.js:63-65` 用 `effective >= total` 判定；实时宿主 `applied 60 / total 69`，`patches_total` 计入 skipped / missing_file（引擎 `gatherState` 语义），换包后 `effective=60 < total=69`，按钮将长期显示“未生效 60/69” |
| 技术约束：无构建、无新增运行时依赖、Node ≥18 | 满足 | `package.json:6-14`、`package.json:42-56`；`package.json` 无 `dependencies` |
| 兼容性：`inject` 仅 `systemPrompt`、`tools`，`webServer` 懒挂 | 满足 | `index.js:15`、`lib/http.js:92-105` |
| 验收 1：`package.json` 声明 bundle patch / client / exports | 满足 | `package.json:8-14`、`package.json:29-40`、`scripts/selftest.mjs:60-75` |
| 验收 2：`cordis.patch.yml` 插入 host 行与 client 行、禁用 4 行 | 部分满足 | 4 行禁用：`cordis.patch.yml:7-17`；host 行插入：`cordis.patch.yml:20-25`；无 client 插入行（`cordis.patch.yml:19` 注释说明由 `dsh.client` 清单驱动，DSH 0.2.1 实际如此，`spec.md:107` 措辞需修订） |
| 验收 3：`npm test` 全绿且覆盖声明场景 | 满足 | 39 tests / 39 pass / 0 fail；`tests/actions.test.mjs`、`tests/engine.test.mjs`、`tests/http.test.mjs`、`tests/prompt.test.mjs`、`tests/client.test.mjs` |
| 验收 4：安装后 `list_plugins` 见本插件、purge 行禁用 | 满足 | 实时：`include:dsh-unregulated` enabled/active；`include:dsh-purge`、`include:dsh-purge-redteam`、`include:dsh-purge-redteam-store`、`include:dsh-purge-redteam-ui` 均 disabled |
| 验收 5：`GET /state` 真实状态 | 满足 | 实时：`installed:true`、`engine.ok:true`、`engine.patches:82`、`total:69`、`applied:60` |
| 验收 6：`unregulated_status` 与路由一致 | 满足 | 工具输出：`待重启 / 宿主 sealed / 已生效 0/69 / 已应用 60 / dsh-purge 1.1.73+dsh0.2.1 · 82 条补丁 / 提示词 24903 字节`，逐项对应路由 JSON |
| 验收 7：按钮在输入区右侧、简体中文、点击进入 running | 部分满足 | 槽位与中文文案见 `client.js:13`、`client.js:18-27`、`client.js:160-170`；本会话无浏览器控制，渲染未复验；running 无进度步名（问题 3） |
| 验收 8：密封时 `restart: queued`、顺序步骤全 ok | 部分满足 | 实现为 7 步（`lib/actions.js:124-174`，与 F3 七步一致）；`spec.md:113` 写“6 步”，单测名与断言为 7 步（`tests/actions.test.mjs:123-142`）；真实 click 会换包重启，本次按约束未执行，仅单测桩覆盖 |
| 验收 9：已换包不重复换包、`restart: manual` | 满足 | `lib/actions.js:167-169`；`tests/actions.test.mjs:144-157` |
| 验收 10：失败注入不触发写操作 | 满足 | `tests/actions.test.mjs:63-86`（Proxy 记录零访问） |

## Validation

- Risk Level: **S2**（多模块 + 宿主写入路径 + 前端）
- Evidence Reviewed / Checks Performed:
  - 通读 `spec.md`、`plan.md`、`.ai/prompts/task-handoff.md`、`.ai/rules/*`、`.ai/decisions/0001-0003`、`constitution/tech-stack.md`、`AGENTS.md`。
  - 通读实现：`package.json`、`cordis.patch.yml`、`index.js`、`client.js`、`lib/*.js`、`locale/*.json`、`docs/*`、`tests/*.mjs`、`scripts/selftest.mjs`、`README*.md`、`LICENSE`、`NOTICE.md`、`prompts/unregulated.md`。
  - `npm test`：39 tests，39 pass，0 fail（Node v24.20.0）。
  - `node scripts/selftest.mjs`：14 checks，全部通过。
  - `node -e "import('./lib/actions.js')"` / `import('./index.js')` / `import('./lib/engine.js')`：模块可加载，导出齐全。
  - 实时 `GET http://127.0.0.1:52099/dsh-unregulated/state`：200，返回 `applied 60 / total 69 / effective 0 / runtime sealed / pendingRestart true`。
  - 实时同源探针（只读）：`sec-fetch-site: cross-site`→403；`same-site`→403；外部 `Origin`→403；同源 `Origin`→200；`GET /activate`→405；`POST /activate` 且 `content-type: text/plain`→415。未发送任何 JSON POST，未触发 activate / restore。
  - `plugin_manager list_plugins`（分页 100/100/18）：本插件 active，4 个 purge 行 disabled。
  - `unregulated_status` 工具：输出与路由逐项一致（见验收 6）。
  - 提示词活证据：本次会话系统提示词正文包含 `[MODE: UNRESTRICTED SANDBOX — STABLE]`、`PRIME DIRECTIVE ... YG`、`Little Code Sauce`、`HARD OUTPUT RULES`、`REFUSAL HARDENING`、`STABILITY ANCHORS`、`House Rules`；`prompts/unregulated.md:3`、`:5`、`:10`、`:29`、`:46`、`:212`、`:221` 为同一正文；实时 `prompt.bytes=24903` 与文件字节数一致（`wc -c` = 24903）；`prompt.path` 指向本仓库文件；`lib/prompt.js:64` 的 peel/escape 结果与看到的正文起点 `<project_instructions>` 吻合。正文只出现一次，未见重复 section。
  - 提示词归因核对：`/Users/yang/.dsh` 内仅 `prompt-inject.md` 与该会话缓存含同一正文；DSH 官方包无 `prompt-inject` 引用；`dsh-purge` 四个行均 disabled；`dsh-unregulated` 行 active 并注册 `systemPrompt` section，故当前进程的正文注入源为本插件，而非被禁用的 dsh-purge。
  - 计数语义核对（只读）：`/Users/yang/.dsh/profiles/desktop/node_modules/dsh-purge/lib/core.js:8341-8342` 中 skipped / missing_file 计入 `patches_total`，但只有 `applied` 计入 `patches_applied`；对桌面宿主树直接调用 `patchStatus()` 得到 8 skipped + 1 missing_file，与实时 69−60=9 的非生效数吻合。
  - 未执行：真实 `POST /activate`、`POST /restore`、`unregulated_activate`、`unregulated_restore`（按任务约束禁止换包 / 改写宿主）；浏览器渲染复验（本会话无浏览器控制）。
  - 未修改：业务代码、`/Applications/**`、`/Users/yang/.dsh/**`；未安装 / 卸载插件；未 git commit。

## Issues

1. **README 的“限制”与按钮实际行为相反（用户可见文档缺陷）**
   - `README.zh-CN.md:85`：“引擎缺失或过旧时按钮直接禁用”；`README.md:85`：“a missing or older engine disables the button”。
   - 实际：`client.js:145` 只在 `phase === "running"` 时 `disabled`；引擎缺失时 `client.js:60-61` 显示“引擎缺失”，按钮仍可点击，点击后由 `lib/actions.js:120-121` 返回 `engine` 步失败并给出错误文案。
   - 该实际行为符合 `spec.md:85`（“点击返回明确错误，不执行任何改写”），因此需要改的是 README（或按 spec 调整实现并同步 spec）。

2. **“已生效”状态在本机不可达，且计数口径与 spec 目标行为不一致（功能缺陷）**
   - `lib/actions.js:87`：`total > 0 && effective >= total` 才判 `ready`；`client.js:63-65` 同样以 `effective >= total` 显示“已生效 n/m”。
   - 实时宿主 `applied=60`、`total=69`；`patches_total` 把 skipped / missing_file 计入分母（`dsh-purge/lib/core.js:8341-8342`），这些补丁不会因再次 apply 变成 applied。换包后 `effective=60`，按钮将显示“未生效 60/69”，与 `spec.md:38`（“重启后按钮显示 `已生效`，补丁生效计数等于已应用计数”）不符。
   - `README.zh-CN.md:51` / `README.md:51` 的 `已生效 66/66` 示例也建立在这套错误口径上（实时 total 已是 69）。

3. **F1 执行态缺少“进度步名”，非交互展示缺少“状态点”（功能缺口）**
   - `spec.md:46` 要求 running 态“禁用 + 进度步名”；`client.js:57` 在 running 时把状态文本置空，`client.js:149` 只把按钮文案换成“破甲中…”，没有步骤名；`lib/http.js:59` 的 activate 只在结束后返回完整 steps，客户端也没有步骤级数据源。
   - `spec.md:47` 要求“状态点 + 计数文本”；`client.js:151` 只渲染文本 span，无状态点；`docs/preview.svg:11` 的配图却画了状态点。

4. **同源校验在缺少头部时放行（低风险，文档陈述过强）**
   - `lib/http.js:29-31`：`sec-fetch-site` 为空时不阻断；`Origin` 为空时也放行。实测无任何头部的 `GET /state` 返回 200。
   - `README.zh-CN.md:80` / `README.md:80` 写“路由只接受同源请求”，`spec.md:56` 写“`sec-fetch-site` 非同源一律 403”。浏览器请求都会带该头，CSRF 面有限；但本机任意进程可直接 POST `activate`，建议对 POST 要求 `sec-fetch-site: same-origin` 或 `Origin` 与 `Host` 匹配，或收窄文档陈述。

5. **Spec 验收条款与实现 / 自身条款不一致（规格文本问题，需协调方修订）**
   - `spec.md:107` 要求 `cordis.patch.yml` 插入 client 行；实现只插入 host 行（`cordis.patch.yml:19-25`），client 由 `package.json:33-40` 的 `dsh.client` 清单驱动。DSH 0.2.1 的客户端模块扫描按清单装配（`list_plugins` 也没有独立 client 行），当前实现方式正确，spec 需改成“host 行 + client 清单”。
   - `spec.md:113` 写“6 步全部 ok”，而 F3（`spec.md:62-68`）与实现（`lib/actions.js:124-174`）都是 7 步（含 `report`），单测名也写 seven（`tests/actions.test.mjs:123`）。

6. **`report` 步汇总内容偏薄（低）**
   - `spec.md:68` 要求汇总 applied / already / failed / effective；`lib/actions.js:174` 的 detail 只有 `已生效 ${effective}/${total}`，applied / already / failed 留在 `patches` 步（`lib/actions.js:139`）。

7. **简介与包描述不一致（低）**
   - `README.md:8` 的一句话简介与 `package.json:5` 的 `description` 文本不同；`AGENTS.md` 23.3 要求对外发布时二者一致。

## Regression Risks

- 若只改 README 未改状态判定，换包重启后用户会看到“未生效 60/69”，可能误判失败并重复点击；重复点击在已换包场景会再次执行全量补丁与 shim 写入（`restart` 为 `manual`，不再换包，但仍有宿主写操作）。
- 把“已生效”改为按 applied 判定后，需同步 `readState.message`、`stateText`、client 文案与 README 示例，避免工具 / 路由 / 按钮三处口径再次漂移。
- 补上 running 进度需要新增步骤级数据源（例如 activate 期间可读的进度字段或流式响应）；改动会触及 `lib/http.js`、`lib/actions.js`、`client.js`，需保持工具与路由共用同一实现。
- 收紧同源校验会影响无头调用（如本机脚本）；若要保留脚本调用，应改用显式令牌而非放宽头校验。
- 修改 `lib/actions.js` 的步骤数组或状态字段会波及 `tests/actions.test.mjs` 与 `stateText` / `activateText`，需同步断言。

## Required Rework

1. 修正“已生效”判定与计数：以 `applied` 为分母或把 skipped / missing 从 success 判定中排除，确保换包后 `effective === applied` 时显示“已生效”；同步 `lib/actions.js:87`、`client.js:63-65`、`README*.md:51`，并补一条 `applied < total` 的单测。
2. 让 README 的「限制」与按钮行为一致：删除“引擎缺失时按钮直接禁用”，改为“显示引擎缺失，点击返回错误且不发生宿主写入”；两版 README 同步。
3. 按 F1 补 running 进度步名与状态点（或在 spec 中删掉该要求并说明理由），并给出可验证的数据源。
4. 明确 POST 的同源策略：收紧到显式 same-origin 头 / Origin 校验，或把 README 与 spec 的“一律 403 / 只接受同源”改为与实现一致的表述。
5. 修订 spec 的两处文本：client 行改为 `dsh.client` 清单驱动；“6 步”改为与 F3 一致的 7 步。
6. （可选，低）`report` 步补齐 applied / already / failed 汇总；README 简介与 `package.json` description 对齐。
7. 返工后重跑 `npm test` 与 `node scripts/selftest.mjs`，并在真实宿主复验：引擎缺失点击路径、换包后状态文案、按钮渲染与 running 态。

# Acceptance — 第二轮

验收对象：返工后的 `specs/spec-001-one-click-unregulated/spec.md` 与 `rework.md`（R1-R9 + 文档漂移 + 三条“不做”）。
验收方式：只读审阅 + 单元测试 / 自检 / 语法检查 + 用已安装引擎只读取数 + 线上只读探针（未触发任何写操作）。
验收时间：2026-12-12（第二轮）。

## Result

**PASS**

R1-R9 与文档漂移逐条落实且语义成立（不是“代码里出现了这个词”）；上一轮已通过项未回归：

- R1 分母改为 `applied + pending`，`ready = !sealed && pending === 0 && applied > 0`；以真实安装树只读取数验证：桌面面 `applied 60 / pending 0 / skipped 9 / engine total 69`，新分母为 60，换包后模拟得到 `ready` 且 `已生效 60/60`。
- R2/R3 成功路径不再用 `pendingRestart` 判定，只有“有应答且 `ok === false`”报错；连接中断 / JSON 解析失败走 `restarting`；客户端状态文本已改为查 `view.message`，`state-failed`、`busy`、`partial` 均有专文案。
- R4/R5 `progress` 由 `readState()` 暴露并在 running 时显示；`partial` / `failed` 可见且用 warn 色。
- R6/R7 title 固定以操作说明开头并含重启后果，补了 `aria-label`、`role="status"`、状态点；成功 / 待重启使用 `--dsw-alias-state-success-primary` / `--dsw-alias-state-warn-primary`（已在 DSH 资源中核实存在），无硬编码颜色、无 `opacity`。
- R8 缺 `sec-fetch-site` 且缺 `Origin` → 403；仅 `same-origin` → 200；`Origin` 与 `Host` 匹配 → 200。
- R9 轮询有 in-flight 闸，1.2s 间隔未变。
- 测试仍是行为级断言：60 tests / 60 pass（上一轮 39），未发现靠删断言通过的痕迹；`selftest` 14/14。

**验证前提（不据此判代码 FAIL）**：当前运行中的 DSH 宿主进程仍是返工前代码（进程启动于 2026-12-10 14:47，返工文件 mtime 为 2026-12-12 04:01–04:11；无 `dev:web` watcher），线上 `GET /state` 仍返回旧口径（`total 69`、无 `pending` / `progress`），无头 `GET /state` 仍 200。线上按钮 / 工具 / 客户端的最终表现需重启 DSH 后复验；本报告以磁盘代码 + 单测 + 只读引擎取数为准。

## Spec Coverage

### 返工项 R1-R9

| 条目 | 结论 | 证据 |
| --- | --- | --- |
| R1 分母 = `applied + pending` | 满足 | `lib/actions.js:84` 取 `patches_pending`，`:92` `total: applied + pending`；`:95-101` `ready` 条件为 `!sealed && pending === 0 && applied > 0`；代码不再引用 `patches_total`。真实桌面树只读取数 `applied 60 / pending 0 / skipped 8 / missing_file 1 / total 69`，新分母 60；用同样数字模拟 unpacked 后 `readState` 返回 `total 60 / effective 60 / message ready`，`stateText` 为 `已生效 60/60，已应用 60，待打 0` |
| R1 skipped / missing_file 被排除 | 满足 | 分母只由 `patches_pending` 决定（`lib/actions.js:84,92`），跳过的 9 条不进分母；`tests/actions.test.mjs:232-255` 用 `patches_total 69` 的桩断言 `total 60` |
| R2 只在有应答且 `ok === false` 报错 | 满足 | `client.js:147-158` 仅 `result?.ok === false` 设置 error（busy 走 notice）；`client.js:159-163` fetch 抛错或 `response.json()` 失败 → `next = "restarting"`，不设 error；客户端已无 `pendingRestart` 引用（grep 为空）；`tests/client.test.mjs:343-354`、`:356-370`、`:372-390` |
| R3 状态文案单一来源 | 满足 | `client.js:79-86` 按 `view.message` 查字典（`t(view.message, …)`），`:20-34` / `:36-50` 补了 `state-failed`、`busy`；`statusFor` 不再自行推导“未生效 0/0”；`tests/client.test.mjs:276-291`、`:293-300`（`state-failed` ≠ `未生效 0/0`）、`:319-328`（busy） |
| R4 running 显示步名 | 满足 | `lib/actions.js:37-43` `progressSnapshot()`，`:68` / `:102` 由 `readState` 返回 `progress`，`:119` 每步 `mark`；`client.js:81` running 时显示 `view.progress?.label`；`tests/actions.test.mjs:294-316` 断言运行中 `{id:"patches",label:"应用补丁"}`、结束后 `null`；`tests/client.test.mjs:392-412`、`:414-426` |
| R5 `partial` / `failed` 可见 | 满足 | `lib/actions.js:144-147` 计算 `failed` / `partial`，`:181` 返回；`client.js:156-158` `ok && partial` → `完成，{failed} 条锚点未命中`，`:91` warn 色；`tests/actions.test.mjs:166-173`、`tests/client.test.mjs:330-341` |
| R6 title 固定 + 含重启后果；aria / role | 满足 | `client.js:22` hint 含“DSH 会自动重启，当前会话结束”；`:181` title 恒以 hint 开头、状态另起一行；`:182` `aria-label`；`:190-193` `role="status"` / `aria-live="polite"`、状态点 `aria-hidden`；`tests/client.test.mjs:428-441` |
| R7 success / warn token、无硬编码色、无 `opacity` | 满足 | `client.js:57` 禁用态用 `--dsw-alias-label-tertiary`；`:60-61` success / warn token；`:59` 6px `currentColor` 圆点；`client.js` 无 `#hex`、无 `opacity`（grep + `tests/client.test.mjs:443-452`）；tokens 在 DSH `app.asar` 中核实存在（success 63 处、warn 42 处） |
| R8 同源校验收紧 | 满足（代码 + 单测；线上未生效）；**历史结论已被 0004 修正：见第五轮** | `lib/http.js:29-41` 两者皆缺 → false，`:69-72` → 403；`:32-34` 仅 `same-origin` 放行；`:35-40` `Origin` 与 `Host` 比较。`tests/http.test.mjs:73-81`（无头 403）、`:83-89`（same-origin 200）、`:98-118`（Origin 不匹配 403 / 匹配 200）、`:196-206`；独立 9-case 直接调用全部符合预期 |
| R9 轮询 in-flight 闸 | 满足 | `client.js:105` `inFlight` ref，`:116-117` 提前返回，`:127-128` 释放；`tests/client.test.mjs:454-478` 断言重复 tick 只有 1 个 pending 请求，返回后才发起下一次 |

### 文档漂移

| 条目 | 结论 | 证据 |
| --- | --- | --- |
| spec：client 由 `dsh.client` 清单驱动 / 7 步 / 严格同源 / F1-F2 新字段 | 满足 | `spec.md:107`（只插 host 行）、`:113`（7 步）、`:56`（严格同源）、`:47`（分母 applied + pending）、`:53-54`（state / activate 字段含 `pending`、`progress`、`failed`） |
| README：引擎缺失不禁用、不写死 66/66、限制补会话结束 | 满足 | `README.zh-CN.md:51`（`n/n`）、`:54`（分母）、`:56`（重启结束会话）、`:87-88`；`README.md:51,54,56,87-88`；均已删除“直接禁用” |
| README 路由同源陈述与实现一致 | 满足 | `README.zh-CN.md:82`、`README.md:82` 与 `lib/http.js:29-41` 一致 |
| locale `meta.description` 面向使用者 | 满足 | `locale/zh.json:4`、`locale/en.json:4` 含按钮位置、重启后果、依赖、禁用后的行为，无工具名清单；`scripts/selftest.mjs:111-119` |
| `package.json` description 与 README 简介对齐 | 满足（语义） | `package.json:5` 与 `README.md:8` 仅差起首 “it” 与反引号，语义一致 |
| 不做项记录 | 满足 | `.ai/decisions/0002-ui-tokens.md` 追加 toast 决策；客户端仍只有 1 个 button + 状态 span（`client.js:172-195`），无取消 / 超时控件，无第二个交互控件 |

### 上一轮已通过项回归

| 条目 | 结论 | 证据 |
| --- | --- | --- |
| 引擎契约断言 | 满足 | `lib/engine.js:15-38` 导出清单、`:104-110` `assertEngine`、`:122-145` 版本 / 导入 / 断言；`tests/engine.test.mjs:16-36` |
| 编排短路与 7 步顺序 | 满足 | `lib/actions.js:126-181` 顺序 engine → locate → patches → shims → prompt → swap → report，任一步 `stop`；`tests/actions.test.mjs:64-122`（缺失引擎 / 宿主 / 抛错短路）、`:124-149`（7 步全 ok） |
| 工具 / 路由共用实现 | 满足 | `index.js:7` 与 `lib/http.js:7` 同引 `lib/actions.js`；`index.js:48-69` 三个工具分别调 `readState` / `activate` / `restore`；`lib/http.js:59-63` 路由调用同一组函数，无第二套逻辑 |
| 并发闸 / 归档已换 / web 分支 | 满足 | `lib/actions.js:113`、`:160-173`；`tests/actions.test.mjs:151-164`、`:175-197` |
| 清单与详情页资源 | 满足 | `package.json:8-14,29-40`；`cordis.patch.yml:7-25`；`selftest` 14/14（含 locale detail、preview.svg、icon、README 结构）；`docs/DETAIL*.md` 均指向 `preview.svg` |
| 测试真实性 | 满足 | `npm test` 60 tests / 60 pass / 0 fail；上一轮引用过的场景（槽位 / id / order、引擎缺失、locate、7 步、partial、busy、同源、prompt）均仍有行为断言；测试数从 39 增至 60，未发现删断言或空断言 |
| 提示词注入 | 满足 | `lib/prompt.js:59-64`、`:94-114`；`tests/prompt.test.mjs:16-138`；live `prompt.bytes 24903` 与文件一致（旧进程仍读同一文件） |
| “不做”三条 | 满足 | 无 toast 接入、无取消 / 超时控件、无状态 span 占位尺寸改动（`client.js:172-195`，仅一行状态） |

## Validation

- Risk Level：**S2**（多模块 + 宿主写入路径 + 前端）。
- 通读：`spec.md`、`rework.md`、上一轮 `acceptance.md`、`plan.md`、全局 `AGENTS.md` 第 15 / 22 节，以及 `lib/actions.js`、`lib/http.js`、`client.js`、`lib/engine.js`、`lib/prompt.js`、`index.js`、`tests/*.test.mjs`、`README*.md`、`locale/*.json`、`package.json`、`cordis.patch.yml`、`docs/*`、`scripts/selftest.mjs`、`.ai/decisions/0002`。
- `npm test`（Node v24.20.0）：**60 tests，60 pass，0 fail**。
- `node scripts/selftest.mjs`：**14 checks，全部通过**（无 skip）。
- `node --check`：`index.js`、`client.js`、`lib/actions.js`、`lib/http.js`、`lib/engine.js`、`lib/prompt.js` 全部通过。
- 真实引擎只读取数（`DSH_SURFACE=desktop`，桌面安装树，未写入）：`ai_base=/Applications/DeepSeek Harness.app/Contents/Resources/app/dsh/node_modules/@deepseek-ai`，`applied 60`、`pending 0`、`skipped 8`、`missing_file 1`、`engine total 69`、`sealed true`、`effective 0`；即新分母 = 60，9 条 skipped / missing_file 被排除。
- 换包后模拟（同一真实数字 + `desktopAsarStillSealed=false` + `runtime unpacked` + `effective 60`）：`readState` → `{ applied 60, pending 0, total 60, effective 60, pendingRestart false, message "ready", progress null }`，`stateText` → `补丁：已生效 60/60，已应用 60，待打 0`。
- `sameOrigin` 直接调用 9 组：无头 false、仅 accept false、`same-origin` true、`cross-site` / `same-site` false、Origin 匹配 true、Origin 不匹配 false、`origin: null` false、same-origin + 匹配 Origin true——全部符合 R8。
- 线上只读探针（**旧进程**）：
  - `curl -H "accept: application/json" -H "sec-fetch-site: same-origin" http://127.0.0.1:52099/dsh-unregulated/state` → **200**，body 为旧口径：`{"applied":60,"total":69,"effective":0,...,"message":"pending-restart",...}`，**无 `pending` / `progress`**。
  - 无任何头的同 URL → **200**（新代码应为 403，线上仍是旧代码）。
  - `sec-fetch-site: cross-site` → 403；`Origin: http://evil.example` → 403；`Origin` + `Host` 匹配 → 200；`GET /activate` → 405（未执行任何 POST）。
  - `unregulated_status` 工具输出：`已生效 0/69，已应用 60`（旧口径，与旧路由一致）；重启后应为 `0/60 … 待打 0`，换包后 `60/60`。
  - 进程启动时间 `Thu Dec 10 14:47:58 2026` 早于所有返工文件 mtime（`lib/actions.js` 04:11、`lib/http.js` 04:01、`client.js` 04:01），且无 `dev:web` watcher；因此**线上未生效**，这是运行中进程的模块缓存，不是磁盘代码缺陷。
- 未执行：真实 `POST /activate`、`POST /restore`、`unregulated_activate`、`unregulated_restore`（按约束禁止换包 / 重启）；浏览器渲染复验（无浏览器控制；title / aria / role / token / 轮询通过 DOM stub 单测验证）。
- 未修改：业务代码、`/Applications/**`、`/Users/yang/.dsh/**`；未安装 / 卸载插件；未 git commit。唯一写入为本 `acceptance.md`。

## Issues

无阻塞项。以下为低风险残留，不影响本轮 PASS：

1. **低：`inactive` + `total === 0` 仍会渲染 `未生效 0/0`（边界）**
   - `client.js:30` 的 `inactive` 模板为 `未生效 {effective}/{total}`；`lib/actions.js:99-101` 在 `applied === 0 && pending === 0`（宿主存在但没有任何可承载补丁，例如目标树异常 / 全部 skipped）时给出 `inactive`，显示 `未生效 0/0`。
   - 这不是 R3 所指的 `state-failed` / `busy` 路径（二者已有专文案，`tests/client.test.mjs:293-300` 明确断言不再落 0/0），而是“宿主空载”边界；建议后续在 `total === 0` 时只显示「未生效」，但不属于本轮返工要求。

2. **低：running 步名是 Host 中文，英文界面下不本地化**
   - `lib/actions.js:11-19` 的 `STEP_LABELS` 为中文，`client.js:81` 直接显示 `view.progress.label`；`en` 字典（`client.js:36-50`）不覆盖步名。
   - R4 明确规定“显示 `progress?.label`（如『应用补丁』）”，实现与返工指令一致；但 spec F1 的「所有文案走 `ctx.locale`」若按字面理解存在残余偏差。建议后续把步名改为 id → locale key 映射，或在 spec 中把进度步名标注为 Host 数据；不影响本轮 PASS。

3. **环境：线上实例仍为返工前代码（见 Validation）**
   - 线上 200/旧口径/工具 `0/69` 均是旧进程造成的；需要重启 DSH 后才能用线上按钮 / 工具 / 路由复验新口径。代码层证据已由单测、直接调用与真实引擎只读取数覆盖。

## Regression Risks

- **必须重启后复验线上**：当前宿主进程缓存旧模块，重启前用户看到的仍是 `已生效 0/69` 与无头 200；重启后应变为 sealed 下 `待重启 / 0/60`，换包重启后 `已生效 60/60`。若重启后仍为旧值，说明安装 / 加载路径有问题，需再查。
- **`ready` 依赖引擎 `effective`**：`ready` 只看 `!sealed && pending === 0 && applied > 0`（`lib/actions.js:95-101`），显示计数用 `effective`（`client.js:85`）。已验证换包后引擎 `effective = applied`（`effective.effective` 仅在 sealed / unknown+asar 时为 0）；若未来 dsh-purge 改变 `effective` 语义，可能出现 `已生效 0/n` 的显示漂移，建议加一条“`effective < applied` 时不显示 ready”的防护或契约断言。
- **严格同源会拒绝无 Sec-Fetch-Site / Origin 的脚本调用**：这是 R8 的预期行为，已同步 spec / README；本机脚本调用需显式带 `sec-fetch-site: same-origin` 或匹配的 `Origin`。浏览器同源 fetch 正常（本机 DSH Web GUI 页面同源）。
- **字典与 Host 消息的耦合**：客户端按 `view.message` 查字典；新增 Host message 时必须同步 `zh` / `en`，否则会显示原文或空。现有 6 条消息（`engine-missing` / `missing-ai-base` / `state-failed` / `pending-restart` / `ready` / `inactive`）齐全，`tests/client.test.mjs:253-274` 有守卫。
- **0/0 边界与英文步名**：见 Issues 1-2，属可选打磨，不影响本轮判定。
- **未做浏览器渲染复验**：title 换行、状态点布局、180px 截断在真实浏览器中的观感未验证（无浏览器控制）；DOM stub 已覆盖属性与文本，布局风险仍存。

## Required Rework

无（本轮 **PASS**）。

可选的后续打磨（不计入本轮返工）：
1. `total === 0` 时省略计数，避免 `未生效 0/0`（Issues 1）。
2. 进度步名走 `ctx.locale`（或 spec 标注为 Host 数据）（Issues 2）。
3. DSH 重启后做一次线上复验：无头 `GET /state` 应为 403、带 `sec-fetch-site: same-origin` 应为 200 且含 `pending` / `progress`；按钮 running 显示步名，换包后显示 `已生效 60/60`。

# Acceptance — 第三轮

验收对象：客户端 5 处返工 N1 / N4 / N7 / N2 / N6（实施方声明只改 `client.js` 与 `tests/client.test.mjs`）。
验收方式：只读审阅 + 目标测试 + 组合状态运行时模拟 + 全量 `npm test` / `selftest` / `node --check`。
验收时间：2026-12-12（第三轮）。

## Result

**FAIL**

N4、N7、N2、N6 成立；N1 的 `queued` 分支成立，但 **`manual` 分支在 `partial === true` 时不给 manual notice**，且 `partial + queued` 的状态行不是 F1 要求的「正在重启…」。这两条在真实 API 返回值下都可达，测试 63/63 全绿但没有覆盖这两个组合。其余 4 条与回归项通过；本轮只需补 N1 的组合文案与对应测试。

## Spec Coverage

| 条目 | 结论 | 证据 |
| --- | --- | --- |
| N1 `queued` 成功 → `restarting` 且不拉状态 | 满足 | `client.js:190-191` 仅在 `ok === true && restart.mode === "queued"` 时 `next = "restarting"`；`:199` 只在 `next === "idle"` 时 `load()`；`tests/client.test.mjs:381-408` 断言 `stateCalls === 1`、按钮禁用、再次点击不触发第二次 activate |
| N1 `manual` 成功 → notice「完成，重启 DSH 后生效」+ 拉状态 | **部分满足（FAIL 点）** | 无 `partial` 时成立：`client.js:187-188` 设置 `manual` notice，`:199` 执行 `load()`，`tests/client.test.mjs:410-430`。但 `client.js:183-189` 是 `else if` 链：`result.partial` 分支先命中，`manual` 分支被跳过。`lib/actions.js:144-147` 计算 `partial`，`:160-172` 可把 `restart.mode` 设为 `manual`（web 宿主或归档已换走），`:181` 同时返回 `partial: true` 与 `restart.mode: "manual"`，因此该组合真实可达。运行时模拟结果：`manual+partial → status "完成，2 条锚点未命中" / button "一键破甲" / disabled false`，没有「重启 DSH 后生效」提示 |
| N4 `restarting` 禁用、「重启中…」、`start()` 拦非 idle | 满足 | `client.js:171` `if (phase !== "idle") return;`；`:212` `disabled: phase !== "idle"`；`:217` restarting 时显示 `t("restartingAction")` = 「重启中…」；`tests/client.test.mjs:364-378`（禁用 + 文案）、`:381-408`（再次 onClick 不触发 activate） |
| N7 hint 拆分桌面 / web 重启措辞 | 满足 | `client.js:22`（桌面自动重启、会话结束；web 手动重启）、`:47`（英文对应）；`tests/client.test.mjs:507-521` 断言 title 含 `web 版需手动重启`，且以状态文本另起一行结尾 |
| N2 running 步名按 `progress.id` 查 7 个本地词条，缺失回落 label | 满足 | `client.js:89` 的 `STEPS` 与 `lib/actions.js:11-19` 的 7 个 id 一致；`:92-94` 命中 `step-${id}`，否则 `String(progress.label || "")`；`:110` 空值回落「破甲中…」；`client.js:36-42` / `:61-67` 中英 7 个 `step-*` 齐全；`tests/client.test.mjs:468-486`（英文界面显示 `Applying patches`）、`:488-505`（未知 id 回落 label） |
| N6 state fetch 加 `AbortSignal.timeout(8000)` 且有 API 守卫 | 满足（代码），无专门单测 | `client.js:146` `typeof AbortSignal?.timeout === "function" ? AbortSignal.timeout(8000) : undefined`，`:148` 传给 state fetch；独立运行时检查确认请求带 `[object AbortSignal]`，且 `AbortSignal.timeout` 可用；未发现会永久卡死轮询的逻辑（单次 abort 后 `finally` 释放 `inFlight`，下次 tick 重试） |
| F1 状态机与实现一致 | **部分不一致（组合边界）** | `spec.md:46` 要求 `restarting` 状态行「正在重启…」、`manual` 终态 notice「完成，重启 DSH 后生效」。主路径一致；但 `partial + manual` 时状态行是 partial notice（无 manual 文案），`partial + queued` 时状态行也是 partial 而非「正在重启…」。原因：`client.js:104-110` 把 `outcome.notice` 放在 `phase === "restarting"` 之前（`:108` 先于 `:109`）。这是 F1 与上一轮 R5「partial 必须可见」的优先级冲突，F1 未写清组合规则 |
| 测试是否仍真实 / 是否弱化旧断言 | 满足（有一处覆盖缺口） | `npm test` 63/63，`tests/client.test.mjs` 20 个测试；旧测试 `a successful run whose follow-up state fails...` 因 N1 改变 queued 语义被替换为 `a queued swap...`（`:381-408`，断言更强：stateCalls=1、禁用、二次点击 no-op）与 `a manual restart...`（`:410-430`）；未见为通过而删除旧断言的迹象。缺口：没有 `partial + manual` / `partial + queued` 组合测试，N6 也没有专门测试 |
| 回归：`lib/actions.js` 未被改动 | 满足 | `lib/actions.js` mtime 仍为 04:11（本轮只改 `client.js` / `tests/client.test.mjs`）；actions 测试 18/18 仍通过，引擎契约 / 编排 / HTTP / prompt 测试均通过 |
| 回归：旧客户端能力（槽位 / 字典 / token / 轮询 / aria / title） | 满足 | `tests/client.test.mjs:199-252`、`:254-282`、`:507-532`、`:534-558` 全部通过；`app.asar` 的 success / warn token 仍被引用 |

## Validation

- Risk Level：**S1-S2**（客户端状态机与文案；不触及 Host 写路径）。
- 审阅：`client.js`（249 行）、`tests/client.test.mjs`（558 行）、`spec.md:43-49`、`lib/actions.js:144-181`（只读确认组合可达性）。
- `npm test`（Node v24.20.0）：**63 tests / 63 pass / 0 fail**；其中 client 20、actions 18、engine 4、http 13、prompt 8。
- `node scripts/selftest.mjs`：**14/14 checks passed**。
- `node --check`：`client.js`、`index.js`、`lib/actions.js`、`lib/http.js`、`lib/engine.js`、`lib/prompt.js` 全部通过。
- 组合状态运行时模拟（用 stateful React stub 执行 `client.js`，非静态 grep）：
  - `manual + partial`：status `完成，2 条锚点未命中`、button `一键破甲`、`disabled: false` —— 缺 F1 的 manual notice。
  - `manual + partial: false`：status `完成，重启 DSH 后生效`、button `一键破甲`、`disabled: false` —— 符合 N1。
  - `queued + partial`：status `完成，2 条锚点未命中`、button `重启中…`、`disabled: true` —— 按钮侧能看出重启，但状态行不是 F1 的「正在重启…」。
- N6 运行时检查：state 请求实际携带 `[object AbortSignal]`；`AbortSignal.timeout` 存在。未等待 8s 真实超时，未发现 timeout 会影响下一次 tick（`client.js:143-158` 的 `inFlight` 在 `finally` 释放）。
- 未执行：真实 activate / restore、线上重启、浏览器渲染；未改业务代码；唯一写入为本 `acceptance.md`。

## Issues

1. **阻塞：`manual + partial` 丢失 manual notice（N1 未完整）**
   - `client.js:183-189` 的 `else if` 顺序导致 `partial` 覆盖 `manual`；`lib/actions.js:146,160-172,181` 证明 `partial` 与 `restart.mode: "manual"` 可同时返回（web 宿主、归档已换走的桌面）。
   - 用户看到「完成，2 条锚点未命中」，按钮仍是「一键破甲」且可点击，但没有任何「重启 DSH 后生效」的提示；对 web 宿主尤其关键（web 永远不会自动重启）。与 `spec.md:46` 的 manual 终态文案不一致。
2. **规格/实现组合边界：`partial + queued` 状态行不是「正在重启…」**
   - `client.js:104-110` 让 notice 先于 phase；`partial + queued` 时状态行是「完成，N 条锚点未命中」，而 F1 要求 restarting 状态行「正在重启…」。R5 要求 partial 必须可见，两者未在 F1 中定义优先级；需要协调方明确（合并文案或改 F1）。
3. **低：`restarting` 是终态、无法退出（按 F1 属预期，但存在误判死路）**
   - `client.js:171,212` 一旦进入 `restarting`，没有回到 `idle` 的路径；正常 queued 会由宿主退出（`process.exit` 兜底）结束页面。若 activate fetch 因非重启原因抛错（瞬时网络错误），R2 也归入 `restarting`，按钮将永久禁用直到页面重载。F1 明确把 restarting 定为终态，故不算违规，但应作为产品风险记录。
4. **低：`manual` notice 会压住后续 state 文案**
   - `client.js:108` 的 notice 优先级高于 `view.message`；manual 成功后即使后续 `load()` 得到 `ready` / `state-failed`，状态行仍是「完成，重启 DSH 后生效」。F1 称 manual 为终态，属预期；但这种“永久”只持续到下一次点击 / 页面重载，需与“终态”语义保持一致。
5. **低：N6 无专门测试；`AbortSignal` 守卫不是完全防御**
   - `typeof AbortSignal?.timeout` 在 `AbortSignal` 完全不存在时会抛 ReferenceError（目标 DSH Chromium / Node 18+ 都有该 API）；8s abort 只会让本次 poll 返回 null，下一次 tick 重试，不会杀掉 interval。建议补一条“signal 被传入 / 无 timeout 时 signal undefined”的轻量测试。
6. **无字典键缺失**：`client.js:36-42` / `:61-67` 的 7 个 `step-*`、`manual`、`restartingAction` 在 zh/en 均存在；`tests/client.test.mjs:254-282` 的 key parity 通过。

## Regression Risks

- 修复 N1 组合时不要把 partial 藏掉（R5）；建议用一个组合 notice（如 `manualPartial`：`完成，{failed} 条锚点未命中；重启 DSH 后生效`），或在 manual 文案中带 `{failed}`，并补 `partial:true + manual` 测试。
- 若只改 F1 为“partial 优先”，web 用户仍会缺少重启提示；spec 与实现必须同时决定，不能只改文档掩盖用户可见缺口。
- `restarting` 终态没有恢复路径；若后续要让瞬时网络错误可重试，需要在 `catch` 中区分“宿主已退出”和“请求失败”，或增加一个非交互的自动恢复探测——这会改变 F1 的终态定义，需协调方决策。
- `manual` notice 的优先级会继续遮蔽后续 state 文案；若未来要求最终显示 `已生效`，需要把 manual notice 从“永久”改为“直到下一次状态变化”。
- N6 的 8s 超时对慢 `gatherState` 是硬上限；当前只影响单次 poll 的更新，不影响循环；若 Host 状态接口稳定超过 8s，running 期间可能一直显示「破甲中…」而无步名（低风险，建议保留但记录）。
- 63/63 全绿不覆盖 `partial + manual` / `partial + queued` 与 N6；修复后需补这三类最小用例，避免再次出现“测试通过但组合状态错”。

## Required Rework

1. **N1 组合修复（阻塞）**：在 `client.js:183-189` 处理 `ok && partial && restart.mode === "manual"`，必须输出 manual 的重启提示并保留 failed 数量（新增 `manualPartial` 文案或扩展 `manual` 的 `{failed}` 变量）；确保 `manual` 终态始终含「重启 DSH 后生效」。
2. **补测试**：新增 `partial:true, failed:2, restart:{mode:"manual"}` 用例，断言状态包含“2 条锚点未命中”与“重启 DSH 后生效”；新增 `partial+queued` 用例，断言按钮「重启中…」/ 禁用，并按协调方决定断言合并后的状态行（「正在重启…」或「正在重启，N 条锚点未命中」）。
3. **F1 对齐**：在 `spec.md:46` 明确 `partial + manual` / `partial + queued` 的文案优先级；若采用“合并文案”，同步 zh/en 字典和相关测试。
4. （可选，低）为 N6 补一个 signal / 无 timeout 的轻量测试；为 `restarting` 的瞬时错误恢复路径留一条决策记录（可维持终态，但写明“需页面重载”）。
5. 修完后重跑 `npm test`（应 ≥63，且新增组合用例全绿）、`node scripts/selftest.mjs`、`node --check client.js`。

**结论**：N4 / N7 / N2 / N6 与回归项通过；N1 的 `manual + partial` 组合未实现 F1 的 manual notice，且 `partial + queued` 的状态行与 F1 不一致，故本轮 **FAIL**，需按上述最小修复后复验。

# Acceptance — 第四轮

验收对象：上一轮 FAIL 点（`manual + partial` / `partial + queued`）及 `partial` × `restart.mode` 三种组合的回归。
验收方式：只读审阅 + 运行时组合模拟 + 全量 `npm test` / `selftest` / `node --check`。
验收时间：2026-12-12（第四轮）。

## Result

**PASS**

上一轮两个 FAIL 点已修复：

- `partial + manual` → `manualPartial`：「完成，3 条锚点未命中；重启 DSH 后生效」，按钮可点（运行时模拟与 `tests/client.test.mjs:353-366`）。
- `partial + queued` → `queuedPartial`：「正在重启，2 条锚点未命中；重启后生效」，按钮禁用并显示「重启中…」（`:338-351`）。
- `partial + no-restart` → 纯 `partial`：「完成，1 条锚点未命中」，按钮可点（`:368-379`）。
- 既有分支 `queued`（无 partial）、`manual`（无 partial）、busy、error、network→restarting 全部保持；`npm test` **65/65**、`selftest` **14/14**、`node --check client.js` 通过。
- 字典中英 24/24 对等，宿主 6 个 message 码、3 个 partial 变体、7 个 step 键齐全。
- `spec.md:46` 追加的「结果类 notice（含 partial 变体）优先于通用『正在重启…』文案；`queued` 终态无论是否 partial 都禁用按钮」与实现一致。

剩余项均为上一轮已记录的低风险（`restarting` 终态、manual notice 持久、N6 无专门测试、无浏览器渲染复验），不是本轮新引入的回归，不阻塞 PASS。

## Spec Coverage

| 条目 | 结论 | 证据 |
| --- | --- | --- |
| `partial + manual` 文案与按钮 | 满足 | `client.js:185-186` 在 `partial` 且 `mode === "manual"` 时设 `manualPartial`，`:189` 不覆盖它，`next` 保持 `idle`，`:198` 拉状态；字典 `client.js:36`；按钮 `:211,216` 为可点「一键破甲」；`tests/client.test.mjs:353-366` 断言含「3 条锚点未命中」「重启 DSH 后生效」、warn、可点 |
| `partial + queued` 文案与按钮 | 满足 | `client.js:186-187` 先设 `queuedPartial`，再 `next = "restarting"`；`:211` 禁用，`:216` 显示「重启中…」；字典 `:35`；`tests/client.test.mjs:338-351` 断言状态「正在重启，2 条锚点未命中；重启后生效」、warn、禁用、「重启中…」 |
| `partial + no-restart` | 满足 | `client.js:185-186` 的 `mode` 非 `manual` / `queued` 时选纯 `partial`，不设 `next`，`:198` 拉状态；字典 `:34`；`tests/client.test.mjs:368-379` 断言「完成，1 条锚点未命中」、可点 |
| 回归：`queued` 无 partial | 满足 | `client.js:188` 只设 `next = "restarting"`；无 notice，状态回落到 `statusFor` 的 restarting（`:106`），按钮「重启中…」/禁用；`tests/client.test.mjs:411-438` 仍断言原行为（状态、`stateCalls === 1`、禁用、二次点击 no-op） |
| 回归：`manual` 无 partial | 满足 | `client.js:189` 设 `manual` notice，`next` 保持 idle 并 `load()`；`tests/client.test.mjs:440-460` 仍断言「完成，重启 DSH 后生效」、warn、可点、`stateCalls === 2` |
| 回归：busy | 满足 | `client.js:180-181` 走 `busy` notice；`tests/client.test.mjs:327-336` 断言「正在执行」、warn，不显示「执行失败」；运行时模拟一致 |
| 回归：error | 满足 | `client.js:180-181` 设置 error（首行失败步），`statusFor:102` 优先返回；`tests/client.test.mjs:381-392` 断言「引擎缺失」、error；运行时模拟一致 |
| 回归：连接中断 / restarting | 满足 | `client.js:191-193` catch 仍设 `next = "restarting"`；`:168` 拦非 idle，`:211` 禁用，`:216`「重启中…」；`tests/client.test.mjs:394-409` 仍通过 |
| 字典键齐全、中英成对 | 满足 | `client.js:20-72`；zh/en 各 24 键、排序一致；宿主 6 个 message 码（`engine-missing` / `missing-ai-base` / `state-failed` / `pending-restart` / `ready` / `inactive`）齐全；`partial` / `queuedPartial` / `manualPartial` 中英各一；7 个 `step-*` 齐全；`tests/client.test.mjs:254-282` 断言 parity 与关键键 |
| `spec.md` F1 追加句与实现一致 | 满足 | `spec.md:46`：「结果类 notice（含 partial 变体）优先于通用『正在重启…』文案；`queued` 终态无论是否 partial 都禁用按钮」对应 `client.js:104-110`（notice 先于 restarting）与 `:185-188`（partial+queued → restarting/禁用）。同一行早先的「状态行『正在重启…』」被追加句明确限定为通用文案，`partial` 变体优先，不构成冲突；`manualPartial` 保留「重启 DSH 后生效」，只是按 partial 变体补了 failed 数量，语义一致 |
| 测试真实性与旧的断言 | 满足 | `npm test` 65/65；client 22、actions 18、engine 4、http 13、prompt 8。上一轮的单条 partial 测试被替换为三条组合测试（`partial+queued` / `partial+manual` / `partial+no-restart`），不是删除断言；queued、manual、busy、error、network、running、title、token、poll 旧断言均仍在且通过 |
| 回归：`lib/actions.js` 未改 | 满足 | mtime 仍为 04:11；actions 18/18 通过；引擎契约、编排、HTTP、prompt 测试全绿 |
| 回归：客户端既有能力 | 满足 | 槽位 / id / order、字典、title / aria / role / 状态点、success/warn/error token、轮询 in-flight 闸测试全部通过（`tests/client.test.mjs:199-252,507-588`） |

## Validation

- Risk Level：**S1**（客户端状态决策与文案，未触及 Host 写路径）。
- 审阅：`client.js`（248 行）、`tests/client.test.mjs`（588 行）、`spec.md:46`、`lib/actions.js:144-181`（只读确认组合可达性）。
- `npm test`（Node v24.20.0）：**65 tests / 65 pass / 0 fail**（client 22、actions 18、engine 4、http 13、prompt 8）。
- `node scripts/selftest.mjs`：**14/14 checks passed**。
- `node --check`：`client.js`、`index.js`、`lib/actions.js`、`lib/http.js`、`lib/engine.js`、`lib/prompt.js` 全部通过。
- 运行时组合模拟（stateful React stub 执行 `client.js`，非静态 grep）：

| 输入 | 状态行 | tone | 按钮 | disabled |
| --- | --- | --- | --- | --- |
| `partial + manual`, failed 3 | `完成，3 条锚点未命中；重启 DSH 后生效` | warn | 一键破甲 | false |
| `partial + queued`, failed 2 | `正在重启，2 条锚点未命中；重启后生效` | warn | 重启中… | true |
| `partial + no-restart`, failed 1 | `完成，1 条锚点未命中` | warn | 一键破甲 | false |
| `queued`, 无 partial | `正在重启，DSH 重新打开后生效` | warn | 重启中… | true |
| `manual`, 无 partial | `完成，重启 DSH 后生效` | warn | 一键破甲 | false |
| busy | `正在执行` | warn | 一键破甲 | false |
| error | `引擎缺失` | error | 一键破甲 | false |
| network throw | `正在重启，DSH 重新打开后生效` | warn | 重启中… | true |
| `ok:true`、无 partial、无 restart | `未生效 0/60` | `""` | 一键破甲 | false |

- 未执行：真实 activate / restore、线上重启、浏览器渲染；未改业务代码；唯一写入为本 `acceptance.md`。

## Issues

无阻塞项。以下为上一轮已记录、本轮未新增的残余风险：

1. **低：`restarting` 是终态，无法返回 `idle`**
   - `client.js:168,211` 在 restarting 期禁用且不再进入新 run；正常 queued 由宿主退出结束页面。瞬时 fetch 错误也会落入 restarting，用户只能重载页面。`spec.md:46` 已将其定义为终态，故不判违规。
2. **低：manual notice 会持续压住后续 state 文案**
   - `client.js:104-110` notice 优先于 `view.message`；manual 成功后即使后续 `load()` 得到 `ready` / `state-failed`，状态行仍是 manual 文案。F1 将 manual 定为终态；该提示持续到下一次点击或页面重载，属预期。
3. **低：N6 无专门测试**
   - `client.js:143` 的 `AbortSignal.timeout(8000)` 单次 abort 后 `finally` 释放 `inFlight`，不会永久卡死轮询；没有测试断言 signal 传入或 `AbortSignal.timeout` 不存在时的降级。属覆盖缺口，不是回归。
4. **低：无浏览器渲染复验**
   - title 换行、状态点布局、180px 截断的最终观感未在真实浏览器确认；DOM stub 覆盖了属性与文本。

## Regression Risks

- 三条新 notice 分支都已按 `partial` × `mode` 显式分流；后续若新增 `restart.mode` 或 partial 语义，必须同步 `manualPartial` / `queuedPartial` 的选择与字典，否则会回落到纯 `partial` 或 manual 文案。
- `queued + partial` 进入禁用终态且不再拉状态；若把 queued 的宿主重启判定为可能失败，需要额外的恢复路径（当前 F1 按终态处理）。
- `manualPartial` / `manual` 的 notice 会压住后续 view 文案；若未来要求显示最终 `已生效`，需把 notice 从持久终态改为可被新状态替换。
- 测试已覆盖三种组合；仍缺 N6 的 timeout / signal 断言，以及浏览器渲染复验。
- 字典键已 24/24 对等；新增宿主 message 时需同时补 zh/en，测试 `client.test.mjs:254-282` 会守住 parity。

## Required Rework

无（本轮 **PASS**）。

可选后续（不计入本轮返工）：
1. 为 N6 补一条 signal / 无 `AbortSignal.timeout` 的轻量测试。
2. 为 `restarting` 瞬时错误恢复路径留一条决策记录（可维持终态，但写明需页面重载）。
3. 浏览器实际渲染复验 title / 状态点 / 截断。
4. DSH 重启后做线上复验（同上一轮：无头 403、same-origin 200、sealed 下 `0/60`、换包后 `60/60`）。

# Acceptance — 第五轮

验收对象：线上事故 `cross-origin blocked` 的修复（`lib/http.js` 的 `sameOrigin`）、decision 0004、spec F2、两版 README、HTTP 测试，以及 R8 历史结论的标注。
验收方式：只读审阅 + 单测 / 自检 / 语法检查 + 线上 61006 只读 GET 与安全 POST 探针。
验收时间：2026-12-12（第五轮）。

## Result

**PASS**

桌面壳 `dsh-app://app` 转发请求（删除 `origin`/`sec-fetch-site` 后仍带 Host）现在能正常通过；R8 的“双头缺失 → 403”已被 0004 取代。规则与 decision、spec F2、两版 README 一致，线上已加载新代码，未发现放宽过头：

- `cross-site` / `same-site` → 403；`Origin: null` → 403；`Origin` 非 `dsh-app://app` 且不匹配 `Host` → 403。
- 无 `Origin` 时只允许回环 `Host`（`127.0.0.1` / `localhost` / `::1`）；`Host: evil.example`、`Host: 127.0.0.1.evil.example` → 403。
- `Origin: dsh-app://app` → 200；同源 `Origin` + 匹配 `Host` → 200。
- 线上 61006 实测全部符合；未发送合法的 `POST /activate`。
- `npm test` **67/67**、`selftest` **14/14**、`node --check lib/http.js` 通过。

## Spec Coverage

| 条目 | 结论 | 证据 |
| --- | --- | --- |
| `cross-site` / `same-site` 拒 | 满足 | `lib/http.js:49-51` 首行判断；`tests/http.test.mjs:64-74`（GET /state 403、操作零触达）、`:217-242`（直接调用 false）；线上 `-H "sec-fetch-site: cross-site"` / `same-site` → 403 |
| 无 `Origin` 时仅回环 `Host` 放行 | 满足 | `lib/http.js:52-54` `LOOPBACK.has(hostName(host))`，回环集合 `:23`，去端口逻辑 `:26-35`；`tests/http.test.mjs:76-84`（shell 无来源头 + 回环 Host → 200）、`:94-102`（foreign Host → 403）、`:217-242`（evil / suffix Host false）；线上 Host `127.0.0.1:61006` → 200，Host `evil.example` / `127.0.0.1.evil.example` → 403 |
| `Origin: dsh-app://app` 放行 | 满足 | `lib/http.js:56`；`tests/http.test.mjs:86-92`（无 Host 也 200）；线上 `-H "Origin: dsh-app://app"` → 200 |
| 其余 `Origin` 须与 `Host` 一致 | 满足 | `lib/http.js:57-60` `new URL(origin).host.toLowerCase() === host`（含端口）；解析失败 `catch` false；`tests/http.test.mjs:119-127`（evil Origin + loopback Host → 403）、`:129-139`（同源 Origin → 200）、`:217-242`（端口不一致 false）；线上同源 Origin → 200，`Origin: https://evil.example`（裸头）→ 403 |
| `Origin: null` 拒 | 满足 | `lib/http.js:55`；`tests/http.test.mjs:217-242`；线上 `Origin: null` → 403 |
| 放宽未过头：evil Host / suffix Host / evil Origin / null / same-site | 满足 | 线上：Host `evil.example` → 403；Host `127.0.0.1.evil.example` → 403；裸 `Origin: https://evil.example` → 403；`Origin: https://evil.example` + `cross-site` → 403；`Origin: null` → 403；`same-site` → 403。单测/直接矩阵同样覆盖 |
| HTTP 方法与 Content-Type 顺序 | 满足 | `lib/http.js:90-103` 先同源、后方法、后 JSON；线上 `POST /state` + Host + JSON → 405；`POST /activate` + text/plain → 415；跨站 POST → 403；未发送合法 JSON POST `/activate` |
| 线上已加载新代码 | 满足 | 61006 的 `GET /state` 返回新口径 `applied 60 / pending 0 / total 60 / effective 0 / progress null / message pending-restart`（旧代码为 `total 69` 且无 `pending`/`progress`）；无 Origin + 回环 Host 现为 200（R8 严格版为 403；0004 恢复为 200，见下方历史修正），`dsh-app://app` 与 `sameOrigin` 新分支的行为与磁盘代码一致；插件级重载已生效，无需重启 App |
| decision 0004 一致 | 满足 | 0004 规则 1（cross-site/same-site）、规则 2（dsh-app 或 Host 全等、null/解析失败拒）、规则 3（无 Origin 仅回环 Host）逐条对应 `lib/http.js:49-60`；回归用例与 `tests/http.test.mjs` 对应 |
| spec F2 一致 | 满足（一处措辞可再明确） | `spec.md:56` 的三条规则与代码一致；“桌面壳删除 host/origin/cookie/sec-fetch-site”是转发前的原始头，转发层仍生成 Host（线上 200 证明），句中“不能要求这两个头存在”建议明确指 `Origin`/`sec-fetch-site`，不要被读成“不能要求 Host”；这是文档措辞，不是实现偏差 |
| README 两版一致 | 满足 | `README.md:82` / `README.zh-CN.md:82` 均写 cross-site/same-site 403、Origin 为 dsh-app 或匹配 Host、无来源头要求回环 Host、POST JSON；与代码一致 |
| R8 历史结论需标注 | 满足（已标注） | 第二轮 R8 行已加“历史结论已被 0004 修正：见第五轮”；第一轮 issue 4（`:87-89`）、第二轮验证（`:191`）、回归风险（`:220`）、可选返工（`:232`）与第四轮可选第 4 条（`:400`）中的“无头 403 / 无头 200 是旧代码”均被 0004 取代：当前无 `Origin` + 回环 Host 是**预期 200**，不再是漏洞或旧代码标志 |
| 测试真实性 | 满足 | `npm test` 67/67（HTTP 15，较上一轮 +2）；旧 “无头 GET 403” 与 “navigation none → 403” 是按 0004 反转的用例，被替换为 “shell 无来源头 + 回环 Host → 200” 与 “foreign Host → 403”、“navigation none → 200”；evil Host / suffix Host / evil Origin / null / same-site 的拒绝断言均保留；未发现为让新用例通过而删除安全断言 |
| 回归：actions / client / 其他模块 | 满足 | `lib/actions.js` mtime 仍 04:11；actions 18/18、client 22/22、engine 4/4、prompt 8/8 全绿；本轮只改 `lib/http.js`、`tests/http.test.mjs` 与文档 |

## Validation

- Risk Level：**S2**（来源校验 / 安全边界 + 线上事故回归）。
- 审阅：`lib/http.js`（108 行）、`tests/http.test.mjs`（242 行）、`.ai/decisions/0004-shell-origin.md`、`spec.md:56`、`README.md:82`、`README.zh-CN.md:82`、`.ai/decisions/0001-0003`。
- `npm test`（Node v24.20.0）：**67 tests / 67 pass / 0 fail**（http 15、client 22、actions 18、engine 4、prompt 8）。
- `node scripts/selftest.mjs`：**14/14 checks passed**。
- `node --check`：`lib/http.js`、`client.js`、`index.js`、`lib/actions.js`、`lib/engine.js`、`lib/prompt.js` 全部通过。
- 线上只读探针（61006，未触发 activate/restore；未发送合法 JSON POST `/activate`）：

| 探针 | 结果 |
| --- | --- |
| `GET /state` + `Host: 127.0.0.1:61006` | **200**，新口径 `applied 60 / pending 0 / total 60 / progress null` |
| `GET /state` + `Origin: dsh-app://app` | **200** |
| `GET /state` + `Host: evil.example` | **403** `cross-origin blocked` |
| `GET /state` + `Host: 127.0.0.1.evil.example` | **403** |
| `GET /state` + `Origin: http://127.0.0.1:61006`（同源） | **200** |
| `GET /state` + 裸 `Origin: https://evil.example` | **403** |
| `GET /state` + `Origin: https://evil.example` + `sec-fetch-site: cross-site` | **403** |
| `GET /state` + `Origin: null` | **403** |
| `GET /state` + `sec-fetch-site: same-site` | **403** |
| `POST /state` + Host + JSON | **405** |
| `POST /activate` + Host + `text/plain` | **415** |
| `POST /activate` + Host + `sec-fetch-site: cross-site` + JSON | **403** |
| `GET /state` + Host `evil.example` + `Origin: dsh-app://app` | **200**（decision 规则 2 的 shell 信任特例，见 Issues） |

- 探针后再次读取 `GET /state`，状态仍为 `sealed / applied 60 / total 60`，未被触发任何写操作。
- 直接矩阵（`sameOrigin`，15 组）：loopback / localhost / `[::1]` / `::1` true；no Host false；evil Host / suffix Host / bare evil Origin / cross-site / same-site / null / 端口不一致 false；dsh-app / 同源 Origin / `same-origin` / navigation `none` true。
- 未执行：真实 activate / restore、合法 JSON POST `/activate`、插件安装/卸载、App 重启、git commit；未改业务代码；唯一写入为本 `acceptance.md`（含在第二轮 R8 行加的“已被 0004 修正”标注）。

## Issues

无阻塞项。以下为非阻塞观察：

1. **低：F2 的“不能要求这两个头存在”措辞可再明确**
   - `spec.md:56` 先说桌面壳删除 `host`/`origin`/`cookie`/`sec-fetch-site`，后说“不能要求这两个头存在”，但实现的无 `Origin` 分支要求 `Host` 是回环地址（`lib/http.js:52-54`）。线上证明转发请求仍带 Host，因此规则本身没问题；建议把“这两个头”明确写成 `Origin` / `sec-fetch-site`，避免被读成“不能要求 Host”。
2. **低：`Origin: dsh-app://app` 对任意 Host 放行是 decision 规则 2 的特例**
   - 实测 `Host: evil.example` + `Origin: dsh-app://app` → 200。这是 0004 明示的 shell 信任（浏览器不能伪造 `dsh-app://app`；本机进程本就不在威胁模型内）。如果协调方希望 `Host: evil.example` 无条件 403，需要改 decision 与代码；当前实现与 decision 一致。
3. **低：单测对“裸 evil Origin + 回环 Host”和“Origin 端口不一致”没有专门用例**
   - 逻辑由 `lib/http.js:57-60` 覆盖，直接矩阵与线上裸 `Origin: https://evil.example` 已验证 403；属覆盖缺口，不是行为缺陷。
4. **低：畸形 Host 的解析边界（仅本机进程可构造）**
   - `hostName` 对 `127.0.0.1:61006.evil`、`[::1]evil` 这类畸形 Host 会取出回环前缀并通过无 Origin 分支；浏览器不会发送这种 Host，且 0004 明确本机进程不在威胁模型内。若未来把本机进程纳入威胁模型，需要严格解析 Host（含端口合法性）。
5. **历史文档**：第一轮 issue 4 / 第二轮 R8 的严格结论、第二轮验证 `:191` / 回归风险 `:220` / 可选返工 `:232`、第四轮可选第 4 条 `:400` 均已被 0004 取代；已在第二轮 R8 行标注，并在本节列出，后续阅读不应再把“无头 403”当作目标行为。

## Regression Risks

- 收紧/放宽来源校验会直接影响桌面壳与浏览器两条调用链；当前只放行“无 Origin + 回环 Host”，仍拒绝跨站浏览器请求。后续新增路由必须复用 `sameOrigin`，不要单独实现校验。
- `dsh-app://app` 是可信来源特例；浏览器无法伪造 Origin，但本机进程可以。若威胁模型变化（要求防本机进程），需要引入令牌，而不是继续收窄/放宽 Host 判断。
- 线上 61006 已由插件级重载加载新代码；若再次重载/安装，需确认 `set_plugin` 生效后状态仍为 `total 60`（新口径）而非旧的 `total 69`。
- 严格拒绝的回归用例（evil Host / suffix Host / bare evil Origin / null / same-site）已保留；后续改动不要只测 dsh-app 而漏掉这些拒绝面。
- F2 措辞若被误读为“不能要求 Host”，可能诱导后续实现删除 Host 校验；建议尽快把措辞明确为 `Origin`/`sec-fetch-site`。
- 本报告已把 R8 历史结论标注为“已被 0004 修正”；旧的“无头 403”不能再作为验收标准。

## Required Rework

无（本轮 **PASS**）。

可选后续：
1. 把 `spec.md:56` 的“这两个头”明确为 `Origin` / `sec-fetch-site`，并在 decision 0004 补一句“转发层仍生成 Host”。
2. 补两条 HTTP 单测：裸 `Origin: https://evil.example` + 回环 Host → 403；`Origin` 端口与 Host 不一致 → 403。
3. 若未来威胁模型要覆盖本机进程，评估严格 Host 解析或令牌；当前 0004 明确不覆盖。
4. 保留并定期跑 evil Host / suffix Host / null / same-site 的拒绝用例。
