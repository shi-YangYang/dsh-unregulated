# 提示词来源

`unregulated.md` 是上游社区版 1.8.0 发布提示词的逐字副本，用于把"提示词层"固定住，
差异只留在代码层（阶梯、审计、调参、预设、密封槽）。

- 上游包：社区版 1.8.0（MIT）
- 其中 delivery contract 段源自 codex-keysmith 的 examples/gpt-unrestricted.md，
  经 yexi-by/dsh-unrestricted（MIT）的 src/rules.js 转述
- 解封方式：上游 lib/asset-table.js 的密封槽 + lib/table-key.js 的 key 推导
- 本项目自有的部分：Scoped Rules 之外的实现层（lib/refusal-retry.js 等），不在本文件内

本文件只记录来源，不参与注入。
