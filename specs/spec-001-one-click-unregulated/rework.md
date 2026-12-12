# Rework — 一轮

来源：`acceptance.md`（FAIL）与独立 UX 评审。协调 Agent 已判定接受以下条目，其余按"不做"记录理由。

## 必须修（P0）

### R1 生效判定分母错误（验收 #1 / UX P0-2）

现状：`lib/actions.js:87`、`client.js:63,72` 用 `effective >= total` 判定"已生效"，而 `gatherState().patches_total` 把 `skipped / missing_file / off` 计入分母，`effective` 只数 `applied`。本机 `applied 60 / total 69`，换包后永远显示"未生效 60/69"。

改法：
- `readState()` 分母改为 `applied + pending`（本机 = 60），字段仍叫 `total`，新增 `pending`。
- `message = ready` 条件：`!sealed && pending === 0 && applied > 0`。
- `effective >= total` 仅用于展示已生效计数；`total` 已不含 skipped。
- spec 第 38 行"生效计数等于已应用计数"由此成立。

### R2 客户端把成功当失败（UX P0-1）

现状：`client.js:126` 用 `!latest?.pendingRestart` 判定成功；换包一排队 `pendingRestart` 就转 false，`load()` 又常因宿主退出失败 → 成功点击被标红。

改法：
- `fetch` 抛错（含宿主重启导致的连接中断）→ `phase = "restarting"`，状态文案"正在重启，DSH 重新打开后生效"，**不设置 error**。
- 只有响应成功返回且 `ok === false` 时设置 error（取首个 failed 步的 detail）。
- `response.json()` 解析失败同样按 restarting 处理（宿主可能已退出）。

## 应修（P1）

### R3 状态文案单一来源

客户端删除自己那套 `statusLine` 推导，改为按 `view.message` 查字典：`engine-missing / missing-ai-base / state-failed / pending-restart / ready / inactive / busy`。补 `state-failed` 与 `busy` 两条（当前分别落到"未生效 0/0"和"执行失败"）。

### R4 执行中显示步名

`lib/actions.js` 维护模块级 `progress = { id, label } | null`，`readState()` 返回 `progress`。客户端 running 时显示 `progress?.label`（如"应用补丁"），无则"破甲中…"。这是 spec F1「进度步名」的最小实现，不新增端点。

### R5 partial 可见

`activate()` 返回值增加 `failed`（= `summary.failed.length`）。客户端在 `ok && partial` 时把状态文案换成"完成，{failed} 条锚点未命中"并用 warn 色；不得出现"全绿"误导。

### R6 风险提示

按钮 `title` 固定为操作说明，不再被状态文本顶掉：
`点击后解包宿主、写入全部补丁并换走 app.asar；DSH 会自动重启，当前会话结束。`
状态另起一行附在 title 末尾。补 `aria-label`。

### R7 状态可读性

- 成功态用 `--dsw-alias-state-success-primary`（已核实存在），待重启用 `--dsw-alias-state-warn-primary`（已核实存在）。
- 去掉 `opacity:.6`，禁用态改用 `color: var(--dsw-alias-label-tertiary)`。
- 状态前加 6px 圆点（`currentColor`），满足 spec F1「状态点 + 计数文本」。

### R8 同源校验收紧

现状 `lib/http.js:29-31`：既无 `sec-fetch-site` 又无 `Origin` 时放行。改为：两者都缺失 → 403；只有 `sec-fetch-site` 时须为 `same-origin`；有 `Origin` 时须与 `Host` 一致。同步更新 `tests/http.test.mjs`（原有"无头 GET 200"用例改成 403，并补一条带 `sec-fetch-site: same-origin` 的 200 用例）。

### R9 轮询并发保护

`client.js` 轮询加 in-flight 标记，上一次未返回不叠加下一次；`running` 期间 1.2s 间隔保持不变。

## 文档与规格漂移（随返工一并修）

- `spec.md`：
  - 验收标准里"插入 client 行"改为"`dsh.client` 清单驱动客户端半侧，patch 只插 host 行"。
  - "6 步"改为"7 步"。
  - 同源校验一条改为"缺 `sec-fetch-site` 且缺 `Origin` 的请求一律 403"。
- `README.md` / `README.zh-CN.md`：
  - `:85` 附近"引擎缺失时按钮直接禁用"改为实际行为："按钮显示「引擎缺失」，点击返回引擎步失败，不做任何改写"。
  - `:51` 附近写死的 `66/66` 改为不写死数字的表述。
  - 「限制」补一句：换包会结束当前会话。
- `locale/zh.json` / `locale/en.json` 的 `meta.description` 改为面向使用者的说明（这是什么、按钮在哪、重启后果、依赖、关闭插件后回到原状），不写内部实现细节与工具名清单。
- `package.json` 的 `description` 与 README 简介语义对齐。

## 不做（记录理由）

- 宿主 `workspace.toast` 统一反馈：本插件只有一处反馈面（按钮旁状态），引入宿主 toast 需要额外服务依赖，且"一个按钮"约束下没有第二处需要统一；在 `.ai/decisions/0002` 补一行说明。
- 取消/超时控件：会新增第二个交互控件，违反"一个按钮"；换包重启本身在数秒内结束进程。
- 状态 span 占位与尺寸基准：无浏览器控制权，无法验证；保持现有单行布局，交付说明标为未验证。

## 验收复验要求

- 新一轮独立验收覆盖 R1-R9 + 文档漂移，并回归上一轮已通过项（引擎契约、编排短路、测试、清单、详情页资源）。
- 新增/更新的单测：分母口径、`progress` 暴露、严格同源、客户端 message 映射（含 busy / state-failed / partial）。
