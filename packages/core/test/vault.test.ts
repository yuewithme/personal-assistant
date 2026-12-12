import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { PersonalAssistantVault, rebuildIndexFromVault, scheduleState } from '../src'

let root: string
let vault: PersonalAssistantVault
const event = Date.parse('2026-12-14T15:00:00+08:00')
const hour = 3600_000

beforeEach(() => {
  const scratch = resolve(__dirname, '../../../scratch')
  mkdirSync(scratch, { recursive: true })
  root = mkdtempSync(join(scratch, 'vault-'))
  mkdirSync(join(root, 'docs'))
  writeFileSync(join(root, 'docs/design.md'), '# 柜门配色说明')
  vault = new PersonalAssistantVault(root)
})

afterEach(() => {
  if (vault.db.open) vault.close()
  rmSync(root, { recursive: true })
})

function fork(project_uid?: string) {
  const task = vault.createReminder({ project_uid, title: '跟进改图', event_time_ms: event })
  const common = { taskUid: task.task_uid, baseOpId: task.latest_op_id, opType: 'RESCHEDULE' } as const
  const phone = vault.applyReminderOperation({
    ...common, deviceId: 'phone', opId: 'b', eventTimeMs: event + 2 * hour,
  })
  const ack = { taskUid: task.task_uid, scheduledOpId: phone.latest_op_id, scheduleMode: 'EXACT',
    actualNotifyTimeMs: event + 2 * hour + 500, ackedAtMs: event - hour } as const
  expect(scheduleState(vault.applyAlarmAck(ack))).toBe('EXACT_SCHEDULED')
  const desktop = { ...common, deviceId: 'desktop', opId: 'a', eventTimeMs: event + hour }
  const merged = vault.applyReminderOperation(desktop)
  expect(merged).toMatchObject({ scheduled_op_id: 'b', actual_notify_time_ms: ack.actualNotifyTimeMs })
  expect(JSON.parse(merged.conflict_fork_json!)).toEqual([
    expect.objectContaining({ opId: 'b', deviceId: 'phone', notifyTimeMs: event + 2 * hour }),
    expect.objectContaining({ opId: 'a', deviceId: 'desktop', notifyTimeMs: event + hour }),
  ])
  expect(scheduleState(merged)).toBe('CONFLICT')
  expect(vault.applyReminderOperation(desktop)).toEqual(merged)
  return merged
}

it('不同设备从同一基线改期，保留分支，回执可指向非当前分支', () => {
  const task = fork()
  const ack = { taskUid: task.task_uid, scheduledOpId: 'a', actualNotifyTimeMs: event + hour,
    scheduleMode: 'INEXACT_FALLBACK', ackedAtMs: event } as const
  const updated = vault.applyAlarmAck(ack)
  expect(updated).toMatchObject({
    latest_op_id: 'b', scheduled_op_id: 'a', actual_notify_time_ms: event + hour,
    conflict_fork_json: task.conflict_fork_json, schedule_mode: 'INEXACT_FALLBACK',
  })
  expect(vault.applyAlarmAck({ ...ack, scheduledOpId: 'b', ackedAtMs: event - 1 })).toEqual(updated)
  expect(vault.db.prepare("SELECT base_op_id FROM oplog.ops_log WHERE op_type='ALARM_ACK' ORDER BY lamport_clock")
    .pluck().all()).toEqual(['b', 'a'])
})

it('老回执不能确认新时间，划掉不算完成，延后保留正事时间，终态不复活', () => {
  const task = vault.createReminder({ title: '开会', event_time_ms: event, lead_minutes: 20 })
  const taskUid = task.task_uid
  const moved = vault.applyReminderOperation({ taskUid, baseOpId: task.latest_op_id,
    opType: 'RESCHEDULE', eventTimeMs: event + hour })
  expect(moved.notify_time_ms).toBe(event + 40 * 60_000)
  expect(scheduleState(vault.applyAlarmAck({ taskUid, scheduledOpId: task.latest_op_id,
    actualNotifyTimeMs: task.notify_time_ms, scheduleMode: 'EXACT', ackedAtMs: event }))).toBe('RECORDED_UNSYNCED')
  const dismissed = vault.applyReminderOperation({ taskUid, baseOpId: moved.latest_op_id, opType: 'DISMISS' })
  expect(dismissed.status).toBe('DISMISSED_UNRESOLVED')
  expect(() => vault.applyAlarmAck({ taskUid, scheduledOpId: dismissed.latest_op_id,
    actualNotifyTimeMs: event, scheduleMode: 'EXACT', ackedAtMs: event + 1 })).toThrow('没有可排程')
  const later = vault.applyReminderOperation({ taskUid, baseOpId: dismissed.latest_op_id,
    opType: 'SNOOZE', untilMs: event + 2 * hour })
  expect(later).toMatchObject({ task_uid: taskUid, status: 'SNOOZED', snooze_until_ms: event + 2 * hour,
    event_time_ms: event + hour })
  const done = vault.applyReminderOperation({ taskUid, baseOpId: later.latest_op_id, opType: 'COMPLETE' })
  expect(done.status).toBe('DONE')
  expect(() => vault.applyReminderOperation({ taskUid, baseOpId: later.latest_op_id,
    opType: 'RESCHEDULE', eventTimeMs: event + 3 * hour })).toThrow()
})

it('物理删除整个 .assistant 和简报后，逐表、逐条搜索、逐字节简报一致', () => {
  const assistant = join(root, '.assistant')
  expect(vault.db.pragma('journal_mode', { simple: true })).toBe('wal')
  expect(vault.db.pragma('oplog.journal_mode', { simple: true })).toBe('wal')
  const { project_uid } = vault.saveProject({
    name: '书柜', slug: 'bookcase', current_node_title: '等改图', waiting_on: 'OTHERS',
    nodes: [{ nodeId: 'design', title: '核对尺寸', status: 'DONE' },
      { nodeId: 'redraw', parentNodeId: 'design', title: '等改图', status: 'OPEN', artifactHash: 'v2' }],
  })
  vault.saveRecord({ source_type: 'SCREENSHOT', ocr_text: '张师傅的插座留孔尺寸', ocr_state: 'DONE',
    asset_rel_path: 'assets/2026/12/wall.jpg', captured_at_ms: event })
  vault.saveRecord({ project_uid, source_type: 'QUICK_NOTE', raw_text: '尺寸图上标出插座留孔位置',
    curation_tier: 'LINKED_EVIDENCE', captured_at_ms: event })
  const common = { project_uid, topic_key: '颜色',
    evidence: { nodeId: 'redraw', artifactHash: 'v2', sourceFile: 'docs/design.md' } }
  const old = vault.saveDecision({ ...common, evidence_level: 'E2_DECIDED', statement: '改成红色' })
  vault.saveDecision({ ...common, evidence_level: 'E2_DECIDED', statement: '改成白色',
    supersedes_decision_uid: old.decision_uid })
  const task = fork(project_uid)
  const canceled = vault.createReminder({ title: '旧安排', event_time_ms: null })
  vault.applyReminderOperation({ taskUid: canceled.task_uid, baseOpId: canceled.latest_op_id, opType: 'CANCEL' })

  const brief = join(root, 'projects/bookcase/PROJECT_BRIEF.md')
  const state = () => ({
    tables: ['records', 'projects', 'decisions', 'reminders', 'oplog.ops_log'].map(table =>
      vault.db.prepare('SELECT * FROM ' + table + ' ORDER BY 1').all()),
    results: ['插座留孔', '柜门配色', '白色', '改图', '书柜'].map(query => vault.search(query)),
    brief: readFileSync(brief, 'utf8'),
  })
  const before = state()
  expect(before.results[0].map(r => r.curation_tier)).toEqual(['LINKED_EVIDENCE', 'RAW_STREAM'])
  expect(before.results.slice(1).every(hits => hits.length > 0)).toBe(true)
  expect(before.brief).toContain('改成白色')
  expect(before.brief).not.toContain('改成红色')
  expect(vault.search('红色')).toEqual([])
  expect(existsSync(join(root, 'records/2026-12/records.jsonl'))).toBe(true)
  expect(existsSync(join(assistant, 'history/changes.jsonl'))).toBe(true)
  vault.close()
  rmSync(assistant, { recursive: true })
  rmSync(brief)
  expect(existsSync(assistant)).toBe(false)

  vault = rebuildIndexFromVault(root)
  expect(state()).toEqual(before)
  expect(vault.getReminder(task.task_uid)).toEqual(task)
  expect(vault.getReminder(canceled.task_uid)?.status).toBe('CANCELED')
  expect(vault.getProject(project_uid).nodes[1].parentNodeId).toBe('design')
})
