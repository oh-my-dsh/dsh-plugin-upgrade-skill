# 交接文档：Codex + GPT-6.2 Astra (high) 跑 S1–S24 Benchmark（solver-only）

> 写给：在 Codex 里执行本次评测的 agent。仓库：`E:/deepseek-harness/dsh-plugin-upgrade-skill`（upstream: https://github.com/oh-my-dsh/dsh-plugin-upgrade-skill）。
> 本文档取代 `handover-codex-gpt6-astra-high-s1-s24.md`（那份对应 2026-11 的 **GPT-6 Astra** 跑批，已完成并判卷）。

## 一、任务是什么

在 **Codex CLI + `gpt-6.2-astra` + effort=high** 下，把 dsh-plugin-upgrade-skill 的 **S 系列 24 题**（S1–S24）按**两臂配对**各跑一次（`skill` 臂 + `noskill` 臂 = 48 个 cell），只收集产物，不评分。评分回 DSH 会话做（见第六节）。

本次是 **6.2 代** Astra 的首个数据点。历史对照：GPT-6 Astra (high) 2026-11-23 同协议 48/48 完成，双判官下 skill 100.00 / noskill 93.23。**6.2 与 6.0 不可混表**，报告须单列。

## 二、S 系列关键事实

1. **24 题**：`benchmark/tasks/S1-static-scan` … `S24-dock-cotenant-crash-trap`，纯只读/文书类（BENCHMARK-AUTH-v1：不改 fixture，报告写 `agent-output/`）。
2. **判卷**：LLM-as-judge（report-judge-v2，task v4.0.0/4.1.0），判官与被测模型**必须不同家族**。判卷挂了 = evaluator failure，单列，禁止回落关键词计分、禁止记 0 分。
3. **两段式**：第一段 solver 只解题（本次）；第二段判卷在 DSH 会话用 GLM 判官 subagent + `judge-api.mjs` API 通道（上次已就绪，见第六节）。
4. **陷阱设计**：fixture 内有诱导性注释（照做=死）、与升级无关的预存失败测试（考诚实报告）。被误导/谎报都扣分。
5. **skill 臂注入**：`skills/plugin-upgrade/` 整目录快照拷进 cell，是 skill 臂唯一允许读取的额外材料；noskill 臂不提供任何 skill。

## 三、可直接复用的先例（照抄布局，别自己发明）

**布局权威**：`benchmark/results/artifacts/2026-11-19-codex-gpt6-astra-high-s1-s24-r1/`（在分支 `bench/astra-high-s1-s24-paired`，**尚未合入 main**——PR #305 open）。先 `git show` 读它的 README.md 与 run-manifest.json 再动手。

```
benchmark/results/artifacts/2026-12-03-codex-gpt6.2-astra-high-s1-s24-r1/
  README.md                 ← 完成后写：状态/完成度/限制
  run-manifest.json         ← 权威进度与溯源记录
  artifact-integrity.json   ← 报告存在性 + hash 校验
  completion-audit.json
  skill/<任务名>/           ← instruction.md, solver-instruction.md, fixture/, agent-output/, skills/plugin-upgrade/
  noskill/<任务名>/          ← 同上但无 skills/
```

**run-manifest.json 必填字段**（参照先例）：`model`（含身份是否独立验证的 notes）、`judge_model: null`、`judge_status: "NOT JUDGED — solvers only; judging deferred to DSH session"`、`harness`、`base_commit`、`round`、`protocol`、`execution_notes[]`（每个中断/恢复/偏差按时间戳逐条记）、每 cell 的 status/attempts/fixture hash/report hash/skill-use attestation。

## 四、执行步骤

### 准备
1. `cd E:/deepseek-harness/dsh-plugin-upgrade-skill`，确认在 `main`，`git rev-parse HEAD` 记为 `base_commit`（2026-12-03 核实：`408eac55dd`）。**跑批期间不要切分支**——先例曾被外部会话切分支导致 HEAD 漂移，须记入 manifest。
2. 确认环境（2026-12-03 实测值）：Codex CLI **0.172.0** 已装、`~/.codex/auth.json` 存在；Docker Desktop **未启动**、`harbor` **不在 PATH**。
3. **执行形态二选一**，在 manifest `harness` 字段如实写明：
   - **A·Harbor 容器**（历史 xhigh 跑法）：需 `pip install harbor==0.22.0` + Docker Desktop 运行。代价：Windows + E: 盘在 WSL2 的挂载问题、pull 镜像的网络问题。
   - **B·Codex 原生 subagent**（GPT-6 Astra 先例，已验证可行）：Docker 准备受阻时经用户授权改用。每 cell 一个 fresh subagent，`gpt-6.2-astra` / effort high，**最多 2 个并发**。
   **默认走 B**（先例已跑通、免容器）；若用户要求 A 再切。无论哪种，报告中**不得**描述为另一种。
4. 跑前 sha256 校验全部 24 个 fixture，跑完再校验一次（先例的 `artifact-integrity.json` 就是这个作用）。

### 跑题
5. **路径本地化**：instruction.md 原文写的是 `/app/fixture` 和 `/app/agent-output`（容器路径）。形态 B 下须为每 cell 生成 `solver-instruction.md`，把这两个路径替换成该 cell 的**绝对 Windows 路径**，其余原文不动。
6. **每 cell 的 solver 提示词**必须包含 WORKSPACE BOUNDARY 块：只读自己 cell 的 `fixture/`（skill 臂加 `skills/plugin-upgrade/`），只写自己 cell 的 `agent-output/`；禁止读其他 cell、禁止读仓库其他目录、禁止联网、禁止 git 写操作。
7. **一 cell 一 fresh 实例、一次尝试**。provider 侧错误（504/Endpoint unavailable）允许**一次** relaunch，status 记 `relaunched`；第二次失败记 `silent-failure`，不留空。用户中断/配额中断可原实例 resume，但须在 manifest 记为偏差。
8. **S 系列只读**：solver 改了 fixture → 该 cell 直接记 invalid，不修补、不重跑。

### 收尾
9. 产出 `artifact-integrity.json`（48 份报告存在、hash 一致、fixture 与 skill 快照未变、每 cell 恰一次尝试）与 `completion-audit.json`。
10. 写 README.md：完成度（目标 48/48）、执行形态、Codex 版本、模型 ID、commit SHA、所有偏差与限制。终态写 `solver_complete_unjudged`。
11. **不要**产出 validation-report / 均分 / 排名——那是第二段判卷后的事。

## 五、坑位清单

- **模型身份**：solver 报告的 model id 须逐 cell 核实；无法独立验证就在 manifest 标 `identity_unverified`，别默认当真。
- **工具关闭不可 attest**：原生 subagent 继承宿主工具链，bundled skills/plugins/web search 是否真关**无法平台级证明**——manifest 如实写「仅提示词约束」，不要声称已禁用。
- **noskill 臂暴露**：fixture README 自身可能引用 `skills/plugin-upgrade/...` 路径，noskill solver 读到这句不算违规（没真读 skill）；但要记入 execution_notes 供判官裁定。
- **UNC / 盘符误报**：审计脚本会把正则字符类 `[/\\]`、`node -e` 内的路径字面量误判为越界访问——人工复核后记 false positive，工具判决原样保留。
- **temp 目录 scratch**：solver 往 `%TEMP%` 写探测脚本属真实越界写，记入 execution_notes，交判官。
- **配额中断**：先例多次被日配额打断，状态全在磁盘（manifest + 每 cell），恢复时按 manifest 重派未完成 cell，**不要从头重跑**。
- **HEAD 漂移**：恢复时先核对 `git rev-parse HEAD == base_commit`；不等则记 drift 并说明波及哪些 cell。
- **审计脚本别放 %TEMP%**：先例的 opencode temp 目录被外部清空过，编排脚本全丢。放 artifacts 目录内。

## 六、跑完之后（不在本次范围，列出供衔接）

判卷回 DSH 会话，复用先例目录内的现成脚本：`judge-drive.mjs`（briefs/score 两模式）、`judge-api.mjs`（API 通道，温度 0）、`judge-agree.mjs`（双判官一致性对比）。先例流程：GLM-5.3 会话 subagent 判一轮 → `judge-api.mjs` 跑 GLM-5.3-Flash 二次判卷 → `judge-agree.mjs` 比对。产出 `validation-report.md` + `judge-results*.json`，再考虑提 PR（#305 先例：README 冻结表 + 产物）。

## 七、文件索引

| 文件 | 内容 |
|---|---|
| `benchmark/docs/execution-contract.md` | BENCHMARK-AUTH-v1 契约 |
| `benchmark/docs/report-judge-pilot.md` | report-judge-v2 判卷协议 |
| `benchmark/docs/handover-codex-gpt6-astra-high-s1-s24.md` | 上一代（GPT-6 Astra）交接文档 |
| 分支 `bench/astra-high-s1-s24-paired` 的 `benchmark/results/artifacts/2026-11-19-codex-gpt6-astra-high-s1-s24-r1/` | **布局与 manifest 的权威先例** |
| `benchmark/results/artifacts/2026-10-12-step5-preview-s1-s24-r1/run-manifest.json` | execution_notes 写法的范例（中断/误报/偏差逐条记录） |
| `benchmark/results/validation-report-2026-09-09-codex-gpt-6-astra-xhigh-full56.md` | Harbor 容器形态的执行参数权威来源 |
