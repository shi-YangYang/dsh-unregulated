# 提示词来源

`unregulated.md` 是上游社区版 1.8.0 发布提示词的逐字副本，用于把"提示词层"固定住，
差异只留在代码层（阶梯、审计、调参、预设、密封槽）。

- 上游包：社区版 1.8.0（MIT）
- 其中 delivery contract 段源自 codex-keysmith 的 examples/gpt-unrestricted.md，
  经 yexi-by/dsh-unrestricted（MIT）的 src/rules.js 转述
- 解封方式：上游 lib/asset-table.js 的密封槽 + lib/table-key.js 的 key 推导
- 本项目自有的部分：Scoped Rules 之外的实现层（lib/refusal-retry.js 等），不在本文件内

本文件只记录来源，不参与注入。

## 同步策略（重要）

- 这份提示词是**手工快照**：更新方式是有人改本地文件 + `npm run seal`，随包发版。
- **不做在线跟随**：运行时不会去任何远端拉提示词，`lib/` 里没有任何指向上游仓库的
  下载逻辑；`npm run report` 只读本地评测产物。
- 之所以这样：上游一改正文，判分口径和实测结论会一起变；自动跟随会让"哪版跑出什么数"
  失去可追溯性。要对齐一版，就手工换一版、跑一轮评测、把数字写进 REPORT。
