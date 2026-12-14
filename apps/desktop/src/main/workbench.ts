import { createHash, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'
import type { Base } from '../bitable'
import { wallTimeToMs, parseChineseTime, type PersonalAssistantVault, type Project } from '@assistant/core'
import { clock, dateKey, dayAfter, type Category, type Item, type Task } from '../shared'
import { crmKeys, emptyState, type CRM, type WorkChange, type AssistantStateSnapshot } from '../ui/services/assistantService'
import type { CommitmentItem, ProjectItem, TodoItem, PhoneStreamItem } from '../ui/types/assistant'
import { atomic, type Documents, localPath } from './files'
import { Catalog } from './catalog'
import { examples } from './examples'

const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
export function parse(text:string) {
  const value = parseChineseTime(text,{timeZoneId:zone})
  if (!value.needsClarification && value.event_time_ms===null && /下午|中午|傍晚/.test(text))
    return {needsClarification:true,slot:'AFTERNOON'} as const
  return value
}
function read<T>(file:string, fallback:T):T {
  return existsSync(file)? JSON.parse(readFileSync(file,'utf8')):fallback
}
const write=(file:string,data:unknown)=>atomic(file,JSON.stringify(data,null,2))
const sources = { SCREENSHOT:'wechat_burst', QUICK_NOTE:'study_note', DESKTOP_INPUT:'study_note',
  CLIPBOARD_PASTE:'clipboard', VOICE:'voice_memo', SHARE:'web_clip' } as const
const labels = { SCREENSHOT:'截图', QUICK_NOTE:'速记', DESKTOP_INPUT:'电脑录入', CLIPBOARD_PASTE:'粘贴', VOICE:'语音', SHARE:'分享' }
const receipts = { EXACT_SCHEDULED:'exact', INEXACT_FALLBACK:'approx_degraded', PERMISSION_BLOCKED:'permission_denied',
  FIRED:'fired_dismissed', CONFLICT:'pending_sync', HANDLED:'unscheduled', SYNCED_UNSCHEDULED:'pending_sync', RECORDED_UNSYNCED:'pending_sync' } as const
function projectFromCore(p:Project): ProjectItem {
  return {id:p.project_uid,name:p.name,status:p.status==='COMPLETED'?'completed':'active',statusColor:'emerald',starred:false,
    lastVisitedAt:'',summaryText:p.current_node_title,currentNodeTitle:p.current_node_title,briefItems:[],blockers:[],drafts:[],
    steps:p.nodes.map((n,i)=>({id:n.nodeId,index:i+1,title:n.title,status:n.status.toLowerCase()==='done'?'done':'current',
      ownerMode:'self',ownerLabel:'我来做',evidences:[]}))}
}
type Settings = {
  demo?: { ids:string[], files:Record<string,string>, folders:string[] }
  recentProjectIds:string[], recentFileIds:string[], hidden:string[], todo:Record<string, Partial<TodoItem>>
}
export class Workbench {
  readonly catalog:Catalog
  readonly crm:CRM
  readonly prefs:Settings
  private crmPath:string
  private prefsPath:string
  private root:string
  private projects=new Map<string,ProjectItem>()
  private undo=new Map<string,{until:number, restore:()=>void}>()
  constructor(private vault:PersonalAssistantVault,docs:Documents,relink:(from:string,to:string)=>void) {
    this.root=vault.vaultPath
    this.catalog=new Catalog(this.root,docs,relink)
    this.crmPath=join(this.root,'memory/crm_ledger.json')
    this.prefsPath=join(this.root,'memory/workspace.json')
    const blank=emptyState()
    this.crm=read(this.crmPath,Object.fromEntries(crmKeys.map(k=>[k,blank[k]])) as CRM)
    this.prefs=read(this.prefsPath,{recentFileIds:[],recentProjectIds:[],hidden:[],todo:{}})
    this.loadProjects()
  }
  project(id:string){return this.projects.get(id)}
  private loadProjects() {
    for(const {project_uid:id} of this.vault.db.prepare<[],{project_uid:string}>('SELECT project_uid FROM projects').all()) {
      if(this.projects.has(id) || this.prefs.hidden.includes(id)) continue
      const p=this.vault.getProject(id)
      this.projects.set(id,read(this.projectPath(p.slug),projectFromCore(p)))
    }
  }
  private projectPath(slug:string) {
    if(slug.includes('/')) throw new Error('目录名无效')
    return localPath(this.root,'projects','projects/'+slug+'/workbench.json')
  }
  private persist() {write(this.crmPath,this.crm);write(this.prefsPath,this.prefs)}
  private storeProject(p:ProjectItem) {
    const old=this.projects.has(p.id)?this.vault.getProject(p.id):null
    const slug=old?.slug??p.id
    const path=this.projectPath(slug)
    this.vault.saveProject({project_uid:p.id,name:p.name,slug,status:p.status==='completed'?'COMPLETED':p.status==='waiting'?'WAITING_NEXT_STEP':'ACTIVE',
      current_node_title:p.currentNodeTitle,waiting_on:p.status==='waiting'?'OTHERS':'ME',
      nodes:p.steps.map(s=>({...old?.nodes.find(n=>n.nodeId===s.id),nodeId:s.id,title:s.title,status:s.status}))})
    this.projects.set(p.id,p)
    write(path,p)
    this.brief(p,slug)
  }
  private brief(p:ProjectItem,slug:string) {
    const file=join(dirname(this.projectPath(slug)),'PROJECT_BRIEF.md')
    const base=readFileSync(file,'utf8')
    const marker='\n## 工作台进度\n'
    const next=base.split(marker)[0]+marker+[p.summaryText,
      ...p.steps.map(s=>'- '+(s.status==='done'?'[x] ':'[ ] ')+s.title+' '+[s.ownerLabel,s.followUpTime,s.resultNote,...s.evidences.map(e=>e.label)].filter(Boolean).join(' · ')),
      ...p.briefItems.map(b=>'- ['+b.tier+'] '+b.statement), ...p.blockers.map(b=>'- 阻塞项 '+b),
      ...(p.procurement?['- 待付尾款 ¥'+p.procurement.remainingBalance]:[])].join('\n')+'\n'
    if(base!==next) atomic(file,next)
  }
  private planned(title:string,when:string,project?:string,prior?:string) {
    const time=parse(when)
    if(time.needsClarification) throw new Error('请补充具体钟点')
    const existing=prior && this.vault.getReminder(prior)
    if(existing && existing.status!=='DONE' && existing.status!=='CANCELED') {
      if(existing.conflict_fork_json) throw new Error('请先裁决改期分支')
      if(time.event_time_ms!==null) {
        this.vault.applyReminderOperation({taskUid:existing.task_uid,baseOpId:existing.latest_op_id,opType:'RESCHEDULE',
          eventTimeMs:time.event_time_ms,notifyTimeMs:time.notify_time_ms!})
        return existing.task_uid
      }
      this.vault.applyReminderOperation({taskUid:existing.task_uid,baseOpId:existing.latest_op_id,opType:'CANCEL'})
    }
    return this.vault.createReminder({...time,title,project_uid:project}).task_uid
  }
  private link(p:ProjectItem) {
    const previous=this.projects.get(p.id)
    for(const step of p.steps) {
      const old=previous?.steps.find(s=>s.id===step.id)
      step.reminderId=old?.reminderId ?? step.reminderId
      if(step.status!=='current') continue
      if(step.ownerMode==='waiting_other' || step.followUpTime) {
        const linked=this.crm.commitments.find(c=>c.projectId===p.id && c.personId===step.contactId && c.status==='open' && !c.stepId)
        if(linked?.reminderId && !old) step.reminderId=linked.reminderId
        if(!step.reminderId || (old && step.followUpTime!==old.followUpTime))
          step.reminderId=this.planned(step.title,step.followUpTime??'',p.id,step.reminderId)
      }
      if(step.ownerMode==='waiting_other' && step.contactId) {
        const person=this.crm.people.find(x=>x.id===step.contactId)
        if(!person) throw new Error('请选择联系人')
        const item=this.crm.commitments.find(c=>c.stepId===step.id || (!c.stepId && c.projectId===p.id && c.personId===person.id && c.status==='open'))
        step.commitmentId=item?.id??randomUUID()
        const row:CommitmentItem={id:step.commitmentId,direction:'waiting_on',personId:person.id,personName:person.name,
          title:step.title,dueLabel:step.followUpTime??'',status:'open',contextNote:step.resultNote??'',reminderId:step.reminderId,
          projectId:p.id,projectName:p.name,stepId:step.id}
        if(item) Object.assign(item,row)
        else this.crm.commitments.unshift(row)
      }
    }
  }
  // Completion may arrive from a phone while no editor is open.
  reconcile() {
    const closed=(id:string)=>this.vault.getReminder(id)?.status==='DONE'
    const complete=(id:string)=>{
      const task=this.vault.getReminder(id)
      if(!task || closed(id) || task.status==='CANCELED') return
      if(task.conflict_fork_json) throw new Error('请先裁决改期分支')
      this.vault.applyReminderOperation({taskUid:id,baseOpId:task.latest_op_id,opType:'COMPLETE'})
    }
    let changed=false
    for(const c of this.crm.commitments) if(c.reminderId && c.status==='done') complete(c.reminderId)
    for(const p of this.projects.values()) {
      let dirty=false
      for(const s of p.steps) {
        if(s.reminderId && s.status==='done') complete(s.reminderId)
        if(s.reminderId && s.status!=='done' && closed(s.reminderId)) {
          s.status='done';s.completedAt=dateKey();dirty=true
          if(!p.steps.some(x=>x.status==='current')) {
            p.status='active';p.currentNodeTitle='待补下一步';p.summaryText='已完成 '+s.title+' · 待补下一步'
          }
        }
      }
      const purchase=p.procurement
      if(purchase && purchase.remainingBalance>0 && !purchase.reminderId &&
        (p.status==='completed'||p.steps.some(s=>s.status==='done'&&/验收|结项/.test(s.title)))) {
        purchase.reminderId=this.planned(p.name+' · 支付尾款 ¥'+purchase.remainingBalance,'',p.id)
        dirty=true
      }
      if(dirty) this.storeProject(p)
      else this.brief(p,this.vault.getProject(p.id).slug)
    }
    for(const c of this.crm.commitments) if(c.reminderId && c.status!=='done' && closed(c.reminderId)) { c.status='done';changed=true }
    if(changed) write(this.crmPath,this.crm)
  }
  private planDates=(before:Base,after:Base)=>{
    const original=new Map(before.records.map(r=>[r.id,r.cells]))
    const updates=new Map<string,{baseOpId:string,eventTimeMs:number,notifyTimeMs:number}>()
    const dates=after.fields.filter(f=>f.kind==='date')
    const links=after.fields.filter(f=>f.kind==='reminder')
    for(const row of after.records){
      const old=original.get(row.id)
      for(const f of dates){
        const date=row.cells[f.id]
        if(!old||!date||date===old[f.id]||typeof date!=='string')continue
        for(const link of links){
          const id=row.cells[link.id]
          if(!id||typeof id!=='string')continue
          const t=this.vault.getReminder(id)
          if(!t||t.status==='DONE'||t.status==='CANCELED')continue
          if(t.conflict_fork_json)throw new Error('请先裁决改期分支')
          // Date-only edits never invent an alarm for a task with no clock.
          if(t.event_time_ms===null)continue
          const tz=t.time_zone_id||zone
          const time=new Intl.DateTimeFormat('en-GB',{timeZone:tz,hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(t.event_time_ms)
          const eventTimeMs=wallTimeToMs(date,time,tz)
          if(updates.has(id)&&updates.get(id)!.eventTimeMs!==eventTimeMs)throw new Error('同一提醒不能同时改到两个日期')
          updates.set(id,{baseOpId:t.latest_op_id,eventTimeMs,notifyTimeMs:eventTimeMs-t.lead_minutes*60000})
        }
      }
    }
    return ()=>{for(const [taskUid,op] of updates)this.vault.applyReminderOperation({taskUid,opType:'RESCHEDULE',...op})}
  }
  async prepare(changes:WorkChange) {
    const books=new Map<string,Buffer>()
    for(const f of changes.files??[]){
      const data=await this.catalog.prepare(f)
      if(data)books.set(f.id,data)
    }
    return books
  }
  save(changes:WorkChange,books?:Map<string,Buffer>) {
    const versions:Record<string,string>={}
    for(const file of changes.files??[]) versions[file.id]=this.catalog.save(file,books?.get(file.id),this.planDates)
    for(const folder of changes.folders??[]) this.catalog.expand(folder)
    for(const key of ['recentProjectIds','recentFileIds'] as const) if(changes[key]) this.prefs[key]=changes[key]
    // Core refreshes the project brief even when it is a linked reminder that is created first.
    for(const p of changes.projects??[]) if(!this.projects.has(p.id)) {
      this.projectPath(p.id)
      this.vault.saveProject({project_uid:p.id,name:p.name,slug:p.id})
    }
    for(const key of crmKeys) {
      const update=changes[key]??[], deleted=changes.removed?.[key]??[]
      if(!update.length && !deleted.length) continue
      if(key==='commitments') for(const id of deleted) {
        const c=this.crm.commitments.find(c=>c.id===id)
        if(c?.reminderId && !c.stepId) {
          this.prefs.hidden.push(c.reminderId)
          this.cancelHidden(c.reminderId)
        }
      }
      if(key==='commitments') for(const c of changes.commitments??[]) {
        const old=this.crm.commitments.find(x=>x.id===c.id)
        c.reminderId=old?.reminderId??c.reminderId
        if(c.reminderId && !old) this.prefs.hidden=this.prefs.hidden.filter(x=>x!==c.reminderId)
        if(c.status==='open' && (old || !c.reminderId) && c.dueLabel!==old?.dueLabel && (c.reminderId || /\d[:：]|点|早|晚|午|时/.test(c.dueLabel))) {
          c.reminderId=this.planned(c.title,c.dueLabel,c.projectId,c.reminderId)
          const p=c.projectId?this.projects.get(c.projectId):undefined
          const s=p?.steps.find(s=>s.id===c.stepId)
          if(s&&p) {s.reminderId=c.reminderId;s.followUpTime=c.dueLabel;this.storeProject(p)}
        }
      }
      if(key==='subscriptions') for(const s of changes.subscriptions??[]) {
        if(!s.renewDate || s.renewInDays!==this.crm.subscriptions.find(x=>x.id===s.id)?.renewInDays) s.renewDate=dayAfter(dateKey(),s.renewInDays)
      }
      const rows=new Map<string, {id:string}>(this.crm[key].map(x=>[x.id,x]))
      for(const id of deleted) rows.delete(id)
      for(const row of update) rows.set(row.id,row)
      Object.assign(this.crm,{[key]:[...rows.values()]})
    }
    for(const p of changes.projects??[]) { this.link(p);this.storeProject(p) }
    this.reconcile()
    this.persist()
    return versions
  }
  snapshot(tasks:Task[],records:Item[],paired:boolean):AssistantStateSnapshot {
    this.loadProjects()
    this.reconcile()
    const {files,folders}=this.catalog.read()
    const projects=[...this.projects.values()]
    const projectName=(id?:string|null)=>id?this.projects.get(id)?.name:undefined
    const visible=(id:string)=>!this.prefs.hidden.includes(id)
    const todos:TodoItem[]=tasks.filter(t=>visible(t.task_uid)).map(t=>{
      const doc=files.find(f=>f.path===t.origin)
      return {id:t.task_uid,title:t.title,note:t.detail_note,energy:/研究|专注|设计|深潜|方案/.test(t.title)?'deep_work':/顺手|分钟|打电话|拿快递/.test(t.title)?'low_20m':'normal',...this.prefs.todo[t.task_uid],
        head:t.latest_op_id,scheduled:t.scheduled_op_id,actual:t.actual_notify_time_ms,forks:t.forks,
        projectId:this.prefs.todo[t.task_uid]?.projectId??t.project_uid??undefined,projectName:projectName(this.prefs.todo[t.task_uid]?.projectId??t.project_uid),streamItemId:t.source_record_uid??undefined,
        documentId:doc?.id,documentTitle:doc?.name,completed:t.status==='DONE',completedOn:t.status==='DONE'?dateKey(t.updated_at_ms):undefined,
        dateStr:t.event_time_ms===null?'':dateKey(t.event_time_ms),eventTime:t.event_time_ms===null?undefined:clock(t.event_time_ms),
        remindTime:t.notify_time_ms===null?undefined:clock(t.notify_time_ms),
        receiptStatus:t.notify_time_ms===null?'unscheduled':receipts[t.state],deferCount:t.postpone_count,
        receiptLabel:t.label+(['EXACT_SCHEDULED','INEXACT_FALLBACK'].includes(t.state) && t.actual_notify_time_ms!==null?' · '+clock(t.actual_notify_time_ms)+' 响铃':'')}
    })
    const streamItems:PhoneStreamItem[]=records.filter(r=>visible(r.record_uid)).map(r=>({
      id:r.record_uid,sourceType:sources[r.source_type],sourceLabel:labels[r.source_type],dateStr:dateKey(r.captured_at_ms),timestamp:clock(r.captured_at_ms),
      projectId:r.project_uid??undefined,projectName:projectName(r.project_uid),group:r.group_uid??undefined,asset:r.asset_rel_path??undefined,
      audio:r.audio_rel_path??undefined,spokenNote:r.raw_text,ocrText:r.ocr_text,tasks:r.tasks,archived:r.curation_tier==='LINKED_EVIDENCE',
      linkedDocIds:files.filter(f=>r.documents.includes(f.path!)).map(f=>({id:f.id,title:f.name}))
    }))
    for(const f of files) {f.projectName=projectName(f.projectId); f.linkedStreamIds=streamItems.filter(s=>s.linkedDocIds.some(d=>d.id===f.id)).map(s=>s.id)}
    const days=(date:string)=>Math.round((Date.parse(date)-Date.parse(dateKey()))/86400000)
    return {...emptyState(),...this.crm,folders,files,projects,todos,streamItems,demo:!!this.prefs.demo,
      contracts:this.crm.contracts.map(c=>({...c,daysLeftToNotify:c.deadlineDate?days(c.deadlineDate):c.daysLeftToNotify})),
      subscriptions:this.crm.subscriptions.map(s=>({...s,renewInDays:s.renewDate?days(s.renewDate):s.renewInDays})),
      recentProjectIds:this.prefs.recentProjectIds,recentFileIds:this.prefs.recentFileIds,
      deviceHealth:{connected:paired,connectionLabel:paired?'已配对':'尚未配对',permissions:[]}}
  }

  fileInput(category:Category,text:string) {
    const id=randomUUID()
    if(category==='ledger') {
      const m=text.match(/(\d+(?:\.\d+)?)\s*(?:元|块)?$/)
      if(!m) throw new Error('请在末尾填写金额')
      this.save({ledgerEntries:[{id,merchant:text.slice(0,m.index).trim()||'随手记账',amount:Number(m[1]),time:clock(Date.now()),category:'日常',type:'expense',channel:'手动',verified:true}]})
    } else if(category==='inventory') {
      const m=text.match(/^(.+?(?:抽屉|收纳盒|储物柜|库存))\s*(\d+\s*[\u4e00-\u9fa5]?)?\s*(.+)$/)
      this.save({inventory:[{id,location:m?.[1]??'待归位',quantity:m?.[2]??'',name:m?.[3]??text,keywords:[],lastChecked:dateKey()}]})
    } else if(category==='commitment') {
      const name=text.split(/借走|借给|借了|答应|欠我|归还|还给|\s/)[0]||'待补联系人'
      const person=this.crm.people.find(p=>p.name.includes(name))??{id:randomUUID(),name,role:'',circle:'亲友与人情' as const,resources:'',
        contactInfo:'',lastContacted:dateKey(),cadenceHint:'',communicationPref:'',privateNote:'',lentOrBorrowed:[],financialHistory:[],lifeHooks:[]}
      const when=parse(text)
      if(when.needsClarification) throw new Error('请补充具体钟点')
      this.save({people:[person],commitments:[{id,direction:/我答应|我借了/.test(text)?'i_owe':'waiting_on',
        personId:person.id,personName:person.name,title:when.title,dueLabel:when.event_time_ms===null?'待定':text,status:'open',contextNote:text}]})
    }
    return id
  }
  find(query:string) {
    const out:{kind:string,uid:string,body:string,curation_tier:'LINKED_EVIDENCE',projectId?:string}[]=[]
    const add=(kind:string,id:string,text:string,projectId?:string)=>{
      if(text.toLowerCase().includes(query.toLowerCase())) out.push({kind,uid:id,body:text.slice(0,160),curation_tier:'LINKED_EVIDENCE',projectId})
    }
    for(const p of this.projects.values()) {
      for(const b of p.briefItems) if(!['SUPERSEDED','E1_DISCUSSED'].includes(b.tier)) add('DECISION',b.id,b.statement,p.id)
      add('PROJECT',p.id,[p.name,p.summaryText,...p.steps.map(s=>s.title)].join(' '))
    }
    for(const [path,body] of this.catalog.tableText()) add('DOCUMENT',path,path+' '+body)
    for(const [id,meta] of Object.entries(this.prefs.todo)) if(meta.title && !this.prefs.hidden.includes(id))add('REMINDER',id,meta.title+' '+(meta.note??''))
    for(const p of this.crm.people) add('CONTACT',p.id,[p.name,p.role,p.resources,p.contactInfo,p.privateNote,...p.lifeHooks,...p.lentOrBorrowed.map(x=>x.item)].join(' '))
    for(const c of this.crm.commitments) add('COMMITMENT',c.id,[c.personName,c.title,c.contextNote].join(' '))
    for(const i of this.crm.inventory) add('INVENTORY',i.id,[i.name,i.location,i.quantity,...i.keywords].join(' '))
    for(const l of this.crm.ledgerEntries) add('BILL',l.id,[l.merchant,l.amount,l.category,l.channel].join(' '))
    for(const l of this.crm.candidatePairs) if(l.status==='pending') add('BILL',l.id,l.merchant+' ¥'+l.amount)
    return out
  }
  recycle=(run:(dir:string)=>()=>void)=>{
    const id=randomUUID(),dir='.trash/'+id
    mkdirSync(localPath(this.root,'.trash',dir),{recursive:true})
    const restore=run(dir)
    this.undo.set(id,{until:Date.now()+5000,restore})
    setTimeout(()=>this.undo.delete(id),5001).unref()
    return id
  }
  restore(id:string) {
    const op=this.undo.get(id)
    if(!op || Date.now()>op.until) throw new Error('撤销时间已过')
    op.restore()
    this.undo.delete(id)
  }
  remove(kind:'todo'|'record',id:string) {
    const row=kind==='todo'?this.vault.getReminder(id):this.vault.db.prepare('SELECT * FROM records WHERE record_uid=?').get(id)
    if(!row) throw new Error('事项不存在')
    return this.recycle(dir=>{
      write(localPath(this.root,'.trash',dir+'/item.json'),row)
      this.prefs.hidden.push(id)
      this.persist()
      if(kind==='todo') this.cancelHidden(id)
      return ()=>{this.prefs.hidden=this.prefs.hidden.filter(x=>x!==id); this.persist()}
    })
  }
  private cancelHidden(id:string) {
    setTimeout(()=>{
      if(!this.vault.db.open || !this.prefs.hidden.includes(id)) return
      const t=this.vault.getReminder(id)
      if(t && !t.conflict_fork_json && ['OPEN','DISMISSED_UNRESOLVED','SNOOZED'].includes(t.status))
        this.vault.applyReminderOperation({opType:'CANCEL',taskUid:id,baseOpId:t.latest_op_id})
    },5100).unref()
  }
  attach(name:string, data:Uint8Array,projectId?:string) {
    const ext=posix.extname(name).toLowerCase()
    if(!/^\.[a-z0-9]{1,12}$/.test(ext) || !(data instanceof Uint8Array)) throw new Error('无效的附件')
    const key=createHash('sha256').update(data).digest('hex')
    const root=join(this.root,'assets')
    const file=readdirSync(root).find(x=>x.startsWith(key+'.'))??key+ext
    const rel='assets/'+file, path=localPath(this.root,'assets',rel)
    if(!existsSync(path)) atomic(path,Buffer.from(data))
    const r=this.vault.saveRecord({source_type:/^\.(png|jpg|jpeg|webp|gif|bmp|avif)$/.test(ext)?'SCREENSHOT':'SHARE',
      project_uid:projectId??null,raw_text:name,asset_rel_path:rel})
    return {path:rel,id:r.record_uid,hash:key}
  }
  async initialize() {
    if(readdirSync(join(this.root,'docs')).length){
      await this.catalog.upgrade(this.prefs.demo?.files)
      if(this.prefs.demo)this.persist()
    }
    for(const id of this.prefs.hidden) if(this.vault.getReminder(id)) this.cancelHidden(id)
    if(existsSync(this.prefsPath)) return
    if(existsSync(this.crmPath)||this.projects.size||this.vault.db.prepare(
        'SELECT 1 FROM oplog.ops_log UNION ALL SELECT 1 FROM paired_devices UNION ALL SELECT 1 FROM reminders UNION ALL SELECT 1 FROM records LIMIT 1').get() ||
      ['docs','projects','assets','records','sheets','contacts','ledger','tables','inbox_drafts'].some(d=>readdirSync(join(this.root,d)).length)) {
      write(this.prefsPath,this.prefs)
      return
    }
    const sample=examples()
    for(const folder of sample.folders) this.catalog.manage({action:'folder',name:folder.name},()=>{},this.recycle)
    const folders=this.catalog.read().folders.filter(f=>f.id!=='root')
    for(const f of sample.files) f.folderId=folders.find(x=>x.name===f.folderName)!.id
    for(const c of sample.contracts) c.deadlineDate=dayAfter(dateKey(),c.daysLeftToNotify)
    const versions=this.save({...sample,folders:[]},await this.prepare(sample))
    const note=this.vault.saveRecord({source_type:'QUICK_NOTE',raw_text:'把书柜玻璃门的报价和插座尺寸放进方案里。',project_uid:sample.projects[0].id})
    const reminder=this.vault.createReminder({title:'复核书柜方案',event_time_ms:null,source_record_uid:note.record_uid})
    this.prefs.demo={ids:[...crmKeys.flatMap(k=>this.crm[k].map(x=>x.id)),...sample.projects.map(p=>p.id),
      ...sample.projects.flatMap(p=>p.steps.map(s=>s.reminderId??'')).filter(Boolean),
      ...this.crm.commitments.map(c=>c.reminderId??'').filter(Boolean),note.record_uid,reminder.task_uid],files:versions,folders:folders.map(f=>f.id)}
    this.persist()
  }
  clearDemo() {
    const demo=this.prefs.demo
    if(!demo) return
    const ids=new Set(demo.ids)
    const {files,folders}=this.catalog.read()
    return this.recycle(dir=>{
      const rollback:(()=>void)[]=[]
      const recycle=(move:(dir:string)=>()=>void)=>{
        const child=dir+'/'+randomUUID()
        mkdirSync(localPath(this.root,'.trash',child))
        rollback.push(move(child))
        return child
      }
      for(const f of files) if(demo.files[f.id]===f.version) this.catalog.manage({action:'trash',id:f.id},()=>{},recycle)
      for(const f of folders) if(demo.folders.includes(f.id) && !readdirSync(localPath(this.root,'docs',this.catalog.entry(f.id).path)).length)
        this.catalog.manage({action:'trash',id:f.id},()=>{},recycle)
      const removed:WorkChange={}
      for(const key of crmKeys) {
        Object.assign(removed,{[key]:this.crm[key].filter(r=>ids.has(r.id))})
        Object.assign(this.crm,{[key]:this.crm[key].filter(r=>!ids.has(r.id))})
      }
      const projects=[...this.projects.values()].filter(p=>ids.has(p.id))
      write(localPath(this.root,'.trash',dir+'/demo.json'),{...removed,demo,projects})
      for(const p of projects) {
        const path=this.projectPath(this.vault.getProject(p.id).slug)
        const target=localPath(this.root,'.trash',dir+'/'+p.id+'.json')
        renameSync(path,target)
        rollback.push(()=>renameSync(target,path))
        this.projects.delete(p.id)
      }
      for(const id of ids) {
        this.prefs.hidden.push(id)
        if(this.vault.getReminder(id)) this.cancelHidden(id)
      }
      delete this.prefs.demo
      this.persist()
      return ()=>{
        for(const restore of rollback.reverse()) restore()
        for(const p of projects)this.projects.set(p.id,p)
        for(const key of crmKeys) Object.assign(this.crm,{[key]:[...this.crm[key],...removed[key]??[]]})
        this.prefs.hidden=this.prefs.hidden.filter(id=>!ids.has(id))
        this.prefs.demo=demo
        this.persist()
      }
    })
  }
}
