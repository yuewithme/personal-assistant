import { randomUUID } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import type Database from 'better-sqlite3'
import type { Decision, DeviceStatus, EvidenceRef, MemoryTombstone, Operation, Project, Reminder, VaultRecord } from './types'
import { indexText } from './database'

const folders = ['docs', 'sheets', 'tables', 'projects', 'contacts', 'ledger', 'assets', 'records',
  'reminders', 'memory', 'inbox_drafts', '.assistant/history']

export function initFolders(root: string) {
  for (const folder of folders) mkdirSync(join(root, folder), { recursive: true })
  for (const file of ['memory/decisions.jsonl', 'memory/tombstones.jsonl', 'operations.jsonl']) {
    if (!existsSync(join(root, file))) writeFileSync(join(root, file), '', { flag: 'wx' })
  }
  for (const path of ['reminders/active_reminders.json', 'memory/devices_status.json']) {
    if (!existsSync(join(root, path))) writeFileSync(join(root, path), '[]\n', { flag: 'wx' })
  }
}

export function replace(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true })
  const temp = path + '.' + randomUUID() + '.tmp'
  writeFileSync(temp, text)
  renameSync(temp, path)
}

function jsonLines(rows: unknown[]) {
  return rows.map(row => JSON.stringify(row) + '\n').join('')
}

function readLines<T>(path: string): T[] {
  const lines = readFileSync(path, 'utf8').split(/\r?\n/).filter(line => line.trim())
  const rows: T[] = []
  for (const [index, line] of lines.entries()) {
    try {
      rows.push(JSON.parse(line))
    } catch (error) {
      if (index !== lines.length - 1) throw error
    }
  }
  return rows
}

export function saveDevices(root: string, db: Database.Database) {
  const rows = db.prepare('SELECT device_id, device_name, platform, public_key_b64, status FROM paired_devices ORDER BY device_id').all()
  replace(join(root, 'memory/devices_status.json'), JSON.stringify(rows, null, 2) + '\n')
}

export function saveTombstones(root: string, db: Database.Database) {
  const rows = db.prepare('SELECT * FROM memory_tombstones ORDER BY tombstone_uid').all()
  replace(join(root, 'memory/tombstones.jsonl'), jsonLines(rows))
}

export function readOperations(root: string) {
  const file = join(root, 'operations.jsonl')
  const unique = new Map<string, Operation>()
  for (const row of readLines<Operation>(file)) {
    const previous = unique.get(row.op_id)
    if (!previous || row.created_at_ms >= previous.created_at_ms) unique.set(row.op_id, row)
  }
  const seq = new Map<string, number>()
  for (const op of unique.values()) {
    const last = seq.get(op.device_id) ?? 0
    if (!op.device_seq) op.device_seq = last + 1
    seq.set(op.device_id, Math.max(last, op.device_seq))
  }
  // Leave a clean line boundary for the first append after a crash or P1 migration.
  const rows = [...unique.values()]
  const clean = jsonLines(rows)
  if (readFileSync(file, 'utf8') !== clean) replace(file, clean)
  return rows
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, 'utf8'))
}

function projectPath(root: string, slug: string) {
  if (!/^[\p{L}\p{N}_-][\p{L}\p{N}_ .-]*$/u.test(slug) || /[ .]$/.test(slug)) {
    throw new Error('项目 slug 必须是单一目录名')
  }
  return join(root, 'projects', slug)
}

export function saveOperation(root: string, op: Operation) {
  const line = jsonLines([op])
  appendFileSync(join(root, '.assistant/history/changes.jsonl'), line)
  appendFileSync(join(root, 'operations.jsonl'), line)
}

export function saveRecords(root: string, db: Database.Database, captured: number) {
  const month = new Date(captured + 8 * 3600_000).toISOString().slice(0, 7)
  const records = db.prepare(`SELECT * FROM records
    WHERE strftime('%Y-%m', captured_at_ms/1000, 'unixepoch', '+8 hours') = ? ORDER BY record_uid`).all(month)
  replace(join(root, 'records', month, 'records.jsonl'), jsonLines(records))
}

export function saveReminders(root: string, db: Database.Database, task: Reminder) {
  const active = db.prepare("SELECT * FROM reminders WHERE status NOT IN ('DONE','CANCELED') ORDER BY task_uid").all()
  if (task.status === 'DONE' || task.status === 'CANCELED') {
    const year = new Date(task.updated_at_ms + 8 * 3600_000).getUTCFullYear()
    const closed = db.prepare(`SELECT * FROM reminders WHERE status IN ('DONE','CANCELED')
      AND strftime('%Y', updated_at_ms/1000, 'unixepoch', '+8 hours') = ? ORDER BY task_uid`).all(String(year))
    replace(join(root, 'reminders', `history_${year}.jsonl`), jsonLines(closed))
  }
  // Commit the terminal row before dropping its active copy.
  replace(join(root, 'reminders/active_reminders.json'), JSON.stringify(active, null, 2) + '\n')
}

export function saveDecisions(root: string, db: Database.Database) {
  const rows = db.prepare('SELECT * FROM decisions ORDER BY decided_at_ms, decision_uid').all()
  replace(join(root, 'memory/decisions.jsonl'), jsonLines(rows))
}

type ProjectRow = Omit<Project, 'nodes'> & { nodes_json: string }
export function getProject(db: Database.Database, uid: string) {
  const row = db.prepare<[string], ProjectRow>('SELECT * FROM projects WHERE project_uid = ?').get(uid)
  if (!row) throw new Error('项目不存在')
  const { nodes_json, ...project } = row
  return { ...project, nodes: JSON.parse(nodes_json) as Project['nodes'] }
}

export function saveProjectFiles(root: string, db: Database.Database, uid: string, timeline: boolean) {
  const project = getProject(db, uid)
  const dir = projectPath(root, project.slug)
  const decisions = db.prepare<[string], Decision>(
    'SELECT * FROM decisions WHERE project_uid = ? ORDER BY decided_at_ms, decision_uid').all(uid)
  const active: string[] = [], discussed: string[] = [], replaced: string[] = []
  for (const decision of decisions) {
    if (decision.status === 'SUPERSEDED') {
      replaced.push(`- ${decision.decision_uid} 已被替代`)
      continue
    }
    const ref: EvidenceRef = JSON.parse(decision.evidence_ref_json)
    const node = project.nodes.find(n => n.nodeId === ref.nodeId)
    const outdated = !node || (node.artifactHash && node.artifactHash !== ref.artifactHash)
    const lines = decision.evidence_level === 'E1_DISCUSSED' || outdated ? discussed : active
    lines.push(`- [${decision.evidence_level}] ${decision.statement}（${ref.nodeId} · ${ref.sourceFile} · ${ref.artifactHash}）`)
  }
  const tasks = db.prepare<[string], Reminder>(`SELECT * FROM reminders WHERE project_uid = ?
    AND status NOT IN ('DONE','CANCELED') ORDER BY task_uid`).all(uid)
  const count = db.prepare<[string], { total: number }>(
    'SELECT count(*) AS total FROM records WHERE project_uid = ?').get(uid)!.total
  const lines = [
    `# ${project.name}`, '', `- 项目状态　${project.status}`, `- 当前节点　${project.current_node_title || '待确定'}`,
    `- 推进方　${project.waiting_on}`, `- 关联记录　${count} 条`, '',
    '## 有效结论与进度证据', ...active, '', '## 讨论或待复核', ...discussed, '',
    '## 待办', ...tasks.map(t => `- ${t.title}（${t.conflict_fork_json ? '改期待裁决' : t.status}）`),
    '', '## 已作废决定', ...replaced, '',
  ]
  if (timeline) replace(join(dir, 'timeline.json'), JSON.stringify(project, null, 2) + '\n')
  replace(join(dir, 'PROJECT_BRIEF.md'), lines.join('\n'))
}

export function* readSnapshots(root: string) {
  for (const row of readJson<DeviceStatus[]>(join(root, 'memory/devices_status.json'))) {
    yield { table: 'paired_devices', row } as const
  }
  for (const row of readLines<MemoryTombstone>(join(root, 'memory/tombstones.jsonl'))) {
    yield { table: 'memory_tombstones', row } as const
  }
  for (const slug of readdirSync(join(root, 'projects'))) {
    const file = join(root, 'projects', slug, 'timeline.json')
    if (!existsSync(file)) continue
    const project = readJson<Project>(file)
    if (project.slug !== slug) throw new Error('项目目录和快照不一致')
    yield { table: 'projects', row: project } as const
  }
  for (const month of readdirSync(join(root, 'records'))) {
    if (!/^\d{4}-\d{2}$/.test(month)) continue
    const file = join(root, 'records', month, 'records.jsonl')
    if (!existsSync(file)) continue
    for (const row of readLines<VaultRecord>(file)) yield { table: 'records', row } as const
  }
  const dir = join(root, 'reminders')
  const tasks = new Map<string, Reminder>()
  function keepLatest(row: Reminder) {
    const old = tasks.get(row.task_uid)
    if (!old || row.updated_at_ms > old.updated_at_ms ||
        (row.updated_at_ms === old.updated_at_ms && (row.ack_seq > old.ack_seq ||
          (old.status !== 'DONE' && old.status !== 'CANCELED')))) {
      tasks.set(row.task_uid, { ...row, ack_seq: row.ack_seq ?? 0, ack_device_id: row.ack_device_id ?? null })
    }
  }
  for (const name of readdirSync(dir)) {
    if (!/^history_\d{4}\.jsonl$/.test(name)) continue
    for (const row of readLines<Reminder>(join(dir, name))) keepLatest(row)
  }
  for (const row of readJson<Reminder[]>(join(dir, 'active_reminders.json'))) keepLatest(row)
  for (const row of tasks.values()) yield { table: 'reminders', row } as const
  for (const row of readLines<Decision>(join(root, 'memory/decisions.jsonl'))) yield { table: 'decisions', row } as const
  for (const row of readOperations(root)) yield { table: 'oplog.ops_log', row } as const
}

export function indexDocs(root: string, db: Database.Database, dir = join(root, 'docs')) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) indexDocs(root, db, path)
    if (entry.isFile() && /\.md$/i.test(entry.name)) {
      const uid = relative(root, path).split(sep).join('/')
      indexText(db, 'DOCUMENT', uid, uid + '\n' + readFileSync(path, 'utf8'))
    }
  }
}
