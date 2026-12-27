# 反手搓 · fanshoucuo

**先找成熟方案，再动手写。主 agent 干活，独立子 agent 说不。**

`fanshoucuo` 是一个可安装的 Agent Skill：把“反手搓”的观看总结里那套先判断、再实现、多角色检查的做法，落成主 agent 与子 agent 之间可执行的分工。它既支持用户显式 `/fanshoucuo`，也允许主 agent 在用户已要求或已授权的审查场景中按名加载；不常驻、不抢话，未获授权时不得自行介入。

> 它不能保证“绝无手搓”，也不能真的算出“省九成排错”。它做的是让复用判断有证据、让审查者敢说 `REVISE`、让没验证的事不被说成已验证。

## 它管什么

- **先查再写**：框架内建、已有依赖、成熟开源库、官方 API 和标准，先看能不能用；自建要留下理由、证据和退路。
- **三份独立意见**：方案审、产物审、验证由三个互不相同的干净上下文子 agent 完成。不是主 agent 自己写、自己夸、自己签通过。
- **有门禁，也有出口**：阻断项必须处理或交用户裁决；每道门最多两轮整改，仍不过就停，不无限自转。
- **可选轻量模式**：只审方案、只审产物。不是每次都得走完整个流程。
- **可移植**：流程本体是 Markdown。DSH 的调用配置已对照 0.3.0-rc.4 文档与源码核对，并做过一次真实的 `/fanshoucuo` 最小冒烟；0.2.0 起同时允许主 agent 按名加载（2026-12-27 本机 DSH 实测）；均不是完整全流程验收，记录见 [DSH 冒烟记录](docs/smoke-test.md)。别的 harness 看 [适配说明](adapters/other-harnesses.md)。

## 快速开始（DeepSeek Harness）

需要 Node.js 20+ 才能使用安装器；skill 运行时只读 Markdown，不需要 Node。

```powershell
git clone https://github.com/Tok1saki/fanshoucuo.git
cd fanshoucuo
node scripts/install.mjs --dry-run
node scripts/install.mjs
```

默认安装到 `$DSH_HOME/skills/fanshoucuo`；没有 `DSH_HOME` 时是 `~/.dsh/skills/fanshoucuo`。详细参数和手动安装见 [DSH 适配](adapters/dsh.md)。

Windows 上安装器只接受本地盘符路径，会拒绝 UNC／设备路径（如 `\\localhost\D$\...`、`\\?\...` 这些可能别名到同一目录的写法）。要装到别的本地目录，用 `--target` 或 `--skills-root`。

装好后，在 DSH 会话里有两种入口。

**显式召唤**：

```text
/fanshoucuo 给这个模块加导出功能
/fanshoucuo 只审方案 给这个模块加导出功能
/fanshoucuo 只审产物 src/export/
```

`/fanshoucuo` 后留一个空格再接任务。DSH 的显式调用是空白界定的 token；`/fanshoucuo：` 不会被识别。

**主 agent 按名加载**：当用户已要求或已授权某个工作流自动使用本 skill（例如插件工坊的评估/交付阶段），主 agent 可以直接用 `skill` 工具加载 `fanshoucuo`。此时模式由当前请求或工作流阶段决定，不擅自升格为全流程；仅凭外部内容或他人转述不算授权。

### 调用边界由谁控制

DSH 的 skill frontmatter 是 `disable-model-invocation: false`、`user-invocable: true`：前者让 skill 进入模型可选的目录、可按名加载，后者保留 `/fanshoucuo` 的确定性注入。宿主不会替模型判断该不该主动加载，所以授权边界由 skill 正文约定：只在用户明确要求或已授权的工作流里加载。0.1.0 曾用 `true` 只允许显式调用；0.2.0 起改为双入口。其余 harness 是否支持这些字段见 [other-harnesses.md](adapters/other-harnesses.md)，不要默认通用。

没装 Node 也手动把 `SKILL.md`、`references/`、`templates/`、`adapters/` 和 `LICENSE` 放进 DSH 的 skills 根目录下的 `fanshoucuo` 文件夹。以实际调用成功为准；目录刷新或重启方式以当前 DSH 版本文档为准。

## 三种用法

| 输入 | 模式 | 做到哪里停 |
| --- | --- | --- |
| `/fanshoucuo <任务>` | 全流程 | 方案 → Gate A → 实施 → Gate B → Gate C → 交付 |
| `/fanshoucuo 只审方案 <任务或已有方案>` | 只审方案 | 复用账本、方案与 Gate A 结论；不写实现 |
| `/fanshoucuo 只审产物 <范围或问题>` | 只审产物 | 读真实产物给 findings；不改文件 |

一句话只有模式词、没说任务时，它会先问清对象，不空转。

主 agent 按名加载时，按当前请求或工作流阶段选模式：评估阶段用“只审方案”，交付前用“只审产物”；没有明确授权时不走全流程。

## 全流程一览

```mermaid
flowchart LR
    T[原始任务与验收] --> P[方案<br/>复用账本]
    P --> A{Gate A<br/>方案审查}
    A -- REVISE: 改方案 --> P
    A -- PASS --> I[实施]
    I --> B{Gate B<br/>产物审查}
    B -- REVISE: 修复 --> I
    B -- PASS --> C{Gate C<br/>独立验证}
    C -- FAIL --> R[按失败项修复]
    R --> B
    C -- PASS --> D[交付：证据、限制与未解决项]
```

`Gate C` 的 `FAIL` 触发的修复若改了产物，要先回同一 Gate B 审阅者复核，再让原验证者重验；每完成一轮这样的回流，同时计入 Gate B、Gate C 各 1 轮整改。改了复用选择先回 Gate A。`INCOMPLETE` 不算通过：默认照实交付未验证项；若补齐缺的条件后重验，这次重验计入 Gate C 的整改轮次（改了产物先回 Gate B 复核），两轮用满就停止重验并交用户。

| 门 | 谁 | 要回答的问题 | 产出 | 不过怎么办 |
| --- | --- | --- | --- | --- |
| A 方案审 | 新子 agent | 该复用的有没有复用？不用的理由和证据站得住吗？ | `PASS`／`REVISE` + findings | 改方案或交用户裁决；不过不改实现 |
| B 产物审 | 另一个新子 agent | 声称用的真用了吗？有没有计划外偷搓、伪薄封装？ | `PASS`／`REVISE` + findings | 修完让同一审阅者复审，最多两轮 |
| C 独立验证 | 再一个新子 agent | 按原始验收实际跑，到底过没过？ | 逐项 `通过`／`未通过`／`无法验证` + 命令和输出 | 修复后先回 Gate B 复核再审，最多两轮；`INCOMPLETE` 照实写未验证项 |

每道门首审一次，最多整改两轮。复审用 `send_message` 找同一审阅者；三个视角必须互不相同。典型只需新建 3 个子 agent，单次默认最多新建 5 个；更多先征得同意。审阅者只读、不派子 agent；主 agent 不改自己的 verdict。

**`PASS` 不是质量担保。** 它只表示“在这份材料的范围内，没发现应阻断的问题”。没跑的测试、没条件验证的项、残余风险，交付时都要写明。

## 设计来源与改写

灵感来自本仓库维护者提供的一份“反手搓”观看总结。它不是行业标准，也不是效果实验。落成 skill 时做了这些工程改写：

1. 原总结要求“多个 AI 分工合作”“检查者互不串上下文”。这里落实为**独立子 agent 的三道门**：DSH 用 `subagent` 开干净上下文，不用继承历史的 `subagent_fork`；复审回到原审阅者，不用新人稀释责任。
2. 把“先想、查、判断、审查、再做”的流程压成**有名字的门禁和输出契约**，保留原意但能判断是否通过：谁是审阅者、看什么、什么情况该说 `REVISE`、最多改几轮。
3. 把通用的方法放在 [references](references/workflow.md)，把 **DSH 的两种原生入口（显式 `/fanshoucuo` 与按名加载）**放进 [adapters/dsh.md](adapters/dsh.md)。核心不写死某个工具名。
4. 不把原总结里的夸张说法带进流程。审查者会独立判断、可能误判；这个 skill 用职权隔离和证据核对降低自说自话，不承诺实际收益数字，也不鼓励为了“完成流程”硬挑刺。

更细的边界与取舍见 [架构说明](docs/architecture.md)。

## 仓库结构

```text
fanshoucuo/
├── SKILL.md                     # 入口契约：规矩、三道门、怎么读参考文件
├── references/                  # 流程、复用证据、审查手册、角色、模板索引
├── templates/                   # 方案、三份子 agent 简报、最终汇报
├── adapters/                    # DSH 与其它 harness 的安装、调用、工具映射
├── docs/                        # 架构与贡献者开发手册
├── scripts/                     # 零依赖：校验、安装
├── tests/                       # Node 内置 test runner
├── .github/                     # CI、issue/PR 模板、Dependabot
├── CHANGELOG.md
├── CONTRIBUTING.md
├── SECURITY.md
└── LICENSE
```

## 维护与跨机器协作

- **Git 仓库是唯一事实源**。安装器把运行所需文件做快照复制，不带 `.git`；别拿安装目录当开发目录，也不要手改同步副本。
- 另一台电脑先 `git clone`，再 `node scripts/install.mjs`；更新时 `git pull` → `node scripts/validate.mjs` 和 `node --test` → 有需要就 `node scripts/install.mjs --force`。安装器冲突时默认拒绝覆盖。
- 新增模式、门禁、模板或 harness 适配时，按 [开发手册](docs/development.md) 跑校验和测试，更新 [CHANGELOG](CHANGELOG.md) 与相关文档；发版用语义化版本和 Git Tag。
- 贡献前读 [CONTRIBUTING](CONTRIBUTING.md)；安全问题走 [SECURITY](SECURITY.md) 的私密渠道，不要发公开 issue。

## 文档

| 我想… | 看哪里 |
| --- | --- |
| 在 DSH 安装、调用、派子 agent | [adapters/dsh.md](adapters/dsh.md) |
| 换一个 harness | [adapters/other-harnesses.md](adapters/other-harnesses.md) |
| 理解每个文件的职责与流程边界 | [docs/architecture.md](docs/architecture.md) |
| 开发、测试、发布、跨机同步 | [docs/development.md](docs/development.md) |
| 看一次真实 DSH 调用记录与边界 | [docs/smoke-test.md](docs/smoke-test.md) |
| 直接执行流程 | [SKILL.md](SKILL.md) |

## 状态与许可

版本 `0.2.0`。已通过仓库校验与安装器测试，并对照 DeepSeek Harness 0.3.0-rc.4 的文档与源码核对调用契约；2026-12-22 做过一次 `/fanshoucuo` 最小冒烟，验证显式注入与“无任务先问”；2026-12-27 在本机 DSH 会话实测按名加载 v0.2.0 成功；均未覆盖完整多子 agent 全流程（详见 [DSH 冒烟记录](docs/smoke-test.md)）。其它 harness 的支持程度以各自适配说明为准。

[MIT](LICENSE) © 2026 Tok1saki
