import { generateKeyPairSync } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { PersonalAssistantVault, SyncEngine } from '@assistant/core'
import { allowed, createActions, currentTargets, taskView } from '../src/main/actions'
import { Documents, safePath } from '../src/main/files'
import { mask } from '../src/shared'

it('速记与工作台使用同一套金额、私密备注掩码', () => {
  const text = '尾款 2800元，私密备注：门牌'
  expect(mask(text)).toBe('尾款 ¥***，私密备注 · 已隐藏')
  expect(mask(text, true)).toBe(text)
  expect(mask('电话号码', false, true)).toBe('私密内容已隐藏')
})

it('只允许主框架调用各窗口自己的业务方法', () => {
  expect(allowed('quick', 'capture', true)).toBe(true)
  expect(allowed('main', 'chooseTime', true)).toBe(true)
  expect(allowed('main', 'chooseTime', false)).toBe(false)
  for (const key of ['openDoc', 'revoke', 'mail', 'privacy', 'overview']) expect(allowed('quick', key, true)).toBe(false)
  for (const key of ['fs', 'ipcRenderer', 'constructor', 'readFile']) expect(allowed('main', key, true)).toBe(false)
})

describe('工作台 IPC 与 Vault', () => {
  let vault: PersonalAssistantVault, engine: SyncEngine, desk: ReturnType<typeof createActions>
  beforeEach(() => {
    const scratch = resolve(dirname(fileURLToPath(import.meta.url)), '../../../scratch')
    mkdirSync(scratch, { recursive: true })
    vault = new PersonalAssistantVault(mkdtempSync(join(scratch, 'p3-test-')))
    engine = new SyncEngine(vault)
    desk = createActions(vault, engine, new Documents(vault), {
      changed() {}, quick() {}, dismiss() {}, privacy: () => false, pair: async () => '',
      mail() {}, sync: async () => {}, status: () => ({ url: '', username: '', lan: '', shortcuts: [] }),
    })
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

  it('追加与派生待办保留双向锚点，搜索按层排序且不漏标私密内容', () => {
    const path = desk.createDoc('课程/笔记')
    const source = vault.saveRecord({ source_type: 'QUICK_NOTE', raw_text: '询问安装', privacy_scope: 'PRIVATE_MASKED' }).record_uid
    desk.appendRecord(source, path)
    desk.appendRecord(source, path)
    const task = desk.capture({ mode: 'reminder', text: '明晚八点询问安装', source })
    vault.saveRecord({ source_type: 'SCREENSHOT', ocr_text: '安装' })
    expect(desk.openDoc(path).body.split('assistant://record/' + source)).toHaveLength(2)
    expect(desk.openDoc(path)).toMatchObject({ related: [source], sensitive: true })
    expect(desk.overview().records.find(r => r.record_uid === source)).toMatchObject({ documents: [path], tasks: [task.taskId] })
    const results = desk.search('安装')
    expect(results.map(r => r.curation_tier)).toEqual(['LINKED_EVIDENCE', 'LINKED_EVIDENCE', 'LINKED_EVIDENCE', 'RAW_STREAM'])
    expect(results.map(r => r.sensitive)).toEqual([true, true, true, false])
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
})
