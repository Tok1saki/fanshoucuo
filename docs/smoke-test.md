# DSH 真实调用冒烟记录

这是一次**最小显式调用冒烟**，不是完整多子 agent 全流程的验收。

- **日期**：2026-12-22
- **Harness**：DeepSeek Harness 0.3.0-rc.4，Windows
- **安装**：`node scripts/install.mjs` → `$DSH_HOME/skills/fanshoucuo`（14 个文件）
- **入口**：DSH 自带 headless profile，`--json` 事件流
- **输入**：`/fanshoucuo`（只有命令，没有任务）

## 环境说明

本机 headless profile 默认禁用 `authorization`、`deepseek-account`、`credentials`，所以测试时用了一个**仓库外、不入库**的临时配置 overlay：把 `agent-default-model` 指到 `deepseek-account` / `deepseek-flash`，并临时启用上述三个服务。该 overlay 只为让本机 headless 能调用已登录的账号路由，不是 skill 的运行依赖，也不属于安装步骤。

## 观察结果

进程退出码 0，标准错误只有模型列表刷新日志：`[llm-deepseek-account] model listing from https://api.deepseek.com/models loaded 2 model(s), skipped 0 row(s)`。NDJSON 里的思考原文：

> The user invoked `/fanshoucuo` with no task after it. Per the skill: "只有命令没有任务时，先问要做什么，不要空转。" So I should ask what they want to do.

最终回复开头是“`/fanshoucuo` 已调用，但命令后没有附上任务内容。”，随后列出全流程、只审方案、只审产物三种模式并让用户说明任务。`usage.inputTokens` 为 9087，`outputTokens` 为 226。会话 ID：`session-e6d6553b-78c3-4ed9-b932-c9191d426e37`。

## 这证明了什么

- DSH 0.3.0-rc.4 按用户消息里的 `/fanshoucuo` 注入了已安装的 skill。
- 模型读到了入口规则，并遵守“只有命令没有任务时先问，不空转”。

**没有证明**完整三道门流程、真实子 agent 派发、`disable-model-invocation` 下不会被自动选中，或其他 harness 的行为。那些仍按 [开发手册](development.md) 的检查单逐项验证；[DSH 适配](../adapters/dsh.md) 的调用格式以 harness 当前文档为准。

## 2026-12-27 补充：0.2.0 按名加载实测

- **Harness**：本机 DeepSeek Harness 桌面版（`D:\DeepSeek Harness\version` 为 `44.11.5`），Windows，Web GUI 会话。
- **Skill**：fanshoucuo v0.2.0（`disable-model-invocation: false`、`user-invocable: true`），安装到 `D:\dsh-home\skills\fanshoucuo`。
- **输入**：主 agent 在修复调用方式问题后的验证中，直接用 `skill` 工具按名 `fanshoucuo` 加载。
- **观察**：加载成功，返回了 v0.2.0 的 SKILL.md 正文与 base directory `D:\dsh-home\skills\fanshoucuo`。
- **边界**：这次只核实按名加载入口与返回内容，不算一次对某方案或产物的独立审计，也不替代完整流程验收。0.1.0 的显式 `/fanshoucuo` 注入行为未改动，但 0.2.0 未重跑完整冒烟。

上方 2026-12-22 的记录只反映 0.1.0 当时的 `disable-model-invocation: true` 设置；0.2.0 已改为允许按名加载。
