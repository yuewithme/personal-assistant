import Database from 'better-sqlite3'
import { join } from 'node:path'

export function openDatabase(directory: string) {
  const db = new Database(join(directory, 'index.sqlite'))
  try {
    db.prepare('ATTACH DATABASE ? AS oplog').run(join(directory, 'oplog.sqlite'))
    db.pragma('journal_mode = WAL')
    db.pragma('oplog.journal_mode = WAL')
    db.exec(`
CREATE TABLE IF NOT EXISTS records (
  record_uid TEXT PRIMARY KEY,
  source_type TEXT NOT NULL,
  occurred_at_ms INTEGER NOT NULL,
  captured_at_ms INTEGER NOT NULL,
  raw_text TEXT NOT NULL DEFAULT '',
  ocr_text TEXT NOT NULL DEFAULT '',
  ocr_state TEXT NOT NULL DEFAULT 'NONE',
  asset_rel_path TEXT,
  audio_rel_path TEXT,
  group_uid TEXT,
  curation_tier TEXT NOT NULL DEFAULT 'RAW_STREAM',
  privacy_scope TEXT NOT NULL DEFAULT 'NORMAL',
  project_uid TEXT,
  origin_device_id TEXT NOT NULL,
  latest_op_id TEXT NOT NULL,
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS reminders (
  task_uid TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  detail_note TEXT NOT NULL DEFAULT '',
  project_uid TEXT,
  source_record_uid TEXT,
  event_time_ms INTEGER,
  notify_time_ms INTEGER,
  lead_minutes INTEGER NOT NULL DEFAULT 0,
  time_anchor_mode TEXT NOT NULL DEFAULT 'FLOATING_WALL_TIME',
  time_zone_id TEXT NOT NULL DEFAULT 'Asia/Shanghai',
  calendar_rule TEXT NOT NULL DEFAULT 'GREGORIAN',
  repeat_rule_json TEXT,
  urgency TEXT NOT NULL DEFAULT 'NORMAL',
  status TEXT NOT NULL DEFAULT 'OPEN',
  snooze_until_ms INTEGER,
  postpone_count INTEGER NOT NULL DEFAULT 0,
  latest_op_id TEXT NOT NULL,
  base_op_id TEXT,
  conflict_fork_json TEXT,
  scheduled_op_id TEXT,
  actual_notify_time_ms INTEGER,
  acked_at_ms INTEGER,
  ack_seq INTEGER NOT NULL DEFAULT 0,
  ack_device_id TEXT,
  schedule_mode TEXT NOT NULL DEFAULT 'UNSCHEDULED',
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS projects (
  project_uid TEXT PRIMARY KEY,
  slug TEXT NOT NULL COLLATE NOCASE UNIQUE,
  nodes_json TEXT NOT NULL DEFAULT '[]',
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  current_node_title TEXT NOT NULL DEFAULT '',
  waiting_on TEXT NOT NULL DEFAULT 'ME',
  updated_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS decisions (
  decision_uid TEXT PRIMARY KEY,
  project_uid TEXT NOT NULL,
  topic_key TEXT NOT NULL,
  statement TEXT NOT NULL,
  evidence_level TEXT NOT NULL,
  evidence_ref_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  supersedes_decision_uid TEXT,
  decided_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS paired_devices (
  device_id TEXT PRIMARY KEY,
  device_name TEXT NOT NULL,
  platform TEXT NOT NULL,
  public_key_b64 TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  permissions_health_json TEXT NOT NULL DEFAULT '{}',
  last_seen_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS memory_tombstones (
  tombstone_uid TEXT PRIMARY KEY,
  source_uid TEXT NOT NULL,
  scope TEXT NOT NULL,
  forgotten_at_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS oplog.ops_log (
  op_id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_uid TEXT NOT NULL,
  base_op_id TEXT,
  device_id TEXT NOT NULL,
  device_seq INTEGER NOT NULL DEFAULT 0,
  lamport_clock INTEGER NOT NULL,
  op_type TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  created_at_ms INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS oplog.entity_ops ON ops_log(entity_type, entity_uid, lamport_clock);
CREATE INDEX IF NOT EXISTS oplog.op_clock ON ops_log(lamport_clock);
CREATE VIRTUAL TABLE IF NOT EXISTS linked_fts USING fts5(kind UNINDEXED, uid UNINDEXED, body UNINDEXED, tokens);
CREATE VIRTUAL TABLE IF NOT EXISTS raw_fts USING fts5(kind UNINDEXED, uid UNINDEXED, body UNINDEXED, tokens);
`)
    if (!db.prepare("SELECT 1 FROM pragma_table_info('reminders') WHERE name='ack_seq'").get()) {
      db.exec(`ALTER TABLE reminders ADD COLUMN ack_seq INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE reminders ADD COLUMN ack_device_id TEXT;`)
    }
    if (!db.prepare("SELECT 1 FROM pragma_table_info('ops_log','oplog') WHERE name='device_seq'").get()) {
      db.exec('ALTER TABLE oplog.ops_log ADD COLUMN device_seq INTEGER NOT NULL DEFAULT 0')
    }
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS oplog.device_sequence ON ops_log(device_id,device_seq) WHERE device_seq > 0')
    return db
  } catch (error) {
    db.close()
    throw error
  }
}

export type Tier = 'LINKED_EVIDENCE' | 'RAW_STREAM'
export interface SearchResult {
  kind: 'RECORD' | 'PROJECT' | 'REMINDER' | 'DECISION' | 'DOCUMENT'
  uid: string
  body: string
  curation_tier: Tier
}

// unicode61 treats a continuous Chinese sentence as one token. Keep Han phrase positions searchable.
function tokens(text: string) {
  return text.replace(/\p{Script=Han}/gu, ' $& ')
}

export function indexText(db: Database.Database, kind: SearchResult['kind'], uid: string,
                          body: string | null, replace = false, tier: Tier = 'LINKED_EVIDENCE') {
  if (replace) {
    for (const table of ['linked_fts', 'raw_fts']) {
      db.prepare(`DELETE FROM ${table} WHERE kind = ? AND uid = ?`).run(kind, uid)
    }
  }
  if (!body) return
  const table = tier === 'RAW_STREAM' ? 'raw_fts' : 'linked_fts'
  db.prepare(`INSERT INTO ${table} VALUES (?, ?, ?, ?)`).run(kind, uid, body, tokens(body))
}

export function searchIndex(db: Database.Database, query: string, limit: number) {
  if (!query.trim()) return []
  const phrase = '"' + tokens(query.trim()).replaceAll('"', '""') + '"'
  return db.prepare<[string, string, number], SearchResult>(`
    SELECT kind, uid, body, 'LINKED_EVIDENCE' AS curation_tier FROM linked_fts WHERE linked_fts MATCH ?
    UNION ALL
    SELECT kind, uid, body, 'RAW_STREAM' FROM raw_fts WHERE raw_fts MATCH ?
    ORDER BY curation_tier, kind, uid LIMIT ?
  `).all(phrase, phrase, limit)
}
