import type { AlarmAckPayload, NewReminder, Operation, Reminder, ReminderChange } from './types'

function times(event: number | null, lead: number, notify?: number | null) {
  const planned = notify === undefined ? (event === null ? null : event - lead * 60_000) : notify
  if ((event === null) !== (planned === null) ||
      (event !== null && (!Number.isSafeInteger(event) || !Number.isSafeInteger(planned)))) {
    throw new Error('正事和提醒时间必须同时有效或同时为空')
  }
  return {
    event_time_ms: event, notify_time_ms: planned,
    lead_minutes: event !== null && planned !== null ? (event - planned) / 60_000 : lead,
  }
}

export function newReminder(input: NewReminder, op: Operation): Reminder {
  return {
    task_uid: op.entity_uid, title: input.title, detail_note: input.detail_note ?? '',
    project_uid: input.project_uid ?? null, source_record_uid: input.source_record_uid ?? null,
    ...times(input.event_time_ms, input.lead_minutes ?? 0, input.notify_time_ms),
    time_zone_id: input.time_zone_id ?? 'Asia/Shanghai',
    time_anchor_mode: input.time_anchor_mode ?? 'FLOATING_WALL_TIME',
    calendar_rule: input.calendar_rule ?? 'GREGORIAN', repeat_rule_json: input.repeat_rule_json ?? null,
    urgency: input.urgency ?? 'NORMAL', status: 'OPEN', snooze_until_ms: null, postpone_count: 0,
    latest_op_id: op.op_id, base_op_id: null, conflict_fork_json: null,
    scheduled_op_id: null, actual_notify_time_ms: null, acked_at_ms: null, ack_seq: 0, ack_device_id: null,
    schedule_mode: 'UNSCHEDULED', updated_at_ms: op.created_at_ms,
  }
}

export function isClosed(task: Reminder) {
  return task.status === 'DONE' || task.status === 'CANCELED'
}

export function scheduleState(task: Reminder) {
  if (isClosed(task)) return 'HANDLED'
  if (task.conflict_fork_json) return 'CONFLICT'
  if (task.status === 'DISMISSED_UNRESOLVED') return 'FIRED'
  if (task.scheduled_op_id !== task.latest_op_id) return 'RECORDED_UNSYNCED'
  if (task.schedule_mode === 'EXACT' && task.actual_notify_time_ms !== null) return 'EXACT_SCHEDULED'
  if (task.schedule_mode === 'PERMISSION_BLOCKED' || task.schedule_mode === 'INEXACT_FALLBACK') {
    return task.schedule_mode
  }
  return 'SYNCED_UNSCHEDULED'
}

export function withAck(task: Reminder, ack: AlarmAckPayload, deviceId: string): Reminder {
  if (ack.ackSeq !== undefined && (!Number.isSafeInteger(ack.ackSeq) || ack.ackSeq < 1)) {
    throw new Error('排程序号必须为正整数')
  }
  if (ack.scheduleMode !== 'PERMISSION_BLOCKED' && !Number.isSafeInteger(ack.actualNotifyTimeMs)) {
    throw new Error('缺少实际排程时刻')
  }
  return {
    ...task, scheduled_op_id: ack.scheduledOpId, actual_notify_time_ms: ack.actualNotifyTimeMs,
    schedule_mode: ack.scheduleMode, acked_at_ms: ack.ackedAtMs,
    ack_seq: ack.ackSeq ?? 0, ack_device_id: deviceId,
    updated_at_ms: Math.max(task.updated_at_ms, ack.ackedAtMs),
  }
}

// Build each change on its own parent, even when the local head has advanced.
export function changeReminder(base: Reminder, change: ReminderChange, op: Operation): Reminder {
  if (isClosed(base)) throw new Error('已结束的提醒不能重新排程')
  const next: Reminder = {
    ...base, base_op_id: change.baseOpId, latest_op_id: op.op_id, updated_at_ms: op.created_at_ms,
    snooze_until_ms: null, conflict_fork_json: null,
  }
  switch (change.opType) {
    case 'RESOLVE_CONFLICT': {
      const ids: string[] = JSON.parse(base.conflict_fork_json ?? '[]').map((tip: { opId: string }) => tip.opId)
      if (ids.length < 2 || ids.length !== change.resolvedOpIds.length || !ids.includes(change.baseOpId) ||
          !ids.every(id => change.resolvedOpIds.includes(id))) throw new Error('待裁决分支已变化')
      return { ...next, ...times(change.eventTimeMs, base.lead_minutes, change.notifyTimeMs), status: 'OPEN' }
    }
    case 'RESCHEDULE':
      return { ...next, ...times(change.eventTimeMs, base.lead_minutes, change.notifyTimeMs),
        status: 'OPEN', postpone_count: base.postpone_count + 1 }
    case 'SNOOZE':
      if (!Number.isSafeInteger(change.untilMs)) throw new Error('无效的延后时刻')
      return { ...next, status: 'SNOOZED', snooze_until_ms: change.untilMs,
        notify_time_ms: change.untilMs, postpone_count: base.postpone_count + 1 }
    case 'DISMISS': return { ...next, status: 'DISMISSED_UNRESOLVED' }
    case 'COMPLETE': return { ...next, status: 'DONE' }
    case 'CANCEL': return { ...next, status: 'CANCELED' }
  }
}

function branch(task: Reminder, deviceId: string) {
  return {
    opId: task.latest_op_id, baseOpId: task.base_op_id, deviceId,
    eventTimeMs: task.event_time_ms, notifyTimeMs: task.notify_time_ms, status: task.status,
  }
}

export function mergeReminder(current: Reminder, headDeviceId: string, next: Reminder, op: Operation) {
  if (op.op_type === 'RESOLVE_CONFLICT') return next
  if (isClosed(current)) throw new Error('已结束的提醒不能重新排程')
  const onHead = current.latest_op_id === op.base_op_id
  const sameTime = current.event_time_ms === next.event_time_ms &&
    current.notify_time_ms === next.notify_time_ms && current.status === next.status
  if (!current.conflict_fork_json && onHead) return next
  if (!current.conflict_fork_json && sameTime) return current

  const forks: ReturnType<typeof branch>[] = current.conflict_fork_json
    ? JSON.parse(current.conflict_fork_json) : [branch(current, headDeviceId)]
  const tips = forks.filter(fork => fork.opId !== op.base_op_id)
  tips.push(branch(next, op.device_id))
  return {
    ...(onHead ? next : current),
    conflict_fork_json: JSON.stringify(tips),
    updated_at_ms: Math.max(current.updated_at_ms, next.updated_at_ms),
  }
}
