import type { AssistantStateSnapshot } from '../ui/services/assistantService'
export function examples(): AssistantStateSnapshot {
  return {
    demo: true, deviceHealth:{connected:false,connectionLabel:'',permissions:[]},
    decisions:[],restTray:[],todos:[],streamItems:[],
    recentProjectIds: ['proj-bookcase', 'proj-m1'],
    recentFileIds: ['file-bookcase-compare', 'file-bookcase-bitable', 'file-budget-xlsx', 'file-bookcase-plan'],
    projects: [
      {
        id: 'proj-bookcase',
        name: '书房书柜改造',
        status: 'waiting',
        statusColor: 'amber',
        summaryText: '已走过 4 步 · 当前节点：发尺寸图给师傅 · 正在等对方周三 15:00 回复',
        currentNodeTitle: '发尺寸图给师傅并确认玻璃门防尘槽位',
        waitingHint: '正在等张师傅周三 15:00 回复改图',
        starred: true,
        lastVisitedAt: '刚刚',
        procurement: {
          totalQuote: 1280,
          paidDeposit: 300,
          remainingBalance: 980,
          balanceTriggerNote: '绑定在“安装验收”通过后提醒支付',
        },
        steps: [
          {
            id: 'step-bc-1',
            index: 1,
            title: '实测书房北墙净宽与插座离地高度',
            status: 'done',
            ownerMode: 'self',
            ownerLabel: '我来做',
            completedAt: '12月08日 19:20',
            resultNote: '北墙净宽 1840mm，左下双五孔插座中心离地 320mm、距左墙 285mm，已拍照存档。',
            evidences: [
              { id: 'ev-1', label: '墙面插座实测原图', type: 'photo', targetFileId: 'file-bookcase-plan', hash: 'sha256:4a8b19e2' },
            ],
          },
          {
            id: 'step-bc-2',
            index: 2,
            title: '筛选三家本地木作报价与板材环保等级',
            status: 'done',
            ownerMode: 'secretary_prep',
            ownerLabel: '秘书备料 + 我拍板',
            completedAt: '12月10日 21:05',
            resultNote: '淘汰全开放式积灰方案；选定无醛级多层实木 + 极窄铝框长虹玻璃门，张师傅报价 ¥1,280 最透明。',
            evidences: [
              { id: 'ev-2', label: '书柜报价对比文档', type: 'doc', targetFileId: 'file-bookcase-compare', hash: 'sha256:9f4a21c8' },
            ],
          },
          {
            id: 'step-bc-3',
            index: 3,
            title: '支付测量与备料订金并锁定五金型号',
            status: 'done',
            ownerMode: 'self',
            ownerLabel: '我来做',
            completedAt: '12月11日 14:12',
            resultNote: '已微信转账订金 ¥300，约定使用百隆阻尼铰链，尾款 ¥980 验收无划痕后结清。',
            evidences: [
              { id: 'ev-4', label: '订金转账凭证 · 账本已绑定', type: 'quote', hash: 'sha256:7c2d08f1' },
            ],
          },
          {
            id: 'step-bc-4',
            index: 4,
            title: '发最终插座避让尺寸图给张师傅，确认玻璃门改图',
            status: 'current',
            ownerMode: 'waiting_other',
            ownerLabel: '等别人 · 张师傅',
            contactId: 'person-zhang',
            contactName: '张师傅',
            followUpTime: '周三 15:00',
            resultNote: '已发送带插座开孔坐标的第二版草图，待师傅回传生产加工简图。',
            evidences: [
              { id: 'ev-5', label: '书柜方案（第二版定稿）', type: 'doc', targetFileId: 'file-bookcase-plan', hash: 'sha256:e31b77a9' },
            ],
          },
        ],
        briefItems: [
          {
            id: 'br-1',
            tier: 'E5_ACCEPTED',
            statement: '北墙净宽 1840mm × 高 2400mm × 深 350mm，左下插座位置 285mm/320mm 已现场复尺验收。',
            date: '12月08日',
            artifactRef: '书柜方案文档 第 1 节',
            fileHash: 'sha256:4a8b19e2',
          },
          {
            id: 'br-2',
            tier: 'E4_EXECUTED',
            statement: '已向张师傅（138-****-4920）支付订金 ¥300，锁定百隆阻尼铰链与 18 毫米多层实木板。',
            date: '12月11日',
            artifactRef: '书柜商家比价与预订台账 #1',
            fileHash: 'sha256:7c2d08f1',
            containsSensitive: true,
            desensitizedStatement: '已向定制木作师傅（[手机号已脱敏]）支付订金 ¥300，锁定百隆阻尼铰链与 18 毫米多层实木板。',
          },
          {
            id: 'br-3',
            tier: 'E3_ARTIFACT_VERIFIED',
            statement: '柜门定稿为「上段极窄黑铝框长虹玻璃防尘门 + 下段封闭平板门」，背板预留插座过线孔。',
            date: '12月12日',
            artifactRef: '书柜报价对比文档',
            fileHash: 'sha256:9f4a21c8',
          },
          {
            id: 'br-4',
            tier: 'E2_DECIDED',
            statement: '尾款 ¥980 必须在现场安装并检查门缝均匀、无磕碰验收通过后再支付。',
            date: '12月12日',
            artifactRef: '项目三段账规则',
          },
          {
            id: 'br-5',
            tier: 'E1_DISCUSSED',
            statement: '是否在中层暗藏暖光感应灯带（张师傅口头提过加价约 180 元，尚未确认是否走明线，暂不计入已完成）。',
            date: '12月12日',
            artifactRef: '微信截图文字识别 #2',
          },
          {
            id: 'br-6',
            tier: 'SUPERSEDED',
            statement: '早期讨论的全开放式无门书格方案（节省 ¥260）。',
            date: '12月09日',
            supersededBy: '已被 12月12日 玻璃防尘门定稿替代，打包上下文时自动剔除',
          },
          {
            id: 'br-7',
            tier: 'SUPERSEDED',
            statement: '曾考虑颗粒板省预算方案（880 元档位）。',
            date: '12月10日',
            supersededBy: '因书房承重放精装画册易变形，已改选多层实木并作废',
          },
        ],
        blockers: [
          '等待张师傅周三 15:00 回传带插座开孔坐标的生产确认图',
          '书柜改期提醒在电脑/手机离线冲突，需在今日指挥台拍板生效时间',
        ],
        drafts: [
          {
            id: 'draft-bookcase-led',
            projectId: 'proj-bookcase',
            title: '书柜层板感应灯带（充电磁吸 与 嵌入式低压灯带）方案备料',
            createdAt: '12月12日 23:10',
            sourceNote: '根据昨夜微信截图自动整理，尚未并入正式方案',
            status: 'pending',
            summary: '如果不愿额外开槽走线，磁吸感应灯带总成本低于 75 元且不破坏板材结构。',
            candidates: [
              {
                name: '超薄磁吸充电灯带（50 厘米 × 3）',
                price: '¥68',
                voltage: '5 伏快充口',
                current: '内置 1200 毫安时电池',
                stock: '现货次日达',
                verdict: '免开槽、随时取下充电，最契合当前防折腾原则',
              },
              {
                name: '木作嵌入式 24 伏铝槽灯带',
                price: '¥180（含开槽）',
                voltage: '24 伏变压器',
                current: '需占用左下插座',
                stock: '随柜体定制',
                verdict: '观感最齐整，但后期维修换灯珠麻烦',
              },
            ],
          },
        ],
      },
      {
        id: 'proj-m1',
        name: '个人助理一期开发',
        status: 'active',
        statusColor: 'emerald',
        summaryText: '已走过 6 步 · 当前节点：打通本地文档双向关联与附件相对路径存储',
        currentNodeTitle: '验证桌面端通信与本地索引脱敏重建链路',
        starred: true,
        lastVisitedAt: '18 分钟前',
        steps: [
          {
            id: 'step-m1-1',
            index: 1,
            title: '确定本地纯文件存档格式（文档、表格与结构快照）',
            status: 'done',
            ownerMode: 'self',
            ownerLabel: '我来做',
            completedAt: '12月06日',
            resultNote: '确保清空本地缓存索引后，可 100% 从开放资料夹完整重建。',
            evidences: [{ id: 'ev-m1-1', label: '架构设计备忘文档', type: 'doc', targetFileId: 'file-m1-arch', hash: 'sha256:1b8c4e02' }],
          },
          {
            id: 'step-m1-2',
            index: 2,
            title: '完成桌面工作台交互界面与本地数据服务层',
            status: 'current',
            ownerMode: 'self',
            ownerLabel: '我来做',
            followUpTime: '今天 21:00',
            resultNote: '工作台核心模块与隐私显影、极速交代胶囊已联调中。',
            evidences: [],
          },
        ],
        briefItems: [
          {
            id: 'br-m1-1',
            tier: 'E3_ARTIFACT_VERIFIED',
            statement: '网盘快递柜仅传输加密小纸条，取走即焚，零云服务器成本。',
            date: '12月11日',
            artifactRef: '架构设计备忘文档',
            fileHash: 'sha256:1b8c4e02',
          },
          {
            id: 'br-m1-2',
            tier: 'E2_DECIDED',
            statement: '本机直接查看金额和备注，导出交接单时清洗手机号与密钥。',
            date: '12月12日',
            artifactRef: '隐私交互规范',
          },
          {
            id: 'br-m1-3',
            tier: 'E1_DISCUSSED',
            statement: '考虑顺便给桌面硬件提醒小灯配一块微型电机驱动板做物理静音摆旗（仅构想阶段）。',
            date: '12月12日',
            artifactRef: '备料草稿舱',
          },
          {
            id: 'br-m1-4',
            tier: 'SUPERSEDED',
            statement: '早期评估自建公网同步后端服务（需维护安全证书与服务器续费）。',
            date: '12月04日',
            supersededBy: '已被局域网直连 + 免费网盘加密快递柜替代',
          },
        ],
        blockers: ['待拍板草稿舱《50 元内微型电机驱动板对比》是否纳入外设支线'],
        drafts: [
          {
            id: 'draft-esp32-1',
            projectId: 'proj-m1',
            title: '50 元内微型电机驱动板对比',
            createdAt: '今天 02:14（夜间后台整理）',
            sourceNote: '昨晚 23:40 语音交代后台异步备料',
            status: 'pending',
            summary: '已整理 2 款 50 元内常用小体积驱动板：双路直流驱动模块现货价明确且发热极低；另一款微型双桥驱动板当前常用店铺缺实时库存价（已标注参考上周价）。',
            candidates: [
              {
                name: '双路直流驱动模块（常用款）',
                price: '¥14.8',
                voltage: '2.7 伏 – 10.8 伏',
                current: '单路持续 1.2 安 / 峰值 3.2 安',
                stock: '现货充足（次日达）',
                verdict: '首选：压降小、待机引脚直接兼容低压主控板',
              },
              {
                name: '微型双桥驱动板（超小体积款）',
                price: '缺库存实时价（上周 ¥9.5）',
                voltage: '2.7 伏 – 10.8 伏',
                current: '单路持续 1.5 安',
                stock: '两家常用店暂缺现货',
                verdict: '备选：体积更小且带过流关断，需再确认发货周期',
              },
            ],
          },
        ],
      },
      {
        id: 'proj-tokyo',
        name: '东京出行计划',
        status: 'planning',
        statusColor: 'slate',
        summaryText: '已走过 2 步 · 当前节点：确认品川酒店取消政策与羽田交通试算',
        currentNodeTitle: '核对 1 月中旬机酒免费取消截止日并联动提醒',
        starred: false,
        lastVisitedAt: '昨天',
        steps: [
          {
            id: 'step-tk-1',
            index: 1,
            title: '锁定羽田往返含税机票与品川备选酒店两家',
            status: 'done',
            ownerMode: 'self',
            ownerLabel: '我来做',
            completedAt: '12月09日',
            resultNote: '已录入多维表格台账，免费取消截止日已挂接提醒。',
            evidences: [{ id: 'ev-tk-1', label: '东京行程预订表', type: 'doc', targetFileId: 'file-tokyo-bitable' }],
          },
          {
            id: 'step-tk-2',
            index: 2,
            title: '对比京急线直达与单轨电车交通试算',
            status: 'current',
            ownerMode: 'check_later',
            ownerLabel: '到时检查',
            followUpTime: '周二 21:00',
            evidences: [{ id: 'ev-tk-2', label: '家居与出行预算试算表', type: 'doc', targetFileId: 'file-budget-xlsx' }],
          },
        ],
        briefItems: [
          {
            id: 'br-tk-1',
            tier: 'E3_ARTIFACT_VERIFIED',
            statement: '酒店选择品川王子东塔（免费取消截止 2027-01-08 18:00），已关联手机提醒。',
            date: '12月09日',
            artifactRef: '东京行程预订表',
          },
        ],
        blockers: ['待确认同行朋友是否需要加订镰仓一日券'],
        drafts: [],
      },
    ],
    folders: [
      { id: 'folder-home', name: '家居改造', expanded: true },
      { id: 'folder-dev', name: '研发与硬件', expanded: true },
      { id: 'folder-life', name: '出行与生活', expanded: true },
    ],
    files: [
      {
        id: 'file-bookcase-compare',
        folderId: 'folder-home',
        folderName: '家居改造',
        name: '书柜报价对比.md',
        kind: 'md',
        starred: true,
        updatedAt: '昨天 21:30',
        projectId: 'proj-bookcase',
        projectName: '书房书柜改造',
        markdownContent: `# 书房北墙定制书柜 · 三家报价与工艺对比

:::callout
当前结论（E3 已验证）：选定 **木作张师傅** 方案（总价 ¥1,280，E0 多层实木 + 极窄黑框长虹玻璃门 + 百隆阻尼铰链）。已付订金 ¥300，尾款 ¥980 绑定“现场安装验收通过”后再付。
:::

## 一、三家商家横向对比

| 商家 / 渠道 | 主体板材 | 柜门方案 | 五金配置 | 含安装总报价 | 备注与风险点 |
| --- | --- | --- | --- | --- | --- |
| **张师傅本地工坊** | 18mm E0 多层实木 | 极窄铝框长虹玻璃门 | 百隆阻尼铰链 | **¥1,280** | 需提前盯紧交期，历史平均晚 1 天 |
| 城东定制门店 | 18mm 实木颗粒板 | 平板无玻璃 | 国产普通缓冲 | ¥1,450 | 承重放精装画册偏弱，工期 15 天 |
| 线上定制旗舰店 | 16mm 多层板 | 亚克力推拉门 | 自带五金 | ¥1,090 | 不含上门复尺，插座避让需自测风险高 |

## 二、核心防坑检查项

:::details 展开查看：为什么推翻早期“开放式书格”方案？
1. 书房临街，开放式书格每两周就落一层细灰，精装书顶切口极难清理；
2. 玻璃防尘门仅增加 ¥260 预算，长虹玻璃既能隐约透出书脊色块，又能遮挡杂乱小物件。
:::

- 核对左下角双五孔插座开孔定位（距左墙 285mm，中心离地 320mm），背板需加装塑料装饰过线盖；
- 单格净宽严格控制在 60cm 左右，避免 18mm 层板长期放置重型画册发生下弯塌腰；
- 顶部封板预留 15mm 找平余量，避免老房子吊顶轻微不平导致顶门刮擦。

## 三、墙面实测与插座避让原图

`,
      },
      {
        id: 'file-bookcase-plan',
        folderId: 'folder-home',
        folderName: '家居改造',
        name: '书柜方案.md',
        kind: 'md',
        starred: false,
        updatedAt: '昨天 22:04',
        projectId: 'proj-bookcase',
        projectName: '书房书柜改造',
        markdownContent: `# 书房书柜 V2 定稿尺寸方案

:::callout
本方案已于 12月12日 同步发给张师傅，当前等待其回传生产加工图（预计周三 15:00 前）。
:::

## 一、外形尺寸与分格设计

- 整体外径：宽 **1840mm** × 高 **2400mm** × 深 **350mm**（三门均分，单格净宽约 590mm）；
- 上段（高 1650mm）：5 层可调层板，配极窄哑光黑铝框长虹玻璃门；
- 下段（高 750mm）：双层封闭收纳区，用来放置 NAS、备用电源、线材收纳箱与相机防潮箱。

## 二、插座与散热预留


:::details 展开查看：安装日验收 5 条硬标准
1. 柜体靠墙严密，踢脚线处已做 12mm × 85mm 切角避让；
2. 六扇柜门缝隙均匀在 2mm 左右，开关无异响；
3. 左下插座面板开孔整齐，插拔大头电源适配器不顶背板；
4. 层板承重销为金属带胶套防滑款，而非廉价塑料粒；
5. 验收全部通过后，再通过手机扫码结清尾款 ¥980。
:::
`,
      },
      {
        id: 'file-bookcase-bitable',
        folderId: 'folder-home',
        folderName: '家居改造',
        name: '书柜商家比价与预订台账',
        kind: 'bitable',
        starred: true,
        updatedAt: '今天 08:15',
        projectId: 'proj-bookcase',
        projectName: '书房书柜改造',
        bitableRows: [
          {
            id: 'bt-1',
            title: '北墙三门定制书柜（张师傅工坊）',
            vendorOrPlace: '木作 · 张师傅',
            status: '已付订金',
            amount: 1280,
            keyDate: '2026-12-16',
            linkedDocId: 'file-bookcase-compare',
            linkedDocTitle: '书柜报价对比.md',
            evidenceNote: '微信连截报价单 (3张) + ¥300 订金凭证',
            notes: '周三 15:00 前发 CAD 简图；尾款 ¥980 验收后支付。',
          },
          {
            id: 'bt-2',
            title: '百隆阻尼铰链核验与防尘硅胶条',
            vendorOrPlace: '随柜体包含',
            status: '比价中',
            amount: 0,
            keyDate: '2026-12-18',
            linkedDocId: 'file-bookcase-plan',
            linkedDocTitle: '书柜方案.md',
            evidenceNote: '微信聊天确认包含百隆阻尼铰链',
            notes: '电话确认防尘毛条是否含在原报价内。',
          },
          {
            id: 'bt-3',
            title: '超薄磁吸充电感应灯带（50cm×3）',
            vendorOrPlace: '线上辅材店',
            status: '待联系',
            amount: 68,
            keyDate: '2026-12-20',
            linkedDocId: 'file-bookcase-compare',
            linkedDocTitle: '书柜报价对比.md',
            evidenceNote: '隔离草稿舱备料方案',
            notes: '等柜体安装完量实测内宽后再下单，免开槽。',
          },
          {
            id: 'bt-4',
            title: '旧书架拆解与二手上门回收预约',
            vendorOrPlace: '本地回收师傅',
            status: '待验收',
            amount: 50,
            keyDate: '2026-12-19',
            linkedDocId: 'file-bookcase-plan',
            linkedDocTitle: '书柜方案.md',
            evidenceNote: '预约在新书柜进场前一天清场',
            notes: '提前把书装进 4 个牛皮纸搬家箱。',
          },
        ],
      },
      {
        id: 'file-m1-arch',
        folderId: 'folder-dev',
        folderName: '研发与硬件',
        name: '架构设计备忘.md',
        kind: 'md',
        starred: false,
        updatedAt: '今天 09:50',
        projectId: 'proj-m1',
        projectName: '个人助理 M1 开发',
        markdownContent: `# 个人助理 M1 · 本地优先架构备忘

:::callout
核心原则：开放文件夹（Markdown + CSV/XLSX + JSON 快照）是唯一事实源；即使删掉 SQLite，也能在 5 秒内 100% 冷重建所有索引与关联关系。
:::

## 一、桌面端与安卓手机联动链路

1. **同 Wi-Fi 局域网直连**：mDNS 自动发现 + TLS 双向证书校验，传输大截图与离线语音包；
2. **离线 WebDAV 加密快递柜**：仅写入 \`< 64KB\` AES-256-GCM 密文小纸条，取走即焚，电脑关机时手机照常留话；
3. **Milkdown 附件规范**：所有插入图片与语音统一归档在当前文档同级 \`./assets/\` 相对路径，杜绝跨机器盘符失效。

## 二、五级证据严格区分

| 等级 | 含义 | 是否计入已完成进度 |
| --- | --- | --- |
| \`E1_DISCUSSED\` | 仅口头讨论 / 聊天提及 | 否（严格隔离） |
| \`E2_DECIDED\` | 本人明确拍板结论 | 是 |
| \`E3_ARTIFACT_VERIFIED\` | 已落盘图纸/报价单并校验哈希 | 是 |
| \`E4_EXECUTED\` | 已转账 / 已发单执行 | 是 |
| \`E5_ACCEPTED\` | 已现场验收通过 | 是 |
`,
      },
      {
        id: 'file-tokyo-bitable',
        folderId: 'folder-life',
        folderName: '出行与生活',
        name: '东京行程预订表',
        kind: 'bitable',
        starred: false,
        updatedAt: '昨天 19:40',
        projectId: 'proj-tokyo',
        projectName: '东京出行计划',
        bitableRows: [
          {
            id: 'tk-1',
            title: '品川王子酒店东塔（3晚）',
            vendorOrPlace: '东京 · 品川站高轮口',
            status: '已确认',
            amount: 2640,
            keyDate: '2027-01-08',
            linkedDocId: 'file-budget-xlsx',
            linkedDocTitle: '家居与出行预算试算.xlsx',
            evidenceNote: '预订号 TYO-8841-PK · 免费取消截止 01-08 18:00',
            notes: '京急线羽田直达品川仅 14 分钟，不用换乘。',
          },
          {
            id: 'tk-2',
            title: '羽田往返经济舱机票',
            vendorOrPlace: 'ANA 全日空',
            status: '已付订金',
            amount: 3180,
            keyDate: '2027-01-12',
            linkedDocId: 'file-budget-xlsx',
            linkedDocTitle: '家居与出行预算试算.xlsx',
            evidenceNote: '含 2 件 23kg 托运行李',
            notes: '落地时间 21:20，预留 50 分钟过关取行李。',
          },
          {
            id: 'tk-3',
            title: '镰仓江之电一日游与美术馆预约',
            vendorOrPlace: '神奈川 · 镰仓',
            status: '待联系',
            amount: 210,
            keyDate: '2027-01-14',
            linkedDocId: 'file-budget-xlsx',
            linkedDocTitle: '家居与出行预算试算.xlsx',
            evidenceNote: '需看天气决定放周三还是周四',
            notes: '待跟同行朋友确认是否一起去。',
          },
        ],
      },
      {
        id: 'file-morning-xlsx',
        folderId: 'folder-dev',
        folderName: '研发与硬件',
        name: '朝会.xlsx',
        kind: 'xlsx',
        starred: true,
        updatedAt: '今天 13:26',
        projectId: 'proj-m1',
        projectName: '个人助理一期开发',
        sheets: [
          {
            id: 'sheet-pm',
            name: '项目管理',
            columns: ['A', 'B', 'C', 'F', 'G', 'H', 'I', 'J', 'K', 'L'],
            colWidths: {
              A: 118,
              B: 235,
              C: 270,
              F: 115,
              G: 115,
              H: 115,
              I: 118,
              J: 132,
              K: 110,
              L: 110,
            },
            freezeCols: 3,
            merges: [
              { startRow: 0, endRow: 1, startCol: 0, endCol: 0 },
              { startRow: 0, endRow: 1, startCol: 1, endCol: 1 },
              { startRow: 0, endRow: 1, startCol: 2, endCol: 2 },
              { startRow: 0, endRow: 0, startCol: 3, endCol: 5 },
              { startRow: 0, endRow: 0, startCol: 6, endCol: 8 },
            ],
            comments: {
              '7:1': '核心诉求：完全复刻飞书表格、多维表格与文档能力，本地离线保存不臃肿',
            },
            rows: [
              {
                id: 'pm-r1',
                height: 34,
                cells: { A: '项目', B: '下一步动作', C: '目前进度', F: '12月4日', I: '12月3日', L: '12月2日' },
                styles: {
                  A: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle', fontSize: 14 },
                  B: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle', fontSize: 14 },
                  C: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle', fontSize: 14 },
                  F: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle', fontSize: 14 },
                  G: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle', fontSize: 14 },
                  H: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle', fontSize: 14 },
                  I: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle', fontSize: 14 },
                  J: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle', fontSize: 14 },
                  K: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle', fontSize: 14 },
                  L: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle', fontSize: 14 },
                },
              },
              {
                id: 'pm-r2',
                height: 34,
                cells: { F: '上午', G: '下午', H: '晚上', I: '上午', J: '下午', K: '晚上', L: '复盘' },
                styles: {
                  A: { bg: '#D8F5EE' },
                  B: { bg: '#D8F5EE' },
                  C: { bg: '#D8F5EE' },
                  F: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle', fontSize: 14 },
                  G: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle', fontSize: 14 },
                  H: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle', fontSize: 14 },
                  I: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle', fontSize: 14 },
                  J: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle', fontSize: 14 },
                  K: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle', fontSize: 14 },
                  L: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle', fontSize: 14 },
                },
              },
              {
                id: 'pm-r3',
                height: 62,
                cells: {
                  A: 'Omini',
                  B: '复制AS的安装包到agy审核',
                  C: '第一阶段完成',
                  F: '梳理人脉表',
                  I: '重新梳理未来工作，思考',
                  J: '学习，土豆姐，抖音那个视频（关于个人资产沉淀）',
                  L: '小红书素材',
                },
                styles: {
                  A: { bg: '#5CE1C0', align: 'center', vAlign: 'middle' },
                  B: { bg: '#5CE1C0', align: 'center', vAlign: 'middle' },
                  C: { bg: '#5CE1C0', align: 'center', vAlign: 'middle' },
                  F: { align: 'center', vAlign: 'middle' },
                  I: { align: 'center', vAlign: 'middle', wrap: true },
                  J: { align: 'center', vAlign: 'middle', wrap: true },
                  L: { bg: '#B5DA2E', align: 'center', vAlign: 'middle' },
                },
              },
              {
                id: 'pm-r4',
                height: 82,
                cells: {
                  A: '开发管理平台',
                  B: '微调平台BUG，在agy\n已经能用了，先不优化',
                  C: '1.上线统一平台，关掉先前旧版\n2.打磨逻辑，优化使用体验（比如云资源找不到）',
                  F: '会议纪要后台',
                  I: '梳理人脉表，先从现在能够接触到的梳理起，及时的同步',
                  J: '做项目，上午梳理好做什么项目，下午推进下',
                  L: 'Omini 联调',
                },
                styles: {
                  A: { bg: '#B5DA2E', align: 'center', vAlign: 'middle' },
                  B: { bg: '#B5DA2E', align: 'center', vAlign: 'middle', wrap: true },
                  C: { bg: '#B5DA2E', align: 'center', vAlign: 'middle', wrap: true },
                  F: { align: 'center', vAlign: 'middle' },
                  I: { align: 'center', vAlign: 'middle', wrap: true },
                  J: { align: 'center', vAlign: 'middle', wrap: true },
                },
              },
              {
                id: 'pm-r5',
                height: 50,
                cells: {
                  A: '获客Agent',
                  B: '2.配置对应域名',
                  C: '所有的BUG已经修复',
                  F: '抖音账号定位和拆解',
                },
                styles: {
                  A: { bg: '#B5DA2E', align: 'center', vAlign: 'middle' },
                  B: { bg: '#B5DA2E', align: 'center', vAlign: 'middle' },
                  C: { bg: '#B5DA2E', align: 'center', vAlign: 'middle' },
                  F: { align: 'center', vAlign: 'middle', wrap: true },
                },
              },
              {
                id: 'pm-r6',
                height: 68,
                cells: {
                  A: 'Metaversity',
                  B: '1.UI设计优化，G4C的对话\n2.重新优化前端\n3.前端完成后联调',
                  C: '第一阶段中',
                },
                styles: {
                  A: { align: 'center', vAlign: 'middle' },
                  B: { align: 'center', vAlign: 'middle', wrap: true },
                  C: { align: 'center', vAlign: 'middle' },
                },
              },
              {
                id: 'pm-r7',
                height: 68,
                cells: {
                  A: '会议纪要中台',
                  B: '打通全链路，优化会议纪要提示词',
                  C: '1.等待GPT完成后推送上线\n2.等待接入麦克风\n看看如何接入麦克风，agy',
                },
                styles: {
                  A: { align: 'center', vAlign: 'middle' },
                  B: { align: 'center', vAlign: 'middle', wrap: true },
                  C: { align: 'center', vAlign: 'middle', wrap: true },
                },
              },
              {
                id: 'pm-r8',
                height: 196,
                cells: {
                  A: '项目管理工具',
                  B: '个人向的工具，包括飞书的表格和多维表格，文档，代办事项（桌面小工具），项目管理，财务管理等等，重点是我要怎么去用他，项目管理可以这样，每次点击完成后要新增下一个节点，就是流程节点，这样不断延伸下去直到完成，我想完全复刻飞书的文档和多维表格，表格的功能，就是很好用，但是我想把这些存到我的电脑上，就是不存飞书，因为飞书其实很臃肿。然后再多一个速记功能。',
                },
                styles: {
                  A: { bg: '#E5ECFA', align: 'center', vAlign: 'middle' },
                  B: { align: 'left', vAlign: 'top', wrap: true },
                },
              },
              { id: 'pm-r9', height: 34, cells: {} },
              { id: 'pm-r10', height: 34, cells: {} },
            ],
          },
          {
            id: 'sheet-morning',
            name: '朝会',
            columns: ['A', 'B', 'C', 'D', 'E', 'F'],
            colWidths: { A: 120, B: 240, C: 240, D: 160, E: 140, F: 140 },
            freezeCols: 1,
            merges: [],
            rows: [
              {
                id: 'm-r1',
                height: 36,
                cells: { A: '日期', B: '今日最重要 3 件事', C: '阻碍与需要拍板', D: '关联项目', E: '状态', F: '晚间复盘' },
                styles: {
                  A: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  B: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  C: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  D: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  E: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  F: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                },
              },
              {
                id: 'm-r2',
                height: 54,
                cells: { A: '12月13日', B: '1. 完成表格视图复刻\n2. 确认书柜玻璃门改图', C: '张师傅周三发图', D: '个人助理一期开发', E: '推进中', F: '待晚间填写' },
                styles: { A: { align: 'center', vAlign: 'middle' }, E: { bg: '#5CE1C0', align: 'center', vAlign: 'middle' } },
              },
              { id: 'm-r3', height: 36, cells: {} },
              { id: 'm-r4', height: 36, cells: {} },
            ],
          },
          {
            id: 'sheet-check',
            name: '任务检查',
            columns: ['A', 'B', 'C', 'D', 'E'],
            colWidths: { A: 180, B: 140, C: 140, D: 220, E: 140 },
            freezeCols: 1,
            merges: [],
            rows: [
              {
                id: 'ck-r1',
                height: 36,
                cells: { A: '检查项', B: '优先级', C: '是否闭环', D: '核验说明', E: '责任人' },
                styles: {
                  A: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  B: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  C: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  D: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  E: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                },
              },
              {
                id: 'ck-r2',
                height: 40,
                cells: { A: '本地 Markdown 实时编译编辑', B: '高', C: '已完成', D: '支持 ## 快捷键与就地修改', E: '我' },
                styles: { C: { bg: '#5CE1C0', align: 'center', vAlign: 'middle' }, B: { align: 'center', vAlign: 'middle' } },
              },
              { id: 'ck-r3', height: 36, cells: {} },
            ],
          },
          {
            id: 'sheet-tarot',
            name: '塔罗',
            columns: ['A', 'B', 'C', 'D'],
            colWidths: { A: 120, B: 200, C: 160, D: 280 },
            freezeCols: 1,
            merges: [],
            rows: [
              {
                id: 'tr-r1',
                height: 36,
                cells: { A: '日期', B: '提问主题', C: '牌面记录', D: '复盘洞察' },
                styles: {
                  A: { bg: '#E5ECFA', bold: true, align: 'center', vAlign: 'middle' },
                  B: { bg: '#E5ECFA', bold: true, align: 'center', vAlign: 'middle' },
                  C: { bg: '#E5ECFA', bold: true, align: 'center', vAlign: 'middle' },
                  D: { bg: '#E5ECFA', bold: true, align: 'center', vAlign: 'middle' },
                },
              },
              { id: 'tr-r2', height: 36, cells: {} },
              { id: 'tr-r3', height: 36, cells: {} },
            ],
          },
          {
            id: 'sheet-crm',
            name: '人脉库',
            columns: ['A', 'B', 'C', 'D', 'E'],
            colWidths: { A: 110, B: 160, C: 260, D: 180, E: 150 },
            freezeCols: 1,
            merges: [],
            rows: [
              {
                id: 'cr-r1',
                height: 36,
                cells: { A: '姓名', B: '身份与圈层', C: '人脉资源', D: '最近往来', E: '备注' },
                styles: {
                  A: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  B: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  C: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  D: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  E: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                },
              },
              {
                id: 'cr-r2',
                height: 44,
                cells: { A: '张师傅', B: '定制木作 · 工匠与服务', C: '全屋五金直供、靠谱水电与油漆师傅', D: '书柜改图确认中', E: '下午方便电话' },
              },
              {
                id: 'cr-r3',
                height: 44,
                cells: { A: '老周', B: '独立摄影师 · 亲友与人情', C: '二手摄影器材估价与商业拍摄渠道', D: '约年底聚餐', E: '晚上 21 点后看微信' },
              },
            ],
          },
        ],
      },
      {
        id: 'file-budget-xlsx',
        folderId: 'folder-life',
        folderName: '出行与生活',
        name: '家居与出行预算试算.xlsx',
        kind: 'xlsx',
        starred: true,
        updatedAt: '昨天 20:10',
        projectId: 'proj-bookcase',
        projectName: '书房书柜改造',
        sheets: [
          {
            id: 'sheet-deco',
            name: '装修总预算',
            columns: ['A', 'B', 'C', 'D', 'E', 'F'],
            colWidths: { A: 210, B: 110, C: 110, D: 110, E: 120, F: 220 },
            freezeCols: 1,
            merges: [],
            rows: [
              {
                id: 'h0',
                height: 36,
                cells: { A: '项目名称', B: '类别', C: '预算 (¥)', D: '已付 (¥)', E: '待付尾款 (¥)', F: '触发条件' },
                styles: {
                  A: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  B: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  C: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  D: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  E: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  F: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                },
              },
              {
                id: 'r1',
                height: 40,
                cells: { A: '北墙定制三门玻璃书柜', B: '主材定制', C: '1280', D: '300', E: '980', F: '安装验收通过后支付' },
                formulas: { E: '=C2-D2' },
                styles: { A: { bg: '#5CE1C0' }, C: { align: 'right' }, D: { align: 'right' }, E: { align: 'right', bold: true } },
              },
              {
                id: 'r2',
                height: 40,
                cells: { A: '超薄磁吸感应灯带（3 条）', B: '照明辅材', C: '68', D: '0', E: '68', F: '柜体装完复尺后下单' },
                formulas: { E: '=C3-D3' },
                styles: { C: { align: 'right' }, D: { align: 'right' }, E: { align: 'right' } },
              },
              {
                id: 'r3',
                height: 40,
                cells: { A: '牛皮纸搬书箱与防尘罩', B: '周转耗材', C: '42', D: '42', E: '0', F: '已到货入账' },
                formulas: { E: '=C4-D4' },
                styles: { C: { align: 'right' }, D: { align: 'right' }, E: { align: 'right' } },
              },
              {
                id: 'r4',
                height: 40,
                cells: { A: '背板过线盖板与理线槽', B: '电工辅材', C: '25', D: '0', E: '25', F: '安装前 2 天买齐' },
                formulas: { E: '=C5-D5' },
                styles: { C: { align: 'right' }, D: { align: 'right' }, E: { align: 'right' } },
              },
              {
                id: 'r5',
                height: 40,
                cells: { A: '合计', B: '—', C: '1415', D: '342', E: '1073', F: '自动汇总' },
                formulas: { C: '=SUM(C2:C5)', D: '=SUM(D2:D5)', E: '=SUM(E2:E5)' },
                styles: {
                  A: { bg: '#F5F6F7', bold: true },
                  B: { bg: '#F5F6F7', align: 'center' },
                  C: { bg: '#F5F6F7', bold: true, align: 'right' },
                  D: { bg: '#F5F6F7', bold: true, align: 'right' },
                  E: { bg: '#F5F6F7', bold: true, align: 'right', color: '#137660' },
                  F: { bg: '#F5F6F7' },
                },
              },
            ],
          },
          {
            id: 'sheet-tokyo',
            name: '交通方案试算',
            columns: ['A', 'B', 'C', 'D', 'E', 'F'],
            colWidths: { A: 240, B: 100, C: 110, D: 100, E: 100, F: 220 },
            freezeCols: 1,
            merges: [],
            rows: [
              {
                id: 'th0',
                height: 36,
                cells: { A: '路段与交通工具', B: '耗时 (分)', C: '单程 (日元)', D: '折合 (¥)', E: '换乘次数', F: '建议' },
                styles: {
                  A: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  B: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  C: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  D: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  E: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                  F: { bg: '#D8F5EE', bold: true, align: 'center', vAlign: 'middle' },
                },
              },
              {
                id: 't1',
                height: 40,
                cells: { A: '羽田 T3 → 品川（京急机场快特）', B: '14', C: '330', D: '16', E: '0', F: '首选：直达酒店步行 3 分钟' },
                styles: { A: { bg: '#5CE1C0' }, B: { align: 'right' }, C: { align: 'right' }, D: { align: 'right' }, E: { align: 'center' } },
              },
              {
                id: 't2',
                height: 40,
                cells: { A: '羽田 T3 → 滨松町 → 品川（单轨+山手线）', B: '29', C: '660', D: '32', E: '1', F: '拖大箱子换乘较折腾' },
                styles: { B: { align: 'right' }, C: { align: 'right' }, D: { align: 'right' }, E: { align: 'center' } },
              },
              {
                id: 't3',
                height: 40,
                cells: { A: '品川 → 镰仓（横须贺线直达）', B: '48', C: '740', D: '36', E: '0', F: '刷交通卡直接坐绿车更舒服' },
                styles: { B: { align: 'right' }, C: { align: 'right' }, D: { align: 'right' }, E: { align: 'center' } },
              },
            ],
          },
        ],
      },
    ],
    commitments: [
      {
        id: 'com-1',
        direction: 'i_owe',
        personId: 'person-li',
        personName: '同事小李',
        title: '发送 Milkdown 附件相对路径规范与迁移示例',
        dueLabel: '今天 18:00 前',
        projectId: 'proj-m1',
        projectName: '个人助理 M1 开发',
        status: 'open',
        contextNote: '早会时顺口答应的，对方明天要做客户端附件同步。',
      },
      {
        id: 'com-2',
        direction: 'i_owe',
        personId: 'person-chen',
        personName: '房东陈阿姨',
        title: '明确回复明年 1 月是否续签及续租周期',
        dueLabel: '本周四 20:00 前',
        status: 'open',
        contextNote: '合同要求提前 30 天通知，最晚通知日仅剩 6 天。',
      },
      {
        id: 'com-3',
        direction: 'waiting_on',
        personId: 'person-zhang',
        personName: '张师傅',
        title: '回传带左下插座开孔坐标的书柜 CAD 简图',
        dueLabel: '周三 15:00（建议周三 11:00 轻推）',
        projectId: 'proj-bookcase',
        projectName: '书房书柜改造',
        status: 'open',
        followUpDraft: '张师傅你好，方便看下书房书柜的改图进度吗？主要是左下角插座开孔（距左墙285mm/离地320mm）和长虹玻璃门分格尺寸，我确认没问题这边就按原计划下料。',
        contextNote: '已付 ¥300 订金，按历史记录容易临期忙忘。',
      },
      {
        id: 'com-4',
        direction: 'waiting_on',
        personId: 'person-li',
        personName: '同事小李',
        title: '归还借走的便携投影仪（上次去露营借用）',
        dueLabel: '下次线下见面',
        status: 'open',
        followUpDraft: '小李，下周二开完会如果顺路，记得把上次那台小投影仪和电源线带公司哈，不着急。',
        contextNote: '已挂接人物底牌，碰面前会自动温和提醒。',
      },
    ],
    people: [
      {
        id: 'person-zhang',
        name: '张师傅',
        role: '本地定制木作工坊负责人',
        circle: '工匠与服务',
        resources: '定制木工与全屋五金直供渠道，可介绍靠谱水电与油漆师傅',
        contactInfo: '微信：木作张师傅 · 138-****-4920',
        lastContacted: '昨天 21:17',
        cadenceHint: '项目推进期 · 建议周三前轻推',
        communicationPref: '习惯直接发微信语音，下午 14:00 后打电话接通率高；上午常在车间锯板听不到电话。',
        deliveryPatternHint: '按过往 3 次记录，对方平均晚 1 天交付，建议把跟进提醒提前半天。',
        privateNote: '手艺稳但容易口头漏记细节，所有尺寸与赠品务必在微信文字复述一遍并截屏留底。',
        lentOrBorrowed: [],
        financialHistory: [
          { date: '2026-12-11', desc: '书房书柜测量与备料订金', amount: 300 },
          { date: '2025-08-19', desc: '玄关换鞋凳定制结清', amount: 620 },
        ],
        lifeHooks: ['女儿今年读高三，聊天别在晚自习接送点（21:30–22:15）催图'],
      },
      {
        id: 'person-li',
        name: '同事小李',
        role: '客户端研发同事',
        circle: '同事与合作',
        resources: '桌面端与安卓底层开发经验，熟悉硬件外设与本地效率工具生态',
        contactInfo: '飞书 / 微信：小李',
        lastContacted: '今天 09:30',
        cadenceHint: '高频协作 · 下周搬新家可顺口问候',
        communicationPref: '偏好飞书/微信直接发文字结构化要点，不喜欢没头没尾的“在吗”。',
        privateNote: '对本地优先工具很有兴趣，后续内测可以找他做安卓保活测试。',
        lentOrBorrowed: [
          { item: '便携投影仪 + 65W 电源', direction: 'lent', note: '11月24日借出 · 下次见面提醒归还' },
        ],
        financialHistory: [
          { date: '2026-12-06', desc: '团队聚餐 AA 咖啡代付', amount: 86 },
        ],
        lifeHooks: ['上月提过下周要搬新家，见面可以顺口问一句搬家顺不顺利'],
      },
      {
        id: 'person-chen',
        name: '房东陈阿姨',
        role: '当前住处房东',
        circle: '生活与房东',
        resources: '本小区多套优质房源及物业维修熟人渠道',
        contactInfo: '微信：陈阿姨 · 139-****-8812',
        lastContacted: '10月15日',
        cadenceHint: '临近续约窗口 · 6 天内需沟通',
        communicationPref: '喜欢微信发清晰短句，重要事情电话确认；为人爽快，提前打招呼很好商量。',
        privateNote: '去年续约时答应若续签两年可维持原租金不涨价，今年沟通可礼貌提一句。',
        lentOrBorrowed: [
          { item: '地下室备用储物间钥匙 1 把', direction: 'borrowed', note: '退租时需一并归还' },
        ],
        financialHistory: [
          { date: '2026-10-15', desc: '第四季度房租转账', amount: 14400 },
        ],
        lifeHooks: ['平时在郊区带小外孙，周末上午别打扰'],
      },
      {
        id: 'person-zhou',
        name: '老周',
        role: '大学室友 · 独立摄影师',
        circle: '亲友与人情',
        resources: '二手摄影器材靠谱估价渠道、本地商业拍摄与后期修图资源',
        contactInfo: '微信：周远航',
        lastContacted: '24 天前',
        cadenceHint: '可约年底吃顿饭，顺便请教旧镜头估价',
        communicationPref: '晚上 21:00 后最常看消息，直接发图或语音都很随性。',
        privateNote: '上次帮我调过相机跑焦没收钱，年底聚餐记得主动买单。',
        lentOrBorrowed: [],
        financialHistory: [],
        lifeHooks: ['刚入手一支 35 毫米定焦，最近常在城西老厂区扫街'],
      },
    ],
    ledgerEntries: [
      { id: 'lg-1', time: '12:18', merchant: '楼下便利店 / 招行扣款', category: '日用采购', amount: 50.0, type: 'expense', channel: '候选配对中', verified: false },
      { id: 'lg-2', time: '11:46', merchant: '老碗面（午饭）', category: '餐饮', amount: 38.0, type: 'expense', channel: '支付宝通知', verified: true },
      { id: 'lg-3', time: '09:12', merchant: '地铁出行乘车码', category: '交通', amount: 5.0, type: 'expense', channel: '微信支付', verified: true },
      { id: 'lg-4', time: '08:30', merchant: '某东退货自动退款（不合适理线夹）', category: '退款', amount: 29.9, type: 'refund', channel: '银行入账', verified: true },
      { id: 'lg-5', time: '08:05', merchant: '本人招行储蓄卡 → 信用卡自动还款', category: '内部流转', amount: 3200.0, type: 'internal_excluded', channel: '已自动排除不计支出', verified: true },
    ],
    candidatePairs: [
      {
        id: 'pair-1',
        time: '今天 12:18',
        amount: 50.0,
        merchant: '罗森便利店（世纪广场店）',
        sourceA: { channel: '微信支付通知', rawText: '微信支付凭证：已向罗森便利店支付 ¥50.00（12:18:04）', time: '12:18:04' },
        sourceB: { channel: '招商银行扣款通知', rawText: '招行借记卡尾号 6108 财付通消费人民币 50.00 元（12:18:06）', time: '12:18:06' },
        status: 'pending',
      },
    ],
    subscriptions: [
      { id: 'sub-1', name: 'FlowNote Pro 效率会员', unusedDays: 126, renewInDays: 5, amount: 139, cycle: '按年自动续费', handled: false },
      { id: 'sub-2', name: '某云盘超级会员（已迁本地）', unusedDays: 68, renewInDays: 19, amount: 198, cycle: '按年自动续费', handled: false },
    ],
    inventory: [
      { id: 'inv-1', name: '杜邦线（公对母 / 母对母 20cm 各一排）', keywords: ['杜邦线', '跳线', 'esp32', '线'], quantity: '约 60 根（完整未拆）', location: '书房右侧抽屉第 2 层 · 灰色零件盒 A3 格', lastChecked: '11月28日' },
      { id: 'inv-2', name: '100W E-Marker Type-C 数据线（1.5米编织）', keywords: ['type-c', 'typec', 'c口', '数据线', '充电线', '线'], quantity: '2 条备用', location: '玄关收纳柜中格 · 透明拉链袋', lastChecked: '12月04日' },
      { id: 'inv-3', name: '3M 无痕理线卡扣 + 尼龙扎带', keywords: ['理线', '扎带', '卡扣', '书柜'], quantity: '18 个', location: '书房右侧抽屉第 3 层 · 工具袋', lastChecked: '12月02日' },
      { id: 'inv-4', name: 'CR2032 纽扣电池（松下 5 粒装）', keywords: ['电池', '纽扣', 'cr2032'], quantity: '剩余 3 粒', location: '电视柜左边小铁盒', lastChecked: '11月15日' },
      { id: 'inv-5', name: 'M3 铜柱螺丝套装 + 硅胶防滑垫', keywords: ['螺丝', '铜柱', 'm3', '五金'], quantity: '1 盒', location: '书房右侧抽屉第 2 层 · 灰色零件盒 B1 格', lastChecked: '11月28日' },
    ],
    contracts: [
      {
        id: 'con-1',
        title: '现住址租房合同（提前 30 天退租/续约通知红线）',
        daysLeftToNotify: 6,
        noticeRule: '合同第 8 条：不续租须提前 30 天书面通知，否则自动顺延并扣押金',
        deadlineDate: '2026-12-19',
        amountNote: '押金 ¥4,800 · 季付 ¥14,400',
        acknowledged: false,
      },
      {
        id: 'con-2',
        title: '宽带千兆合约到期降费窗口',
        daysLeftToNotify: 24,
        noticeRule: '到期前 15 天可携号或转 79 元保号宽带，否则恢复原价 169 元/月',
        deadlineDate: '2027-01-06',
        amountNote: '当前 ¥99/月',
        acknowledged: false,
      },
    ],
  }
}
