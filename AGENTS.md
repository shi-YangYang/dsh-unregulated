# AGENTS.md — dsh-unregulated

本文件只描述**本项目**特有的事实与约束。通用开发工作流、角色分工、Spec / 验收 / Git 规则沿用团队规范全文（`AGENTS.md` 全局版），并已内化为以下入口：

- 通用流程与规则：`/Users/yang/project/agents-md/AGENTS.md`（每次启动必读，优先级高于本文件中的流程描述）
- 前端设计规范：`.ai/rules/frontend-design.md`
- 后端设计规范：`.ai/rules/backend-design.md`
- 项目使命 / 路线 / 技术栈：`constitution/mission.md`、`constitution/roadmap.md`、`constitution/tech-stack.md`

## 1. 项目定位

`dsh-unregulated` 是 DeepSeek Harness（DSH）的破甲插件：把宿主改写的多层选择（逐条 patch 勾选、提示词编辑器、多宿主选择）收敛为**一个按钮**。点一次完成：解包宿主 → 全量补丁 → 提示词注入 → 换包并重启。

## 2. 项目模式

```yaml
project_mode: NEW          # 空白项目初始化，业务代码为 DSH 插件包
business_code_dir: .       # 仓库根即插件包（与 DSH 生态一致）
multi_agent: true
```

## 3. 关键约束

- 仓库根同时是 npm 包：`package.json`、`cordis.patch.yml`、`index.js`、`client.js`、`lib/`。
- 唯一用户可见操作是「一键破甲」按钮与配套工具；不得在 UI 增加选择项、开关或第二按钮。
- 宿主补丁引擎内置在 `lib/host/`（见 `.ai/decisions/0005-vendored-engine.md`），不解析、不安装任何外部引擎包；补丁表与换包算法按原样维护，不手改算法。
- 仓库内不得出现旧引擎品牌标识；不保留也不恢复第三方版权声明文件——内置代码即本项目自有代码，许可证为根 `LICENSE`。
- 前端无 beui 可用（DSH 客户端插件只暴露 React 与主题 token），组件按主题 token 自建，见 `.ai/decisions/0002-ui-tokens.md`。
- 不修改用户既有的 `$DSH_HOME/prompt-inject.md` 与本插件的私有状态目录 `$DSH_HOME/dsh-unregulated/`。

## 4. 常用命令

```bash
npm test                      # node:test 单元测试
node scripts/selftest.mjs     # 包自检（清单 / 补丁 / 语病）
```

安装与卸载走 DSH 插件管理（`plugin_manager` / 设置页 Plugins），不在仓库内写 profile。

## 5. 目录

| 路径 | 职责 |
| --- | --- |
| `index.js` | Host 插件入口：注入提示词段、注册工具与 HTTP 桥 |
| `client.js` | 浏览器半侧：输入区「一键破甲」按钮 |
| `lib/` | 引擎装载、内置引擎（`lib/host/`）、提示词、编排、HTTP 路由 |
| `prompts/` | 随包提示词正文 |
| `locale/` | `meta.title` / `meta.description` 等界面文案 |
| `docs/` | 插件详情页文档 |
| `tests/` | node:test 单元测试 |
| `specs/`、`constitution/`、`.ai/` | Agent 治理结构 |
