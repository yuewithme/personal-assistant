import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { parseChineseTime, PersonalAssistantVault, rebuildIndexFromVault, scheduleState, SyncEngine } from '../src'

const nowMs = Date.parse('2026-12-13T09:00:00+08:00')
let root: string
let vault: PersonalAssistantVault
beforeEach(() => {
  const scratch = resolve(__dirname, '../../../scratch')
  mkdirSync(scratch, { recursive: true })
  root = mkdtempSync(join(scratch, 'p1-review-'))
  vault = new PersonalAssistantVault(root)
})
afterEach(() => {
  if (vault.db.open) vault.close()
  rmSync(root, { recursive: true })
})

it('校验完整分叉后裁决，旧权限回执不因同毫秒或时钟漂移回流', () => {
  const original = vault.createReminder({ title: '改图', event_time_ms: nowMs })
  const taskUid = original.task_uid
  const base = { taskUid, baseOpId: original.latest_op_id, opType: 'RESCHEDULE' } as const
  const pc = vault.applyReminderOperation({ ...base, eventTimeMs: nowMs + 1000 })
  const fork = vault.applyReminderOperation({ ...base, deviceId: 'phone', opId: 'phone-1', eventTimeMs: nowMs + 2000 })
  expect(scheduleState(fork)).toBe('CONFLICT')
  const resolution = { taskUid, baseOpId: pc.latest_op_id, opType: 'RESOLVE_CONFLICT' as const,
    resolvedOpIds: [pc.latest_op_id, 'phone-1'], eventTimeMs: nowMs + 2000 }
  expect(() => vault.applyReminderOperation({ ...resolution, resolvedOpIds: ['phone-1'] })).toThrow()
  const resolved = vault.applyReminderOperation(resolution)
  expect(resolved.conflict_fork_json).toBeNull()
  expect(scheduleState(resolved)).toBe('RECORDED_UNSYNCED')
  const ack = { taskUid, scheduledOpId: resolved.latest_op_id, scheduleMode: 'EXACT',
    actualNotifyTimeMs: resolved.notify_time_ms, ackedAtMs: nowMs, ackSeq: 1 } as const
  expect(scheduleState(vault.applyAlarmAck(ack))).toBe('EXACT_SCHEDULED')
  const blocked = vault.applyAlarmAck({ ...ack, ackSeq: 2, scheduleMode: 'PERMISSION_BLOCKED', actualNotifyTimeMs: null })
  expect(scheduleState(blocked)).toBe('PERMISSION_BLOCKED')
  expect(vault.applyAlarmAck(ack)).toEqual(blocked)
  expect(vault.applyAlarmAck({ ...ack, ackedAtMs: nowMs + 5000 })).toEqual(blocked)
  expect(scheduleState(vault.applyAlarmAck({ ...ack, ackedAtMs: nowMs - 5000, ackSeq: 3 }))).toBe('EXACT_SCHEDULED')
})

it('冷重建容忍日志重试、残行和重复提醒，吊销与墓碑保留，修复后可再追加', () => {
  const task = vault.createReminder({ title: '出发', event_time_ms: nowMs }, { createdAtMs: nowMs })
  const done = vault.applyReminderOperation({ opType: 'COMPLETE', taskUid: task.task_uid,
    baseOpId: task.latest_op_id, createdAtMs: nowMs + 5 })
  vault.saveTombstone({ tombstone_uid: 't', source_uid: 'r', scope: 'project', forgotten_at_ms: nowMs })
  const sync = new SyncEngine(vault)
  vault.saveDevice({ device_id: 'old', device_name: '旧机', platform: 'ANDROID', public_key_b64: 'abc', status: 'ACTIVE' })
  sync.revokeDeviceAndRotateMailboxKey('old')
  vault.close()
  const log = join(root, 'operations.jsonl')
  appendFileSync(log, readFileSync(log, 'utf8').split('\n')[0] + '\n{"op_id":"truncated')
  writeFileSync(join(root, 'reminders/active_reminders.json'), JSON.stringify([task]))
  rmSync(join(root, '.assistant'), { recursive: true })
  vault = rebuildIndexFromVault(root)
  expect(vault.getReminder(task.task_uid)).toEqual(done)
  expect(vault.deviceSeq('desktop')).toBe(3)
  expect(vault.db.prepare('SELECT source_uid FROM memory_tombstones').pluck().get()).toBe('r')
  expect(vault.device('old')?.status).toBe('REVOKED')
  expect(new SyncEngine(vault).needsRepairing).toBe(true)
  vault.saveRecord({ source_type: 'QUICK_NOTE', raw_text: '继续' })
  expect(readFileSync(log, 'utf8').trim().split('\n').map(s => JSON.parse(s).device_seq)).toEqual([1, 2, 3, 4])
})

it('同一设备的截图按十五秒连续窗口分组，显式分组和不同项目隔离', () => {
  const shot = { source_type: 'SCREENSHOT' as const, origin_device_id: 'phone' }
  const a = vault.saveRecord({ ...shot, captured_at_ms: nowMs })
  expect(vault.saveRecord({ ...shot, captured_at_ms: nowMs + 15000 }).group_uid).toBe(a.group_uid)
  expect(vault.saveRecord({ ...shot, captured_at_ms: nowMs + 27000 }).group_uid).toBe(a.group_uid)
  const project = vault.saveProject({ name: '书柜', slug: 'book' })
  expect(vault.saveRecord({ ...shot, project_uid: project.project_uid, captured_at_ms: nowMs + 28000 }).group_uid).not.toBe(a.group_uid)
  expect(vault.saveRecord({ ...shot, group_uid: 'manual', captured_at_ms: nowMs + 29000 }).group_uid).toBe('manual')
  expect(vault.saveRecord({ ...shot, captured_at_ms: nowMs + 45000 }).group_uid).not.toBe('manual')
})

it('句中时间、晚间追问、星期、月日、刻钟与提前小时', () => {
  const parse = (text: string) => parseChineseTime(text, { nowMs })
  const at = (time: string) => Date.parse('2026-12-' + time + ':00+08:00')
  expect(parse('我要在明天下午三点给张师傅打电话')).toMatchObject({ title: '给张师傅打电话', event_time_ms: at('14T15:00') })
  expect(parse('明晚八点复习')).toMatchObject({ title: '复习', event_time_ms: at('14T20:00') })
  expect(parse('明晚提醒我')).toEqual({ needsClarification: true, slot: 'EVENING' })
  expect(parse('周四两点问能不能包安装')).toMatchObject({ title: '问能不能包安装', event_time_ms: at('17T14:00') })
  expect(parse('今晚八点一刻出发，提前半小时叫我')).toMatchObject({ title: '出发', notify_time_ms: at('13T19:45') })
  expect(parse('下周一三点三刻开会，提前两小时提醒我')).toMatchObject({ notify_time_ms: at('14T13:45') })
  expect(parse('十二月二十号上午九点取件')).toMatchObject({ event_time_ms: at('20T09:00') })
  expect(parse('星期一早上八点出发')).toMatchObject({ event_time_ms: at('14T08:00') })
})
