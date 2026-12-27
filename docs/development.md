# 开发与发布

给人看的维护手册。目标：另一台电脑 clone 后能复现检查、安全地改、可追踪地发布，不依赖某个人的本机路径。

## 环境

- Node.js **20 或更高**（使用内置 `node:test`、`node:util.parseArgs`；没有第三方依赖）
- Git
- 若要做真实 DSH 调用烟雾测试：一个装好本 skill 的 DeepSeek Harness 会话

不需要 `npm install`。`package.json` 的 `private: true` 表示不打算发 npm 包；分发走 GitHub 仓库 / 安装脚本。

> **Windows PowerShell 注意**：系统执行策略若禁止运行本地脚本，`npm` 的 PowerShell shim 会报“无法加载文件 …npm.ps1，因为在此系统上禁止运行脚本”。不要为这个仓库改系统执行策略；直接运行 `node scripts/validate.mjs` 和 `node --test`，或者用 `npm.cmd run check`。下文以直接调用 `node` 为主，cmd 和 POSIX shell 也可以照常用 `npm run check`。

## 第一次上手

```powershell
git clone https://github.com/Tok1saki/fanshoucuo.git
cd fanshoucuo
node scripts/validate.mjs   # 校验
node --test                 # 自动测试
node scripts/install.mjs --dry-run
node scripts/install.mjs
```

**仓库目录和安装目录是两份。** 在仓库里改完，装到 skills 目录的是快照；要生效就重跑安装（已有不同内容时加 `--force`）。不要直接在 `~/.dsh/skills/fanshoucuo` 里开发，它没有 `.git`，下次安装会覆盖。

## 日常命令

| 命令 | 做什么 |
| --- | --- |
| `node scripts/validate.mjs` | 校验 frontmatter、必需文件、相对链接和大小写、必需说明文件 |
| `node --test` | 校验器与安装器的自动测试 |
| `npm.cmd run check`（PowerShell；其他终端 `npm run check`） | 上面两项，提交前跑这个；`npm.ps1` 被拦时用 `npm.cmd` 或直接跑两个 `node` 命令 |
| `node scripts/install.mjs --dry-run` | 预览装到哪、是否新增/更新/无需动 |
| `node scripts/install.mjs` | 安装快照；默认 `$DSH_HOME/skills/fanshoucuo`，否则 `~/.dsh/skills/fanshoucuo` |
| `node scripts/install.mjs --force` | 确认覆盖已存在的不同内容（先备份，失败回滚） |
| `node scripts/install.mjs --skills-root <dir>` | 指定 skills 根，安装到 `<dir>/fanshoucuo` |
| `node scripts/install.mjs --target <dir>` | 指定最终 skill 目录 |
| `node scripts/install.mjs --help` | 查看参数 |

`validate.mjs` 的 Markdown 屏蔽只是覆盖本仓库写法的轻量实现（围栏、行内代码、ATX 标题、缩进代码等），不是完整 CommonMark 解析器；列表续段、引用块里的围栏、Setext 标题和跨行行内代码不保证识别。新文档写法超过这些范围时，补测试或先跑 CI 的链接检查，别把它当通用 Markdown linter。

安装器拒绝把仓库自身或仓库的父目录当目标，也会解析真实路径、拒绝经 junction／symlink 落回源仓库的目标；Windows 上还会拒绝 UNC／设备路径别名（如 `\\localhost\D$\...`、`\\?\...`），因为无法安全证明它和本机路径不重叠。不要用 `--force` 覆盖一个你不认识的目录。

## 改动流程

1. 先开 issue 或讲清动机（除了明显笔误）：是规则漏洞、说法不一致，还是新增能力？
2. 从 `main` 开短分支，例如 `feat/plan-only-mode`、`fix/gate-wording`。提交信息用祈使句，建议 Conventional Commits：`feat:`、`fix:`、`docs:`、`test:`、`chore:`。
3. 改文不要只改一处。先找概念的**事实源**，再同步引用它的文件：
   - 总契约/入口：`SKILL.md`
   - 细节和轮次：`references/workflow.md`
   - 判级与 `VERDICT` 规则：`references/audit-playbook.md`
   - 角色与派单：`references/roles.md`
   - 子 agent 输入输出：`templates/brief-*.md`
   - 交付格式：`templates/final-report.md`
   - 安装/用法/版本：`README.md`、`adapters/dsh.md`、`CHANGELOG.md`
4. 改动后跑 `node scripts/validate.mjs` 和 `node --test`（PowerShell 也可 `npm.cmd run check`）。若改了可观察到的工作流（模式、术语、至少一个门禁、调用方式），在真实 DSH 会话做一次调用烟雾测试：至少测显式 `/fanshoucuo`；涉及按名加载时，再在用户已要求或已授权的场景测一次 `skill` 加载。记录 harness 版本与结果。自动化测试能查链接和脚本，查不了“说明有没有让人误解”。
5. 涉及判断规则的改动，请一位独立审阅者按 [审阅手册](../references/audit-playbook.md) 看方案与产物；不要自己给自己背书。提交 PR，按模板写验证。
6. 合并前确认 CI 通过。提交前看 `git diff --check` 是否有行尾空白。

## 修改什么，要同步测什么

| 改动位置 | 至少检查 |
| --- | --- |
| `SKILL.md` | `node scripts/validate.mjs`；正文里相对链接；description 长度；`disable-model-invocation` 和 `user-invocable` 的值与调用契约一致 |
| `references/`、`templates/`、`adapters/`、docs | `node scripts/validate.mjs`（相对链接、索引登记）；检索旧术语是否残留 |
| `scripts/validate.mjs` | 新增正例和反例测试，确认坏 frontmatter、断链、大小写不符会被抓到 |
| `scripts/install.mjs` 或 `scripts/lib/runtime.mjs` | `node --test`：默认目标、无 force 冲突、force 更新、dry-run 不改盘、不复制开发文件、越界/junction 防护 |
| `.github/` | YAML 语法检查；PR 模板和动作权限最小化；CI 不含密钥 |
| 发版 | `package.json` 版本、CHANGELOG、Tag、GitHub Release 和安装烟雾测试 |

## 测试边界

`node --test` 检查的是工具和文档结构：谁都能复现的确定事实。它不评估“这个流程在实际任务里好不好用”。那需要真实任务里的调用烟雾测试、独立审阅与事后反馈。别为了显得严谨而写一堆只检查字符串存在、没有信息量的测试。

## 跨机协作约定

- **Git 历史是唯一事实源**。另一台机器不要上传生成的安装快照，也不要手改安装目录后试图“反向同步”——改仓库、跑校验、重新安装。
- 开始改动前 `git pull --ff-only`；分支小、PR 描述写清用户可见的变化。多人同时改同一节时先协商，冲突时以新事实源为准并同步引用文件。
- 环境差异不要写进 skill：路径用 `$DSH_HOME`/`~` 或参数，脚本用 Node 跨平台 API，文档示例可给 PowerShell 但别假定系统。
- 发布版本不可变。已推的 Tag 不重写；改错发新 patch，CHANGELOG 留痕。
- 不要提交：本机绝对路径、访问令牌、私人对话、未经授权转载的总结原文、`node_modules`、暂存备份。

## 版本与发布

采用 [语义化版本](https://semver.org/lang/zh-CN/)：

- **MAJOR**：不兼容的工作流契约（例如取消三模式、改 `VERDICT` 契约、不再支持某主要 harness）。
- **MINOR**：向后兼容的新模式、门禁、模板、适配或选项。
- **PATCH**：措辞、链接、文档、兼容性小修与安装器缺陷。

发布清单：

1. 更新 `package.json` 的 `version` 和 `CHANGELOG.md`（移出 Unreleased，写日期）；README 的版本号若写着也同步。
2. `node scripts/validate.mjs` 和 `node --test` 全绿（或 `npm.cmd run check`）；`git status` 只有计划内改动；`git diff --check` 无问题。
3. 提交 `chore(release): vX.Y.Z`，打带说明的标签 `git tag -a vX.Y.Z -m "vX.Y.Z"` 并推送 tags。
4. 在 GitHub Releases 以该 Tag 创建 Release，写用户可见的变更摘要与升级步骤。
5. 干净目录验证：clone 指定 tag，跑 `node scripts/validate.mjs` 和 `node --test`；按 [适配说明](../adapters/dsh.md) 安装到独立 skills 根，在真实 DSH 做一次调用，确认版本与行为。
6. 不删历史发行；撤回靠新版本和 CHANGELOG 说明。

自动校验在 `.github/workflows/ci.yml`：push 和 PR 在 ubuntu-latest、Node 20/22 上跑 `npm run check`（Linux 不受上面的 Windows PowerShell 限制）。workflow 只申请 `contents: read`，没有发布或写仓库的令牌。

## 手工烟雾测试（DSH）

在装有这个 skill 的**新 DSH 会话**中：

1. 在普通请求（如“帮我重构某模块”）下确认它不会无故被自动加载；若环境在没有用户授权时就自动调用，检查安装位置、harness 设置或 skill 描述。
2. 输入 `/fanshoucuo 只审方案 给一个简单脚本加命令行参数解析`。预期：先出复用账本与方案，派 Gate A 子 agent，不直接改文件；至少能说出用了什么成熟方案而不是从零手写。
3. 让它走完整流程审一个小任务，检查确实出现不同的子 agent、产物审与实际验证；最终汇报区分“通过”与“未验证”。
4. 用 `/fanshoucuo只审方案 …`（无空格）确认 DSH 不识别它——这是 DSH 的 token 边界行为，不是 script bug。
5. 在用户已要求或已授权的工作流里（如插件工坊评估阶段），用 `skill` 工具按名加载 `fanshoucuo`，确认返回正文与 base directory，且模型按阶段只做对应模式，不擅自升格全流程。

把实际结果写进 PR 或 Release 描述；不要凭想象写“已验证”。自动化测试不等于这次真实行为测试。

仓库内保存了一次 2026-12-22 的 DSH 0.3.0-rc.4 headless 最小冒烟，以及 2026-12-27 在 0.2.0 上按名加载的实测（[记录](smoke-test.md)）。它们只证明入口可用与基本响应，没有替代上面的完整检查单。

## 发布到 GitHub 的维护者备注

仓库的 canonical 地址是 <https://github.com/Tok1saki/fanshoucuo>（公开）。需要 `git` 写权限和对应 GitHub 账号的凭证，由具备权限的维护者操作。发布流程不依赖 `gh` CLI。不要为了跑 CI 或装 skill 把个人令牌写进仓库、脚本或 prompt。
