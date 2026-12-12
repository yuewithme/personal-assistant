import type { Tier } from './database'

export interface VaultRecord {
  record_uid: string
  source_type: 'QUICK_NOTE' | 'SCREENSHOT' | 'SHARE' | 'VOICE' | 'CLIPBOARD_PASTE' | 'DESKTOP_INPUT'
  occurred_at_ms: number
  captured_at_ms: number
  raw_text: string
  ocr_text: string
  ocr_state: 'NONE' | 'PENDING_IDLE' | 'DONE' | 'FAILED'
  asset_rel_path: string | null
  audio_rel_path: string | null
  group_uid: string | null
  curation_tier: Tier
  privacy_scope: 'NORMAL' | 'PRIVATE_MASKED' | 'LOCAL_ONLY'
  project_uid: string | null
  origin_device_id: string
  latest_op_id: string
  updated_at_ms: number
}

export interface ProjectNode {
  nodeId: string
  title: string
  status: string
  parentNodeId?: string
  artifactHash?: string
}

export interface Project {
  project_uid: string
  slug: string
  name: string
  status: 'ACTIVE' | 'WAITING_NEXT_STEP' | 'PAUSED' | 'COMPLETED'
  current_node_title: string
  waiting_on: 'ME' | 'OTHERS' | 'PREP_DRAFT' | 'CHECK_AT_TIME'
  nodes: ProjectNode[]
  updated_at_ms: number
}

export type EvidenceLevel = 'E1_DISCUSSED' | 'E2_DECIDED' | 'E3_ARTIFACT_VERIFIED' | 'E4_EXECUTED' | 'E5_ACCEPTED'
export interface Decision {
  decision_uid: string
  project_uid: string
  topic_key: string
  statement: string
  evidence_level: EvidenceLevel
  evidence_ref_json: string
  status: 'ACTIVE' | 'SUPERSEDED'
  supersedes_decision_uid: string | null
  decided_at_ms: number
}

export interface EvidenceRef {
  nodeId: string
  artifactHash: string
  sourceFile: string
  lineRange?: string
  sessionId?: string
}

export type TimeAnchorMode = 'ABSOLUTE_INSTANT' | 'FLOATING_WALL_TIME'
export interface Reminder {
  task_uid: string
  title: string
  detail_note: string
  project_uid: string | null
  source_record_uid: string | null
  event_time_ms: number | null
  notify_time_ms: number | null
  lead_minutes: number
  time_anchor_mode: TimeAnchorMode
  time_zone_id: string
  calendar_rule: 'GREGORIAN' | 'CN_WORKDAY_ADJUSTED' | 'LUNAR_LEAP_SAFE' | 'SOLAR_TERM'
  repeat_rule_json: string | null
  urgency: 'NORMAL' | 'IMPORTANT_PERSISTENT' | 'HARD_DEADLINE'
  status: 'OPEN' | 'SNOOZED' | 'DISMISSED_UNRESOLVED' | 'DONE' | 'CANCELED'
  snooze_until_ms: number | null
  postpone_count: number
  latest_op_id: string
  base_op_id: string | null
  conflict_fork_json: string | null
  scheduled_op_id: string | null
  actual_notify_time_ms: number | null
  acked_at_ms: number | null
  schedule_mode: 'UNSCHEDULED' | 'EXACT' | 'INEXACT_FALLBACK' | 'PERMISSION_BLOCKED'
  updated_at_ms: number
}

export type NewReminder = Pick<Reminder, 'title' | 'event_time_ms'> &
  Partial<Pick<Reminder, 'task_uid' | 'detail_note' | 'project_uid' | 'source_record_uid' |
    'notify_time_ms' | 'lead_minutes' | 'time_anchor_mode' | 'time_zone_id' |
    'calendar_rule' | 'repeat_rule_json' | 'urgency'>>

export interface AlarmAckPayload {
  taskUid: string
  scheduledOpId: string
  actualNotifyTimeMs: number | null
  scheduleMode: Exclude<Reminder['schedule_mode'], 'UNSCHEDULED'>
  ackedAtMs: number
}

export interface OperationMeta {
  opId?: string
  deviceId?: string
  createdAtMs?: number
  lamportClock?: number
}

export type ReminderChange = OperationMeta & { taskUid: string, baseOpId: string } & (
  | { opType: 'RESCHEDULE', eventTimeMs: number, notifyTimeMs?: number }
  | { opType: 'SNOOZE', untilMs: number }
  | { opType: 'DISMISS' | 'COMPLETE' | 'CANCEL' }
)

export interface Operation {
  op_id: string
  entity_type: 'RECORD' | 'REMINDER' | 'PROJECT' | 'DECISION'
  entity_uid: string
  base_op_id: string | null
  device_id: string
  lamport_clock: number
  op_type: 'UPSERT' | ReminderChange['opType'] | 'ALARM_ACK'
  payload_json: string
  created_at_ms: number
}
