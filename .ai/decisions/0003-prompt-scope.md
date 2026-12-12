# Decision 0003 — 随包携带一份模型无关提示词，不提供选择器

## Context

dsh-purge 的能力之一是多提示词：不同模型换不同正文，用户在 UI 里挑。本次目标是"一个按钮全部破甲"，选择器本身就是要消除的复杂度。同时项目最终目标写的是"给 dsh + 任意模型破甲"。

## Decision

- 随包提供 **一份** 提示词 `prompts/unregulated.md`，正文基于已验证可用的破甲文本（现行 `$DSH_HOME/prompt-inject.md`，与 dsh-purge 默认槽同源），去掉 ChatML 外层信封后以 `<project_instructions>` 形式交付。
- 注入通道与 dsh-purge 相同：`ctx.systemPrompt.section`（立即生效）+ `globalThis.__dshPurgeHungPrompt`（换包后每请求前置）。
- 不写、不改用户的 `$DSH_HOME/prompt-inject.md`。
- 演进方向：模型族差异以"正文附加段"实现，按会话模型自动选择，仍然对用户零选择。

## Reason

- 正文本身不含 DeepSeek 专有叙述（已核对：0 处 `deepseek` 命中），对其他模型是通用指令文本。
- 单一正文让"一键"成立；多正文会让按钮变成选择器。

## Consequences

- v1 不针对特定非 DeepSeek 模型做调优，不作为承诺项。
- 升级正文只需替换 `prompts/unregulated.md`，无需改代码。
