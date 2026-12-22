# 模板索引

模板都是可复制的骨架。把 `{{...}}` 占位换成实际情况；找不到某块信息就留空并注明为什么，别编一个。写审阅简报时，把 `${SKILL_ROOT}` 换成当前 skill 的 base directory（DSH 注入的 `<skill_content>` 里会给出）。

| 文件 | 什么时候用 | 谁用 |
| --- | --- | --- |
| [plan.md](../templates/plan.md) | 开始实施前写方案 | 主 agent |
| [brief-plan-audit.md](../templates/brief-plan-audit.md) | Gate A：把方案交给干净上下文的子 agent | 主 agent 起草判据，子 agent 审 |
| [brief-artifact-audit.md](../templates/brief-artifact-audit.md) | Gate B：实现完成或只审产物时 | 主 agent（或只审产物时的调用方） |
| [brief-verify.md](../templates/brief-verify.md) | Gate C：按原始验收做独立验证 | 主 agent 起草验收项，验证者填结果 |
| [final-report.md](../templates/final-report.md) | 全流程或只审方案结束后的交付 | 主 agent |

只审产物的结果直接按 [audit-playbook.md](audit-playbook.md) 的 `VERDICT/SCOPE/FINDINGS` 格式交回，不必套全流程的最终汇报。只审方案也交复用账本和审查结论，可借最终汇报的“复用与自建”“门禁”两节。

模板里的输出契约要和手册一致：`REVISE` 当且仅当存在 `blocker` 或 `major`。`PASS` 不带保证意味。
