# AGENTS.md — 个人助理（Windows + Android 本地优先私人秘书）

## 1. 全局背景与权威文档索引
开发任何模块前，按需查阅以下设计真值（冲突时以主需求与架构方案最新定稿为准）：
- 产品需求主文档：`./个人助理产品需求文档.md`（需求 `01–22`）
- 系统架构与九大防呆契约：`./docs/个人助理架构设计与防呆落地方案.md`
- 手机采集范围与飞书搬家方案：`./docs/双端个人助理组合与飞书迁移方案.md`
- 开源组件选型与源码复核：`./docs/GitHub开源项目选型与架构复核.md`
- M1 工程契约与分步开发手册：`./docs/M1阶段工程契约与Codex投喂提示词手册.md`

## 2. 已锁定技术栈与目录约定
- **Monorepo 结构**：
  - `packages/core`：TypeScript 共享核心（`PersonalAssistantVault` 开放目录读写、`better-sqlite3` 索引与冷重建、`op_id + base_op_id` 因果同步引擎、本土调休/跨时区时间解析器）。
  - `apps/desktop`：Windows 端（`Electron` + `React` + `TypeScript`；壳核分离按需 `React.lazy` 懒加载 1:1 飞书三件套内核：`@blocknote/react` 云文档、`@univerjs/presets` + `exceljs` 电子表格、`TanStack Table/Virtual` 飞书多维表格；纯个人自用无防窥锁/无金额掩码，常驻唤起 `<= 300ms`，`Ctrl+K` 搜索首屏 `<= 500ms`）。
  - `apps/android`：Android 原生端（`Kotlin` + `Jetpack Compose` + `Room` + `AlarmManager` 精确闹钟 + `Jetpack Glance` 小组件 + `TileService` 下拉磁贴截屏速记 + 按需 ML Kit 中文 OCR）。
  - `tools/feishu-probe`：飞书三类真实样本搬家摸底与内链映射工具 + 跨 AI 会话只读转 `PROJECT_BRIEF.md` 生成器。
- **工程产出目录约定**：所有技术/方案 `.md` 落 `docs/`，辅助脚本落 `scripts/`，临时数据落 `scratch/`。未经明确要求，不创建多余说明文档。

## 3. 不可违背的架构红线
1. **真·无库开放逃生舱**：正文存标准 Markdown，表格存 `.xlsx/.csv`，项目节点、多维表格定义、决策覆盖链与记忆墓碑必须同步落盘可读 `.json/.jsonl` 快照；删掉 `.assistant/*.sqlite` 后必须支持从开放目录 100% 冷重建。
2. **提醒因果回执与防诈尸**：严禁使用单调整数版本号覆盖离线并发修改；统一使用 `op_id + base_op_id` 因果链。仅收到手机端 `{ scheduledOpId, actualNotifyTimeMs, scheduleMode: "EXACT" }` 回执后电脑才可显示「手机已精确设好」；并发改期保留分歧；划掉通知绝不自动标为已完成。
3. **命名与权限铁律**：进度证据使用 `E1_DISCUSSED ~ E5_ACCEPTED`（绑定具体项目节点与产物哈希）；行动权限使用 `A1_AUTO / A2_PROPOSE / A3_FORBIDDEN`。精确轨迹、门牌地址、证件图片与原始健康数据锁死 `LOCAL_ONLY`，禁止发往外部云端模型。
4. **代码纪律**：严格按当前投喂步骤（`M1-P1 ~ M1-P5`，含桌面深度优化与飞书三件套换装 `M1-P3.5a / M1-P3.5b`）最小精准实现，不提前编写后续阶段（M2–M4）功能，不添加推测性抽象、冗余兼容层或未经要求的第三方依赖。
