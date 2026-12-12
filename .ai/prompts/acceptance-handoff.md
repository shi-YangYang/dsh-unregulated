# Task Handoff — 独立验收（dsh-unregulated 一键破甲）

## Role

Acceptance（验收 Agent）。**只读验收，不得修改业务代码**。结果只能是 `PASS` 或 `FAIL`。

## Goal

判断实施结果是否逐项满足 `specs/spec-001-one-click-unregulated/spec.md`，并检查是否违反项目约束。

## Context

- 仓库：`/Users/yang/project/dsh-unregulated`（包名 `dsh-unregulated`，DSH 插件包）。
- 规格：`specs/spec-001-one-click-unregulated/spec.md`、`plan.md`。
- 实施交接：`.ai/prompts/task-handoff.md`（实施方按此实现）。
- 项目约束：`AGENTS.md`、`.ai/rules/frontend-design.md`、`.ai/rules/backend-design.md`、`.ai/decisions/0001-0003`、`constitution/tech-stack.md`。
- 引擎事实（已由协调 Agent 实测）：`dsh-purge` v1.1.73 安装在 `/Users/yang/.dsh/profiles/desktop/node_modules/dsh-purge`；`lib/core.js` 有 138 个导出、`ALL_PATCHES.length === 82`。
- 安装与运行验证由协调 Agent 负责，不在你的范围；你审阅代码、配置、测试与文档。

## 必读

1. `/Users/yang/project/agents-md/AGENTS.md` 第 15、22 节（验收职责与验证规模）
2. `specs/spec-001-one-click-unregulated/spec.md`（逐条对照验收标准）
3. `.ai/prompts/task-handoff.md`、`plan.md`
4. `.ai/rules/frontend-design.md`（检查 UI 文案、状态提示、组件一致性）
5. 被审文件：`package.json`、`cordis.patch.yml`、`index.js`、`client.js`、`lib/*.js`、`locale/*.json`、`docs/*`、`tests/*`、`README*.md`、`LICENSE`、`NOTICE.md`

## Scope

- 可以运行：`node --test tests/`、`node -e "import('./index.js')..."`、YAML/JSON 解析、`git status`/`diff`、只读检查 `/Users/yang/.dsh/plugins/dsh-purge` 的导出签名。
- 禁止：修改任何业务代码、安装/卸载插件、运行会产生换包或重启的命令（不得调用 `restartSealedDesktopIfNeeded` 等写操作）、改 `/Applications/**` 与 `/Users/yang/.dsh/**`、git commit/push。

## 检查项（逐条给结论）

1. **Spec 覆盖**：F1-F5、边界条件、验收标准每一条 → 满足 / 部分 / 未满足，附文件:行号证据。
2. **单一操作约束**：UI 是否只有「一键破甲」一个按钮（无选择器、无开关、无第二按钮、无 dock 页面）。
3. **编排正确性**：`activate()` 步骤顺序、失败短路、并发闸、`restart.mode` 判定（sealed→queued、unpacked/web→manual）是否与 spec 一致；工具与路由是否真的共用同一实现。
4. **引擎契约**：`lib/engine.js` 是否用 `createRequire` + 绝对路径 `import()`，是否断言 handoff 列出的全部导出，缺失时是否给出可操作错误。
5. **提示词**：section 名/order/interpolate 是否合规；`globalThis.__dshPurgeHungPrompt` 是否挂载；正文是否只来自 `prompts/unregulated.md`；是否误改 `$DSH_HOME/prompt-inject.md`。
6. **前端**：槽位 `conversation.input.right`、id、order；文案是否走 locale、是否简体中文；是否只用 `--dsw-*` token（禁止硬编码颜色）；卸载是否清理定时器/监听。
7. **包清单与详情页**：`dsh.bundle.patch`、`dsh.client`（platform/immediately/inject）、`exports`、`files`；`meta.title/description/detail`；zh 指向 `docs/DETAIL.zh.md`、en 指向 `docs/DETAIL.md`；每份 DETAIL 是否只有一行图片；`docs/preview.svg` 是否 640×300、无 `text`/`script`/`style`/远程资源；`icon.svg` 是否原创、≤256 KiB。
8. **测试充分性**：`node --test` 是否真实覆盖 spec 声明的场景；是否有"写了但不会失败"的空断言。
9. **README**：Standard Readme 章节顺序、Banner 相对路径、徽章可核实、简介 <120 字符、Install/Usage 代码块、License 最后、中英互链。
10. **无越界**：是否改动 `/Users/yang/.dsh/**`、`/Applications/**`、profile 文件；是否复制 dsh-purge 源码；是否引入新的运行时依赖；是否新增了 spec 之外的用户可见功能。

## Validation 规模

按 AGENTS.md 22 节：本改动属于 S2（多模块 + 宿主写入 + 前端）。允许：跑 `node --test`、模块导入检查、配置解析、针对性静态核对。不要机械跑无关检查，不要自行安装插件。

## Expected Output

`specs/spec-001-one-click-unregulated/acceptance.md`（**你唯一可写的文件**），结构：

```markdown
# Acceptance
## Result
PASS / FAIL
## Spec Coverage
## Validation
- Risk Level: S2
- Evidence Reviewed / Checks Performed:
## Issues
## Regression Risks
## Required Rework
```

同时在最终回复里给出同样的结论摘要 + 证据，便于协调 Agent 决定是否返工。
