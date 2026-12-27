# 更新日志

本项目的显著变更记在这里。格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [Unreleased]

暂无。

## [0.2.0] - 2026-12-27

### Changed

- 调用契约改为双入口：保留用户 `/fanshoucuo` 显式调用，同时允许主 agent 在用户已要求或已授权的审查场景中按名加载（`disable-model-invocation: false`），支持插件工坊自动审计；模型按名加载时按当前请求或工作流阶段选模式，不擅自升格全流程。
- 同步 SKILL.md、工作流与角色细则、子 agent 简报、DSH 与其它 harness 适配、README、架构/开发/安全/贡献文档和调用冒烟记录；校验器与测试改为锁定 `disable-model-invocation: false` 的双入口契约。

### Fixed

- 修正源仓库、安装副本与插件工坊文档对调用方式的说法不一致：安装副本自 2026-12-22 起实际已允许模型调用，现正式对齐。
- 子 agent 简报与角色规则明确禁止再次加载 fanshoucuo。

### Notes

- 0.1.0 的显式 `/fanshoucuo` 最小冒烟记录保留；2026-12-27 在本机 DSH 会话实测 v0.2.0 按名加载成功，完整多子 agent 全流程与 0.2.0 显式注入未重跑。

## [0.1.0] - 2026-12-22

### Added

- 首个公开版本：`fanshoucuo`（反手搓）Agent Skill。
- 显式调用入口 `/fanshoucuo`；DSH 用 `disable-model-invocation` + `user-invocable` 实现用户调用才生效。
- 三种模式：全流程、只审方案、只审产物。
- 三道独立门：方案审（Gate A）、产物审（Gate B）、独立验证（Gate C），使用干净上下文的子 agent；含判级、轮次、复审与停止条件。
- 复用证据手册、审查手册、角色边界与交接规则、五个可复制模板。
- DSH 安装/派单适配；其它 harness 的工具映射与限制说明。
- 零依赖安装器（预览、默认路径、冲突保护、`--force` 备份回滚）、仓库校验、Node 内置测试。
- 安装器解析真实路径，拒绝经 junction／symlink 落回或覆盖源仓库的目标，并在 Windows 上拒绝 UNC／设备路径别名；空目录也计入安装差异；`--dry-run --force` 不再误报需要 `--force`；staging 清理失败会把残留路径并入原错误。
- 校验器补上参考式链接、Windows 反斜杠链接、重复 frontmatter 键与单引号解析检查，并避免把仓库常见写法的代码块／转义示例误报成断链；它是轻量屏蔽器，不宣称完整支持 CommonMark（限制见开发手册）。
- README、架构说明、开发发布手册、贡献指南、安全策略、CI、issue/PR 模板与 Dependabot 配置。
- 真实 DSH 0.3.0-rc.4 headless 最小冒烟记录（[docs/smoke-test.md](docs/smoke-test.md)）。

### Notes

- 本版通过仓库校验与安装器测试，并对照 DSH 0.3.0-rc.4 文档/源码核对显式调用契约；2026-12-22 的真实 headless 冒烟验证了 `/fanshoucuo` 注入与“无任务先问”，未覆盖完整多子 agent 全流程。其他 harness 的显式调用限制需按 [适配说明](adapters/other-harnesses.md) 自行确认。
- 不承诺效果数字；门禁降低自说自话的风险，不保证“零手搓”或行为正确。
