import { Workbook } from 'exceljs'
import { type Base, kinds, cellValue } from '../src/bitable'
import { generateKeyPairSync } from 'node:crypto'
import { existsSync, readdirSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PersonalAssistantVault, SyncEngine } from '@assistant/core'
import { allowed, createActions, currentTargets, taskView } from '../src/main/actions'
import { Documents, safePath } from '../src/main/files'
import { classify,dateKey,dayAfter } from '../src/shared'
import { createNextProjectStep, visibleTodos, decisionsFor } from '../src/ui/services/assistantService'
import { parseMarkdownToBlocks, serializeBlocksToMarkdown } from '../src/ui/services/markdown'

it('只允许主框架调用各窗口自己的业务方法', () => {
  expect(allowed('quick', 'capture', true)).toBe(true)
  expect(allowed('main', 'chooseTime', true)).toBe(true)
  expect(allowed('main', 'chooseTime', false)).toBe(false)
  for (const key of ['openDoc', 'revoke', 'mail', 'overview']) expect(allowed('quick', key, true)).toBe(false)
  for (const key of ['fs', 'ipcRenderer', 'constructor', 'readFile']) expect(allowed('main', key, true)).toBe(false)
})

describe('工作台 IPC 与 Vault', () => {
  let vault: PersonalAssistantVault, engine: SyncEngine, desk: ReturnType<typeof createActions>
  const connect=()=>createActions(vault,engine,new Documents(vault), {
    changed() {}, quick() {}, dismiss() {}, pair:async()=>'',mail() {},sync:async()=>{},
    status:()=>({url:'',username:'',lan:'',shortcuts:[]}),
  })
  beforeEach(() => {
    const scratch = resolve(dirname(fileURLToPath(import.meta.url)), '../../../scratch')
    mkdirSync(scratch, { recursive: true })
    vault = new PersonalAssistantVault(mkdtempSync(join(scratch, 'p3-test-')))
    engine = new SyncEngine(vault)
    desk=connect()
  })
  afterEach(() => {
    vault.close()
    rmSync(vault.vaultPath, { recursive: true, force: true })
  })

  it('拦截跨目录访问、非 Markdown 文件和不安全的快递柜配置', () => {
    for (const name of ['docs/../memory/secret.md', 'docs/test.txt', 'docs/CON.md', 'docs/a.md:x.md']) {
      expect(() => desk.openDoc(name)).toThrow()
    }
    expect(() => safePath(vault.vaultPath, 'assets', 'assets/file.html')).toThrow()
    for (const url of ['http://example.com', 'https://u:p@example.com']) {
      expect(() => desk.mail({ url, username: '', password: '' })).toThrow()
    }
  })

  it('只有已配对手机对当前操作的有效回执才能点亮精确排程', () => {
    const key = generateKeyPairSync('x25519').publicKey.export({ format: 'der', type: 'spki' }).toString('base64')
    engine.registerPeer({ device_id: 'phone', device_name: '手机', platform: 'ANDROID', public_key_b64: key, status: 'ACTIVE' })
    const task = vault.createReminder({ title: '复习', event_time_ms: 100000 })
    const current = () => desk.overview().tasks[0]
    expect(current().label).toBe('已记录，等手机同步')
    const ack = { taskUid: task.task_uid, scheduledOpId: task.latest_op_id, ackedAtMs: 10, actualNotifyTimeMs: 100000 }
    const phone = { deviceId: 'phone' }
    vault.applyAlarmAck({ ...ack, scheduleMode: 'INEXACT_FALLBACK', ackSeq: 1 }, phone)
    expect(current().label).toBe('手机仅近似排程（权限降级）')
    vault.applyAlarmAck({ ...ack, scheduleMode: 'PERMISSION_BLOCKED', actualNotifyTimeMs: null, ackSeq: 2 }, phone)
    expect(current().label).toBe('手机通知被禁')
    vault.applyAlarmAck({ ...ack, scheduleMode: 'EXACT', ackSeq: 3 }, phone)
    expect(current()).toMatchObject({ label: '手机已精确设好', actual_notify_time_ms: 100000 })
    expect(taskView(current()).state).toBe('RECORDED_UNSYNCED')
    vault.db.prepare('UPDATE paired_devices SET permissions_health_json=?').run('{"notifications":false}')
    expect(current().state).toBe('PERMISSION_BLOCKED')
    desk.revoke('phone')
    expect(current().state).toBe('RECORDED_UNSYNCED')
    vault.applyReminderOperation({ taskUid: task.task_uid, opType: 'DISMISS', baseOpId: task.latest_op_id })
    expect(current().label).toBe('已响铃待处理（划掉未完成）')
  })

  it('并排保留两个候选与手机回执，阻止过期裁决，采用指定时间后等待新回执', () => {
    const task = vault.createReminder({ title: '见面', event_time_ms: 10000 })
    const base = { taskUid: task.task_uid, baseOpId: task.latest_op_id }
    vault.applyReminderOperation({ ...base, opType: 'RESCHEDULE', opId: 'a', eventTimeMs: 20000 })
    vault.applyReminderOperation({ ...base, opType: 'RESCHEDULE', opId: 'b', eventTimeMs: 30000, deviceId: 'phone' })
    vault.applyAlarmAck({ taskUid: task.task_uid, scheduledOpId: 'a', actualNotifyTimeMs: 20000,
      scheduleMode: 'EXACT', ackedAtMs: 12 }, { deviceId: 'phone' })
    const view = desk.overview().tasks[0]
    expect(view).toMatchObject({ state: 'CONFLICT', scheduled_op_id: 'a', actual_notify_time_ms: 20000 })
    expect(view.forks.map(f => f.eventTimeMs)).toEqual([20000, 30000])
    expect(() => desk.chooseTime(task.task_uid, ['a', 'old'], 'a')).toThrow()
    expect(() => desk.complete(task.task_uid, view.latest_op_id)).toThrow()
    desk.chooseTime(task.task_uid, ['a', 'b'], 'b')
    expect(desk.overview().tasks[0]).toMatchObject({ state: 'RECORDED_UNSYNCED', forks: [], notify_time_ms: 30000 })
  })

  it('中文提醒拦截模糊时间，90 秒内唯一归属可撤销，多候选不自动选择', () => {
    const path = desk.createDoc('课程/笔记')
    desk.openDoc(path)
    const [target] = desk.candidates()
    const views = new Map([[path, { at: 123, target }]])
    expect(currentTargets(views, 90123)).toEqual([target])
    expect(currentTargets(views, 90124)).toEqual([])
    expect(() => desk.capture({ mode: 'reminder', text: '明晚提醒我' })).toThrow()
    const before = Date.now()
    const receipt = desk.capture({ mode: 'reminder', text: '明晚八点复习', target })
    expect(receipt.until).toBeGreaterThanOrEqual(before + 10000)
    expect(desk.overview().tasks[0]).toMatchObject({ origin: path, title: '复习' })
    desk.reassign(receipt.recordId)
    expect(desk.overview().tasks[0].origin).toBeUndefined()
    expect(() => desk.reassign(receipt.recordId)).toThrow()
    const project = vault.saveProject({ slug: 'study', name: '学习' })
    desk.openProject(project.project_uid)
    expect(desk.candidates()).toHaveLength(2)
    const note = desk.capture({ mode: 'note', text: '补充一条' })
    expect(note).toMatchObject({ until: 0, target: undefined })
  })

  it('追加与派生待办保留双向锚点，搜索按层排序', () => {
    const path = desk.createDoc('课程/笔记')
    const source = vault.saveRecord({ source_type: 'QUICK_NOTE', raw_text: '询问安装', privacy_scope: 'PRIVATE_MASKED' }).record_uid
    desk.appendRecord(source, path)
    desk.appendRecord(source, path)
    const task = desk.capture({ mode: 'reminder', text: '明晚八点询问安装', source })
    vault.saveRecord({ source_type: 'SCREENSHOT', ocr_text: '安装' })
    expect(desk.openDoc(path).body.split('assistant://record/' + source)).toHaveLength(2)
    expect(desk.openDoc(path)).toMatchObject({ related: [source] })
    expect(desk.overview().records.find(r => r.record_uid === source)).toMatchObject({ documents: [path], tasks: [task.taskId] })
    const results = desk.search('安装')
    expect(results.map(r => r.curation_tier)).toEqual(['LINKED_EVIDENCE', 'LINKED_EVIDENCE', 'LINKED_EVIDENCE', 'RAW_STREAM'])
    expect(results[0].body).toContain('安装')
  })

  it('外部修改与未保存草稿冲突时返回磁盘版本，拒绝静默覆盖', () => {
    const path = desk.createDoc('工作')
    const doc = desk.openDoc(path)
    const file = join(vault.vaultPath, path)
    writeFileSync(file, '外部修改')
    const result = desk.saveDoc(path, doc.version, '本地草稿')
    expect(result).toMatchObject({ conflict: true, disk: { body: '外部修改' } })
    expect(readFileSync(file, 'utf8')).toBe('外部修改')
    expect(desk.saveDoc(path, result.disk.version, '本地草稿').conflict).toBe(false)
    expect(desk.search('本地草稿')[0].uid).toBe(path)
  })

  it('目录树、表格 JSON 与 CSV 同步移动、软删、撤销，重开后仍能读取',async()=>{
    desk.manage({action:'folder',name:'书房'})
    const folder=desk.workbench().folders.find(x=>x.name==='书房')!
    await desk.saveWork({files:[{id:'table',folderId:folder.id,folderName:'书房',updatedAt:'',name:'报价',kind:'xlsx',
      starred:false,sheets:[{id:'sheet',name:'采购',columns:['A'],rows:[{id:'row',cells:{A:'玻璃,门'}}]}]}]})
    const root=vault.vaultPath
    const csv=join(root,'docs/书房/报价.csv')
    expect(readFileSync(csv,'utf8')).toContain('"玻璃,门"')
    desk.manage({action:'rename',id:folder.id,name:'采购'})
    desk.manage({action:'move',id:'table',target:'root'})
    expect(existsSync(join(root,'docs/报价.sheet.json'))).toBe(true)
    const token=desk.manage({action:'trash',id:'table'})!
    expect(existsSync(join(root,'docs/报价.csv'))).toBe(false)
    expect(readdirSync(join(root,'.trash',token))).toContain('报价.csv')
    desk.restore(token)
    expect(()=>desk.restore(token)).toThrow()
    expect(connect().workbench().files[0].workbook?.sheets.sheet?.cellData?.[0][0].v).toBe('玻璃,门')
    expect(()=>desk.manage({action:'rename',id:'table',name:'../secret'})).toThrow()
  })

  it.each(['待办','项目','往来'])('从%s完成后，三处同时完结并生成唯一尾款事项',async(origin)=>{
    desk.capture({mode:'reminder',text:'小李借走电池'})
    const base=desk.workbench()
    vault.saveProject({name:'木工',slug:'wood',project_uid:'wood'})
    const p=createNextProjectStep(desk.workbench().projects[0],{resultNote:'订金已付',nextTitle:'验收书柜',
      ownerMode:'waiting_other',contactId:base.people[0].id,contactName:'小李',followUpTime:'明晚八点'})
    p.procurement={totalQuote:1000,paidDeposit:300,remainingBalance:700,balanceTriggerNote:'验收'}
    await desk.saveWork({projects:[p]})
    const s=connect().workbench()
    const c=s.commitments.find(x=>x.stepId)!
    const t=s.todos.find(x=>x.id===c.reminderId)!
    expect(t).toMatchObject({eventTime:'20:00',receiptLabel:'已记录，等手机同步'})
    if(origin==='待办')desk.complete(t.id,t.head!)
    if(origin==='项目')await desk.saveWork({projects:[{...s.projects[0],steps:s.projects[0].steps.map(x=>({...x,status:'done'}))}]})
    if(origin==='往来')await desk.saveWork({commitments:[{...c,status:'done'}]})
    const end=connect().workbench()
    expect(end.projects[0].steps[0].status).toBe('done')
    expect(end.commitments.find(x=>x.id===c.id)?.status).toBe('done')
    expect(end.todos.find(x=>x.id===t.id)?.completed).toBe(true)
    expect(end.todos.filter(x=>x.title.includes('支付尾款'))).toHaveLength(1)
    expect(readFileSync(join(vault.vaultPath,'projects/wood/PROJECT_BRIEF.md'),'utf8')).toContain('验收书柜')
    expect(existsSync(join(vault.vaultPath,'projects/wood/workbench.json'))).toBe(true)
  })

  it('无时间待安排、跨天未完汇入今日，三次真实顺延后派生拍板卡',()=>{
    const id=desk.capture({mode:'reminder',text:'研究相机'}).taskId!
    expect(vault.getReminder(id)?.notify_time_ms).toBeNull()
    const overdue=vault.createReminder({title:'跟进维修',event_time_ms:Date.now()-86400000})
    expect(visibleTodos(desk.workbench().todos,'today').map(t=>t.id)).toEqual([overdue.task_uid])
    expect(visibleTodos(desk.workbench().todos,'unscheduled')[0].id).toBe(id)
    for(let i=1;i<=3;i++)desk.reschedule(overdue.task_uid,vault.getReminder(overdue.task_uid)!.latest_op_id,dayAfter(dateKey(),i),'14:00')
    expect(decisionsFor(desk.workbench())).toContainEqual(expect.objectContaining({kind:'gentle_relief',deferCount:3}))
  })

  it('万能输入分类与全域搜索跨重启保留，原始流水折叠在末尾',()=>{
    const samples=['明晚八点复习','午饭 28','小李借走电池','二抽屉 3根C口线','速记 小李']
    expect(samples.map(classify)).toEqual(['reminder','ledger','commitment','inventory','note'])
    for(const text of samples)desk.capture({mode:'reminder',text})
    const next=connect()
    expect(next.search('小李').map(x=>x.kind)).toEqual(['CONTACT','COMMITMENT','RECORD'])
    expect(next.search('小李').at(-1)?.curation_tier).toBe('RAW_STREAM')
    expect(next.search('C口线')[0].kind).toBe('INVENTORY')
    expect(next.search('午饭')[0].body).toContain('28')
    expect(next.workbench().inventory[0]).toMatchObject({location:'二抽屉',quantity:'3根',name:'C口线'})
    expect(existsSync(join(vault.vaultPath,'memory/crm_ledger.json'))).toBe(true)
    expect(next.search('复习').some(x=>x.kind==='REMINDER')).toBe(true)
  })

  it('演示种子只初始化一次，清理保留用户自行创建的资料',async()=>{
    await desk.initialize()
    const sample=desk.workbench()
    expect(sample.demo).toBe(true)
    expect(sample.files.some(x=>x.kind==='bitable')).toBe(true)
    desk.createDoc('我的文档')
    desk.capture({mode:'reminder',text:'早餐 12'})
    const token=desk.clearDemo()!
    expect(desk.workbench().projects).toHaveLength(0)
    desk.restore(token)
    expect(desk.workbench().files).toHaveLength(sample.files.length+1)
    desk.clearDemo()
    const again=connect()
    await again.initialize()
    const empty=again.workbench()
    expect(empty.demo).toBe(false)
    expect(empty.files.map(f=>f.name)).toEqual(['我的文档.md'])
    expect(empty.ledgerEntries.map(e=>e.amount)).toEqual([12])
    expect(empty.todos).toHaveLength(0)
    expect(empty.projects).toHaveLength(0)
  })

  it('文档粘贴资产按哈希去重，移动目录后回链与分层索引仍可用',()=>{
    const path=desk.createDoc('设计/照片')
    const bytes=Uint8Array.from([1,2,3])
    const first=desk.attach('现场.png',bytes,undefined,path)
    const other=desk.attach('其他名称.png',bytes)
    expect(first.path).toBe(other.path)
    expect(readdirSync(join(vault.vaultPath,'assets'))).toHaveLength(1)
    const snapshot=desk.workbench()
    expect(snapshot.streamItems[0].group).toBe(snapshot.streamItems[1].group)
    expect(snapshot.files[0].linkedStreamIds).toContain(first.id)
    desk.manage({action:'rename',id:snapshot.files[0].folderId,name:'改造'})
    expect(connect().openDoc('docs/改造/照片.md').related).toContain(first.id)
    expect(desk.search('照片').find(x=>x.kind==='DOCUMENT')?.uid).toBe('docs/改造/照片.md')
  })

  it('工作台数据删库冷重建，保留项目资料、有效结论和人脉跟进',async()=>{
    const root=vault.vaultPath
    vault.saveProject({name:'阅读',slug:'book',project_uid:'book'})
    const project=desk.workbench().projects[0]
    project.briefItems=[{id:'active',tier:'E2_DECIDED',statement:'红色封面',date:'今天'},
      {id:'old',tier:'SUPERSEDED',statement:'蓝色封面',date:'昨天'}]
    await desk.saveWork({projects:[project],commitments:[{id:'contact',personId:'li',personName:'小李',title:'确认交付',
      dueLabel:'明晚八点',status:'open',direction:'waiting_on',contextNote:''}]})
    desk.createDoc('交付')
    const doc=desk.workbench().files[0]
    desk.manage({action:'bind',id:doc.id,target:project.id})
    vault.close()
    rmSync(join(root,'.assistant'),{recursive:true,force:true})
    vault=new PersonalAssistantVault(root)
    engine=new SyncEngine(vault)
    desk=connect()
    const live=desk.workbench()
    expect(live.files[0].projectId).toBe('book')
    expect(live.commitments[0].reminderId).toBe(live.todos[0].id)
    expect(live.todos[0].eventTime).toBe('20:00')
    expect(desk.search('红色封面')[0].kind).toBe('DECISION')
    expect(desk.search('蓝色封面')).toHaveLength(0)
    expect(readFileSync(join(root,'projects/book/PROJECT_BRIEF.md'),'utf8')).toContain('红色封面')
  })

  it('修改正文不破坏代码语言、四至六级标题、折叠块和原图引用',()=>{
    const text='#### 标题\n\n\x60\x60\x60ts\nconst x = 1\n\x60\x60\x60\n\n:::details 详情\n一\n\n二\n:::\n###### 小节\n![原件](vault-media://local/assets/image.png)\n'
    const blocks=parseMarkdownToBlocks(text)
    expect(serializeBlocksToMarkdown(blocks)).toBe(text)
    for(const b of blocks) if(b.type!=='diagram') b.text+='改'
    const edited=serializeBlocksToMarkdown(blocks)
    for(const s of ['#### 标题改','###### 小节改',':::details 详情','\x60\x60\x60ts','vault-media://local/assets/image.png'])expect(edited).toContain(s)
  })

  it('旧表升级为工作簿，ExcelJS 进出保留多表、公式、合并、格式和冻结，三份文件一同撤销',async()=>{
    const docs=join(vault.vaultPath,'docs')
    writeFileSync(join(docs,'成本.sheet.json'),JSON.stringify({sheets:[
      {id:'cost',name:'预算',columns:['A','B','C'],rows:[
        {id:'r1',cells:{A:'项目,名称'},styles:{A:{bg:'#3370FF',bold:true}}},
        {id:'r2',cells:{A:'22',B:'4',C:'88'},formulas:{C:'=A2*B2'},styles:{C:{numFormat:'currency'}}}
      ],freezeCols:1,merges:[{startRow:0,startCol:0,endRow:0,endCol:1}]},
      {id:'check',name:'复核',columns:['A'],rows:[{id:'r',cells:{A:'0012'}}]}
    ]}))
    await desk.initialize()
    const file=desk.workbench().files[0]
    expect(file.workbook?.sheetOrder).toEqual(['cost','check'])
    const book=new Workbook()
    await book.xlsx.readFile(join(docs,'成本.xlsx'))
    expect(book.worksheets.map(s=>s.name)).toEqual(['预算','复核'])
    const ws=book.worksheets[0]
    expect(ws.getCell('B1').master.address).toBe('A1')
    expect(ws.getCell('A1').font.bold).toBe(true)
    expect(ws.getCell('C2').value).toMatchObject({formula:'A2*B2',result:88})
    expect(ws.getCell('C2').numFmt).toContain('¥')
    expect(ws.views[0]).toMatchObject({state:'frozen',xSplit:1})
    expect(readFileSync(join(docs,'成本.csv'),'utf8')).toContain('"22","4","88"')
    ws.getCell('A3').value='从 Excel 导入'
    ws.getCell('A3').border={bottom:{style:'thin',color:{argb:'FF3370FF'}}}
    const imported=await desk.importExcel('成本.xlsx',new Uint8Array(await book.xlsx.writeBuffer()),'root')
    const copy=desk.workbench().files.find(f=>f.id===imported)!
    const again=copy.workbook!, first=again.sheets[again.sheetOrder[0]]!
    expect(first.cellData?.[2][0]).toMatchObject({v:'从 Excel 导入',s:{bd:{b:{s:1,cl:{rgb:'#3370FF'}}}}})
    expect(first.cellData?.[1][2].f).toBe('=A2*B2')
    expect(first.mergeData?.[0].endColumn).toBe(1)
    expect(again.sheets[again.sheetOrder[1]]?.cellData?.[0][0].v).toBe('0012')
    first.cellData![2][0].v='回写'
    await desk.saveWork({files:[copy]})
    desk.manage({action:'rename',id:imported,name:'审核'})
    const paths=['sheet.json','csv','xlsx'].map(ext=>'审核.'+ext)
    const contents=paths.map(p=>readFileSync(join(docs,p)))
    const token=desk.manage({action:'trash',id:imported})!
    for(const p of paths){
      expect(existsSync(join(docs,p))).toBe(false)
      expect(existsSync(join(vault.vaultPath,'.trash',token,p))).toBe(true)
    }
    desk.restore(token)
    expect(paths.map(p=>readFileSync(join(docs,p)))).toEqual(contents)
    await book.xlsx.readFile(join(docs,'审核.xlsx'))
    expect(book.worksheets[0].getCell('A3').value).toBe('回写')
    expect(contents[1].toString()).toContain('回写')
  })

  it('自动发现单独放入 docs 的标准 xlsx，首次打开保留原件',async()=>{
    const origin=new Workbook()
    origin.addWorksheet('清单').addRow(['书架',3,true])
    const path=join(vault.vaultPath,'docs/清单.xlsx')
    await origin.xlsx.writeFile(path)
    const original=readFileSync(path)
    await desk.initialize()
    expect(readFileSync(path)).toEqual(original)
    expect(desk.workbench().files[0].workbook?.name).toBe('清单')
    expect(readFileSync(path.replace('.xlsx','.csv'),'utf8')).toContain('"书架","3","true"')
  })

  it('旧多维表升级，十类字段、视图和动态 CSV 可重开，改日期只推进一次真实提醒并保留提前量',async()=>{
    const path=join(vault.vaultPath,'docs/跟进.bitable.json')
    const task=desk.capture({mode:'reminder',category:'reminder',text:'明天下午三点验收，提前二十分钟提醒我'}).taskId!
    const prior=vault.getReminder(task)!
    writeFileSync(path,JSON.stringify({bitableRows:[{id:'legacy',title:'复核',linkedReminderId:task,keyDate:'2026-12-15',amount:23,status:'待验收'}]}))
    await desk.initialize()
    const f=desk.workbench().files[0], base=f.base!
    expect(base.records[0].cells.linkedReminderId).toBe(task)
    const extra:Base['fields']=[
      {id:'tag',name:'标签',kind:'multiple',options:[{label:'家居',color:'#FFE8CB'}]},
      {id:'ok',name:'完成',kind:'check'},{id:'person',name:'经手人',kind:'person'},
      {id:'photo',name:'凭证',kind:'attachment'},{id:'fx',name:'合计',kind:'formula',formula:'[金额] * (1+1)'}
    ]
    base.fields.push(...extra)
    base.views.push({...base.views[0],id:'mine',name:'我的视图',group:'status',frozen:'title',height:64,
      hidden:['notes'],filters:[{field:'amount',op:'大于',value:'0'}],sort:{field:'keyDate',desc:true}})
    base.active='mine'
    Object.assign(base.records[0].cells,{tag:['家居','书房'],ok:true,person:'li',photo:['assets/a.png'],keyDate:'2027-01-22'})
    await desk.saveWork({files:[f]})
    const disk:Base=JSON.parse(readFileSync(path,'utf8'))
    expect(disk).toEqual(base)
    expect(new Set(disk.fields.map(f=>f.kind))).toEqual(new Set(Object.keys(kinds)))
    expect(connect().workbench().files[0].base).toEqual(base)
    const csv=readFileSync(path.replace('.bitable.json','.csv'),'utf8')
    expect(csv).toContain('"经手人","凭证","合计"')
    expect(csv).toContain('"家居,书房","true","li","assets/a.png","46"')
    const updated=vault.getReminder(task)!
    expect(updated.base_op_id).toBe(prior.latest_op_id)
    expect(updated.latest_op_id).not.toBe(prior.latest_op_id)
    expect(desk.workbench().todos[0]).toMatchObject({dateStr:'2027-01-22',eventTime:'15:00',remindTime:'14:40'})
    const next=desk.workbench().files[0]
    next.base!.records[0].cells.notes='修改备注'
    await desk.saveWork({files:[next]})
    expect(vault.getReminder(task)?.latest_op_id).toBe(updated.latest_op_id)
    expect(cellValue({...extra[4],formula:'process.exit()'},base.records[0],base.fields)).toBe('#错误')
  })

  it('Markdown 原文与富块快照联动，移动后保真，外部改动使富块快照失效并拒绝覆盖',async()=>{
    const source='#### 小节\r\n\r\n:::details 复核\r\n第一行\r\n第二行\r\n:::\r\n\r\n> [!TIP] ✅\r\n> 记得\r\n\r\n![图](../assets/a.png)\r\n'
    const doc=desk.createDoc('协作')
    const file=desk.workbench().files.find(f=>f.path===doc)!
    const parts=parseMarkdownToBlocks(source).map(b=>b.original!.leading+b.original!.raw+b.original!.separator)
    expect(parts.join('')).toBe(source)
    file.markdownContent=source
    file.rich={parts,blocks:parts.map((text,i)=>({id:String(i),type:'paragraph',content:text}))}
    await desk.saveWork({files:[file]})
    desk.manage({action:'rename',id:file.id,name:'校对'})
    const loaded=connect().workbench().files[0]
    expect(loaded.rich).toEqual(file.rich)
    expect(loaded.markdownContent).toBe(source)
    const path=join(vault.vaultPath,'docs/校对.md')
    writeFileSync(path,source+'外部修改')
    await expect(desk.saveWork({files:[{...loaded,markdownContent:'本地草稿'}]})).rejects.toThrow('磁盘文件已修改')
    expect(desk.workbench().files[0].rich).toBeUndefined()
    expect(readFileSync(path,'utf8')).toBe(source+'外部修改')
  })
})
