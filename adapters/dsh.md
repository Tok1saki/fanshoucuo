# DeepSeek Harness 适配

DSH 是本 skill 的一等目标环境。用户显式调用是这里的原生机制，不靠模型“自觉”。

## 安装

本仓库里带有安装脚本，需要 Node.js 20 或更高版本；skill 运行时本身只读 Markdown，不需要 Node。

在仓库根目录运行：

```powershell
node scripts/install.mjs --dry-run
node scripts/install.mjs
```

默认目标是 `$DSH_HOME/skills/fanshoucuo`；没有设 `DSH_HOME` 时是 `~/.dsh/skills/fanshoucuo`。也可以显式指定：

```powershell
node scripts/install.mjs --skills-root "D:\dsh-home\skills"
# 或直接指定完整目录
node scripts/install.mjs --target "D:\dsh-home\skills\fanshoucuo"
```

安装器只复制运行所需的 `SKILL.md`、`references/`、`templates/`、`adapters/` 和 `LICENSE`，不会把测试、CI、脚本或仓库镜像混进去。目标已有不同内容时它默认拒绝覆盖；确认后加 `--force`，它会先备份再换入，失败时回滚。

没有 Node 也可以手动把上述内容放进 skills 根目录下的 `fanshoucuo` 文件夹。DSH 对 skill 目录的发现通常在启动或目录刷新时生效；如果 `/fanshoucuo` 在旧会话里还没出现，先新开一个会话，再不行就按 DSH 当时的文档重载或重启。别把“目录复制好了”当成“已经在模型侧可用”，以一次实际显式调用为准。

## 调用

```text
/fanshoucuo 给这个模块加导出功能
/fanshoucuo 只审方案 <任务或已有方案>
/fanshoucuo 只审产物 src/export/
```

`/fanshoucuo` 是**空白界定**的 token：后面要有空格或换行再接任务。像 `/fanshoucuo：加功能` 这样紧贴标点，DSH 不会把它认成 skill 调用。DSH 没有单独的参数解析器；后面的文字原样作为这次任务，由主 agent 按 [SKILL.md](../SKILL.md) 判定模式。

只说“用反手搓”不是 DSH 的显式调用语法：这个 skill 不进模型可选的目录，没有 `/fanshoucuo` token 就不会被注入。要调用，就写 `/fanshoucuo <任务>`。

这个 skill 的 frontmatter 是：

```yaml
name: fanshoucuo
disable-model-invocation: true
user-invocable: true
```

`disable-model-invocation: true` 让 DSH 不把它放进模型可选的 skill 目录，模型不能用 `skill` 工具自行加载；`/fanshoucuo` 的用户消息注入是它唯一的入口。这正是“用户调用时才会用”的实现方式。DSH 注入的是 `renderSkillContent` 渲染的 `<skill_content>`，其中带有 **Base directory for this skill**；引用相对路径时以它为根。

## 派子 agent

主 agent 收到注入后，先按 SKILL.md 完成方案，再派审阅者。所有门都使用 `subagent`，不要用 `subagent_fork`。

最小例子（`prompt` 用模板填好即可；名字在本次会话里不要重复）：

```text
subagent({
  description: "Gate A：方案审阅",
  name: "fanshoucuo-gate-a",
  prompt: "<把 brief-plan-audit.md 的整段填好后放在这里>"
})
```

- `subagent` 是独立干净上下文，不继承本会话历史。`subagent_fork` 会继承，不能当审查者。方案审、产物审、验证必须是三个不同子 agent。
- 简报里要告诉它去读安装目录下的 `references/audit-playbook.md`；把 `${SKILL_ROOT}` 换成 `<skill_content>` 给出的实际目录。不要假设子 agent 已经知道你的聊天内容或 skill 路径。
- 不要给它“请通过”的暗示或主 agent 的长篇心路；给原始任务、约束、材料、判据和输出格式。见 [roles.md](../references/roles.md)。
- 子 agent 只读、不派新子 agent、不要再次调用 `/fanshoucuo`。

等它返回，按输出契约读 `VERDICT`。要它复审时用 `send_message` 找同一审阅者，并给新版本、改动和未处理项；不要因为等不及而另开一个“态度更软”的。超时或失败的处置见 [roles.md](../references/roles.md)。

`/fanshoucuo` 只改这次会话里的检查流程，不会自动提交、推送、创建仓库或部署。也不要求主 agent 变成只会调工具的人：该读的代码、该做的实现、该改的文档都由主 agent 实际完成。

## 关于并发

三道门按顺序走，不把方案审和产物审同时开。若主 agent 手上还有与门禁判断无关的准备工作，可以在等待时做，但不能先改实现再倒补方案门。
