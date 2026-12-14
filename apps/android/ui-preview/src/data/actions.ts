import { clock, dateKey } from '../../../../desktop/src/shared'
import { createNextProjectStep } from '../../../../desktop/src/ui/services/assistantService'
import { type Capture } from '../utils/chineseParser'
import type { Entry, Library, Reminder, ScreenshotAsset, LedgerCandidatePair } from '../types/assistant'

export const uid = () => crypto.randomUUID()
export const money = (n:number) => '¥'+n.toLocaleString('zh-CN',{maximumFractionDigits:2})
export const textOf = (r:Entry) => r.spokenNote || r.ocrText || r.photos?.[0]?.caption || r.sourceLabel
export const briefDate = (day:string) => day.split('-').slice(1).map(Number).join('月')+'日'
export function timing(eventTimeMs:number|null,notifyTimeMs:number|null=eventTimeMs){
  return {
    eventTimeMs,notifyTimeMs,dateStr:eventTimeMs===null?'':dateKey(eventTimeMs),
    eventTime:eventTimeMs===null?undefined:clock(eventTimeMs),
    remindTime:notifyTimeMs===null?undefined:clock(notifyTimeMs),
    receiptStatus:notifyTimeMs===null?'unscheduled' as const:'pending_sync' as const,
    receiptLabel:notifyTimeMs===null?'待安排':'已记录',
  }
}
export function reminder(input:Capture, projectId?:string):Reminder {
  if(input.options.length)throw Error('选一个提醒时间')
  return {id:uid(),title:input.title,projectId,energy:'normal',completed:false,
    ...timing(input.eventTimeMs,input.notifyTimeMs)}
}

export function reschedule(db:Library,id:string,at:number){
  const t=db.todos.find(t=>t.id===id)!
  const lead=t.eventTimeMs!==null&&t.notifyTimeMs!==null?t.eventTimeMs-t.notifyTimeMs:0
  Object.assign(t,timing(at,at-lead))
  delete t.forks
  const when=briefDate(t.dateStr)+' '+t.eventTime
  for(const p of db.projects)for(const s of p.steps)if(s.reminderId===id)s.followUpTime=when
  for(const c of db.commitments)if(c.reminderId===id)c.dueLabel=when
}
export function dismiss(db:Library,id:string){
  const t=db.todos.find(t=>t.id===id)
  if(!t||t.completed)return
  t.receiptStatus='fired_dismissed'
  t.receiptLabel='响过，待处理'
}

export function finish(db:Library,id:string,done=true) {
  const t=db.todos.find(t=>t.id===id)
  if(!t||t.completed===done||t.forks?.length)return
  t.completed=done
  t.completedOn=done?dateKey():undefined
  for(const c of db.commitments)if(c.reminderId===id)c.status=done?'done':'open'
  for(const p of db.projects){
    const step=p.steps.find(s=>s.reminderId===id)
    if(!step)continue
    step.status=done?'done':'current'
    step.completedAt=t.completedOn
    const next=p.steps.find(s=>s.status==='current')
    p.currentNodeTitle=next?.title??'待排下一步'
    p.status=next?.ownerMode==='waiting_other'?'waiting':'active'
    p.summaryText=p.currentNodeTitle
    p.waitingHint=undefined
  }
}
export function addStep(db:Library,projectId:string,input:Capture){
  const index=db.projects.findIndex(p=>p.id===projectId)
  const t=reminder(input,projectId)
  const p=createNextProjectStep(db.projects[index],{resultNote:'',nextTitle:t.title,ownerMode:'self',
    followUpTime:t.dateStr?briefDate(t.dateStr)+' '+t.eventTime:undefined})
  p.steps.at(-1)!.reminderId=t.id
  db.projects[index]=p
  db.todos.unshift(t)
}

export function collect(db:Library,entry:Partial<Entry>,now=Date.now()){
  const last=db.streamItems[0]
  if(!entry.audio&&!last?.audio&&entry.photos?.length&&last?.photos?.length&&last.projectId===entry.projectId&&!last.archived&&
    !db.removed.includes(last.id)&&now>=last.capturedAt&&now-last.capturedAt<=15_000){
    last.photos.push(...entry.photos)
    last.spokenNote=[last.spokenNote,entry.spokenNote].filter(Boolean).join('\n')
    last.group??=uid()
    last.capturedAt=now
    return last
  }
  const row:Entry={id:uid(),sourceType:'study_note',sourceLabel:'速记',linkedDocIds:[],
    dateStr:dateKey(now),timestamp:clock(now),capturedAt:now,...entry}
  if(row.photos?.length&&!entry.audio){
    row.sourceType='wechat_burst'
    row.sourceLabel='图片'
    if(row.photos.length>1)row.group=uid()
  }
  db.streamItems.unshift(row)
  return row
}

export function capture(db:Library,input:Capture,source?:Entry){
  const {category,title}=input
  if(input.options.length||!title)throw Error('请补充内容或钟点')
  if(category==='note'){
    collect(db,{spokenNote:title.replace(/^(?:速记|笔记|记录一下)[：:\s]*/,'')||title})
    return '已收进收集流'
  }
  if(category==='inventory'){
    const match=/^(.+?(?:抽屉|收纳盒|储物柜|库存))\s*(\d+\s*[根个件条盒包支枚套只]?)?\s*(.+)$/.exec(title)
    db.inventory.unshift({id:uid(),name:match?.[3]??title,keywords:[],quantity:match?.[2]??'',
      location:match?.[1]??'待归位',lastChecked:dateKey()})
    return '已记下物品位置'
  }
  if(category==='ledger'){
    const m=/(\d+(?:\.\d+)?)\s*(?:元|块)?$/.exec(title)
    if(!m)throw Error('在末尾写上金额')
    db.ledgerEntries.unshift({id:uid(),dateStr:dateKey(),time:clock(Date.now()),amount:Number(m[1]),type:'expense',
      merchant:title.slice(0,m.index).trim()||'随手记账',verified:true,channel:'手动',category:'日常'})
    return '已入账 '+money(Number(m[1]))
  }
  const t=reminder(input,source?.projectId)
  if(category==='commitment'){
    const name=title.replace(/^我答应/,'').split(/借走|借给|借了|答应|欠我|归还|还给|\s/)[0]
    let person=db.people.find(p=>title.includes(p.name)||!!name&&p.name.includes(name))
    if(!person){
      person={id:uid(),name:name||'待补联系人',circle:'亲友与人情',contactInfo:'',role:'',resources:'',
        lastContacted:dateKey(),cadenceHint:'',communicationPref:'',privateNote:'',lentOrBorrowed:[],financialHistory:[],lifeHooks:[]}
      db.people.push(person)
    }
    db.commitments.unshift({id:uid(),direction:/我答应|我借了/.test(title)?'i_owe':'waiting_on',
      personId:person.id,personName:person.name,title,status:'open',contextNote:title,
      reminderId:t.id,dueLabel:t.dateStr?briefDate(t.dateStr)+' '+t.eventTime:'待安排'})
  }
  if(source){
    source.archived=true
    ;(source.tasks??=[]).push(t.id)
    t.streamItemId=source.id
  }
  db.todos.unshift(t)
  return (category==='commitment'?'已记入往来 · ':'')+(t.remindTime?briefDate(t.dateStr)+' '+t.remindTime+' 提醒':'已放入待安排')
}

export function append(db:Library,fileId:string,text:string,photos:ScreenshotAsset[]=[],recordId?:string){
  const f=db.files.find(x=>x.id===fileId&&x.kind==='md')
  if(!f)throw Error('未找到文档')
  const images=photos.map(p=>'!['+p.caption.replace(/[[\]]/g,'')+']('+(p.src??'preview:'+p.template)+')')
  const content=[text.trim(),...images].filter(Boolean).join('\n\n')
  if(!content)return
  f.markdownContent=(f.markdownContent??'')+'\n\n'+content+'\n'
  f.updatedAt='刚刚'
  const r=db.streamItems.find(r=>r.id===recordId)
  if(r){
    if(!r.linkedDocIds.some(d=>d.id===fileId))r.linkedDocIds.push({id:fileId,title:f.name})
    f.linkedStreamIds=[...new Set([...(f.linkedStreamIds??[]),r.id])]
    r.archived=true
  }
}
export function changeStatus(db:Library,fileId:string,rowId:string,status:string){
  const f=db.files.find(x=>x.id===fileId)
  const row=f?.base?.records.find(r=>r.id===rowId)
  if(!row||!f?.base?.fields.find(x=>x.id==='status')?.options?.some(o=>o.label===status))return
  row.cells.status=status
  f.updatedAt='刚刚'
}
export function settle(db:Library,id:string,status:Exclude<LedgerCandidatePair['status'],'pending'>){
  const pair=db.candidatePairs.find(x=>x.id===id&&x.status==='pending')
  if(!pair)return
  const bill=db.ledgerEntries.find(x=>!x.verified&&x.amount===pair.amount&&pair.time.endsWith(x.time))
  if(!bill)return
  pair.status=status
  bill.verified=true
  bill.merchant=pair.merchant
  bill.channel=pair.sourceA.channel
  if(status==='split')db.ledgerEntries.unshift({...bill,id:uid(),channel:pair.sourceB.channel})
}
export function active(db:Library){
  return db.todos.filter(t=>!db.removed.includes(t.id)&&!t.completed)
    .sort((a,b)=>Number(b.receiptStatus==='fired_dismissed')-Number(a.receiptStatus==='fired_dismissed')||
      (a.eventTimeMs??Infinity)-(b.eventTimeMs??Infinity))
}
