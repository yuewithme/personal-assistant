import { existsSync, readFileSync } from 'node:fs'
import { readdir, stat } from 'node:fs/promises'
import { join, posix } from 'node:path'
import { scheduleState, wallTimeToMs, type PersonalAssistantVault, type Reminder,
  type SyncEngine, type VaultRecord, type SyncEnvelope } from '@assistant/core'
import { classify, mainActions, quickActions, type FileCommand, targetKey, type Capture, type Fork, type Item, type MailConfig,
  type Mode, type Target, type Task } from '../shared'
import { Workbench,parse } from './workbench'
import { buildDesensitizedBaselineMarkdown, type WorkChange } from '../ui/services/assistantService'
import { atomic, documentList, Documents, safePath, localPath } from './files'

type Device = {
  device_id: string, device_name: string, status: string, last_seen_at_ms: number, permissions_health_json: string
}
type LinkState = { favorites: Target[], recent: Target[], documents: Record<string, string[]> }
type Host = {
  locate?(file: string): void
  copy?(text:string):void
  changed(): void
  quick(mode: Mode): void
  dismiss(): void
  pair(): Promise<string>
  mail(config: MailConfig): void
  sync(): Promise<void>
  status(): { url: string, username: string, lan: string, shortcuts: string[] }
}

export function allowed(sender: 'main' | 'quick', channel: string, mainFrame: boolean) {
  const list: readonly string[] = sender === 'main' ? mainActions : quickActions
  return mainFrame && list.includes(channel)
}

export function currentTargets(views: Map<string, { target: Target, at: number }>, now = Date.now()) {
  return [...views.values()].filter(v => now - v.at <= 90_000).sort((a, b) => b.at - a.at).map(v => v.target)
}

export function taskView(row: Reminder, device?: Device): Task {
  let state: Task['state'] = scheduleState(row)
  const permissions: SyncEnvelope['permissionsHealth'] = device && JSON.parse(device.permissions_health_json)
  if (state === 'EXACT_SCHEDULED' || state === 'INEXACT_FALLBACK') {
    if (device?.status !== 'ACTIVE' || device.device_id !== row.ack_device_id) state = 'RECORDED_UNSYNCED'
    else if (permissions?.notifications === false) state = 'PERMISSION_BLOCKED'
    else if (state === 'EXACT_SCHEDULED' && (permissions?.exactAlarm === false ||
        row.actual_notify_time_ms !== row.notify_time_ms)) state = 'SYNCED_UNSCHEDULED'
  }
  const labels = {
    EXACT_SCHEDULED: '手机已精确设好', INEXACT_FALLBACK: '手机仅近似排程（权限降级）',
    PERMISSION_BLOCKED: '手机通知被禁', FIRED: '已响铃待处理（划掉未完成）',
    CONFLICT: '两端离线改期冲突', HANDLED: '已处理', SYNCED_UNSCHEDULED: '手机排程待核实',
    RECORDED_UNSYNCED: row.notify_time_ms === null ? '待安排' : '已记录，等手机同步',
  }
  return { ...row, state, label: labels[state], forks: JSON.parse(row.conflict_fork_json ?? '[]') as Fork[] }
}

async function space(path: string): Promise<number> {
  let bytes = 0
  for (const entry of await readdir(path, { withFileTypes: true })) {
    const child = join(path, entry.name)
    if (entry.isDirectory()) bytes += await space(child)
    if (entry.isFile()) bytes += (await stat(child)).size
  }
  return bytes
}

export function createActions(vault: PersonalAssistantVault, engine: SyncEngine, docs: Documents, host: Host) {
  const db = vault.db
  const preferences = join(vault.vaultPath, 'memory/desktop.json')
  const links: LinkState = existsSync(preferences) ? JSON.parse(readFileSync(preferences, 'utf8'))
    : { favorites: [], recent: [], documents: {} }
  const views = new Map<string, { target: Target, at: number }>()
  const receipts = new Map<string, number>()
  const persist = () => atomic(preferences, JSON.stringify(links, null, 2))
  const work=new Workbench(vault,docs,(from,to)=>{
    for(const paths of Object.values(links.documents)) {
      const i=paths.indexOf(from)
      if(i>=0) paths[i]=to
    }
    for(const list of [links.favorites,links.recent]) for(const t of list) if(t.kind==='doc' && t.id===from) t.id=to
    persist()
  })
  const devices = () => db.prepare<[], Device>("SELECT * FROM paired_devices WHERE platform='ANDROID'").all()
  const projects = () => db.prepare<[], { project_uid: string, name: string }>('SELECT project_uid,name FROM projects ORDER BY name').all()
    .filter(p=>!work.prefs.hidden.includes(p.project_uid)).map(p => ({ kind: 'project' as const, id: p.project_uid, name: p.name }))
  const documents = () => documentList(vault.vaultPath).map(id => ({ kind: 'doc' as const, id, name: posix.basename(id, '.md') }))
  const targets = (): Target[] => [...projects(), ...documents()]
  const validate = (target: Target) => {
    const found = targets().find(t => targetKey(t) === targetKey(target))
    if (!found) throw new Error('所选归属已不存在')
    return found
  }
  const visit = (t: Target) => {
    views.set(targetKey(t), { target: t, at: Date.now() })
    links.recent = [t, ...links.recent.filter(x => targetKey(x) !== targetKey(t))].slice(0, 12)
    persist()
  }
  const getRecord = (id: string) => {
    const record = db.prepare<[string], VaultRecord>('SELECT * FROM records WHERE record_uid=?').get(id)
    if (!record) throw new Error('未找到原始记录')
    return record
  }
  const relatedRecords = (path: string) => Object.entries(links.documents).filter(([, list]) => list.includes(path)).map(([id]) => id)
  const preview = (text: string) => {
    if (typeof text !== 'string' || text.length > 10000) throw new Error('输入内容过长')
    return parse(text)
  }
  function overview(includeDone=false) {
      const phones = devices().filter(d => {
        try { engine.requirePeer(d.device_id); return true } catch { return false }
      })
      const rows = db.prepare<[], VaultRecord>('SELECT * FROM records ORDER BY captured_at_ms DESC').all().filter(r=>!work.prefs.hidden.includes(r.record_uid))
      const byId = new Map(rows.map(r => [r.record_uid, r]))
      const related = new Map<string, string[]>()
      const tasks = db.prepare<[], Reminder>("SELECT * FROM reminders WHERE status <> 'CANCELED' ORDER BY notify_time_ms IS NULL, notify_time_ms").all()
        .filter(row=> (includeDone || row.status!=='DONE') && !work.prefs.hidden.includes(row.task_uid)).map(row => {
          const task = taskView(row, phones.find(d => d.device_id === row.ack_device_id))
          const source = row.source_record_uid
          if (source) {
            task.origin = links.documents[source]?.[0]
            task.project_uid ??= byId.get(source)?.project_uid ?? null
            related.set(source, [...related.get(source) ?? [], task.task_uid])
          }
          return task
        })
      const records: Item[] = rows.map(row => ({ ...row, documents: links.documents[row.record_uid] ?? [],
        tasks: related.get(row.record_uid) ?? [] }))
      return { tasks, records, projects: projects(), docs: documents(), favorites: links.favorites, recent: links.recent,
        paired: phones.length > 0 }
  }
  return {
    initialize: ()=>work.initialize(),
    reconcile: ()=>work.reconcile(),
    overview, candidates: () => currentTargets(views), targets,
    workbench() {
      const {tasks,records,paired}=overview(true)
      return work.snapshot(tasks,records,paired)
    },
    async importExcel(name:string,data:Uint8Array,folderId:string,projectId?:string){
      const id=await work.catalog.importExcel(name,data,folderId,projectId)
      host.changed()
      return id
    },
    async saveWork(change:WorkChange,undo?:WorkChange) {
      const books=change.files?.some(f=>f.kind==='xlsx')?await work.prepare(change):undefined
      const previous=undo?.files?.some(f=>f.kind==='xlsx')?await work.prepare(undo):undefined
      const versions=work.save(change,books)
      const token=undo && work.recycle(dir=>{
        for(const f of undo.files??[]) f.version=versions[f.id]
        atomic(join(vault.vaultPath,dir,'previous.json'),JSON.stringify(undo,null,2))
        return ()=>{work.save(undo,previous)}
      })
      return {versions,token}
    },
    editTask(id:string,head:string,patch:Partial<Pick<import('../ui/types/assistant').TodoItem,'title'|'note'|'energy'|'projectId'>>) {
      const t=vault.getReminder(id)
      if(!t||t.latest_op_id!==head) throw new Error('事项已变化')
      const {title,note,energy,projectId}=patch
      work.prefs.todo[id]={...work.prefs.todo[id],...JSON.parse(JSON.stringify({title,note,energy,projectId}))}
      work.save({})
      host.changed()
    },
    copyBaseline(id:string) {
      const p=work.project(id)
      if(!p || !host.copy)throw new Error('项目交接单不可用')
      host.copy(buildDesensitizedBaselineMarkdown(p).markdown)
    },
    locateAsset(id:string){
      const r=getRecord(id)
      const path=r.asset_rel_path??r.audio_rel_path
      if(path)host.locate?.(localPath(vault.vaultPath,'assets',path))
    },
    restore(id:string) {work.restore(id);host.changed()},
    clearDemo() {const token=work.clearDemo();host.changed();return token},
    removeItem(kind:'todo'|'record', id:string) {
      if(kind==='todo' && vault.getReminder(id)?.conflict_fork_json) throw new Error('请先裁决分叉')
      const token=work.remove(kind,id);host.changed();return token
    },
    manage(cmd:FileCommand) {
      if(cmd.action==='bind' && cmd.target) vault.getProject(cmd.target)
      const token=work.catalog.manage(cmd,path=>host.locate?.(path),work.recycle)
      host.changed()
      return token
    },
    attach(name:string,data:Uint8Array,projectId?:string,docPath?:string) {
      if(docPath) docs.read(docPath)
      const result=work.attach(name,data,projectId)
      if(docPath){links.documents[result.id]=[docPath];persist()}
      host.changed()
      return result
    },
    reschedule(id:string,head:string,date:string,time:string,lead?:number) {
      const t=vault.getReminder(id)
      if(!t||t.latest_op_id!==head||t.conflict_fork_json) throw new Error('事项已变化，请刷新')
      const eventTimeMs=wallTimeToMs(date,time,Intl.DateTimeFormat().resolvedOptions().timeZone)
      vault.applyReminderOperation({taskUid:id,baseOpId:head,opType:'RESCHEDULE',eventTimeMs,notifyTimeMs:eventTimeMs-(lead??t.lead_minutes)*60000})
      host.changed()
    },
    preview,
    capture(input: Capture) {
      const text = input.text.trim()
      if (!text || text.length > 10000 || !['reminder', 'note'].includes(input.mode)) throw new Error('请填写内容')
      const kind = input.category ?? (input.mode==='note'?'note':classify(text))
      if (kind!=='reminder' && kind!=='note') {
        const recordId=work.fileInput(kind,text)
        host.changed()
        return {recordId,until:0,target:undefined,taskId:undefined}
      }
      const parsed = kind==='reminder' ? preview(text) : null
      if (parsed?.needsClarification) throw new Error('请补充具体钟点')
      if(parsed && input.at) {
        parsed.event_time_ms=wallTimeToMs(input.at.date,input.at.time,parsed.time_zone_id)
        parsed.notify_time_ms=parsed.event_time_ms-parsed.lead_minutes*60000
      }
      const target = input.target ? validate(input.target) : undefined
      if (input.fromDoc) docs.read(input.fromDoc)
      const recent = currentTargets(views)
      const automatic = !input.source && target && recent.length === 1 && targetKey(target) === targetKey(recent[0])
      const row = input.source ? getRecord(input.source) : vault.saveRecord({
        source_type: parsed ? 'DESKTOP_INPUT' : 'QUICK_NOTE', raw_text: text,
        project_uid: target?.kind === 'project' ? target.id : null,
        curation_tier: target || input.fromDoc || parsed ? 'LINKED_EVIDENCE' : 'RAW_STREAM',
      })
      if(input.source && parsed && row.curation_tier==='RAW_STREAM') vault.saveRecord({...row,curation_tier:'LINKED_EVIDENCE'})
      const doc = input.fromDoc ?? (target?.kind === 'doc' ? target.id : undefined)
      if (doc) {
        links.documents[row.record_uid] = [...new Set([doc, ...links.documents[row.record_uid] ?? []])]
        persist()
      }
      // Reversible automatic filing follows the source record without replacing a scheduled task.
      const task = parsed && vault.createReminder({ ...parsed, detail_note:input.note, title: parsed.title || text,
        project_uid: automatic ? null : row.project_uid, source_record_uid: row.record_uid })
      if(task && input.energy) {work.prefs.todo[task.task_uid]={energy:input.energy}; work.save({})}
      const until = automatic ? Date.now() + 10000 : 0
      if (until) {
        receipts.set(row.record_uid, until)
        setTimeout(() => receipts.delete(row.record_uid), 10001).unref()
      }
      host.changed()
      return { recordId: row.record_uid, taskId: task?.task_uid, until, target }
    },
    reassign(id: string, target?: Target) {
      if ((receipts.get(id) ?? 0) < Date.now()) throw new Error('快捷修改时间已过')
      const row = getRecord(id)
      const to = target && validate(target)
      vault.saveRecord({ ...row, project_uid: to?.kind === 'project' ? to.id : null,
        curation_tier: to ? 'LINKED_EVIDENCE' : 'RAW_STREAM' })
      links.documents[id] = to?.kind === 'doc' ? [to.id] : []
      persist()
      receipts.delete(id)
      host.changed()
    },
    quick(mode: Mode) { if (mode === 'note' || mode === 'reminder') host.quick(mode) },
    dismiss: host.dismiss,
    complete(taskUid: string, baseOpId: string) {
      const current = vault.getReminder(taskUid)
      if (!current || current.latest_op_id !== baseOpId || current.conflict_fork_json) throw new Error('事项已变化，请刷新')
      vault.applyReminderOperation({ taskUid, baseOpId, opType: 'COMPLETE' })
      work.reconcile()
      host.changed()
    },
    chooseTime(taskUid: string, resolvedOpIds: string[], choice: string) {
      const row = vault.getReminder(taskUid)
      const tips: Fork[] = JSON.parse(row?.conflict_fork_json ?? '[]')
      const tip = tips.find(t => t.opId === choice)
      if (!row || !tip || !Array.isArray(resolvedOpIds)) throw new Error('分支已经变化')
      vault.applyReminderOperation({ opType: 'RESOLVE_CONFLICT', taskUid, baseOpId: row.latest_op_id,
        eventTimeMs: tip.eventTimeMs, notifyTimeMs: tip.notifyTimeMs, resolvedOpIds })
      host.changed()
    },
    search(query: string) {
      if (typeof query !== 'string' || query.length > 250) throw new Error('搜索词过长')
      if(!query.trim()) return []
      const core = vault.search(query).filter(hit=>!work.prefs.hidden.includes(hit.uid)).map(hit => {
        const projectId = hit.kind === 'DECISION' ? db.prepare('SELECT project_uid FROM decisions WHERE decision_uid=?')
          .pluck().get(hit.uid) as string : undefined
        const start = Math.max(0, hit.body.indexOf(query) - 28)
        return { ...hit, projectId, body: hit.body.slice(start, start + 140) }
      })
      const extra=work.find(query).filter(e=>!core.some(h=>e.uid===h.uid&&e.kind===h.kind))
      return [...core.filter(x=>x.curation_tier==='LINKED_EVIDENCE'),...extra,...core.filter(x=>x.curation_tier==='RAW_STREAM')]
    },
    openDoc(path: string, track = true) {
      const doc = docs.read(path)
      if (track) visit({ kind: 'doc', id: path, name: posix.basename(path, '.md') })
      return { ...doc, related: relatedRecords(path) }
    },
    saveDoc(path: string, version: string, body: string) {
      if (typeof body !== 'string') throw new Error('文档格式错误')
      return docs.save(path, version, body)
    },
    createDoc(name: string) { const doc = docs.create(name); host.changed(); return doc.path },
    openProject(uid: string) {
      const project = vault.getProject(uid)
      const path = safePath(vault.vaultPath, 'projects', 'projects/' + project.slug + '/PROJECT_BRIEF.md')
      visit({ kind: 'project', id: uid, name: project.name })
      return readFileSync(path, 'utf8')
    },
    favorite(input: Target) {
      const target = validate(input)
      const other = links.favorites.filter(t => targetKey(t) !== targetKey(target))
      links.favorites = other.length === links.favorites.length ? [target, ...other] : other
      persist()
      host.changed()
    },
    appendRecord(id: string, path: string) {
      const row = getRecord(id)
      docs.append(path, row)
      links.documents[id] = [...new Set([path, ...links.documents[id] ?? []])]
      vault.saveRecord({ ...row, curation_tier: 'LINKED_EVIDENCE' })
      persist()
      host.changed()
    },
    async health() {
      const [assets, runtime] = await Promise.all(['assets', '.assistant'].map(dir => space(join(vault.vaultPath, dir))))
      return { ...host.status(), root: vault.vaultPath, assets, runtime, needsRepairing: engine.needsRepairing,
        devices: devices().map(d => ({ id: d.device_id, name: d.device_name, last: d.last_seen_at_ms, status: d.status,
          permissions: JSON.parse(d.permissions_health_json) as Partial<NonNullable<SyncEnvelope['permissionsHealth']>> })) }
    },
    pair: host.pair, sync: host.sync,
    revoke(id: string) { engine.revokeDeviceAndRotateMailboxKey(id); host.changed() },
    mail(config: MailConfig) {
      if (config.url) {
        const url = new URL(config.url)
        if (url.protocol !== 'https:' || url.username || url.password) throw new Error('请使用不含凭据的 HTTPS 地址')
      }
      host.mail(config)
    },
  }
}
