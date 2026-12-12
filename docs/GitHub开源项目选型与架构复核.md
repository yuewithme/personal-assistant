# 个人助理的 GitHub 开源项目选型与架构复核

2026 年 12 月 13 日更新 · 对照[需求 01–22](../个人助理产品需求文档.md)、[架构定稿](./个人助理架构设计与防呆落地方案.md)与[M1 五步工程手册](./M1阶段工程契约与Codex投喂提示词手册.md)

## 现在能直接复用什么

**建议直接拿两份调休日历，改用六组 M1 源码，通用能力通过依赖接入。** 六组分别是闹钟恢复、小组件、截图文字识别、飞书块转换、ChatGPT 分支解析、Antigravity 日志校验。M3 另有一组很值得复用的中文支付解析。自己掌握事项状态、权限和记忆的最终写入，避免出现两个地方给出不同进度。

本节是源码复核和接入建议。链接固定到本次阅读的提交，指向可取用的文件与行段。选用依赖时还需按工程版本锁定发行包。以下“可复用”只表示静态检查后适合作为起点，尚未合入、编译、跑双端或用个人资料试迁。

### 可以直接放进 P1 的数据

从 NateScarlet/holiday-cn 取 [2026.json](https://github.com/NateScarlet/holiday-cn/blob/204cfdac67dcadbd6d26d0c56a8a211fa878b56a/2026.json) 和 [2027.json](https://github.com/NateScarlet/holiday-cn/blob/204cfdac67dcadbd6d26d0c56a8a211fa878b56a/2027.json)，连同 [schema.json](https://github.com/NateScarlet/holiday-cn/blob/204cfdac67dcadbd6d26d0c56a8a211fa878b56a/schema.json)、来源和 [MIT 许可](https://github.com/NateScarlet/holiday-cn/blob/204cfdac67dcadbd6d26d0c56a8a211fa878b56a/LICENSE)一起保留。建议随 `packages/core` 分发，安卓读取同一份版本化数据。两个年份都有实际文件，可以替代手填示例表。

按日期先查明确例外，`isOffDay: false` 表示补班，`true` 表示放假。没有例外才按周末判断。更新时检查年度、重复日期及文件中的公告来源。未覆盖的年份显示“调休表待更新”。这套数据供法定日历使用，个人调班另存。

### 最值得取代码的六个位置

| 放进哪里 | 打开哪段源码 | 取走什么，改掉什么 |
| --- | --- | --- |
| P4 · Android 闹钟 | Super Productivity · [MIT](https://github.com/super-productivity/super-productivity/blob/57f0d62329b0a64a29c9afe06629216419d974f1/LICENSE) · [scheduleReminder 与恢复](https://github.com/super-productivity/super-productivity/blob/57f0d62329b0a64a29c9afe06629216419d974f1/android/app/src/main/java/com/superproductivity/superproductivity/service/ReminderNotificationHelper.kt#L108-L191)、[开机接收器](https://github.com/super-productivity/super-productivity/blob/57f0d62329b0a64a29c9afe06629216419d974f1/android/app/src/main/java/com/superproductivity/superproductivity/receiver/BootReceiver.kt#L24-L39)、[授权恢复](https://github.com/super-productivity/super-productivity/blob/57f0d62329b0a64a29c9afe06629216419d974f1/android/app/src/main/java/com/superproductivity/superproductivity/receiver/ExactAlarmPermissionReceiver.kt#L22-L38) | 保留权限分支、重排时机和取消思路。把它的 `ReminderAlarmStore` 换为 Room。原函数失败只记日志，成功也没返回排程凭证。我们要核对通知权限，以稳定的任务标识更新闹钟，写出当前操作的回执，异常不能报成功。 |
| P4 · 待办小组件 | Android 官方 · [Apache-2.0](https://github.com/android/user-interface-samples/blob/2c0b04e9092410a14381b86c168034a52243b85b/LICENSE) · [列表](https://github.com/android/user-interface-samples/blob/2c0b04e9092410a14381b86c168034a52243b85b/AppWidget/app/src/main/java/com/example/android/appwidget/glance/list/ListGlanceWidget.kt#L54-L106)、[点击回调](https://github.com/android/user-interface-samples/blob/2c0b04e9092410a14381b86c168034a52243b85b/AppWidget/app/src/main/java/com/example/android/appwidget/glance/list/ListGlanceWidget.kt#L137-L158) | 取列表布局和动作参数。示例把勾选写入小组件偏好。改成传 `taskUid` 和看到的操作版本，调用同一个完成动作，再从 Room 刷新。按工程采用的 Glance 版本调整入口。 |
| P4 · 截图 OCR | Google 示例 · [Apache-2.0](https://github.com/googlesamples/mlkit/blob/4441f8c75a55fc4ce80df189b153564653283302/LICENSE) · [识别与释放](https://github.com/googlesamples/mlkit/blob/4441f8c75a55fc4ce80df189b153564653283302/android/vision-quickstart/app/src/main/java/com/google/mlkit/vision/demo/kotlin/textdetector/TextRecognitionProcessor.kt#L32-L53) | 取创建识别器、处理图片和释放资源这三步。去掉相机覆盖层和识别结果调试日志，按[中文模型接入说明](https://developers.google.com/ml-kit/vision/text-recognition/v2/android)选随包模型。示例许可不覆盖整个 SDK。主动交代的图片即时处理，普通图片按手册等充电空闲。 |
| P5 · 飞书文档 | longbridge/feishu-pages · [MIT](https://github.com/longbridge/feishu-pages/blob/55e3a77486d5a3b6f0a976ef7fa148efa3e445ac/LICENSE) · [块分发](https://github.com/longbridge/feishu-pages/blob/55e3a77486d5a3b6f0a976ef7fa148efa3e445ac/feishu-docx/src/markdown_renderer.ts#L136-L148)、[图片](https://github.com/longbridge/feishu-pages/blob/55e3a77486d5a3b6f0a976ef7fa148efa3e445ac/feishu-docx/src/markdown_renderer.ts#L419-L446)、[高亮块](https://github.com/longbridge/feishu-pages/blob/55e3a77486d5a3b6f0a976ef7fa148efa3e445ac/feishu-docx/src/markdown_renderer.ts#L721-L773)、[Wiki 遍历](https://github.com/longbridge/feishu-pages/blob/55e3a77486d5a3b6f0a976ef7fa148efa3e445ac/feishu-pages/src/wiki.ts#L31-L78) | 优先复用其 TypeScript 块转换及子块递归。把图片 token 映射到本地原件，高亮块改成可读的 `:::callout`。注意 Wiki 第 69 行只保留 doc/docx，照搬会漏掉表格和多维表格。先完整建节点映射，再按类型转换。 |
| P5 · ChatGPT 导出 | kandotrun/chatgpt-export-to-supermemory · [MIT](https://github.com/kandotrun/chatgpt-export-to-supermemory/blob/9227c94439d7a5775f0bb10afe72f36f81bac093/LICENSE) · [当前分支](https://github.com/kandotrun/chatgpt-export-to-supermemory/blob/9227c94439d7a5775f0bb10afe72f36f81bac093/src/lib/parse-chatgpt-export.ts#L194-L224)、[消息过滤](https://github.com/kandotrun/chatgpt-export-to-supermemory/blob/9227c94439d7a5775f0bb10afe72f36f81bac093/src/lib/parse-chatgpt-export.ts#L226-L263) | 取从 `current_node` 沿 `parent` 回溯和防循环部分。去掉 Bun 读文件和远端导入，改用 Node 本地文件。只保留用户输入及可见的最终回复。第 219 行找不到分支时会平铺全图，改为提示选择分支，断链同样标记不完整。 |
| P5 · Antigravity 导出 | HizTam/codex-history-viewer · [MIT](https://github.com/HizTam/codex-history-viewer/blob/54ce9adb2e75d229dec2f1ea24c34dfec49d63bf/LICENSE) · [输入限制](https://github.com/HizTam/codex-history-viewer/blob/54ce9adb2e75d229dec2f1ea24c34dfec49d63bf/src/antigravity/antigravityJsonl.ts#L17-L34)、[日志读取](https://github.com/HizTam/codex-history-viewer/blob/54ce9adb2e75d229dec2f1ea24c34dfec49d63bf/src/antigravity/antigravityJsonl.ts#L56-L98) | 取文件大小、嵌套深度、路径与逐行格式检查。上游要求先有步骤清单，仅用 JSONL 补缺，空清单直接返回。要另写独立入口，按获准目录读取指定会话，输出原话、公开回复与可核验的产物线索，过滤工具噪音和非公开字段。 |

**摘代码时连同依赖关系一起判断。** 闹钟只移植系统交互，避免带入整套任务库。飞书渲染器依赖自身块类型、渲染基类及缓冲区，按模块取用。ChatGPT 和 Antigravity 解析器应该只输出本地结构化记录。进度分级、去掉作废决定、脱敏和写 `PROJECT_BRIEF.md` 由同一处处理。

### P1–P5 按什么顺序接入

以下指直接调用已有包或平台能力。除已锁定技术栈外均为候选，每一步只引入当步真正用到的依赖。

| 步骤 | 可直接接入的现成能力 | 本项目必须补齐 |
| --- | --- | --- |
| P1 · 开放存储 | [better-sqlite3 事务](https://github.com/WiseLibs/better-sqlite3/blob/e6f92bfec30f843d9b48f6e68dba9ab170361e7f/lib/methods/transaction.js#L1-L32)（MIT）、[write-file-atomic](https://github.com/npm/write-file-atomic/blob/23e111d95367e1d987c1b4d7823791eaaf6b21df/lib/index.js#L80-L149)（ISC，单个快照替换） | 自己定义记录、操作日志、快照版本、恢复顺序、FTS5 双层检索。单文件原子替换覆盖不了两个数据库和一组文件的一致性。 |
| P1 · 时间 | [chrono-node 简中](https://github.com/wanasit/chrono/blob/59d0b2b3004a26340ef75a27ac73c6c7b9bd8d87/src/locales/zh/hans/index.ts#L10-L37)提取候选，[Luxon](https://github.com/moment/luxon/blob/f427515a38f6a671f8de663e6bcc040ed81f114e/src/datetime.js#L1592-L1616)处理时区，[lunar-typescript](https://github.com/6tail/lunar-typescript/blob/8eb4c1b660cbf1c1b16013a01cc8cacd922996c8/src/lib/Lunar.ts#L71-L116)转农历，三者 MIT | [上游会给“明早”推定 6 点](https://github.com/wanasit/chrono/blob/59d0b2b3004a26340ef75a27ac73c6c7b9bd8d87/src/locales/zh/hans/parsers/ZHHansCasualDateParser.ts#L55-L69)。必须检查用户有没有明确说钟点。没设默认就追问，正事时间和提前量分开。跨时区跟当地走、只改本次、闰月回退按自己的规则。 |
| P2 · 同网 | Windows 可用 [bonjour-service](https://github.com/onlxltd/bonjour-service/blob/ee63d5231bd4220c92636c5311be1b8a12472b00/src/lib/bonjour.ts#L27-L64) 宣告与发现、[ws](https://github.com/websockets/ws/blob/f51094e72999ad47f59d40c67dd82b925909791d/lib/websocket-server.js#L27-L70) 传帧、[qrcode](https://github.com/soldair/node-qrcode/blob/3848ed2c17de5bcdead487417dbf14c5dd017f8d/lib/server.js#L98-L112) 生成二维码（MIT）。手机可用 [OkHttp](https://github.com/square/okhttp/blob/86886b5856552ad9f2a1276521b39ca8d767da8a/okhttp/src/commonJvmAndroid/kotlin/okhttp3/WebSocket.kt#L63-L96)（Apache-2.0） | 扫码只是配对入口。设备身份、握手确认、丢机吊销、同一操作去重、乱序补传、分叉和照片续传都要接自己的协议。 |
| P2 · WebDAV | Windows 接 [webdav](https://github.com/perry-mitchell/webdav-client/blob/fdb057e0c0711cb8824299da4275c26ea4f16951/source/factory.ts#L50-L134)（MIT），安卓可复用 [OkHttp 自定义方法](https://github.com/square/okhttp/blob/86886b5856552ad9f2a1276521b39ca8d767da8a/okhttp/src/commonJvmAndroid/kotlin/okhttp3/Request.kt#L332-L357)，密钥派生与加密走[系统密码库](https://nodejs.org/api/crypto.html) | 密文封包、小于 64 KB 的分批规则、重放去重、写入成功后删远端、轮换密钥和换机重排由本项目实现。二维码不存长期共享密钥。 |
| P3 · 桌面 | [Electron 托盘](https://github.com/electron/electron/blob/d68d43e19e9024127e0ad4d327b2db755a77053f/docs/api/tray.md#L15-L34)、[快捷键](https://github.com/electron/electron/blob/d68d43e19e9024127e0ad4d327b2db755a77053f/docs/api/global-shortcut.md#L13-L41)、[Milkdown Crepe](https://github.com/Milkdown/milkdown/blob/7b7dd9457679971b2edf6bb81aacfd5b3a1f47b7/packages/crepe/src/core/builder.ts#L271-L332)、[chokidar](https://github.com/paulmillr/chokidar/blob/21f5a565bf7311bc6b1ab094c968ebceecc6f94b/src/index.ts#L828-L843)（MIT） | 预热轻量浮窗、动态加载编辑器、归还焦点、90 秒上下文、撤销和外部文件冲突自己做。[常见 Electron 模板的子窗口](https://github.com/electron-vite/electron-vite-react/blob/18d31d5dcfe6637aa1dd6699babcab1849c83f98/electron/main/index.ts#L108-L119)开启 Node 并关闭隔离，不能照搬。遵循 [Electron 隔离建议](https://www.electronjs.org/docs/latest/tutorial/security)，仅暴露指定业务动作。 |
| P4 · 手机 | Android 官方 [离线仓库](https://github.com/android/nowinandroid/blob/2982e63cb691ad49cd009aab43dc206fee6699c2/core/data/src/main/kotlin/com/google/samples/apps/nowinandroid/core/data/repository/OfflineFirstTopicsRepository.kt#L35-L66)、[后台同步](https://github.com/android/nowinandroid/blob/2982e63cb691ad49cd009aab43dc206fee6699c2/sync/work/src/main/kotlin/com/google/samples/apps/nowinandroid/sync/workers/SyncWorker.kt#L48-L98)和[磁贴声明](https://github.com/android/user-interface-samples/blob/2c0b04e9092410a14381b86c168034a52243b85b/Quick-Settings/app/src/main/AndroidManifest.xml#L36-L49)（Apache-2.0）可作起点 | 保留 Room 作为手机离线读写入口。磁贴弹出图片选择或授权入口，不能承诺静默截取微信画面。[系统截屏会话需要用户同意](https://developer.android.com/media/grow/media-projection)。应用另做连截分组、暂停采集和锁屏脱敏。 |
| P5 · 迁移与核对 | [飞书 Node SDK](https://github.com/larksuite/node-sdk/blob/4f69725bfb011a793ea58cd9f2d0af680f9c8f5e/client/client.ts#L26-L79)、[ExcelJS 公式与缓存值](https://github.com/exceljs/exceljs/blob/5bed18b45e824f409b08456b59b87430ded023ab/lib/doc/cell.js#L249-L267)、[csv-parse](https://github.com/adaltas/node-csv/blob/e1c61ed14c94adce128648914c485a985ad1bf49/packages/csv-parse/lib/index.js#L87-L113)、[fflate](https://github.com/101arrowz/fflate/blob/cdd3dcc97a2441145b8195fdf11119e9275e95c4/src/index.ts#L3946-L3962)（MIT）。有 Word 样本再接 [Mammoth](https://github.com/mwilliamson/mammoth.js/blob/46b90953765e0bbd64be32b07f167ca83464aa41/lib/index.js#L13-L39)（BSD-2-Clause） | 原件只读。扫出仅链接的 .url，建立双向映射和差异清单。公式字符串、缓存值、重新计算、图表和附件分别验收。ZIP 先限大小和数量，再检查路径。 |

### 三个会影响选型的工程细节

1. **先补齐恢复所需的数据，再谈删库重建。** 手册列出的开放文件包含最新状态、部分历史和记忆墓碑。若要还原所有待发操作、因果父链、各端已确认位置和设备吊销状态，还要指定它们在 `.assistant/` 之外的持久化位置。建议追加可重放的操作日志和带校验的快照清单，身份私钥留在系统凭据库。恢复不出安全状态时要求重新配对。SQLite 明确说明 [WAL 下多个数据库无法作为整体原子提交](https://www.sqlite.org/wal.html)，要允许从半次写入中恢复。
2. **网络库送到消息后，仍需核对顺序。** 同一操作可能经直连和 WebDAV 各到一次，较新的包也可能先到。仅拿“见过的最大时钟”当收齐位置会漏掉较早的包。按设备另设连续发送序号和收齐位置，或显式请求缺失操作，按 `op_id` 去重。两端都基于同一个 `base_op_id` 改到不同时间时，保留两份修改及手机当前实际排程。Offlog 的[PouchDB 冲突处理](https://github.com/hrach-gevorgyan/offlog/blob/ba377e330afdc4fffec29fb56418e25e309aa171/offlog-app/src/lib/db/sync.ts#L279-L320)和[Svelte/Tauri 浮窗](https://github.com/hrach-gevorgyan/offlog/blob/ba377e330afdc4fffec29fb56418e25e309aa171/offlog-app/src/lib/desktop/quickWindow.ts#L1-L28)作交互参考，不能原样嵌入这套 SQLite / Electron 架构。
3. **手机排成功和最终响铃要分别验收。** 最新操作、设备、`scheduledOpId` 与目标时间一致，处于 `EXACT` 且通知可用，才显示「手机已精确设好」。旧回执不能覆盖新操作。若同一操作的权限先后变化，需给回执增加设备内的排程顺序信息以防旧状态回流。保留近似、权限阻断、待核实和分叉状态。十秒误差、300 毫秒唤起、500 毫秒搜索和恢复耗时均须实测。[Android 闹钟权限与恢复说明](https://developer.android.com/develop/background-work/services/alarms)

### M2–M4 留到对应阶段再接

| 需求 | 源码与处理建议 |
| --- | --- |
| M2 · 行程与快递 | [和风天气分钟预报](https://github.com/qwd/qweather-android-sdk/blob/a52dc1ae6f0cb7bd1445ce6556e378a33c16540c/docs/zh/minutely/minutely-precipitation.md#L10-L34)可查调用参数，本轮未核实其示例的独立复用许可。[快递 100 Java 示例](https://github.com/kuaidi100-api/java-demo/blob/6e6ab12fb509d094c25d2a87eb34ebd44757ce4c/src/main/java/com/kuaidi100/sdk/api/QueryTrack.java#L19-L51)的 [POM 标注 Apache-2.0](https://github.com/kuaidi100-api/java-demo/blob/6e6ab12fb509d094c25d2a87eb34ebd44757ce4c/pom.xml#L17-L24)，可参考查询字段，先核对具体版本与安卓依赖。 地图按手册选定供应商后再接算路。代码许可和服务额度分开核对。自己实现行程匹配、变更去重、三秒超时回退、手动关闭和授权范围。 |
| M3 · 自动记账 | 优先改 SmartLedger（[MIT](https://github.com/huanghhcri/SmartLedger/blob/26dcbd02dba0c01dcf6aea45d1bc60b21787f435/LICENSE)）的[通知字段提取](https://github.com/huanghhcri/SmartLedger/blob/26dcbd02dba0c01dcf6aea45d1bc60b21787f435/app/src/main/java/com/smartledger/service/PaymentNotificationListener.kt#L556-L618)、[支付解析](https://github.com/huanghhcri/SmartLedger/blob/26dcbd02dba0c01dcf6aea45d1bc60b21787f435/app/src/main/java/com/smartledger/service/NotificationParser.kt#L880-L919)和[双来源判别](https://github.com/huanghhcri/SmartLedger/blob/26dcbd02dba0c01dcf6aea45d1bc60b21787f435/app/src/main/java/com/smartledger/service/DedupHelper.kt#L107-L166)。移除第 615 行输出通知正文的日志。钱包通知、银行通知和官方账单分别留证，同额相邻消费仅提候选，不能照用原项目的自动合并写库。 |
| M3 · 表格与多维表格 | [Univer Sheets](https://github.com/dream-num/univer/blob/e16693632372a7df3494dc89b4a3b5913e215bf4/packages/sheets/src/plugin.ts#L77-L117)（Apache-2.0）按需加载。[TanStack Table](https://github.com/TanStack/table/blob/9fd5282b5d7d62401a7b60bcef21e7d0675f49c8/packages/react-table/src/useTable.ts#L149-L177) 与 [Virtual](https://github.com/TanStack/virtual/blob/0741dc6fc67a7103e7012d66fc7276d915bd7a8b/packages/react-virtual/src/index.tsx#L290-L319)（MIT）只处理视图和长列表。字段关系、公式引用、日历和提醒统一走现有数据。Univer [官方 Office 转换涉及服务端 Pro 模块](https://docs.univer.ai/server/import-export)，不能据此承诺免费离线无损往返。 |
| M3 · 飞书 Base 与邮箱 | [飞书原生备份](https://www.feishu.cn/hc/zh-CN/articles/360049067854-导出或导入多维表格)保留 .base，另取附件 ZIP、数据和[授权元数据](https://open.feishu.cn/document/docs/bitable-v1/faq?lang=zh-CN)。本轮没核实可直接还原所有视图和自动化的本地解析器。缺失部分进清单。邮箱可选 [ImapFlow](https://github.com/postalsys/imapflow/blob/13d3429d07822a763cb3e820d0f09679c2c5279d/src/imap-flow.ts#L4012-L4032)（MIT），只读打开获准邮箱，发票归属、重复检测另做。 |
| M4 · 模型与语音 | 需要本地模型时，可接 [Ollama JS 对话](https://github.com/ollama/ollama-js/blob/9aad0ec50e8ced7709975170c3cc024b4778d557/src/browser.ts#L152-L178)及[向量接口](https://github.com/ollama/ollama-js/blob/9aad0ec50e8ced7709975170c3cc024b4778d557/src/browser.ts#L298-L315)（MIT）。多供应商需求明确后才评估 [AI SDK](https://github.com/vercel/ai/blob/2c6308e770ace7cbce9d83e953e123571b5119ba/packages/ai/src/generate-text/generate-text.ts#L257-L285)（Apache-2.0）。[sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/blob/bac966d783e45b7661235bae406a0a38232cb3c4/sherpa-onnx/kotlin-api/OfflineRecognizer.kt#L184-L238)（Apache-2.0）有离线热词入口，中文模型和词表效果另测，模型权重另核许可。 |
| M4 · 记忆与后台工作 | 参考 [Mem0 记忆写入](https://github.com/mem0ai/mem0/blob/50d6f4435b39a94fcc410fc25b45e237849d3bc5/mem0-ts/src/oss/src/memory/index.ts#L720-L763)、[搜索](https://github.com/mem0ai/mem0/blob/50d6f4435b39a94fcc410fc25b45e237849d3bc5/mem0-ts/src/oss/src/memory/index.ts#L1332-L1366)、[删除](https://github.com/mem0ai/mem0/blob/50d6f4435b39a94fcc410fc25b45e237849d3bc5/mem0-ts/src/oss/src/memory/index.ts#L1701-L1726)及[遥测调用](https://github.com/mem0ai/mem0/blob/50d6f4435b39a94fcc410fc25b45e237849d3bc5/mem0-ts/src/oss/src/memory/index.ts#L589-L629)（Apache-2.0），参考 [LangGraph 检查点](https://github.com/langchain-ai/langgraphjs/blob/fee65d647ff5c03355413a63dbc201a10bca9c8d/libs/checkpoint/src/base.ts#L180-L226)（MIT）。首版沿用自己的 JSONL、SQLite 和任务进度。长期偏好确认、TTL、忘记后防止重新提炼、备份恢复与 `LOCAL_ONLY` 必须由本地应用保证。 |
| M4 · 搜索和网页 | 如已授权联网，可接 Tavily JS 的[搜索](https://github.com/tavily-ai/tavily-js/blob/1ffdb04a0966517edb2b2f4c1b8a7311a48b64ef/src/search.ts#L49-L80)和[正文提取](https://github.com/tavily-ai/tavily-js/blob/1ffdb04a0966517edb2b2f4c1b8a7311a48b64ef/src/extract.ts#L22-L49)（MIT）。 [Mozilla Readability](https://github.com/mozilla/readability/blob/ab4027a8b37669745016869a37a504727992b2ba/Readability.js#L2747-L2790)（Apache-2.0）可从已取得的 HTML 页面提取正文。检索查询的脱敏、来源可信度、草稿审批和预算另做。 |

### 实际取用顺序与许可记录

- **第一批从 P1 开始。** 先做“明早提醒”与“补班周日”两条时间用例，再验证同一提醒离线改出两条分支，删除 SQLite 后从开放文件恢复两条分支和真实手机回执。P2 复用协议传输，P3 接桌面入口，P4 加入上面的安卓源码，P5 再取迁移和会话解析代码。这里列的是未来验收方式。
- **复制前登记来源。** 记录仓库、提交、文件、行段、原作者、许可证、修改点和本地落点。对 [MIT](https://opensource.org/license/mit) 代码保留版权与许可声明。对 [Apache-2.0](https://www.apache.org/licenses/LICENSE-2.0) 代码随分发附许可，保留适用声明和 NOTICE，标明修改。另按 [ISC](https://github.com/npm/write-file-atomic/blob/23e111d95367e1d987c1b4d7823791eaaf6b21df/LICENSE.md) 与 [BSD-2-Clause](https://github.com/mwilliamson/mammoth.js/blob/46b90953765e0bbd64be32b07f167ca83464aa41/LICENSE) 原文保留要求的声明。仓库公开不能代替许可，服务、模型权重、资产和依赖分别核对。未明确授权的片段只研究行为。

---

## 12 月 12 日的选型依据

以下保留当时对需求 01–21 的横向比较与问题记录，供手册引用。实际取用按上面复核和最新架构执行。旧章节中的修正建议有些已经写入现行契约。

**交互体验参考**　Offlog 的双端操作、Super Productivity 的提醒恢复、Codex History Viewer 的工作记录解析，分别演示电脑和手机怎么接力、设备重启后怎么继续提醒、怎样从真实工作中提取有用的进展。

保留 Windows 主库、安卓离线执行、开放格式这三项约束。现有应用各有自己的存储与同步方式。把一整套应用改成你的秘书，最早就会遇到两个任务库、两套冲突规则和两套权限。建议由自己的应用持有任务编号、提醒回执、原始证据和审批记录，其他工具按需读写明确的文件或草稿。

### 建议先试的一个实际过程

你在 Windows 上说“明早九点提醒我选驱动板，先把三款 50 元以内的备选整理好”。这句话应该拆成两件独立的事。

1. **提醒**立刻发给手机，安卓登记本地闹钟，再把这一版的执行状态传回来。即使电脑半夜关机、没有做好对比表，九点的提醒依然有用。
2. **备料**在 Windows 联网时进行。限定来源和搜索预算，只写待审草稿，注明价格、库存核实时间和缺失项。找不到三款就按实际数量报告。
3. **第二天**手机通知显示“已找到两款，另有一款没核实价格”。你点开看依据，再决定是否创建下一节点。报价不记为消费，草稿完成也不自动完成选型。

这是我建议的跨模块验收场景，涉及需求 03、05、13、14、15、20、21。可以先用一份人工准备的草稿验证整个操作，再投入自动检索。

## 一、最值得直接看的六个项目

下表链接指向正式发布页。日期为发布日，后面引用的源码取自调研时默认分支，可能比发布包更新。已查看发布信息和源码，未下载运行安装包。

| 项目与发布记录 | 仓库许可证 | 值得亲自体验的部分 | 仍需自己解决 |
| --- | --- | --- | --- |
| [Offlog v7.3.0](https://github.com/hrach-gevorgyan/offlog/releases/tag/v7.3.0) · 12 月 8 日 | MIT | Windows 托盘快捷录入、安卓桌面小组件、配对后局域网同步、冲突选择。发布页同时有 Windows 和安卓包。 | 同步依赖两端能互通。要补手机实际排好闹钟的回执、离线改期和开放目录。 |
| [Super Productivity v20.3.2](https://github.com/super-productivity/super-productivity/releases/tag/v20.3.2) · 12 月 6 日 | MIT | 从今天计划进入专注计时，结束后留下工时。也有 Windows 和安卓包。 | 需要区分不可错过的行程与可折叠的普通通知，按自己的节点规则续办。 |
| [Life Assistant v2.0.6](https://github.com/ced2711/life-assistant/releases/tag/v2.0.6) · 10 月 19 日 | AGPL-3.0 | 最适合参考综合首页。今日、待办、日历、账本、笔记同处一个离线应用，Windows 和安卓都有发布包。 | 可选同步使用 Google Drive 或私有 GitHub 仓库的加密快照。要另做本地直连和对时效有严格要求的提醒。 |
| [SmartLedger v1.0.39](https://github.com/huanghhcri/SmartLedger/releases/tag/v1.0.39) · 12 月 8 日 | MIT | 看支付通知识别、折叠通知补全、银行扣款重复和监听断开提示。 | 通知权限范围大，先看代码再决定是否安装。能否覆盖你手机的支付渠道尚未实测。 |
| [Codex History Viewer 3.0.3](https://github.com/HizTam/codex-history-viewer/releases/tag/3.0.3) · 12 月 10 日 | MIT | 直接对应你已有的 Codex、Antigravity 工作记录。适合看会话发现、检索和交接。 | 还要补 ChatGPT 个人历史导入、本人决定的前后关系、项目证据分级和导出前脱敏。 |
| [HAPI v0.37.3](https://github.com/tiann/hapi/releases/tag/v0.37.3) · 12 月 7 日 | AGPL-3.0 | 看电脑上的任务遇到选择时，怎样交到手机上回答。支持 Codex 和 Antigravity CLI 等入口。 | 支持接入的会话有范围。自己的秘书只需传递有限选项，不宜默认开放整个终端。 |

### 看过源码后，为什么这样选

**最接近你第一阶段的成品是 Offlog。** [项目说明](https://github.com/hrach-gevorgyan/offlog)里，Windows 端带 NyxDB，手机和电脑通过本地网络配对。它的[同步实现](https://github.com/hrach-gevorgyan/offlog/blob/ba377e330afd/offlog-app/src/lib/db/sync.ts)围绕 PouchDB 复制和冲突处理展开。它允许挑选保留哪个版本。你的要求还要同时保留冲突原文、按字段或段落合并。可以照着体验交互，存储仍用现有设计。其[提醒权限逻辑](https://github.com/hrach-gevorgyan/offlog/blob/ba377e330afd/offlog-app/src/lib/notifications.ts#L78-L105)和[相关测试用例](https://github.com/hrach-gevorgyan/offlog/blob/ba377e330afd/offlog-app/tests/exactAlarm.test.ts#L47-L64)还区分了精确权限未开和重新授权。

**手机可靠性重点看 Super Productivity。** [调度代码](https://github.com/super-productivity/super-productivity/blob/bd16cbeecea2/android/app/src/main/java/com/superproductivity/superproductivity/service/ReminderNotificationHelper.kt#L121-L155)会按权限选择精确或非精确闹钟。[重启与应用更新处理](https://github.com/super-productivity/super-productivity/blob/bd16cbeecea2/android/app/src/main/java/com/superproductivity/superproductivity/receiver/BootReceiver.kt#L13-L39)及[重新授权处理](https://github.com/super-productivity/super-productivity/blob/bd16cbeecea2/android/app/src/main/java/com/superproductivity/superproductivity/receiver/ExactAlarmPermissionReceiver.kt#L12-L36)都考虑了重新登记。反观 [Life Assistant 的调度实现](https://github.com/ced2711/life-assistant/blob/612fbf826615/android/src/main/java/com/ced2711/lifetracker/worker/WorkScheduler.kt#L198-L241)，可见通过 WorkManager 延迟派发 ReminderWorker。它适合参考任务组织，不能据此推断能满足你的十秒指标。

**自动记账最值得读的是两个文件。** [PaymentNotificationListener.kt](https://github.com/huanghhcri/SmartLedger/blob/26dcbd02dba0/app/src/main/java/com/smartledger/service/PaymentNotificationListener.kt#L122-L147)处理新通知及事件时间。[DedupHelper.kt](https://github.com/huanghhcri/SmartLedger/blob/26dcbd02dba0/app/src/main/java/com/smartledger/service/DedupHelper.kt#L25-L48)按收银台与银行、同商户、不同钱包分别设窗口，后续还[区分同渠道重复推送](https://github.com/huanghhcri/SmartLedger/blob/26dcbd02dba0/app/src/main/java/com/smartledger/service/DedupHelper.kt#L130-L166)。值得借鉴的是区分不同证据的思路。具体多少秒要用本人账单验证。

**跨 AI 最好分开解决“读过什么”和“允许做什么”。** [Codex History Viewer 的 Antigravity 日志解析](https://github.com/HizTam/codex-history-viewer/blob/54ce9adb2e75/src/antigravity/antigravityJsonl.ts#L55-L98)按会话文件和步骤检查记录，JSONL 在这里承担补充作用。我们已能读到本机普通会话记录，第一版只需读取获准的用户输入、公开回复和产物线索。[HAPI 的支持矩阵](https://github.com/tiann/hapi/blob/26e06e88811e/docs/guide/agents.md)及[Codex 审批实现](https://github.com/tiann/hapi/blob/26e06e88811e/cli/src/codex/utils/permissionHandler.ts)可用于设计手机审批。读取历史无需同时获得控制权限。

## 二、把你新增的第 14–21 项落到开源项目上

这里按用途推荐。日期是调研时 GitHub 默认分支最近一次提交的 UTC 日期，集中在 2026 年，个别较早的单独注明。最近提交也可能只是更新依赖、翻译或说明，不能单独证明质量。许可证按对应仓库列示，独立模型、插件和服务需分别核对。

| 新增需求 | 建议参考的项目及维护信号 | 可以借鉴什么 | 自己的规则 |
| --- | --- | --- | --- |
| 14　提前备料、恢复工位 | [PowerToys](https://github.com/microsoft/PowerToys) · MIT · 12-11；[OpenClaw 定时任务](https://github.com/openclaw/openclaw/blob/7bffc0f2cce1/docs/cli/cron.md) · MIT · 12-12 | [Workspaces](https://learn.microsoft.com/en-us/windows/powertoys/workspaces) 保存窗口布局、启动应用并传入参数。定时任务可以参考其独立会话设计。 | 另存文档路径、段落、网址、未决问题。启动应用不能保证恢复所有光标位置。草稿只写到指定目录，任务设次数、时限与费用上限。 |
| 15　跨 AI 接续、手机拍板 | [Codex History Viewer](https://github.com/HizTam/codex-history-viewer) · MIT · 12-10；[HAPI](https://github.com/tiann/hapi) · AGPL-3.0 · 12-11 | 前者读记录，后者处理支持的交互会话。 | 一条决定应带来源、适用项目、被哪条新决定取代。手机批准旧版本的草稿不能放行新版本。 |
| 16　精力排程、承诺预警 | [Kairos](https://github.com/SKOHscripts/Kairos) · AGPL-3.0 · 12-06；[Personal OS](https://github.com/jordantcarlisle/personal-os) · MIT · 04-30 | Kairos 根据完成记录估时间并安排空档。Personal OS 是能直接阅读的每日计划模板，会质疑超量承诺。 | 从“只有手机、20 分钟、低精力”三个条件起步，先剔除不合适的事，再给两个选项。避免从屏幕时间猜测精神状态。 |
| 17　人物与承诺 | [Clawdex](https://github.com/openclaw/clawdex) · MIT · 11-03；[Monica](https://github.com/monicahq/monica) · AGPL-3.0 · 12-12 | 前者展示联系人如何保存在独立 Markdown 档案，后者展示人物关系、群组与时间线。 | 人物卡引用承诺、借还、账目原件。展示实际约定日和交付日，样本不足时不自动给人贴信用标签。 |
| 18　来源追溯、决策回访 | [QMD](https://github.com/tobi/qmd) · MIT · 12-05；[Graphiti](https://github.com/getzep/graphiti) · Apache-2.0 · 12-11 | 前者支持本地 Markdown 的全文与语义检索，后者能表达事实的来源与生效时间。 | 第一版用 SQLite 保存原文位置、预期、实测、复查日期和替代关系。先检验全文搜索能否解决问题，再加模型和图数据库。 |
| 19　钱、物、订阅、契约 | [Homebox](https://github.com/sysadminsmedia/homebox) · AGPL-3.0 · 12-11；[ActivityWatch](https://github.com/ActivityWatch/activitywatch) · MPL-2.0 · 12-11 | 物品、位置、保修资料加上[前台应用活动](https://github.com/ActivityWatch/docs/blob/master/src/watchers.rst)，分别提供资产与使用线索。 | 手机使用、后台软件和实体物品可能观测不到。只说“本电脑未见记录”，取消订阅由本人决定。合同提醒按最晚通知日倒推。 |
| 20　只在条件变化时打扰 | [changedetection.io](https://github.com/dgtlmoon/changedetection.io) · Apache-2.0 · 12-11 | 可以独立运行，观察网页内容或价格变化并通知。 | 官方接口或订阅源优先。只在跨过阈值、首次到货或预报变化影响行程时提醒。登录失效和抓取失败不等于降价或缺货。 |
| 21　半句话、耳机简报、隐私和开放文件 | [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx) · Apache-2.0 · 12-12；[Milkdown](https://github.com/Milkdown/milkdown) · MIT · 12-12 | 可分别验证离线语音识别、语音合成、说话检测与 Markdown 编辑体验。 | 耳机插话时先停播，再确认意图。指代不清时列两个候选。敏感信息默认隐藏。语音模型授权、体积、中文效果和耗电需单测。 |

## 三、文档、电子表格、多维表格怎么选

你的限制很有用。先问“关闭应用后，我手上的文件还能做什么”，再选编辑器。

| 用途 | 建议选型 | 上手先验证什么 |
| --- | --- | --- |
| 块式文档 | [Milkdown](https://github.com/Milkdown/milkdown) 的所见即所得 Markdown 编辑内核 | 图片使用相对路径。标题改名后，引用和项目节点还能否回到正确的段落？普通编辑器打开还能否看懂？ |
| 电子表格编辑 | [Univer](https://github.com/dream-num/univer) · Apache-2.0 · 12-12 | 先测粘贴、筛选、跨表公式、填充和撤销。官方的 [Office 文件转换方案](https://docs.univer.ai/server/import-export)使用服务端 `@univerjs-pro/exchange-node`，应独立核实授权与部署要求。不能由核心仓库的许可证推断整套转换可免费离线使用。 |
| 本地 XLSX 读写备选 | [ExcelJS](https://github.com/exceljs/exceljs) · MIT · 默认分支最近提交为 2024-01-12 | 用于限定范围的读写试验。先用有公式、日期、样式和图表的真实副本往返一次。未通过的特性保留原件，另存副本，不能直接承诺无损。 |
| 多维表格（交互参考 + 本地单库自建） | 交互参考 [Grist Core](https://github.com/gristlabs/grist-core) / [Grist Desktop](https://github.com/gristlabs/grist-desktop)（Apache-2.0）；**工程落地统一采用本地共享 `SQLite` + `TanStack Table / Virtual`** | 仅借鉴 Grist 的表间引用、公式与多视图交互，不嵌入其独立后端进程（避免双库割裂与拖慢 300ms 启动指标）。导出时同步保存稳定行号、`*.schema.json`、`*.views.json` 与 `.csv`，防止单份 CSV 丢失结构。 |

## 四、架构方案中建议先修正的六处

以下六条源码级复核建议**已获确认并全部正式合入** [个人助理架构设计与防呆落地方案](./个人助理架构设计与防呆落地方案.md)（包括 `op_id + base_op_id` 因果链、排程降级态细分、记账保留双原始流水候选配对、JSON/JSONL 开放快照无库冷重建、`E1~E5` 与 `A1~A3` 解耦命名、首页敏感数字默认掩码折叠）。此处保留原对照表供溯源。

| 现有约定 | 可能发生什么 | 建议处理 |
| --- | --- | --- |
| 仅比较提醒版本号 | 两端从第 4 版离线修改，一端改到 16:00，另一端改到 17:00，都会生成第 5 版。电脑可能收到与本次修改无关的确认。 | 给每次操作独立编号，带上共同基线。手机回传事项、操作编号、实际提醒时间和调度方式。并发改到不同时间时保留分歧，明确显示手机当前按哪个时间响。 |
| 登记精确闹钟后就视为可靠 | 权限撤销、设备重启、通知被禁，都会令“已设好”失去原来的含义。 | 分开记录“已同步、已精确排程、仅能近似排程、已触发、已处理”。把十秒作为目标机型的验收指标。系统说明用的是接近指定时刻，详见 [Android 闹钟指南](https://developer.android.com/develop/background-work/services/alarms)。 |
| 同额且落在时间窗口就归并 | 两次同店、同金额消费可能相隔很短。只规定商户名不同时交给本人，会漏掉这类情况。 | 同来源同交易号或重复导入记录可自动去重。其余先生成候选配对，保留两条来源。候选冲突时按你已有的 L2 规则确认，允许撤销。 |
| 删除索引仍能找回资料 | 文件还在，但人物关系、已废止的决定、多维视图、待补节点等可能只留在 SQLite。 | 逐项指定唯一可恢复来源。将决策链、事项状态、关联、视图等另存带版本的开放数据快照，备份原始数据库。用空目录重建一次才能证明能迁走。 |
| 有构建记录或命令成功就提升项目进度 | 一次查询成功或旧版本测试通过，与当前功能是否完成可能无关。 | 证据绑定具体项目、节点、操作类型和版本。文件存在只确认材料已形成，验收要指向对应版本。把证据级别和审批权限分开命名，避免两套 L1–L3 混用。 |
| 自动发现所有投屏并隐藏隐私 | 真正的投影、录屏、会议共享窗口和手机锁屏属于不同情境。只依赖捕获保护可能漏掉实体投影。 | 金额、姓名和敏感卡片默认折叠，解锁或主动点开后短时显示。共享检测触发全局隐藏，保留快捷键。[微软窗口内容保护说明](https://learn.microsoft.com/en-us/windows/win32/api/winuser/nf-winuser-setwindowdisplayaffinity)也明确说明其能力有限。 |

## 五、用你新增的 31–36 号场景决定先做哪个

| 场景 | 最小有用结果 | 最容易误判的地方 |
| --- | --- | --- |
| 31　明早对比三款驱动板 | 一张有来源、时间、价格、缺口的待审表，手机独立提醒 | 电脑没开机时只报告没备好，不能编出三款。 |
| 32　家里还有没有线材 | 能看见规格、数量、位置和最后一次盘点日期 | 买过不代表现在还有，借出和用掉要能登记。 |
| 33　会员、合同与证件到期 | 同时显示到期日和最后可操作日，例如提前 30 天通知退租 | 计费日、解约通知日和合同截止日往往不同。 |
| 34　三个月后的决策复盘 | 对照最初预期、实际证据和看不到的部分 | 没观测到活动的时间不算零使用。 |
| 35　给新 Codex 会话打包 | 一份能预览的 Markdown，只保留有效决定、文件依据、阻塞点和下一步 | 你之前纠正过的“同一个手机号”应保留。“两个手机号”仅留在变更记录，不能再发给下一位助手。 |
| 36　快递到站或外出日天气突变 | 只在情况改变且与你的实际安排相关时推送，带上一项行动 | 页面变化、请求失败、状态不变都不应反复打扰。 |

**优先顺序建议**　沿用 M1–M4。M1 先证明手机离线也能执行正确提醒。与此同时可以提前做第 35 项的只读小样，直接用已有的两段记录生成一页交接稿，无需先接通模型、远程控制或整套同步。M2 用项目和人物关联检验这页稿能否持续更新。M3 再验证账目与物品，M4 才给秘书外部巡检和远程审批能力。

**结论的适用范围**　这次核查了 GitHub 公开仓库、发布信息、默认分支提交、许可证标识、部分项目许可证原文及关键源码。建议中的“试用”指体验和比较，“参考”指了解产品行为和设计。没有安装应用、执行仓库代码、对外发送个人文件或做安卓双端实测。正式把第三方代码并入产品前，仍要对拟使用的版本、组件和分发方式逐项核对许可。
