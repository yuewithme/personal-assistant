import { describe, expect, it } from 'vitest'
import { active, addStep, append, capture, changeStatus, collect, dismiss, finish, reschedule, settle } from '../src/data/actions'
import { album, seed } from '../src/data/seedData'
import { parseChineseCapture } from '../src/utils/chineseParser'

const now=new Date(2026,11,14,9).getTime()
const parse=(text:string,choice?:string)=>parseChineseCapture(text,choice,undefined,now)

describe('一句话收集',()=>{
  it('沿用桌面分拣，五类内容各归其位，不给无钟点待办编时间',()=>{
    const db=seed(now)
    for(const text of ['找张师傅量尺寸','午餐 35','林总借走充电器','书桌抽屉 2根跳线','速记 北墙留插座'])capture(db,parse(text))
    expect(db.todos.find(t=>t.title==='找张师傅量尺寸')).toMatchObject({eventTimeMs:null,notifyTimeMs:null,dateStr:''})
    expect(db.ledgerEntries[0].amount).toBe(35)
    expect(db.commitments[0]).toMatchObject({personName:'林总',reminderId:db.todos[0].id})
    expect(db.inventory[0]).toMatchObject({name:'跳线',location:'书桌抽屉'})
    expect(db.streamItems[0].spokenNote).toBe('北墙留插座')
  })
  it('模糊时段追问，选定后落在明晚，正事和提前量分离',()=>{
    const db=seed(now)
    const pending=parse('明晚拿快递')
    expect(pending.options).toEqual(['18:00','20:00','21:00'])
    expect(()=>capture(db,pending)).toThrow()
    capture(db,parse('明晚拿快递','20:00'))
    expect(db.todos[0]).toMatchObject({title:'拿快递',dateStr:'2026-12-15',remindTime:'20:00'})
    const explicit=parse('明天下午三点开会，提前半小时叫我')
    expect(explicit.eventTimeMs!-explicit.notifyTimeMs!).toBe(1800000)
  })
})

describe('手机上的同一件事',()=>{
  it('待办、项目步骤和承诺共享完成、恢复和改期',()=>{
    const db=seed(now)
    const c=db.commitments.find(c=>c.personName==='张师傅')!
    const p=db.projects.find(p=>p.id===c.projectId)!
    const s=p.steps.find(s=>s.id===c.stepId)!
    const t=db.todos.find(t=>t.id===s.reminderId)!
    expect(t.id).toBe(c.reminderId)
    reschedule(db,t.id,now)
    expect(s.followUpTime).toBe(c.dueLabel)
    finish(db,c.reminderId!)
    expect([t.completed,c.status,s.status]).toEqual([true,'done','done'])
    finish(db,s.reminderId!,false)
    expect([t.completed,c.status,s.status]).toEqual([false,'open','current'])
    finish(db,t.id)
    addStep(db,p.id,parse('明天十点现场验收'))
    expect(db.projects.find(x=>x.id===p.id)!.steps.at(-1)?.reminderId).toBe(db.todos[0].id)
  })
  it('划掉通知仍待处理，冲突裁决后只有一个时间，合账不会重复计入',()=>{
    const db=seed(now)
    const task=active(db).find(t=>t.forks?.length)!
    reschedule(db,task.id,task.forks![1].eventTimeMs)
    expect(task.forks).toBeUndefined()
    dismiss(db,task.id)
    expect(active(db)[0]).toMatchObject({id:task.id,completed:false,receiptStatus:'fired_dismissed'})
    const n=db.ledgerEntries.length
    settle(db,db.candidatePairs[0].id,'merged')
    expect(db.ledgerEntries).toHaveLength(n)
    expect(db.ledgerEntries[0].verified).toBe(true)
  })
  it('15 秒内连截成组，文末追加保留原文、图片和回跳',()=>{
    const db=seed(now)
    const r=collect(db,{photos:[album[0]]},now)
    expect(collect(db,{photos:[album[1]]},now+15000).id).toBe(r.id)
    expect(collect(db,{photos:[album[2]]},now+30001).id).not.toBe(r.id)
    const f=db.files.find(f=>f.kind==='md')!
    const old=f.markdownContent
    append(db,f.id,'留出线孔',r.photos,r.id)
    expect(f.markdownContent).toBe(old+'\n\n留出线孔\n\n![书柜报价单](preview:quote_sheet)\n\n![封边与长虹玻璃](preview:board_chat)\n')
    expect(f.linkedStreamIds).toContain(r.id)
    expect(r.linkedDocIds[0].id).toBe(f.id)
    expect(r.archived).toBe(true)
  })
  it('项目和目录共用同一条多维表记录，状态变化不丢联系人',()=>{
    const db=seed(now)
    const f=db.files.find(f=>f.kind==='bitable'&&f.projectId==='proj-bookcase')!
    const row=f.base!.records[0]
    changeStatus(db,f.id,row.id,'待验收')
    expect(db.files.find(x=>x.path===f.path)!.base!.records[0].cells).toMatchObject({status:'待验收',person:'person-zhang'})
    expect(db.people.find(p=>p.id===row.cells.person)?.name).toBe('张师傅')
  })
})
