import { randomUUID } from 'node:crypto'
import { copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { indexText, openDatabase, searchIndex } from './database'
import { changeReminder, isClosed, mergeReminder, newReminder, withAck } from './reminders'
import { getProject, indexDocs, initFolders, readSnapshots, saveDecisions, saveDevices, saveOperation, saveProjectFiles,
  saveRecords, saveReminders, saveTombstones } from './snapshots'
import type { AlarmAckPayload, Decision, DeviceStatus, EvidenceRef, MemoryTombstone, NewReminder, Operation,
  OperationMeta, Project, Reminder, ReminderChange, SyncOp, VaultRecord } from './types'

type Snapshot = ReturnType<typeof readSnapshots> extends Generator<infer T> ? T : never
type RecordInput = Pick<VaultRecord, 'source_type'> &
  Partial<Omit<VaultRecord, 'latest_op_id' | 'updated_at_ms'>>
type ProjectInput = Pick<Project, 'slug' | 'name'> & Partial<Omit<Project, 'updated_at_ms'>>
type DecisionInput = Pick<Decision, 'project_uid' | 'topic_key' | 'statement' | 'evidence_level'> &
  Partial<Pick<Decision, 'decision_uid' | 'supersedes_decision_uid' | 'decided_at_ms'>> & { evidence: EvidenceRef }

export class PersonalAssistantVault {
  readonly db: ReturnType<typeof openDatabase>

  constructor(readonly vaultPath: string, readonly deviceId = 'desktop', forceRebuild = false) {
    initFolders(vaultPath)
    const dir = join(vaultPath, '.assistant')
    this.db = openDatabase(dir)
    const cold = this.db.pragma('user_version', { simple: true }) !== 2 ||
      this.db.pragma('oplog.user_version', { simple: true }) !== 2
    if (cold || forceRebuild) this.rebuild()
  }

  close() { this.db.close() }

  search(query: string, limit = 50) {
    return searchIndex(this.db, query, limit)
  }

  getReminder(uid: string) {
    return this.db.prepare<[string], Reminder>('SELECT * FROM reminders WHERE task_uid = ?').get(uid)
  }

  getProject(uid: string) {
    return getProject(this.db, uid)
  }

  // Both paths bind only columns declared by SQLite, never names supplied by JSON files.
  private put(entry: Snapshot, rebuilding = false) {
    const { table, row } = entry
    const columns = this.db.prepare('SELECT * FROM ' + table + ' LIMIT 0').columns().map(c => c.name)
    const names = columns.map(name => '@' + name)
    const insert = this.db.prepare(`INSERT ${table === 'oplog.ops_log' ? '' : 'OR REPLACE'}
      INTO ${table} (${columns}) VALUES (${names})`)
    switch (table) {
      case 'paired_devices':
        if (this.device(row.device_id)?.status !== 'REVOKED') {
          insert.run({ ...row, permissions_health_json: '{}', last_seen_at_ms: 0 })
        }
        break
      case 'memory_tombstones': insert.run(row); break
      case 'projects': {
        const { nodes, ...project } = row
        insert.run({ ...project, nodes_json: JSON.stringify(nodes) })
        const body = [row.name, row.current_node_title, ...nodes.map(n => n.title)].join('\n')
        indexText(this.db, 'PROJECT', row.project_uid, body, !rebuilding)
        break
      }
      case 'records':
        insert.run(row)
        indexText(this.db, 'RECORD', row.record_uid, row.raw_text + '\n' + row.ocr_text, !rebuilding, row.curation_tier)
        break
      case 'reminders':
        insert.run(row)
        indexText(this.db, 'REMINDER', row.task_uid, row.title + '\n' + row.detail_note, !rebuilding)
        break
      case 'decisions':
        insert.run(row)
        indexText(this.db, 'DECISION', row.decision_uid, row.status === 'ACTIVE' ? row.statement : null, !rebuilding)
        break
      case 'oplog.ops_log': insert.run(row)
    }
  }

  private rebuild() {
    try {
      this.db.transaction(() => {
        this.db.exec(`DELETE FROM records; DELETE FROM reminders; DELETE FROM projects;
          DELETE FROM decisions; DELETE FROM memory_tombstones; DELETE FROM paired_devices;
          DELETE FROM oplog.ops_log; DELETE FROM linked_fts; DELETE FROM raw_fts;`)
        const projects = []
        for (const entry of readSnapshots(this.vaultPath)) {
          this.put(entry, true)
          if (entry.table === 'projects') projects.push(entry.row.project_uid)
        }
        indexDocs(this.vaultPath, this.db)
        for (const uid of projects) saveProjectFiles(this.vaultPath, this.db, uid, false)
        copyFileSync(join(this.vaultPath, 'operations.jsonl'), join(this.vaultPath, '.assistant/history/changes.jsonl'))
        // A failed first import must be retried even if the database files already exist.
        this.db.exec('PRAGMA user_version = 2; PRAGMA oplog.user_version = 2;')
      }).immediate()
    } catch (error) {
      this.close()
      throw error
    }
  }

  private operation(type: Operation['entity_type'], uid: string, base: string | null,
                    action: Operation['op_type'], meta: OperationMeta): Operation {
    const clock = this.db.prepare('SELECT coalesce(max(lamport_clock),0) + 1 FROM oplog.ops_log').pluck().get() as number
    const device = meta.deviceId ?? this.deviceId
    const next = this.deviceSeq(device) + 1
    if (meta.deviceSeq !== undefined && meta.deviceSeq !== next) throw new Error('设备序号不连续')
    return {
      op_id: meta.opId ?? randomUUID(), entity_type: type, entity_uid: uid, base_op_id: base,
      device_id: device, device_seq: next, lamport_clock: meta.lamportClock ?? clock,
      op_type: action, payload_json: '', created_at_ms: meta.createdAtMs ?? Date.now(),
    }
  }

  private log(op: Operation, payload: object) {
    op.payload_json = JSON.stringify(payload)
    this.put({ table: 'oplog.ops_log', row: op })
  }

  deviceSeq(deviceId: string) {
    // Only contiguous operations enter ops_log. Out-of-order frames stay in the peer inbox.
    return this.db.prepare('SELECT coalesce(max(device_seq),0) FROM oplog.ops_log WHERE device_id=? AND device_seq>0')
      .pluck().get(deviceId) as number
  }

  device(id: string) {
    return this.db.prepare<[string], DeviceStatus>('SELECT device_id,device_name,platform,public_key_b64,status FROM paired_devices WHERE device_id=?').get(id)
  }

  saveDevice(device: DeviceStatus) {
    this.db.transaction(() => {
      if (device.status === 'ACTIVE' && this.db.prepare(`SELECT 1 FROM paired_devices
        WHERE status='REVOKED' AND (device_id=? OR public_key_b64=?)`).get(device.device_id, device.public_key_b64)) {
        throw new Error('DEVICE_REVOKED')
      }
      this.put({ table: 'paired_devices', row: device })
      saveDevices(this.vaultPath, this.db)
    }).immediate()
  }

  saveTombstone(input: MemoryTombstone, meta: OperationMeta = {}) {
    this.db.transaction(() => {
      const { tombstone_uid, source_uid, scope, forgotten_at_ms } = input
      const row = { tombstone_uid, source_uid, scope, forgotten_at_ms }
      const op = this.operation('MEMORY_TOMBSTONE', tombstone_uid, null, 'UPSERT', meta)
      this.log(op, row)
      this.put({ table: 'memory_tombstones', row })
      saveTombstones(this.vaultPath, this.db)
      saveOperation(this.vaultPath, op)
    }).immediate()
  }

  private brief(uid: string | null) {
    if (uid) saveProjectFiles(this.vaultPath, this.db, uid, false)
  }

  saveProject(input: ProjectInput, meta: OperationMeta = {}) {
    return this.db.transaction(() => {
      const uid = input.project_uid ?? randomUUID()
      const owner = this.db.prepare('SELECT project_uid FROM projects WHERE slug = ?').pluck().get(input.slug)
      if (owner && owner !== uid) throw new Error('项目目录已被占用')
      const base = this.db.prepare(`SELECT op_id FROM oplog.ops_log WHERE entity_type = 'PROJECT'
        AND entity_uid = ? ORDER BY lamport_clock DESC LIMIT 1`).pluck().get(uid) as string | undefined
      const previous = base ? this.getProject(uid) : null
      if (previous && previous.slug !== input.slug) throw new Error('不能更换已有项目的目录')
      const op = this.operation('PROJECT', uid, base ?? null, 'UPSERT', meta)
      const project: Project = {
        status: 'ACTIVE', current_node_title: '', waiting_on: 'ME', nodes: [], ...previous, ...input,
        project_uid: uid, updated_at_ms: op.created_at_ms,
      }
      this.log(op, project)
      this.put({ table: 'projects', row: project })
      saveProjectFiles(this.vaultPath, this.db, uid, true)
      saveOperation(this.vaultPath, op)
      return project
    }).immediate()
  }

  saveRecord(input: RecordInput, meta: OperationMeta = {}) {
    return this.db.transaction(() => {
      const uid = input.record_uid ?? randomUUID()
      const previous = this.db.prepare<[string], VaultRecord>('SELECT * FROM records WHERE record_uid = ?').get(uid)
      const op = this.operation('RECORD', uid, previous?.latest_op_id ?? null, 'UPSERT', meta)
      const record: VaultRecord = {
        raw_text: '', ocr_text: '', ocr_state: 'NONE', asset_rel_path: null, audio_rel_path: null,
        group_uid: null, curation_tier: 'RAW_STREAM', privacy_scope: 'NORMAL', project_uid: null,
        origin_device_id: op.device_id, occurred_at_ms: op.created_at_ms, captured_at_ms: op.created_at_ms,
        ...previous, ...input, record_uid: uid, latest_op_id: op.op_id, updated_at_ms: op.created_at_ms,
      }
      if (!previous && record.source_type === 'SCREENSHOT' && !record.group_uid) {
        const last = this.db.prepare<[string, number, number], VaultRecord>(`SELECT * FROM records
          WHERE source_type='SCREENSHOT' AND origin_device_id=? AND captured_at_ms BETWEEN ? AND ?
          ORDER BY captured_at_ms DESC, rowid DESC LIMIT 1`)
          .get(record.origin_device_id, record.captured_at_ms - 15_000, record.captured_at_ms)
        record.group_uid = last && last.project_uid === record.project_uid ? last.group_uid ?? uid : uid
      }
      this.log(op, record)
      this.put({ table: 'records', row: record })
      this.brief(record.project_uid)
      if (previous && previous.project_uid !== record.project_uid) this.brief(previous.project_uid)
      if (previous && previous.captured_at_ms !== record.captured_at_ms) {
        saveRecords(this.vaultPath, this.db, previous.captured_at_ms)
      }
      saveRecords(this.vaultPath, this.db, record.captured_at_ms)
      saveOperation(this.vaultPath, op)
      return record
    }).immediate()
  }

  saveDecision(input: DecisionInput, meta: OperationMeta = {}) {
    return this.db.transaction(() => {
      const { evidence, ...fields } = input
      const project = this.getProject(input.project_uid)
      const node = project.nodes.find(n => n.nodeId === evidence.nodeId)
      if (!node || !evidence.nodeId || !evidence.artifactHash || !evidence.sourceFile ||
          (node.artifactHash && node.artifactHash !== evidence.artifactHash)) {
        throw new Error('证据必须绑定项目节点和对应产物版本')
      }
      const uid = input.decision_uid ?? randomUUID()
      const find = this.db.prepare<[string], Decision>('SELECT * FROM decisions WHERE decision_uid = ?')
      if (find.get(uid)) throw new Error('决定已存在，请使用覆盖链更正')
      const prior = input.supersedes_decision_uid
      if (prior) {
        const old = find.get(prior)
        if (!old || old.status !== 'ACTIVE' || old.project_uid !== input.project_uid ||
            old.topic_key !== input.topic_key || input.evidence_level === 'E1_DISCUSSED') {
          throw new Error('只能用新决定替代同一项目、同一主题下的有效决定')
        }
        this.put({ table: 'decisions', row: { ...old, status: 'SUPERSEDED' } })
      }
      const op = this.operation('DECISION', uid, null, 'UPSERT', meta)
      const row: Decision = {
        ...fields, decision_uid: uid, status: 'ACTIVE', evidence_ref_json: JSON.stringify(evidence),
        supersedes_decision_uid: prior ?? null, decided_at_ms: input.decided_at_ms ?? op.created_at_ms,
      }
      this.log(op, row)
      this.put({ table: 'decisions', row })
      this.brief(row.project_uid)
      saveDecisions(this.vaultPath, this.db)
      saveOperation(this.vaultPath, op)
      return row
    }).immediate()
  }

  private reminderOp(taskUid: string, opId: string) {
    const op = this.db.prepare<[string], Operation>('SELECT * FROM oplog.ops_log WHERE op_id = ?').get(opId)
    if (!op || op.entity_type !== 'REMINDER' || op.entity_uid !== taskUid || op.op_type === 'ALARM_ACK') {
      throw new Error('找不到对应提醒的前序操作')
    }
    return op
  }

  private persistReminder(task: Reminder, op: Operation, payload: Reminder | AlarmAckPayload | (Reminder & { resolvedOpIds: string[] })) {
    this.log(op, payload)
    this.put({ table: 'reminders', row: task })
    this.brief(task.project_uid)
    saveReminders(this.vaultPath, this.db, task)
    saveOperation(this.vaultPath, op)
    return task
  }

  createReminder(input: NewReminder, meta: OperationMeta = {}) {
    return this.db.transaction(() => {
      const uid = input.task_uid ?? randomUUID()
      const existing = this.getReminder(uid)
      if (existing) {
        if (meta.opId && this.reminderOp(uid, meta.opId).op_type === 'UPSERT') return existing
        throw new Error('提醒已存在')
      }
      const op = this.operation('REMINDER', uid, null, 'UPSERT', meta)
      const task = newReminder(input, op)
      return this.persistReminder(task, op, task)
    }).immediate()
  }

  applyReminderOperation(change: ReminderChange) {
    return this.db.transaction(() => {
      const task = this.getReminder(change.taskUid)
      if (!task) throw new Error('提醒不存在')
      if (change.opId && this.db.prepare('SELECT 1 FROM oplog.ops_log WHERE op_id = ?').get(change.opId)) {
        const seen = this.reminderOp(change.taskUid, change.opId)
        if (seen.base_op_id !== change.baseOpId || seen.op_type !== change.opType) throw new Error('操作编号冲突')
        return task
      }
      const parent = this.reminderOp(change.taskUid, change.baseOpId)
      const head = this.reminderOp(task.task_uid, task.latest_op_id)
      const base: Reminder = head.op_id === parent.op_id || change.opType === 'RESOLVE_CONFLICT'
        ? task : JSON.parse(parent.payload_json)
      const op = this.operation('REMINDER', task.task_uid, parent.op_id, change.opType, change)
      const next = changeReminder(base, change, op)
      const merged = mergeReminder(task, head.device_id, next, op)
      return this.persistReminder(merged, op, change.opType === 'RESOLVE_CONFLICT'
        ? { ...next, resolvedOpIds: change.resolvedOpIds } : next)
    }).immediate()
  }

  applyAlarmAck(ack: AlarmAckPayload, meta: OperationMeta = {}, sourceDevice = meta.deviceId ?? this.deviceId) {
    return this.db.transaction(() => {
      const task = this.getReminder(ack.taskUid)
      if (!task) throw new Error('提醒不存在')
      const target = this.reminderOp(ack.taskUid, ack.scheduledOpId)
      const device = sourceDevice
      if (isClosed(task)) return task
      if (task.ack_device_id === device && task.ack_seq && ack.ackSeq !== undefined) {
        if (ack.ackSeq <= task.ack_seq) return task
      } else if (task.acked_at_ms !== null && ack.ackedAtMs < task.acked_at_ms) return task
      if (task.scheduled_op_id === task.latest_op_id && !task.conflict_fork_json &&
          ack.scheduledOpId !== task.latest_op_id) return task
      const scheduled: Reminder = JSON.parse(target.payload_json)
      if (scheduled.notify_time_ms === null || !['OPEN', 'SNOOZED'].includes(scheduled.status)) {
        throw new Error('该操作没有可排程的提醒')
      }
      if (task.ack_device_id === device && task.ack_seq === (ack.ackSeq ?? 0) &&
          task.acked_at_ms === ack.ackedAtMs && task.scheduled_op_id === ack.scheduledOpId &&
          task.actual_notify_time_ms === ack.actualNotifyTimeMs && task.schedule_mode === ack.scheduleMode) return task
      const op = this.operation('REMINDER', ack.taskUid, target.op_id, 'ALARM_ACK', {
        createdAtMs: ack.ackedAtMs, ...meta,
      })
      return this.persistReminder(withAck(task, ack, device), op, ack)
    }).immediate()
  }

  importOperation(op: SyncOp) {
    this.db.transaction(() => {
      if (this.db.prepare('SELECT 1 FROM oplog.ops_log WHERE op_id=?').get(op.opId)) return
      const row = JSON.parse(op.payloadJson)
      const uid = op.entityUid
      const meta: OperationMeta = { opId: op.opId, deviceId: op.deviceId, deviceSeq: op.deviceSeq,
        lamportClock: op.lamportClock, createdAtMs: op.createdAtMs }
      switch (op.entityType) {
        case 'PROJECT':
          this.saveProject({ ...row, project_uid: uid }, meta)
          return
        case 'RECORD':
          this.saveRecord({ ...row, record_uid: uid }, meta)
          return
        case 'DECISION':
          this.saveDecision({ ...row, decision_uid: uid, evidence: JSON.parse(row.evidence_ref_json) }, meta)
          return
        case 'MEMORY_TOMBSTONE':
          this.saveTombstone({ ...row, tombstone_uid: uid }, meta)
          return
        case 'REMINDER': {
          if (op.opType === 'UPSERT') {
            this.createReminder({ ...row, task_uid: uid }, meta)
            return
          }
          if (!op.baseOpId) throw new Error('缺少提醒基线')
          if (op.opType === 'ALARM_ACK') {
            if (row.taskUid !== uid || row.scheduledOpId !== op.baseOpId) throw new Error('回执与操作不匹配')
            this.applyAlarmAck(row, meta)
          } else if (!this.getReminder(uid)) {
            throw new Error('缺少提醒的创建操作')
          } else if (!isClosed(this.getReminder(uid)!)) {
            this.applyReminderOperation({ ...meta, taskUid: uid, baseOpId: op.baseOpId, opType: op.opType,
              eventTimeMs: row.event_time_ms, notifyTimeMs: row.notify_time_ms, untilMs: row.snooze_until_ms,
              resolvedOpIds: row.resolvedOpIds } as ReminderChange)
          }
          // A stale ACK or a late change on a completed task still occupies a sender sequence.
          if (this.deviceSeq(op.deviceId) < op.deviceSeq) {
            const ignored = this.operation('REMINDER', uid, op.baseOpId, op.opType, meta)
            this.log(ignored, row)
            saveOperation(this.vaultPath, ignored)
          }
          return
        }
        default: throw new Error('不可从远端写入设备信任状态')
      }
    }).immediate()
  }
}

export function rebuildIndexFromVault(vaultPath: string, deviceId = 'desktop') {
  return new PersonalAssistantVault(vaultPath, deviceId, true)
}
