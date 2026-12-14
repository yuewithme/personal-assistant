# M1 阶段工程契约与 Codex 投喂提示词手册

2026 年 12 月 13 日 · 对应里程碑：[架构方案 M1](./个人助理架构设计与防呆落地方案.md#五分阶段交付里程碑与接口边界m1--m4) · 需求真值：[个人助理产品需求文档](../个人助理产品需求文档.md)

本手册将 **M1（极速本地底座 + 离线准点提醒因果闭环 + 同网直连/加密快递柜同步 + 微信磁贴截屏速记 + 飞书三类样本摸底 + 一页 `PROJECT_BRIEF.md` 交接小样）** 拆解为 **统一底层数据契约 + 5 条严格递进、最小精准的 Codex 开发提示词（`M1-P1` 至 `M1-P5`）**。

> **投喂流转规范**：请按 `M1-P1 → M1-P5` 顺序**每次只投喂 1 条**给 Codex。每跑完 1 条，回来告诉我“P1 跑完了”，我做精准代码审核并执行本地 `git commit` 存档后，再投喂下一条，确保零返工、零接口错位。

---

## 一、M1 统一工程目录与底层数据/协议契约（P1–P5 共享真值）

### 1. Monorepo 目录契约

```text
d:\AI lianxi\个人助理\
├── AGENTS.md                           # 全局宪章（Codex 自动读取）
├── package.json                        # pnpm workspace 根配置 (Node >= 20, TypeScript strict)
├── pnpm-workspace.yaml                 # 包含 packages/*, apps/desktop, tools/*
├── tsconfig.base.json
├── packages/
│   └── core/                           # @assistant/core：开放目录 Vault、SQLite 引擎、冷重建、时间引擎、OpLog 与双层传输协议
├── apps/
│   ├── desktop/                        # @assistant/desktop：Electron + React + TS + Milkdown（常驻唤起 <= 300ms）
│   └── android/                        # Android 独立 Gradle 工程：Kotlin + Compose + Room + AlarmManager + Glance + TileService
└── tools/
    └── feishu-probe/                   # @assistant/feishu-probe：飞书三类真实样本摸底 & 跨 AI 会话转 PROJECT_BRIEF.md 只读生成器
```

### 2. SQLite 核心表结构契约（`.assistant/index.sqlite` & `oplog.sqlite`）

Windows（`better-sqlite3`）与 Android（`Room`）共享一致的实体语义与同步字段名：

```sql
-- 1. 统一原始记录表（正式资料关联层 vs 手机原始流水层）
CREATE TABLE IF NOT EXISTS records (
  record_uid TEXT PRIMARY KEY,
  source_type TEXT NOT NULL,            -- 'QUICK_NOTE' | 'SCREENSHOT' | 'SHARE' | 'VOICE' | 'CLIPBOARD_PASTE' | 'DESKTOP_INPUT'
  occurred_at_ms INTEGER NOT NULL,
  captured_at_ms INTEGER NOT NULL,
  raw_text TEXT NOT NULL DEFAULT '',
  ocr_text TEXT NOT NULL DEFAULT '',
  ocr_state TEXT NOT NULL DEFAULT 'NONE', -- 'NONE' | 'PENDING_IDLE' | 'DONE' | 'FAILED'
  asset_rel_path TEXT,                  -- 相对 Vault 路径，如 assets/2026/12/img_xxx.png
  audio_rel_path TEXT,                  -- 原始语音兜底文件，如 assets/2026/12/voice_xxx.opus
  group_uid TEXT,                       -- 15 秒内连续截图自动成组 ID
  curation_tier TEXT NOT NULL DEFAULT 'RAW_STREAM', -- 'RAW_STREAM'(次级流水) | 'LINKED_EVIDENCE'(正式挂接资料)
  privacy_scope TEXT NOT NULL DEFAULT 'NORMAL',     -- 'NORMAL' | 'PRIVATE_MASKED' | 'LOCAL_ONLY'
  project_uid TEXT,
  origin_device_id TEXT NOT NULL,
  latest_op_id TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

-- 2. 提醒与待办主表（因果操作链 + 降级态回执 + 本土/跨时区双轨时间）
CREATE TABLE IF NOT EXISTS reminders (
  task_uid TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  detail_note TEXT NOT NULL DEFAULT '',
  project_uid TEXT,
  source_record_uid TEXT,
  event_time_ms INTEGER,                -- 正事发生时刻（如 15:00 开会），无具体时刻为 NULL
  notify_time_ms INTEGER,               -- 计划提醒时刻（如提前20分钟即 14:40）
  lead_minutes INTEGER NOT NULL DEFAULT 0,
  time_anchor_mode TEXT NOT NULL DEFAULT 'FLOATING_WALL_TIME', -- 'ABSOLUTE_INSTANT' | 'FLOATING_WALL_TIME'
  time_zone_id TEXT NOT NULL DEFAULT 'Asia/Shanghai',
  calendar_rule TEXT NOT NULL DEFAULT 'GREGORIAN', -- 'GREGORIAN' | 'CN_WORKDAY_ADJUSTED' | 'LUNAR_LEAP_SAFE' | 'SOLAR_TERM'
  repeat_rule_json TEXT,                -- JSON 重复规则（支持区分“只改这次”与“以后都改”）
  urgency TEXT NOT NULL DEFAULT 'NORMAL', -- 'NORMAL' | 'IMPORTANT_PERSISTENT' | 'HARD_DEADLINE'
  status TEXT NOT NULL DEFAULT 'OPEN',  -- 'OPEN' | 'SNOOZED' | 'DISMISSED_UNRESOLVED' | 'DONE' | 'CANCELED'
  snooze_until_ms INTEGER,
  postpone_count INTEGER NOT NULL DEFAULT 0,
  latest_op_id TEXT NOT NULL,
  base_op_id TEXT,
  conflict_fork_json TEXT,              -- 离线并发改期分叉时保留双方 { opId, baseOpId, notifyTimeMs, deviceId }
  scheduled_op_id TEXT,                 -- 手机端实际排好闹钟对应的 op_id
  actual_notify_time_ms INTEGER,        -- 手机端当前系统闹钟实际生效时间戳
  acked_at_ms INTEGER,                  -- 回执时间戳
  ack_seq INTEGER NOT NULL DEFAULT 0,   -- 手机设备内单调递增排程回执序号（防同毫秒或时钟漂移下旧权限状态回流）
  schedule_mode TEXT NOT NULL DEFAULT 'UNSCHEDULED', -- 'UNSCHEDULED' | 'EXACT' | 'INEXACT_FALLBACK' | 'PERMISSION_BLOCKED'
  updated_at_ms INTEGER NOT NULL
);

-- 3. 项目与决策证据表（支撑 PROJECT_BRIEF.md 投影与冷重建，E1~E5 解耦命名）
CREATE TABLE IF NOT EXISTS projects (
  project_uid TEXT PRIMARY KEY,
  slug TEXT NOT NULL COLLATE NOCASE UNIQUE,
  nodes_json TEXT NOT NULL DEFAULT '[]',
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE' | 'WAITING_NEXT_STEP' | 'PAUSED' | 'COMPLETED'
  current_node_title TEXT NOT NULL DEFAULT '',
  waiting_on TEXT NOT NULL DEFAULT 'ME', -- 'ME' | 'OTHERS' | 'PREP_DRAFT' | 'CHECK_AT_TIME'
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS decisions (
  decision_uid TEXT PRIMARY KEY,
  project_uid TEXT NOT NULL,
  topic_key TEXT NOT NULL,
  statement TEXT NOT NULL,
  evidence_level TEXT NOT NULL,         -- 'E1_DISCUSSED' | 'E2_DECIDED' | 'E3_ARTIFACT_VERIFIED' | 'E4_EXECUTED' | 'E5_ACCEPTED'
  evidence_ref_json TEXT NOT NULL,      -- { sourceFile, lineRange, artifactHash, sessionId }
  status TEXT NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE' | 'SUPERSEDED'
  supersedes_decision_uid TEXT,
  decided_at_ms INTEGER NOT NULL
);

-- 4. 配对设备、密钥吊销与健康心跳表
CREATE TABLE IF NOT EXISTS paired_devices (
  device_id TEXT PRIMARY KEY,
  device_name TEXT NOT NULL,
  platform TEXT NOT NULL,               -- 'WINDOWS' | 'ANDROID'
  public_key_b64 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE', -- 'ACTIVE' | 'REVOKED'
  permissions_health_json TEXT NOT NULL DEFAULT '{}', -- { notifications, exactAlarm, notificationListener, batteryUnrestricted }
  last_seen_at_ms INTEGER NOT NULL
);

-- 5. 因果操作日志表（ATTACH 为 oplog.ops_log，支撑无损合并、连续序号防漏与离线分叉检测）
CREATE TABLE IF NOT EXISTS oplog.ops_log (
  op_id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,            -- 'RECORD' | 'REMINDER' | 'PROJECT' | 'DECISION' | 'MEMORY_TOMBSTONE' | 'DEVICE_STATE'
  entity_uid TEXT NOT NULL,
  base_op_id TEXT,                      -- 前序基线 op_id（新建为 NULL）
  device_id TEXT NOT NULL,
  device_seq INTEGER NOT NULL DEFAULT 0,-- 发送设备内严格连续递增序号（防跨通道直连+WebDAV乱序漏包）
  lamport_clock INTEGER NOT NULL,
  op_type TEXT NOT NULL,                -- 'UPSERT' | 'RESCHEDULE' | 'RESOLVE_CONFLICT' | 'COMPLETE' | 'SNOOZE' | 'DISMISS' | 'CANCEL' | 'ALARM_ACK'
  payload_json TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
);
```

### 3. 开放格式快照与空目录冷重建契约（真·无库逃生舱与半次写入恢复）

每次事务提交或定时快照时，`@assistant/core` 必须同步维护以下人类可读开放文件（删掉 `.assistant/*.sqlite`、甚至遇到进程半次写入崩溃后，执行 `rebuildIndexFromVault(vaultDir)` 必须 100% 幂等恢复关系与安全吊销状态）：
- `vault/operations.jsonl`：根目录可重放因果操作日志（读取时容忍进程崩溃留下的末尾残缺未闭合 JSON 行）；
- `vault/records/YYYY-MM/records.jsonl`：原始记录与图片/语音相对路径引用清单；
- `vault/reminders/active_reminders.json` & `vault/reminders/history_YYYY.jsonl`：全部待办提醒、因果 `latest_op_id`、分叉信息与手机回执状态（冷重建须支持同一 `task_uid` 在两文件过渡态下的幂等覆盖）；
- `vault/projects/<slug>/PROJECT_BRIEF.md`（人类与 AI 通读的一页活交接单）+ `vault/projects/<slug>/timeline.json`（结构化项目与节点状态）；
- `vault/memory/decisions.jsonl`、`vault/memory/tombstones.jsonl` 与 `vault/memory/devices_status.json`（仅持久化配对设备的公钥、名称与 `ACTIVE / REVOKED` 吊销状态；**本机私钥仅存系统凭据库，恢复后若缺本机私钥则要求重新扫码配对，绝不让已吊销旧手机在删库重建后复活**）；
- `vault/docs/*.md`（标准 Markdown 文档正文）与 `vault/assets/YYYY/MM/*`（图片/录音原件）。

### 4. 双端同步帧 JSON 契约（`SyncTransport` 连续收齐水位与乱序补传）

```typescript
export interface AlarmAckPayload {
  taskUid: string;
  scheduledOpId: string;
  actualNotifyTimeMs: number | null;
  scheduleMode: 'EXACT' | 'INEXACT_FALLBACK' | 'PERMISSION_BLOCKED';
  ackedAtMs: number;
  ackSeq?: number; // 手机设备内单调递增排程序号，防止同一操作权限先后变化时旧回执回流
}

export interface SyncEnvelope {
  protocolVersion: 1;
  senderDeviceId: string;
  senderLamportClock: number;
  contiguousPeerSeq: number; // 本端已连续收齐对端的最高 device_seq（严禁仅靠见过的最大时钟当收齐位置）
  missingPeerSeqRanges?: Array<[number, number]>; // 跨直连+WebDAV乱序到达时，显式请求补传的缺失序号区间
  ops: Array<{
    opId: string;
    entityType: string;
    entityUid: string;
    baseOpId: string | null;
    deviceId: string;
    deviceSeq: number;
    lamportClock: number;
    opType: string;
    payloadJson: string;
    createdAtMs: number;
  }>;
  alarmAcks: AlarmAckPayload[];
  permissionsHealth?: {
    notifications: boolean;
    exactAlarm: boolean;
    notificationListener: boolean;
    batteryUnrestricted: boolean;
  };
}
```
- **密码学与字节级线路契约（`packages/core/src/{crypto,lan,mailbox}.ts` 已落地实现，Android 端 `M1-P4` 必须逐字节对齐）**：
  - **身份密钥与派生**：设备密钥对为 `X25519`，公钥统一编码为 `SPKI DER Base64`（`public_key_b64`），指纹 `fingerprint = SHA-256(DER bytes)` 十六进制串；共享密钥通过 `HKDF-SHA256(ikm = X25519(priv, peerPub), salt, info = "personal-secretary/v1/" + purpose, len = 32)` 派生（`purpose` 取 `"lan"` 或 `"mailbox"`）。
  - **AEAD 封包（`seal / unseal`）**：`AES-256-GCM`，二进制布局固定为 `[12B 随机 IV][ciphertext][16B AuthTag]`，附加认证数据 `AAD = UTF-8(context)`。
  - **第一层 `LanDirectTransport`**：mDNS 服务类型 `_personal-secretary._tcp.local`；客户端 WebSocket 握手请求头携带 `x-device-id` 与 `x-public-key`；服务端首帧明文发送 `{ identity: DeviceStatus, nonce: base64(32B) }`，双方以 `salt = nonce, purpose = "lan"` 派生会话密钥；后续 RPC 第 `seq` 轮（从 `0` 递增）请求 `AAD = "request/" + seq`、响应 `AAD = "response/" + seq`；首轮必须走 `{ type: "auth", code?, name, platform }`，同步完 `SyncEnvelope` 后才允许按 `64KB` 分块读写 `assets/` 原件。
  - **第二层 `WebDavEncryptedMailboxTransport`**：远端路径 `/secretary_mailbox/msg_<ts>_<16B随机hex>.bin`，单文件硬上限 `64KB`；二进制布局为 `[32B 随机 HKDF salt][seal(key, [16B batchId][uint32BE index][uint32BE count][UTF-8 SyncEnvelope切片], AAD = JSON.stringify([senderDeviceId, receiverDeviceId]))]`；乱序包须等前序 `device_seq` 全部连续落库推进 `contiguousPeerSeq` 后再发起 `DELETE` 焚毁。

---

## 二、分步投喂给 Codex 的 5 条精准提示词

### 提示词 1（`M1-P1` · 已完成并通过基础验收）：仓库骨架、开放目录与“删库冷重建”存储引擎 + 本土调休/跨时区时间引擎

```text
请先完整阅读根目录 `AGENTS.md`、`个人助理产品需求文档.md`（重点看需求 01-03、07-08、18、21、22）、`docs/个人助理架构设计与防呆落地方案.md`（第二、三章）以及 `docs/M1阶段工程契约与Codex投喂提示词手册.md`（第一章数据契约）。

本次任务仅执行 **M1-P1**：初始化 Monorepo 基础骨架并完整实现 `packages/core` 中的「开放格式目录 + SQLite 存储与空目录冷重建引擎 + 本土调休与跨时区中文时间引擎」。严格保持最小精准实现，禁止提前编写 Electron UI、Android 工程或 M2-M4 业务功能，禁止创建多余的说明文档。

### 具体交付要求
1. **Monorepo 根工程配置**：
   - 创建 `package.json`、`pnpm-workspace.yaml`、`tsconfig.base.json`、`.gitignore`（忽略 `node_modules`、`dist`、`scratch/*`、测试临时目录），配置 TypeScript `strict: true` 与 Vitest 测试运行器。
2. **`packages/core` 存储与真·无库逃生舱引擎**：
   - 按 `docs/M1阶段工程契约与Codex投喂提示词手册.md` 第一章定义的目录树初始化 `PersonalAssistantVault`（含 `docs/`、`sheets/`、`tables/`、`projects/`、`contacts/`、`ledger/`、`assets/`、`records/`、`reminders/`、`memory/`、`inbox_drafts/`、`.assistant/history/`）。
   - 使用 `better-sqlite3` 建立 `.assistant/index.sqlite`（开启 WAL 模式与 FTS5 双层全文索引：区分 `LINKED_EVIDENCE` 正式资料高优检索与 `RAW_STREAM` 原始流水次级检索）及 `.assistant/oplog.sqlite`。
   - 实现因果操作写入与分叉检测器：所有提醒的新建、改期（`RESCHEDULE`）、延后（`SNOOZE`）、划掉通知（`DISMISS`，状态置为 `DISMISSED_UNRESOLVED`，绝不标为 `DONE`）、完成（`COMPLETE`）、取消（`CANCEL`）以及手机排程回执（`applyAlarmAck`）均通过 `op_id + base_op_id` 驱动。当检测到两个不同 `op_id` 基于同一 `base_op_id` 并发改期到不同时间时，不得静默覆盖，必须写入 `conflict_fork_json` 保留双分支并如实保留手机当前实际生效的 `scheduled_op_id` 与 `actual_notify_time_ms`。
   - 实现开放快照同步投影与 **`rebuildIndexFromVault(vaultPath)` 空目录冷重建**：每次写入记录、提醒、项目或决策（`E1_DISCUSSED ~ E5_ACCEPTED` + `supersedes_decision_uid` 覆盖链）时，同步更新对应的开放 `.json / .jsonl` 快照、项目根目录 `PROJECT_BRIEF.md` 以及 `.assistant/history/` 轻量快照。当整个 `.assistant/` 目录被彻底删除后，调用 `rebuildIndexFromVault` 必须能从开放文件 100% 重建 SQLite 状态、因果 ID、分叉信息、项目进度与 FTS5 搜索索引。
3. **`packages/core` 中文口语时间解析与本土调休/跨时区计算引擎**：
   - 中文口语时间提取器（纯确定性规则实现，无须依赖外部大模型）：支持解析
     - 明确日期时刻：“明天下午三点我要给张师傅打电话，问维修进度” → 提取事件标题与 `15:00` 提醒；
     - 正事与提前量分离：“三点开会，提前二十分钟提醒我” → `event_time_ms` 保留 `15:00`，`notify_time_ms` 设为 `14:40`；
     - 模糊时段拦截：“明早记得拿快递” → 若未配置“明早”默认习惯时刻，返回 `{ needsClarification: true, slot: 'MORNING' }`；配置后按习惯时刻落盘并在返回文案中写明具体钟点；
     - 无时刻待安排：“下周有空研究一下相机” → `event_time_ms = null, notify_time_ms = null`，不擅自设闹钟。
   - 本土日历与跨时区计算器：
     - 区分 `ABSOLUTE_INSTANT`（绑定绝对时区时刻，跨时区自动换算当地响铃时间）与 `FLOATING_WALL_TIME`（随设备当前时区浮动的当地墙上时刻）；
     - 内置可离线加载/更新的中国法定节假日与调休补班日历表 JSON（预置 2026-2027 示例表并支持外部 JSON 覆盖），正确计算 `CN_WORKDAY_ADJUSTED`（周日调休补班应触发，周三法定假日应跳过），并支持基础公历重复（区分“只改这次”与“以后都改”）及农历生日（含闰月回退策略）。
4. **最小自检测试（Vitest）**：
   - 编写针对性单元测试覆盖：① 中文时间解析上述 4 类典型句式；② 法定调休补班日与跨时区 `ABSOLUTE_INSTANT` vs `FLOATING_WALL_TIME` 计算；③ 离线并发改期因果分叉保留与 `DISMISS != DONE`；④ 写入记录/提醒/决策后物理删除整个 `.assistant/` 目录，执行 `rebuildIndexFromVault()` 后断言数据、搜索结果与 `PROJECT_BRIEF.md` 100% 一致。
   - 运行测试确保全部通过后即停止，汇报新增文件清单与测试结果。
```

---

### 提示词 2（`M1-P2` · 已完成并通过验收存档）：P1 边界补丁收口 + 双层零云服务器同步引擎（同网直连 + WebDAV 加密快递柜 + 乱序补传与丢机吊销）

```text
请先完整阅读 `AGENTS.md`、`docs/GitHub开源项目选型与架构复核.md`（重点看“P1–P5 按什么顺序接入”中的 P2 及“三个会影响选型的工程细节” 1-3 条）以及 `docs/M1阶段工程契约与Codex投喂提示词手册.md` 第一章最新同步契约，同时检查已落地的 `packages/core/src/{types,database,vault,reminders,snapshots,time,calendar}.ts`。

本次任务在 `packages/core` 内增量完成 **M1-P1 审核收口补丁 + M1-P2 双层零云服务器同步引擎**。保持最小精准改动，不破坏现有 10 条测试，不提前编写 Electron/Android UI 或 M2-M4 业务功能，凡引入第三方包须在 `package.json` 锁定明确版本。

### 具体交付要求
0. **前置收口 M1-P1 代码审核发现的 4 项边界缺陷**：
   - **分叉裁决闭环与回执序号防回流**（`types.ts`、`reminders.ts`、`vault.ts`）：
     1) 当前 `mergeReminder` 一旦产生 `conflict_fork_json` 分叉后缺乏收敛出口——新增 `opType: 'RESOLVE_CONFLICT'`（显式携带被消解的分叉 `resolvedOpIds` 与选定时间），执行后将 `conflict_fork_json` 置回 `null` 并推进唯一新 `latest_op_id`，使 `scheduleState` 退出 `'CONFLICT'`；
     2) 在 `AlarmAckPayload` 与 `reminders` 表增加设备内单调递增 `ackSeq`（`ack_seq`）：同一 `scheduledOpId` 权限先后变化或同毫秒回执到达时，优先按 `ackSeq`（缺省再回退 `ackedAtMs`）拒绝旧回执状态回流。
   - **半次写入崩溃恢复与吊销状态逃生持久化**（`snapshots.ts`、`vault.ts`）：
     1) SQLite WAL 下多库与多快照文件无法作为单一原子事务提交：`readLines` 读取 `.jsonl` 时若末尾最后一行因进程崩溃残缺（`JSON.parse` 失败），须安全忽略该残缺尾行而非炸崩整个 Vault；`vault.ts` 中 `rebuild()` 重放快照与 `operations.jsonl` 时必须支持幂等合并（如 `active_reminders.json` 与 `history_YYYY.jsonl` 过渡态重复 `task_uid`、或重试的 `op_id` 均按最新状态幂等落表，绝不抛 `PRIMARY KEY` 冲突）；
     2) 新增 `memory/devices_status.json`（仅持久化 `paired_devices` 的设备 ID、名称、平台、公钥与 `ACTIVE / REVOKED` 状态，**严禁将私钥写入 Vault 明文目录**）及 `memory/tombstones.jsonl` 的读写与 `rebuild()` 恢复，确保删掉 `.assistant/` 重建后已吊销的旧手机绝不复活（若检测不到本机身份私钥则标记需重新配对）。
   - **中文口语时间解析补齐日常高频句式**（`time.ts`）：
     - 扩充 `parseChineseTime`（可保持纯规则或按复核文档结合 `chrono-node` 简中提取并保留自有“明早/明晚无钟点必追问 + 正事/提前量分离”约束），确保支持：① 时间词在句中（如“我要在明天下午三点给张师傅打电话”）；② `今晚` / `明晚`（如 M1 验收原句“明晚八点复习” → 次日 20:00；仅说“明晚提醒我”无钟点时返回 `{ needsClarification: true, slot: 'EVENING' }`）；③ `周X / 星期X / 下周X`（如“周四两点问能不能包安装”）与 `X月X日/号`；④ `一刻/三刻` 与 `提前半小时/提前X小时(提醒我|叫我)`。
1. **统一同步引擎与连续序号乱序防漏机制（`SyncEngine`）**：
   - 操作生成时为每个 `device_id` 分配严格连续递增的 `device_seq` 写入 `oplog.ops_log`。
   - **防乱序漏包（严禁仅拿见过的最大 `lamport_clock` 当收齐水位）**：同一操作可能经局域网直连和 WebDAV 各到一次，或较新的包先到。按对端设备维护连续收齐水位 `contiguousPeerSeq` 与乱序暂存/缺失区间 `missingPeerSeqRanges`，遇到跳号显式请求补传，按 `op_id` 100% 幂等去重，跨设备合并因果操作后同步刷新本地开放快照与 `PROJECT_BRIEF.md`。
   - 实现 15 秒连截自动成组：在 `saveRecord`（或同步合入）中，若同一 `origin_device_id` 15 秒内连续产生 `SCREENSHOT` 且未显式指定不同 `group_uid` / 不同 `project_uid`，自动归入同一 `group_uid`。
2. **第一层主力：`LanDirectTransport`（同 Wi-Fi / 热点直连）**：
   - 引入 `bonjour-service`（MIT，mDNS 宣告与发现 `_personal-secretary._tcp.local`）、`ws`（MIT，WebSocket 传帧）与 `qrcode`（MIT，生成配对二维码数据/SVG）。
   - **安全配对握手**：二维码载荷仅包含局域网地址列表、一次性短期配对码与公钥指纹（**不直接存放长期共享对称密钥**），手机提交一次性配对码与自身公钥完成 ECDH / X25519 密钥协商后写入 `paired_devices` 并同步导出 `memory/devices_status.json`。
   - 遵循“先传 `SyncEnvelope` 动作与闹钟回执、再分块断点续传 `assets/` 原件（SHA-256 校验，同图只存一份物理文件）”。
3. **第二层外网兜底：`WebDavEncryptedMailboxTransport`（免费 WebDAV 加密快递柜）**：
   - 引入 `webdav`（MIT）+ `node:crypto`（HKDF + `AES-256-GCM`，随机 12B IV + 16B AuthTag），单包上限 `64KB`（超限自动按序分批封包），远端文件名混淆（`/secretary_mailbox/msg_<ts>_<randomHex>.bin`），未配置或断网时静默降级不报错。
   - 对端拉取、验签解密并成功写入本地事务后立即 `DELETE` 远端密文文件。
4. **丢手机一键吊销与换新机全量接力**：
   - 实现 `revokeDeviceAndRotateMailboxKey(deviceId)`：标记 `REVOKED`（同步落盘 `memory/devices_status.json`）并轮换快递柜密钥种子；已吊销设备局域网握手直接拒绝（`403 DEVICE_REVOKED`）且无法解密新信箱包。
   - 实现 `exportActiveBootstrapSnapshot()`：供新配对手机一次性拉取全部未到期提醒与活跃项目摘要，3 分钟内批量重排系统闹钟。
5. **最小自检测试（Vitest）**：
   - 新增测试覆盖：① P1 补丁（`RESOLVE_CONFLICT` 退出分叉、`ackSeq` 拦截旧回执回流、“明晚八点复习 / 周四两点问能不能包安装 / 提前半小时叫我”解析、`operations.jsonl` 末尾残缺行与 `REVOKED` 设备删库冷重建不丢）；② 双 Vault 实例局域网配对、提醒回执与原图续传；③ 模拟直连+WebDAV 乱序跳号到达时的缺失补传与加密信箱取走即焚（断言远端字节无明文）；④ 吊销旧手机后局域网被拒且新信箱密文不可解。
   - `pnpm run typecheck` 与 `pnpm run test` 全绿后停止并汇报。
```

---

### 提示词 3（`M1-P3`）：Windows 极速桌面端（Electron 严格进程隔离、300ms 预热速记、500ms 双层搜索与 Milkdown Crepe）

```text
请先完整阅读 `AGENTS.md`、`个人助理产品需求文档.md`（第二、三、六章）、`docs/GitHub开源项目选型与架构复核.md`（重点看 P3 桌面端选型与 Electron 安全隔离警告）及 `docs/M1阶段工程契约与Codex投喂提示词手册.md`，在 `apps/desktop` 实现 **M1-P3：Windows 极速桌面端**。直接复用已通过验收的 `@assistant/core`，不预加载重型电子表格引擎，不写无关说明文档。

### 具体交付要求
1. **Electron 安全隔离、原生模块 ABI 兼容与壳核分离极速架构（Electron + React + TypeScript + Vite）**：
   - 主进程直接复用 `@assistant/core` 已导出的 `PersonalAssistantVault`、`SyncEngine`、`LanDirectTransport`、`WebDavEncryptedMailboxTransport`、`parseChineseTime` 与 `scheduleState`。本机 `X25519` 身份私钥与 WebDAV 密码通过 Electron `safeStorage`（加密落主进程本地用户数据区，**严禁写入 `PersonalAssistantVault` 目录**）持久化并传入 `new SyncEngine(vault, { privateKey })`。
   - **原生模块 ABI 保护红线**：引入 Electron 时注意 `better-sqlite3` 原生绑定在 Node（Vitest）与 Electron 主进程间的 ABI 兼容性——交付时既要保证 Electron 主进程正常打开 SQLite，**也绝不能破坏根目录 `pnpm run test`（`@assistant/core` 的 17 条 Vitest 测试必须继续全绿）**。
   - **安全红线（严禁照搬部分 `electron-vite` 模板开启 `nodeIntegration` 的危险子窗口写法）**：主窗口与速记子浮窗**必须全部强制设置 `contextIsolation: true, nodeIntegration: false, sandbox: true`**，仅通过类型安全的 `contextBridge` Preload 白名单暴露明确业务动作（绝不向渲染进程裸露通用 `fs` / `ipcRenderer`）。
   - 系统托盘常驻 + 两个独立全局快捷键：
     - 快捷键 A（随手交代建提醒，调用 `@assistant/core` 的 `parseChineseTime`）与快捷键 B（极速学习速记胶囊）：启动时预创建隐藏轻量浮窗，按下快捷键**唤起至输入框获焦 `<= 300ms`**；回车保存后**自动隐藏并将系统焦点归还给唤起前的原活动窗口**。
     - 支持“半句话”90 秒焦点上下文双轨制：最近 90 秒内查看过唯一明确项目/文档时自动预选归属并留 10 秒「撤销/改归属」轻提示；有多个候选项目时弹二选一胶囊，绝不盲猜。
   - 关闭主窗口时销毁重渲染视图、仅留托盘与预热浮窗控制常驻内存。
2. **完整工作台视图（熟悉目录感 + 真实排程回执 + 分叉裁决）**：
   - **左侧边栏**：收藏、最近使用、`docs/` 目录树、项目列表（可直读项目 `PROJECT_BRIEF.md`）、底部「设备配对 & 系统体检卡」。
   - **今日与待办面板**：直接对接 `@assistant/core` 的 `scheduleState(reminder)`，醒目区分：`已记录，等手机同步` / `手机已精确设好（附实际响铃时刻）` / `手机仅近似排程（权限降级）` / `手机通知被禁` / `已响铃待处理（划掉未完成）` / **`两端离线改期冲突（并排展示双分支时间与手机当前排程，点一下触发 RESOLVE_CONFLICT 裁决）`**。
   - **记录时间流与按需懒加载 `@milkdown/crepe`（或 `@milkdown/core`）**：
     - 时间流按日期/来源/项目筛选速记、`.opus` 原音播放与截图原图（同一 `group_uid` 的 15 秒连截组聚合展示），支持一键追加进指定 Markdown 文档或派生待办（保留双向锚点）；
     - 仅在打开文档视图时动态 `import()` 加载 Milkdown 编辑 `vault/docs/*.md`（相对路径加载 `assets/` 图片，`chokidar` 监听外部修改，若本地有未保存改动遇外部修改则并列提示防静默覆盖），支持划词建待办。
3. **`Ctrl+K` 500ms 双层搜索、默认掩码防窥与系统体检页**：
   - `Ctrl+K` 搜索首屏 `<= 500ms`：顶部优先展示 `LINKED_EVIDENCE`（正式文档/项目/决定/提醒），`RAW_STREAM`（未归类手机截图 OCR 与流水）收在下方折叠分组；关闭搜索后光标回到原段落。
   - **防社死三保险**：敏感备注与金额区域**平时默认折叠/`¥***` 掩码显示（点击或快捷键临时显影 15 秒自动恢复）** + 顶栏一键「全局防窥锁」 + 多显示器复制/投影模式变化自动上锁。
   - **设备配对与系统体检页**：渲染 `LanDirectTransport` 一次性配对二维码、最后握手时间、手机四大权限绿灯状态、WebDAV 加密快递柜配置（凭据经 Electron `safeStorage` 加密存 Windows 系统凭据库，绝不写进 Vault 明文）、空间占用与「一键吊销旧手机密钥」按钮。
4. **最小验证**：
   - 确保 `pnpm --filter @assistant/desktop typecheck` 与 `build` 零错误通过，补齐主进程 IPC 与状态映射核心单元测试，写明本地启动命令后停止汇报。
```

> **桌面端后续增量定稿说明（`M1-P3.5a` + `M1-P3.5b`）**：M1-P3 底座完成后，桌面前端全面升级为「纯个人自用无锁无掩码 + 11 条顺手大逻辑闭环 + 1:1 飞书三件套专业开源内核（`@blocknote/react` + `@univerjs/presets` + `TanStack Table/Virtual`）」，具体契约与分步投喂提示词以 `./桌面前端代码审核与优化接入方案.md` 为准，完成后继续下方 `M1-P4` 与 `M1-P5`。

---

### 提示词 4（`M1-P4`）：Android 原生随身端（参考三组开源实现 + 精确闹钟因果回执 + Glance 小组件 + 合规磁贴截屏速记）

```text
请先完整阅读 `AGENTS.md`、`个人助理产品需求文档.md`、`docs/双端个人助理组合与飞书迁移方案.md`（第一至三章）、`docs/GitHub开源项目选型与架构复核.md`（重点看“可以直接放进 P1 的数据”“最值得取代码的六个位置”前 3 项及 P4 手机端权限边界说明）与 `docs/M1阶段工程契约与Codex投喂提示词手册.md` 第一章最新同步协议，在 `apps/android` 实现 **M1-P4：Android 原生随身端**。

严格采用纯原生 Kotlin + Jetpack Compose + Room + Glance + AlarmManager + OkHttp，不引入跨平台框架，不提前编写 M3 支付通知自动记账或后台网页抓取。凡参考开源实现（Super Productivity MIT / Android 官方示例 Apache-2.0 / Google ML Kit 示例 Apache-2.0 / holiday-cn MIT），必须在 `apps/android/THIRD_PARTY_NOTICES.md` 及对应源码头部规范保留来源仓库、许可证与修改说明。

### 具体交付要求
1. **离线优先 Room 仓库、共享调休表与 OkHttp 双层同步客户端**：
   - 参考 Android 官方 Now in Android 离线优先仓库分层，建立与 `@assistant/core` 完全对齐的 Room 表（含 `device_seq`、`ack_seq`、`conflict_fork_json`、`group_uid`）及本地原件目录；打包共用 `packages/core/src/holiday-cn/{2026,2027}.json` 法定调休数据（未覆盖年份提示“调休表待更新”）。电脑关机时，手机速记、建提醒、本地检索与闹钟触发 **100% 独立闭环**。
   - 使用 `OkHttp`（Apache-2.0）及标准 `X25519 + HKDF-SHA256 + AES-256-GCM` 逐字节对齐 `packages/core/src/{crypto,lan,mailbox}.ts`（详见手册第一章第 4 节二进制与 AAD 规范）同时实现：① 同 Wi-Fi / 热点下扫码握手配对（私钥与 WebDAV 凭据存入 `Android Keystore`，绝不明文落盘）及 WebSocket `SyncEnvelope` 双向同步（携带 `x-device-id` / `x-public-key` 头，维护 `contiguousPeerSeq` 与 `missingPeerSeqRanges` 乱序补传，先传动作回执再分批续传图片/`.opus` 录音）；② 外网下通过 `OkHttp` 自定义 WebDAV 方法（`PROPFIND/PUT/GET/DELETE`）按 `[32B salt][seal(24B分片头+切片)]` 格式收发 `<64KB` 密文小纸条并在前序连续落库后焚毁；③ 新手机扫码后调用 `bootstrap` RPC 拉取未到期提醒 3 分钟内批量重排全部本地闹钟。
2. **`AlarmManager` 精确闹钟引擎、重启/授权恢复与带 `ackSeq` 因果回执**：
   - 参考 `Super Productivity`（MIT）的 `ReminderNotificationHelper`、`BootReceiver`、`ExactAlarmPermissionReceiver` 的权限分支与重排时机，但必须做三项关键改造：
     1) 存储全部走本地 Room，按稳定 `taskUid` 覆盖更新/取消 `PendingIntent` 杜绝双响，异常严禁伪报成功；
     2) 同时核对 `NotificationManager.areNotificationsEnabled()` 与 `AlarmManager.canScheduleExactAlarms()`，如实产出 `EXACT` / `INEXACT_FALLBACK` / `PERMISSION_BLOCKED`；
     3) 每次排程或权限状态重排时递增设备内单调 `ackSeq`，生成 `{ taskUid, scheduledOpId, actualNotifyTimeMs, scheduleMode, ackedAtMs, ackSeq }` 写入同步队列，防止旧权限状态回流覆盖新状态。
   - 监听 `BOOT_COMPLETED`、`MY_PACKAGE_REPLACED` 与 `ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED` 立即重排未到期闹钟。
   - 锁屏脱敏通知：设 `VISIBILITY_PRIVATE` + 脱敏 `publicVersion`（未解锁仅显示“个人秘书 · 1 项到期提醒”），解锁后展示详情、原图预览及「完成」「10 分钟后」「改时间」广播操作；**划掉通知（`DeleteIntent`）仅记为 `DISMISSED_UNRESOLVED`，绝不自动标为完成**。
3. **四栏主界面 + Glance 小组件 + 微信合规投喂三件套 + 放电态 OCR 节流阀**：
   - 底部四栏：`今天`（到期与待办、并发分叉裁决提示、顶部权限缺口一键跳转修复横幅）、`记录`（速记/原音回放/15 秒连截组，区分「仅手机可见 / 待同步 / 电脑已存」）、`资料`（离线 `PROJECT_BRIEF.md` 与 Markdown 轻阅读/文末追加图文）、常驻 `＋`。
   - **Jetpack Glance 小组件**（参考 Android 官方 `ListGlanceWidget.kt`，Apache-2.0）：将勾选回调改为携带 `taskUid + latestOpId` 调统一 Room 完成动作并刷新 Widget；集成「说一句」「速记」「粘进来（仅用户主动点击时读取一次剪贴板解析聊天安排/单号，绝不后台静默读）」「临时闭眼 1 小时（期间暂停相册等自动采集，已排硬闹钟照常响，到期自动恢复）」。
   - **系统分享与下拉磁贴真实权限边界**（遵循 Android 14/15 规范）：接收 `ACTION_SEND / ACTION_SEND_MULTIPLE`；实现下拉控制中心 `QuickSettingsTileService`（「截屏并交代」——**不承诺无感后台静默截微信画面**，点击磁贴立即收起面板并弹出半屏速记浮层：一键拾取最近 60 秒刚截的系统截图或调起图片选择/用户授权的单次截屏会话 + 语音/文字交代）；15 秒内连续进入的截图自动归入同一 `group_uid`。
   - **放电态 OCR 节流阀**（参考 Google `mlkit` 示例，Apache-2.0，去掉调试明文日志，使用随包中文模型 `text-recognition-chinese`）：放电态**仅对主动分享、磁贴拾取或截屏 60 秒内关联了速记的图片即时识别并释放识别器资源**；其余媒体标 `PENDING_IDLE` 交由 `WorkManager(requiresCharging = true, requiresDeviceIdle = true)` 或回电脑识别。
4. **最小验证**：
   - 编写 JVM 单元测试覆盖：闹钟权限分支与 `ackSeq` 回执构建、离线因果合并与分叉、15 秒连截成组、锁屏脱敏通知构建；若本机有 Android SDK / Gradle 环境则跑通 `:app:testDebugUnitTest` 与编译检查（若无 SDK 则确保 Gradle 版本目录、Manifest 权限与 Kotlin 源码完整自洽并写清验证命令）。
```

---

### 提示词 5（`M1-P5`）：飞书三类样本搬家摸底器 & 跨 AI 会话只读转 `PROJECT_BRIEF.md` 小样（吸收三组开源解析改造）

```text
请先完整阅读 `AGENTS.md`、`docs/双端个人助理组合与飞书迁移方案.md`（第四章）、`docs/GitHub开源项目选型与架构复核.md`（重点看“最值得取代码的六个位置”中 P5 的三项源码复核建议、P5 推荐依赖及许可记录规范）与 `docs/M1阶段工程契约与Codex投喂提示词手册.md`，在 `tools/feishu-probe` 实现 **M1-P5：飞书三类真实样本搬家摸底器 & 35 号场景会话转 `PROJECT_BRIEF.md` 只读小样**（同时在 `apps/desktop` 留按需调用入口，严禁在桌面启动时预加载）。

凡借鉴开源解析逻辑（`longbridge/feishu-pages` MIT / `kandotrun/chatgpt-export-to-supermemory` MIT / `HizTam/codex-history-viewer` MIT），须在包内 `THIRD_PARTY_NOTICES.md` 与对应文件头登记仓库、Commit、许可证与修改点。

### 具体交付要求
1. **飞书三类真实样本迁移摸底与内链重写器（`feishu-migrator-probe`）**：
   - 按需引入轻量明确依赖：`@larksuiteoapi/node-sdk`（MIT，可选只读 OpenAPI）、`exceljs`（MIT）、`csv-parse`（MIT）、`fflate`（MIT，解压 `.base`/附件 ZIP 时**必须先校验条目数量、解压后总字节上限与目标相对路径，严防 Zip Bomb 与 Zip Slip 目录穿越**），遇到 `.docx` Word 样本时按需接 `mammoth`（BSD-2-Clause）。所有源导出文件 **100% 只读保留**，转换只写本地副本。
   - **吸收 `longbridge/feishu-pages` 块转换思路并修正其 Wiki 漏表缺陷**：
     1) 支持扫描本地导出目录或只读 OpenAPI 拉取「云空间文件夹」与「知识库 Wiki」两套节点树；**注意修正上游 `wiki.ts` 只保留 `doc/docx` 的缺陷——必须完整保留 `doc`、`docx`、`sheet`、`bitable`、`file` 等全部节点建立 `feishu_token -> 本地相对路径/对象 ID` 全局映射表**；
     2) 扫描识别飞书批量下载产生的 `.url` 假文件，显式标为 `缺失实体（仅在线快捷方式，未完成搬家）`；
     3) 递归转换文档块：图片 token 映射到本地 `assets/` 相对路径，高亮块/折叠块转为可读 `:::callout` 容器，画板/思维笔记保留 `.svg/.png` 快照引用，并将文档与表格内指向已迁入对象的 `feishu.cn/...` 互链**批量重写为本地相对路径双向链接**（原链接留存 Frontmatter，未迁入外部链接打标 `[外部飞书在线链接]`）；
     4) `.xlsx` 核对（`ExcelJS`）：提取各工作表公式字符串与原缓存值并写副本比对（同时生成桌面端 `M1-P3.5b` Univer 可直接打开的同名 `.sheet.json` 快照），单列图表、浮动附件或不支持公式差异；
     5) `.base` / 多维表格导出包摸底：保留 `.base` 原生备份，解析表、字段、稳定记录 ID、关联与附件映射，生成本地开放快照（桌面端可直接打开的 `*.bitable.json` + `*.csv`），并将所有历史自动化规则强制标记为 `默认禁用，待人工确认触发条件后开启`。
   - 输出结构清晰的《飞书迁移样本核对与差异清单.md》（按目录统计源数量、已可编辑、仅可查看、需手工重建与缺失原因）。
2. **跨 AI 会话只读生成 `PROJECT_BRIEF.md` 小样（35 号场景，吸收两组开源解析防呆）**：
   - **ChatGPT 导出只读解析**（参考 `chatgpt-export-to-supermemory` MIT，改用 `node:fs` 纯本地读取，移除任何远端请求）：从 `current_node` 沿 `parent` 回溯并做环路检测，仅提取用户输入与最终可见回复；**修正上游找不到分支时平铺全图的缺陷——若 `current_node` 缺失或父链断裂，显式标记“分支不完整/需指定分支”，绝不把废弃平行分支混入有效上下文**。
   - **Antigravity 会话只读解析**（参考 `codex-history-viewer` MIT 的文件大小上限、JSON 嵌套深度、路径校验与逐行容错）：**修正上游依赖前置步骤清单、空清单直接返回的限制——编写独立只读入口直接读取获准会话 `.jsonl`**，仅提取用户输入、对外公开回复与可核验产物路径，严格过滤内部推理、工具输出噪音与非公开字段。
   - **统一交由 `@assistant/core` 规则收敛输出**：
     - 核查本地磁盘目标文件与章节真实性以定级 `E1_DISCUSSED ~ E5_ACCEPTED`（只有方案文稿绝不虚报已执行/已上线，聊天报价绝不入账）；
     - 通过 `supersedes_decision_uid` 过滤已被本人纠正的早期作废说法（如保留最新“同一手机号双独立应用”，将早期“两个手机号”压入底部已作废折叠区）；
     - 强制经过本地正则脱敏管道（拦截 API Key、Token、密码、银行卡号、手机号及 `LOCAL_ONLY` 私密路径），输出可预览的 `PROJECT_BRIEF.md`。
3. **最小自检测试（Vitest）**：
   - 构造夹具验证：① 含 `.url` 假文件、包含 `sheet/bitable` 节点的 Wiki 树与跨文档 `feishu.cn` 互链重写、Zip Slip 恶意路径拦截、带跨表公式 `.xlsx` 核对报告；② ChatGPT 多分支会话（仅取 `current_node` 有效链 + 断链告警）与 Antigravity `.jsonl` 会话（含早期说法被后续纠正 + 本地真实存在文件定级 `E3_ARTIFACT_VERIFIED` + 模拟密钥脱敏），断言输出的 `PROJECT_BRIEF.md` 准确无误且不含作废决定与明文密钥。
   - `pnpm run test` 与类型检查全部通过后停止汇报。
```
