# 安卓随身端（M1-P4）移动端 UI 大减法同源重构与转原生落地方案

2026 年 12 月 14 日 · 待优化源码位置：[apps/android/ui-preview/](file:///d:/AI%20lianxi/个人助理/apps/android/ui-preview) · 对标桌面真值：[apps/desktop/src/](file:///d:/AI%20lianxi/个人助理/apps/desktop/src)

---

## 一、推进节奏（`M1-P4a` 极简 UI 同源定型 ➔ `M1-P4b` 原生 Kotlin/Compose 与闹钟底座）

由于本机当前未安装 Android Studio / Android SDK，为保证你能直接在浏览器一眼看清并点验“大减法后清爽顺手、且与电脑端 1:1 匹配”的移动端效果，我们将 `M1-P4` 拆为两小步交给 Codex：

| 步骤 | 交付目录 | 核心任务 |
| :--- | :--- | :--- |
| **`M1-P4a`（当前投喂）** | `apps/android/ui-preview/` | 基于已放入的 AI Studio 源码做**大减法重构 + 与电脑端 `apps/desktop` 1:1 同源对齐**：清理无效依赖、砍掉顶部 5 场景测试台与全部工程术语、收起卡片平铺按钮、改为底部常驻一句话万能输入栏、对齐 `今天 / 收集流 / 资料（项目+飞书三件套同源目录树） / 管家（往来/账本/抽屉）` 四栏及共享样本数据，支持本地一键打开浏览器预览。 |
| **`M1-P4b`（UI 确认后投喂）** | `apps/android/` | 严格按 `M1-P4a` 定型的极简 UI 1:1 编写原生 `Kotlin + Jetpack Compose + Glance + TileService` 界面，接通 `Room`、`AlarmManager`（`EXACT` + `ackSeq` 真实回执）、`Android Keystore`、`OkHttp`（局域网 WebSocket + WebDAV 加密快递柜逐字节互通）与放电态按需 `ML Kit` 中文 OCR。 |

---

## 二、`M1-P4a` 核心重构契约（Codex 必须逐条落实的减法与对齐清单）

1. **修复并净化 `package.json` 与工作区接入**：
   - 现有 `apps/android/ui-preview/package.json` 含 AI Studio 导出的无效版本号（如 `typescript: "^7.0.2"`、`@google/genai: "^2.4.0"`）及无用包（`express`、`dotenv`、`motion`、`autoprefixer`、`tsx`）；
   - 必须将其改为 `"name": "@assistant/mobile-preview"`，加入根目录 `pnpm-workspace.yaml`，依赖版本严格复用 `apps/desktop/package.json` 已锁定的本地版本（`react: 19.3.1`、`react-dom: 19.3.1`、`lucide-react: 1.91.0`、`@tailwindcss/vite: 4.3.3`、`tailwindcss: 4.3.3`、`@vitejs/plugin-react: 6.1.1`、`vite: 8.4.2`、`@assistant/core: workspace:*`）；
   - **Vite 浏览器打包防呆**：复用时间解析时直接从纯前端安全子模块 `@assistant/core/src/time` 导入 `parseChineseTime`（**严禁导入含 `better-sqlite3 / ws` 的 `@assistant/core` 根入口**）。
2. **砍掉 70% 视觉噪音与全部工程黑话**：
   - 删除顶部横跨屏幕的“5 大场景测试切换栏”，外层居中仅展示一台干干净净的 `390×844` 手机画布（移动端窄屏下自动铺满全屏）；仅在手机框外右下角保留一个极低调的浅灰小胶囊 `预览：App / 桌面组件 / 截屏浮层`（可选收起）用于查看小组件和下拉磁贴半屏卡；
   - **界面文案零工程术语**：彻底清除 `仅本机 LOCAL_ONLY`、`主动截屏已即时 OCR`、`无掩码`、`切换模拟`、`推荐测试开关`、`SCHEDULE_EXACT_ALARM`、`E5/E4` 英文代码标签及预设测试短语按钮；
   - **零常驻打扰横幅 & 零平铺按钮墙**：权限正常时顶部不显示任何联网/权限横幅；`收集流` 砍掉 3 排筛选栏（仅保留 `待整理 | 全部`）；所有列表行/卡片表面**绝不平铺 3~4 个操作按钮**，一律单击条目弹出干净的轻量底部半屏菜单（Bottom Sheet）执行改期、转文档、改归属或软删（5 秒 Toast 撤销）。
3. **微信式底部常驻「一句话万能输入条」（免弹窗、免选分类）**：
   - 移除原本繁重的“点 `＋` 弹窗 → 选 5 个分类标签”流程；在主界面底部四栏上方常驻一条极简输入胶囊：`[🎙] 随手记件事、一笔账或东西放哪… [📷/发送]`；
   - 与桌面端 `apps/desktop/src/shared.ts` 完全统一 `classify()` 自动分拣规则与 `parseChineseTime` 诚实时间规则：自动分入待办、记账、人脉往来、抽屉库存或速记；模糊时段（如“明晚拿快递”）仅在输入条上方轻巧浮出 `[18:00] [20:00] [21:00]` 点选；无时间表达（如“买五金铰链”）一律存为待安排（`notify_time_ms = null`，绝不瞎编假时间）。
4. **四栏导航、数据结构与演示样本 1:1 对齐电脑端（`apps/desktop`）**：
   - 统一采用桌面端 `apps/desktop/src/ui/types/assistant.ts` 与 `apps/desktop/src/main/examples.ts` 同源的数据结构与中文样本（如「书房书柜改造」、张师傅/林总、三段账、同构文件夹与三件套文件），确保电脑和手机看起来完完全全是同一个私人库：
   - **Tab 1 `今天`**（对标桌面 `TodayView`）：`48px` 极简顶栏（`今天` + `🔍` + 右上角微小同步绿点，点击绿点滑出简洁的「连接我的电脑 + 4 项权限开关」抽屉）；有冲突/待核账单时仅在顶部出 1 张极简二选一拍板卡；待办行仅保留圆润勾选框 + 标题/淡灰项目名 + 右侧等宽时间与小铃铛（勾选关联项目步骤时行内轻柔出现一行 `顺手排下一步？` 输入框，且打通“待办 ⇄ 项目步骤 ⇄ 人脉承诺”三处同步完结）；底部两行默认折叠的 `待安排 (N)` 与 `今日已办结 (N)`。
   - **Tab 2 `收集流`**（对标桌面 `PhoneStreamView`）：顶栏仅 `待整理 | 全部`；时间流清爽展示 15 秒连截组三联缩略图（点图开全屏灯箱）、`▶ 0:14` 语音胶囊 + 转写文本、纯文字速记；点卡片弹底部操作单（`设为待办` / `追加到文档` / `归入项目` / `删除`）。
   - **Tab 3 `资料`**（对标桌面 `ProjectWorkbenchView` + `Sidebar` 目录树与飞书三件套）：
     - 上半区：进行中的项目列表（点进项目：顶部当前节点 + 一行三段账明文 `总价 ¥1,280 · 已付 ¥300 · 待付尾款 ¥980` + `关键结论 | 步骤进度 | 项目资料` 三标签）；
     - 下半区：**与电脑端 `docs/` 1:1 同构的文件夹目录树**，准确区分三件套图标与移动端轻交互：① **云文档 `.md`**（`#3370FF` 蓝文档图标，清爽排版阅读 + 底部固定 `[＋ 在文末补一句现场笔记 / 照片]`）；② **多维表格 Bitable**（松石绿表格图标，移动端清爽记录卡片，点莫兰迪状态胶囊原地切状态、点联系人看名片）；③ **电子表格 `.xlsx`**（翠绿表格图标，`#F5F6F7` 表头与 `#DEE0E3` 网格线的紧凑横滑预览表 + 合计栏）。
   - **Tab 4 `管家`**（对标桌面 `CommitmentsView` + `LedgerView`）：顶部 `往来` | `账本` | `抽屉` 三个平行轻标签秒切——`往来`看谁欠我/我答应谁与联系人电话备忘；`账本`看今日支出汇总、疑似重复账单一行合并与流水；`抽屉`带即时小搜索框秒查家里物品放在哪个抽屉。

---

## 三、分步投喂给 Codex 的提示词

### 第一步提示词（`M1-P4a`）：移动端 UI 大减法重构与电脑端 1:1 同源对齐

```text
请先完整阅读 `AGENTS.md`、`docs/安卓随身端AIStudio前端提示词与转原生方案.md`（重点看第一、二章），并对照桌面端真值 `apps/desktop/src/{shared.ts,bitable.ts,main/examples.ts,ui/types/assistant.ts}` 与待优化移动端源码 `apps/android/ui-preview/`，执行 **M1-P4a：移动端 UI 大减法重构与电脑端 1:1 同源对齐**。

### 核心约束与防呆红线
1. **依赖净化与零额外乱下包**：
   - 将 `apps/android/ui-preview/package.json` 改名为 `"@assistant/mobile-preview"` 并把 `'apps/android/ui-preview'` 加入根目录 `pnpm-workspace.yaml`；
   - 彻底移除 AI Studio 模板残留的 `@google/genai`、`express`、`dotenv`、`motion`、`autoprefixer`、`tsx`、`@types/express` 及不存在的 `typescript: "^7.0.2"`；严格对齐复用根工作区与 `apps/desktop` 已有版本（`react: 19.3.1`、`react-dom: 19.3.1`、`lucide-react: 1.91.0`、`@tailwindcss/vite: 4.3.3`、`tailwindcss: 4.3.3`、`@vitejs/plugin-react: 6.1.1`、`vite: 8.4.2`、`@assistant/core: workspace:*`）；
   - 浏览器端时间解析直接从纯前端模块 `@assistant/core/src/time` 导入 `parseChineseTime`（**严禁在 Vite 前端导入含 `better-sqlite3 / ws` 的 `@assistant/core` 根入口**），绝不破坏根目录既有 `38/38` 测试。
2. **彻底砍掉 70% 视觉噪音与工程后台感**：
   - 删除 `PhoneFrame.tsx` 顶部的 5 大场景测试切换栏！居中仅展示干净的 `390×844` 手机视口（窄屏自动全屏），仅在框外右下角放一个极低调的小胶囊 `预览：App / 小组件 / 截屏浮层`（可随时切看极简桌面小组件与下拉磁贴截屏半屏卡，以及在通知演示里验证“锁屏仅显示 1 项到期提醒 + 划掉通知转待处理绝不误标完成”）；
   - **界面零开发黑话**：全面清除 `LOCAL_ONLY`、`主动截屏已即时 OCR`、`无掩码`、`切换模拟`、`推荐测试开关`、`SCHEDULE_EXACT_ALARM`、`E5/E4` 英文代码名与预设测试短语胶囊；纯个人自用 App 内无任何锁与 `¥***` 掩码；
   - **零常驻干扰条 & 零平铺按钮墙**：权限全开时顶部不显示任何联网或权限横幅；所有列表卡片表面**严禁平铺一排操作按钮**，点击条目才弹出简洁底部半屏抽屉（Bottom Sheet）执行改期、派生待办、追加文档、改项目或软删（配 5 秒撤销 Toast）。

### 具体重构要求（与电脑端 `apps/desktop` 1:1 同源映射）
1. **微信式底部常驻「一句话万能输入条」**：
   - 砍掉原“点 `＋` 弹窗选 5 个分类”的笨重交互；在主界面底部导航上方常驻一条极简胶囊：`[🎙 语音] 随手记件事、一笔账或东西放哪… [📷/发送]`；
   - 复用与桌面端 `apps/desktop/src/shared.ts` 一致的 `classify()` 自动分拣（待办提醒 / 直接入账 / 人脉往来 / 抽屉库存 / 速记）与 `@assistant/core/src/time` 的 `parseChineseTime`：模糊时段（如“明晚拿快递”）在输入栏上方轻浮一行 `[18:00] [20:00] [21:00]` 点选；无时间表达一律进「待安排」（`notifyTimeMs = null`，严禁硬塞 `17:30 / 19:00` 假时间）。
2. **底部 4 栏与桌面端数据结构、目录树及中文样本 1:1 对齐**：
   - 采用与桌面端 `examples.ts` 同源的精选中文样本（书房书柜改造、张师傅/林总、采购三段账、相同的 `docs/` 文件夹与三件套文件、往来承诺、账单与抽屉库存）：
   - **`今天`**（对标桌面 `TodayView`）：`48px` 清爽顶栏（`今天` + `🔍` + 微小同步状态绿点，点绿点开简洁的「连接我的电脑 + 4 项权限开关」抽屉）；有分叉冲突或重复账单时仅浮 1 张极简二选一拍板卡；待办行仅展示勾选框 + 标题/淡灰项目名 + 右侧等宽时间与小铃铛（勾选项目步骤时原地轻浮一行 `顺手排下一步？`，且打通“待办 ⇄ 项目步骤 ⇄ 人脉承诺”三处联动完结）；下方默认折叠 `待安排 · N` 与 `今日已办结 · N`。
   - **`收集流`**（对标桌面 `PhoneStreamView`）：砍掉三层筛选墙，仅留 `待整理 | 全部`；干净展示 15s 连截三联缩略图（点图全屏灯箱）、`▶ 0:14` 语音胶囊 + 转写文字、纯文字速记；点击卡片弹底部操作面板（设为待办 / 追加到文档 / 归入项目 / 删除）。
   - **`资料`**（对标桌面 `ProjectWorkbenchView` + `Sidebar` 资料目录树）：
     - 上半区：进行中的项目卡片（点开看当前焦点步骤 + 一行三段账 `总价 ¥1,280 · 已付 ¥300 · 待付尾款 ¥980` + `关键结论 | 步骤进度 | 项目资料`）；
     - 下半区：**与桌面 `docs/` 1:1 同构的文件夹目录树**，配齐飞书三件套同源图标与移动端轻视图：① 云文档 `.md`（`#3370FF` 蓝图标，清爽排版阅读 + 底部 `[＋ 在文末补一句现场笔记 / 照片]` 真追加）；② 多维表格（松石绿图标，移动端记录卡片，点彩色状态胶囊原地切换状态、点联系人弹名片）；③ 电子表格 `.xlsx`（翠绿图标，`#F5F6F7` 表头紧凑横滑网格预览 + 合计）。
   - **`管家`**（对标桌面 `CommitmentsView` + `LedgerView`）：`往来`（我在等对方/我答应别人 + 联系人电话记录）| `账本`（今日支出汇总 + 疑似同笔一行合并 + 流水）| `抽屉`（`找东西放哪了…` 即时搜索 + 居家物品位置）。
   - **全局 `🔍 搜索`**：同屏极简检索待办、项目、文档/表格、人脉、抽屉物品与收集流（原始流水默认折叠在下方），点击直达对应位置。
3. **验证要求**：
   - 在 `apps/android/ui-preview` 补齐轻量单元测试（验证万能输入分拣与诚实时间解析、三处行动总线同步完结、文档文末追加与多维表状态联动），确保 `pnpm --dir apps/android/ui-preview run lint`（`tsc --noEmit`）、`pnpm --dir apps/android/ui-preview run build` 以及根目录 `pnpm run typecheck` 与 `pnpm run test` 全部零错误通过，并写明本地浏览器预览启动命令后停止汇报。
```

---

### 第二步提示词（`M1-P4b`，待 `M1-P4a` 界面预览满意后投喂）：Android 原生 `Kotlin + Jetpack Compose` 1:1 落地与双端加密闹钟底座

```text
请先完整阅读 `AGENTS.md`、`docs/M1阶段工程契约与Codex投喂提示词手册.md`（第一章同步协议与 P4 章节）、已定型的移动端极简同源参考界面 `apps/android/ui-preview/src/`，并直接对照真值实现 `packages/core/src/{crypto,lan,mailbox,sync,time,reminders}.ts`，在 `apps/android` 实现 **M1-P4b：Android 原生随身端（1:1 还原 `ui-preview` 极简同源界面 + Room + AlarmManager 精确闹钟因果回执 + Glance + TileService + OkHttp 双层加密同步）**。

严格采用纯原生 Kotlin + Jetpack Compose + Room + Glance + AlarmManager + OkHttp，凡参考开源实现须在 `apps/android/THIRD_PARTY_NOTICES.md` 及对应源码头部保留来源、许可证与修改说明：
1. **Compose 界面 1:1 对齐 `apps/android/ui-preview`**：完整还原极简松石绿纸感 4 栏（`今天 / 收集流 / 资料 / 管家`）+ 底部常驻一句话万能输入栏 + 零工程黑话 + 轻半屏操作抽屉 + `QuickSettingsTileService` 半屏截屏速记 + `Jetpack Glance` 桌面小组件。
2. **离线优先 Room 仓库 + 逐字节对齐 `@assistant/core` 的 `OkHttp` 双层同步**：打包共用 `packages/core/src/holiday-cn/{2026,2027}.json`；`Android Keystore` 保护本机 X25519 私钥与 WebDAV 凭据；逐字节对齐 `X25519(SPKI DER Base64) + HKDF-SHA256("personal-secretary/v1/lan" | "mailbox") + AES-256-GCM([12B IV][cipher][16B tag])` 实现同网 WebSocket（`hello` + `seq` RPC `AAD` + 乱序补传 + 原件分块续传去重）与外网 WebDAV 加密快递柜（24B 分片头 + 取走即焚）及换新机 `bootstrap` 3 分钟批量重排闹钟。
3. **`AlarmManager` 真实因果回执与锁屏脱敏防忘事**：同时校验通知与精确闹钟权限，按单调 `ackSeq` 产出真实 `EXACT / INEXACT_FALLBACK / PERMISSION_BLOCKED` 回执；监听重启/更新/权限变更重排；锁屏 `VISIBILITY_PRIVATE` 脱敏，划掉通知记 `DISMISSED_UNRESOLVED` 绝不自动完成；放电态仅对主动分享/磁贴截屏即时运行随包中文 ML Kit OCR 并释放资源。
4. **验证**：补齐 JVM 单元测试（含与 `packages/core` 对齐的加解密与 WebDAV 分片测试向量、权限回执 `ackSeq`、因果分叉合并、15s 连截成组），确保不破坏根目录既有 `pnpm run test`。
```
