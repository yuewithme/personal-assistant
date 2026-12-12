import { randomUUID } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import type Database from 'better-sqlite3'
import type { Decision, EvidenceRef, Operation, Project, Reminder, VaultRecord } from './types'
import { indexText } from './database'

const folders = ['docs', 'sheets', 'tables', 'projects', 'contacts', 'ledger', 'assets', 'records',
  'reminders', 'memory', 'inbox_drafts', '.assistant/history']

export function initFolders(root: string) {
  for (const folder of folders) mkdirSync(join(root, folder), { recursive: true })
  for (const file of ['memory/decisions.jsonl', 'memory/tombstones.jsonl', 'operations.jsonl']) {
    if (!existsSync(join(root, file))) writeFileSync(join(root, file), '', { flag: 'wx' })
  }
  const active = join(root, 'reminders/active_reminders.json')
  if (!existsSync(active)) writeFileSync(active, '[]\n', { flag: 'wx' })
}

function replace(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true })
  const temp = path + '.' + randomUUID() + '.tmp'
  writeFileSync(temp, text)
  renameSync(temp, path)
}

function jsonLines(rows: unknown[]) {
  return rows.map(row => JSON.stringify(row) + '\n').join('')
}

function readLines<T>(path: string): T[] {
  return readFileSync(path, 'utf8').split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line))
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
  replace(join(root, 'reminders/active_reminders.json'), JSON.stringify(active, null, 2) + '\n')
  if (task.status === 'DONE' || task.status === 'CANCELED') {
    const year = new Date(task.updated_at_ms + 8 * 3600_000).getUTCFullYear()
    const closed = db.prepare(`SELECT * FROM reminders WHERE status IN ('DONE','CANCELED')
      AND strftime('%Y', updated_at_ms/1000, 'unixepoch', '+8 hours') = ? ORDER BY task_uid`).all(String(year))
    replace(join(root, 'reminders', `history_${year}.jsonl`), jsonLines(closed))
  }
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
  for (const name of readdirSync(dir)) {
    if (!/^history_\d{4}\.jsonl$/.test(name)) continue
    for (const row of readLines<Reminder>(join(dir, name))) yield { table: 'reminders', row } as const
  }
  for (const row of readJson<Reminder[]>(join(dir, 'active_reminders.json'))) yield { table: 'reminders', row } as const
  for (const row of readLines<Decision>(join(root, 'memory/decisions.jsonl'))) yield { table: 'decisions', row } as const
  for (const row of readLines<Operation>(join(root, 'operations.jsonl'))) yield { table: 'oplog.ops_log', row } as const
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
