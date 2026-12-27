# Gate A：方案审查简报

把下面整段交给**新的干净上下文子 agent**。替换所有 `{{...}}`；`${SKILL_ROOT}` 换成 `<skill_content>` 给出的 Base directory。派单前删掉本提示行。

```text
你是 Gate A（方案）审阅者。这是独立审查，只做这一项工作。
先读 ${SKILL_ROOT}/references/audit-playbook.md，并按它审阅；不要调用 /fanshoucuo 或加载 fanshoucuo，不要修改任何文件，不要派子 agent。

原始任务（用户原文）：
{{原文}}

验收标准与硬约束：
{{……}}

要审的对象：
{{方案绝对路径}}（状态：待审；如还有补充材料，列出绝对路径）

可读事实（不是要求你接受的结论）：
- 项目／语言／版本：{{……}}
- 主 agent 查过的事实：{{带日期与来源；未核实的明确标出}}
- 已知未确认的假设：{{……}}

只审这个范围：{{例如“方案是否把可复用能力又计划成自建、证据是否真实充分”}}。
不要审实现（还没写），不要给无证据的肯定。没有值得阻断的发现就如实说 PASS；有 blocker/major 就给 REVISE。

只按以下格式回我：
VERDICT: PASS | REVISE
SCOPE: <审阅对象和材料范围>
FINDINGS:
- F-01 [blocker|major|minor] <位置> — <问题> — <依据> — <要求>
NOTES: <minor 或补充说明>
```
