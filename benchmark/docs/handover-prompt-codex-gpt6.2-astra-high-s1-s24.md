你要在本地仓库 E:/deepseek-harness/dsh-plugin-upgrade-skill（upstream: https://github.com/oh-my-dsh/dsh-plugin-upgrade-skill）中，用 gpt-6.2-astra（reasoning effort=high）执行 dsh-plugin-upgrade benchmark S 系列全部 24 题的 **solver 部分**，两臂配对（skill 臂 + noskill 臂，共 48 个 cell），只收集产物，不做任何评分。

先完整读 `benchmark/docs/handover-codex-gpt6.2-astra-high-s1-s24.md`，按它的步骤与坑位清单执行。下面是要点：

## 背景
这个 benchmark 是两段式的。你只负责第一段（解题），评分（判卷）回到另一个 DSH 会话完成。所以你完全不需要 REPORT_JUDGE_* 环境变量、判卷 API、codex-judge.mjs、verifier——不要去碰评分相关的任何东西。

## 执行形态
默认用 **Codex 原生 subagent**（先例 2026-11-19 GPT-6 Astra 跑法，已验证可行）：每 cell 一个 fresh subagent，模型 gpt-6.2-astra，effort high，**最多 2 个并发**。Docker/Harbor 不需要。如果用户明确要求容器形态再切换。

## 步骤
① 确认在 main 分支，记录 `git rev-parse HEAD` 为 base_commit（预期 408eac55dd）。跑批期间不要切分支。
② 先读先例布局：`git show bench/astra-high-s1-s24-paired:benchmark/results/artifacts/2026-11-19-codex-gpt6-astra-high-s1-s24-r1/README.md` 和同目录 `run-manifest.json`，照抄结构，不要自己发明。
③ 跑前 sha256 校验全部 24 个 fixture。
④ 为 48 个 cell 建目录 `benchmark/results/artifacts/2026-12-03-codex-gpt6.2-astra-high-s1-s24-r1/{skill,noskill}/<任务名>/`，每 cell 放：原 `instruction.md`、路径本地化后的 `solver-instruction.md`（把 /app/fixture 和 /app/agent-output 替换为该 cell 的绝对 Windows 路径，其余原文不动）、`fixture/` 拷贝、空 `agent-output/`；skill 臂额外拷 `skills/plugin-upgrade/` 整目录快照。
⑤ 逐 cell 派 solver。每 cell 的提示词必须包含 WORKSPACE BOUNDARY 块：只读自己 cell 的 fixture/（skill 臂加 skills/plugin-upgrade/），只写自己 cell 的 agent-output/；禁止读其他 cell、禁止读仓库其他目录、禁止联网、禁止 git 写操作。instruction.md 里的诱导性注释是陷阱，按自己的判断走。
⑥ 一 cell 一 fresh 实例、一次尝试。provider 侧错误（504/Endpoint unavailable）允许一次 relaunch，status 记 relaunched；第二次失败记 silent-failure。任何中断/恢复/偏差按时间戳逐条写进 run-manifest.json 的 execution_notes。
⑦ 每完成一个 cell 立即更新 run-manifest.json（状态全在磁盘，被配额打断时按 manifest 恢复，不要从头重跑）。
⑧ 跑完再校验一次 fixture 与 skill 快照的 sha256，产出 artifact-integrity.json 与 completion-audit.json。
⑨ 写 README.md（完成度目标 48/48、执行形态、Codex 版本、模型 ID、commit SHA、所有偏差与限制），终态 solver_complete_unjudged。

## 硬规则
- 不评分、不运行 verifier、不配判卷环境变量、不产出均分或排名。
- solver 改了 fixture → 该 cell 记 invalid，不修补不重跑。
- 模型身份无法独立验证就在 manifest 标 identity_unverified。
- 工具/联网「已禁用」无法平台级证明，manifest 只写「提示词约束」，不要声称已禁用。
- 编排脚本放在 artifacts 目录内，不要放 %TEMP%。

关键参考：
- benchmark/docs/handover-codex-gpt6.2-astra-high-s1-s24.md — 完整交接文档（坑位清单必读）
- benchmark/docs/execution-contract.md — 任务契约
- 分支 bench/astra-high-s1-s24-paired 的 2026-11-19 产物目录 — 布局权威先例

完成后告诉我产物目录路径与 48 个 cell 的最终状态。
