# Roadmap

## Prototype（当前）

- 单按钮：`conversation.input.right` 一个按钮，三态显示。
- Host 半侧：内置引擎（`lib/host/`）、提示词注入、`unregulated_status` / `unregulated_activate` / `unregulated_restore` 三个工具、`/dsh-unregulated/{state,activate,restore}` 三个路由。
- 安装为 profile bundle，可观测、可回滚。

## MVP

- 一键流程在真实宿主上跑通：解包 → 82 条补丁 → 换包 → 重启 → 补丁生效计数 = 已应用计数。
- 提示词层在重启后仍然只注入一次，无重复段落。

## Productization

- DSH 版本升级后的自愈：补丁锚点缺失时降级而非整体失败。
- 模型自适应：DeepSeek 与其他模型使用同一正文，按模型族补差异段，仍无用户选择。

## Expansion

- 多宿主（web / desktop / 便携）同一按钮。
- 与 agent preset 联动：破甲态下自动挂载对应工具面。
