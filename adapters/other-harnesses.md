# 其他 harness

核心流程是 harness 中立的 Markdown。**DSH 的显式调用设置已对照其 0.3.0-rc.4 文档与源码核对，并做过一次真实的最小显式调用冒烟（见 [冒烟记录](../docs/smoke-test.md)）；完整全流程仍未做端到端验收**。换 harness 时请把下面几项逐条核实，别默认通用。

## 先确认“只在用户调用时使用”

`disable-model-invocation: true` 和 `user-invocable: true` 是本 skill 在 DSH 上用的 frontmatter。别的 harness 可能不认这两个字段，或者只认其中一个；认不出来时它可能忽略字段，把 skill 放进模型自动可选的目录。这就不满足“用户调用才会用”。

- 查阅该 harness 当前版本关于 skill/commands 的官方文档，确认是否有等价的“禁用模型发现、只允许显式调用”的设置。
- 如果没有等价机制，别为了安装而删掉这两个字段。把情况告诉用户：要么换一个支持该限制的入口（例如用户显式指定的 command 配置），要么由用户明确接受它会暴露给模型的风险。
- 某些 harness 用 `@`、斜杠命令注册或单独文件来定义命令。按它的文档配，别假定 `/fanshoucuo` 一定被识别；同时保证参数原样传到主会话。

## 放入哪里、怎么用

1. 按该 harness 的官方文档找到 skill/command 目录，把仓库的 `SKILL.md` 与三个子目录（`references/`、`templates/`、`adapters/`）、`LICENSE` 一起放入名为 `fanshoucuo` 的目录。例如 Claude Code 风格的用户级 skills 目录是 `~/.claude/skills/fanshoucuo/`，但以其当前文档为准。
2. 从仓库克隆或复制时保留目录结构；不要改 Markdown 里的相对链接，否则参考文件会断。
3. 先做一次实际显式调用（例如 `/fanshoucuo 只审方案 ……`），确认注入到了正文，而不是只看见目录条目。若该 harness 不把 skill 内容注入当前会话，而是只让模型选到它，那就不是这个 skill 想要的用户显式入口。
4. 安装脚本 `scripts/install.mjs` 是给 DSH 默认路径用的工具，也可以显式传 `--target` 拷到别处，但它不会替你安装其他 harness 的配置或改其权限设置。

## 工具名对应

正文里的动作按目的写，换工具名即可：

| 本文里的说法 | DSH 工具 | 在别的 harness 找什么 |
| --- | --- | --- |
| 新建干净上下文的子 agent | `subagent` | 新开一个不带本会话历史的 subagent/task 工具 |
| 继承父会话的子 agent | `subagent_fork`（**不要用**） | 任何会继承主会话历史的 fork 模式——也不要用 |
| 找同一个审阅者复审 | `send_message` | 恢复/继续同一个 subagent 会话的机制 |
| 列子 agent 状态 | `list_agents` | 该 harness 的 agent 列表或等待接口 |

判断标准比工具名重要：审阅者必须是**没参与实现、没看过主 agent 自评**的独立会话。如果那个 harness 的“子任务”默认共享全部历史，或者只能 fork，就不能假装那是独立审查；没有干净上下文时，照 [roles.md](../references/roles.md) 记录“没有独立审阅”，别编一个 PASS。

子 agent 的参考文件可能位于安装目录而不是主 agent 的当前目录。派单时把 `references/audit-playbook.md` 的绝对路径和 `SKILL_ROOT` 实际位置给它。若宿主不允许子 agent 读这些本地文件，就别派一个拿不到判据的“盲审”。

## 运行时依赖

- 流程本体：纯 Markdown，不联网、不执行脚本、不需要 Node。
- 安装/校验/测试：仓库附带的 Node.js 20+ 开发工具，只有维护者或使用安装器时才需要。
- 其他 harness 的模型、工具权限、网络与审批策略由该 harness 决定；本 skill 不提供也不绕过。
