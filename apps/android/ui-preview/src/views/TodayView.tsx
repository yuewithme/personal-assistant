import { useState } from 'react'
import { Bell, BellRing, CalendarClock, CheckCheck, ChevronRight, FolderInput, Sparkles, Trash2 } from 'lucide-react'
import { wallTimeToMs } from '@assistant/core/src/time'
import { clock, dateKey } from '../../../../desktop/src/shared'
import { zone } from '../utils/chineseParser'
import { active, addStep, briefDate, money, reschedule, settle } from '../data/actions'
import type { LedgerCandidatePair, Reminder } from '../types/assistant'
import { useApp } from '../context/AssistantContext'
import { Action, CheckBox, Drawer, Empty } from '../components/Controls'
import { Composer } from '../components/QuickCaptureSheet'

function Fork({task}:{task:Reminder}){
  const {update,open,say}=useApp()
  return <div className="options">{task.forks?.map(f=>
    <button key={f.opId} onClick={()=>{
      update(d=>reschedule(d,task.id,f.eventTimeMs!))
      open(null)
      say('时间已定 · '+briefDate(dateKey(f.eventTimeMs!))+' '+clock(f.eventTimeMs!))
    }}>{f.deviceId} <b>{clock(f.eventTimeMs!)}</b></button>)}</div>
}

export function Duplicate({pair}:{pair:LedgerCandidatePair}){
  const {update,say,open}=useApp()
  function decide(split:boolean){
    update(d=>settle(d,pair.id,split?'split':'merged'))
    open(null)
    say(split?'已分开记录':'已合为一笔')
  }
  return <div className="options"><button onClick={()=>decide(false)}>合为一笔</button>
    <button onClick={()=>decide(true)}>分开记</button></div>
}

function Decision(){
  const {db}=useApp()
  const fork=active(db).find(t=>t.forks?.length)
  const pair=db.candidatePairs.find(x=>x.status==='pending')
  if(!fork&&!pair)return null
  const weekday=fork&&'周'+'日一二三四五六'[new Date(fork.eventTimeMs!).getDay()]
  return <div className="decision">
    <span className="inline"><Sparkles size={15}/>等你拍板</span>
    <svg className="leaf" viewBox="0 0 103 80" aria-hidden="true" fill="none">
      <path d="M44 73Q6 57 9 22Q40 20 44 73" fill="#b3ddc5"/>
      <path d="M47 74Q37 19 85 6Q88 51 47 74" fill="#91cdb7"/>
      <path d="M49 75Q72 44 99 52Q89 77 49 75" fill="#c2dfb4"/>
      <path d="M46 78L20 35M46 78Q51 49 75 20M47 77L88 59" stroke="#fcfff8" strokeWidth="1.4"/>
    </svg>
    {fork?<><h2>{weekday}{fork.title}，几点合适？</h2><Fork task={fork}/></>:
      <><h2>{pair!.merchant.split('（')[0]} {money(pair!.amount)}，是同一笔吗？</h2><Duplicate pair={pair!}/></>}
  </div>
}

export function NextStep(){
  const {db,next,setNext,update,say}=useApp()
  const [edit,setEdit]=useState(false)
  const p=db.projects.find(p=>p.steps.some(s=>s.reminderId===next&&next))
  if(!p)return null
  return <div className="next">
    <div><button onClick={()=>setEdit(true)}>顺手排下一步？</button>
      <button onClick={()=>setNext(undefined)}>稍后</button></div>
    {edit&&<Composer force placeholder="下一步要做什么…" send={input=>{
      update(d=>addStep(d,p.id,input))
      setNext(undefined)
      say('已加入项目步骤和待办')
    }}/>}
  </div>
}

function TaskRow({task:t,showDay}:{task:Reminder,showDay?:boolean}){
  const {db,open}=useApp()
  const project=db.projects.find(p=>p.id===t.projectId)
  const pending=t.receiptStatus==='fired_dismissed'&&!t.completed
  const label=[pending?'响过，待处理':!t.completed&&t.dateStr&&t.dateStr<dateKey()?'前日未完':'',project?.name].filter(Boolean).join(' · ')
  return <div className={'task '+(t.completed?'done':'')}>
    <CheckBox id={t.id}/>
    <button className="row" onClick={()=>open({kind:'待办',id:t.id})}>
      <span className="grow">{t.title}{label&&<small className={pending?'warm':''}>{label}</small>}</span>
      {t.eventTime&&<span className={'when '+(pending?'warm':'')}>{showDay&&briefDate(t.dateStr)+' '}{t.eventTime}
        {pending?<BellRing size={15}/>:!t.completed&&<Bell size={14}/>}</span>}
    </button>
  </div>
}

export default function TodayView(){
  const {db,next,open}=useApp()
  const warn=!db.permissions.notifications?'到期通知未开启':!db.permissions.exactAlarm?'精确闹钟未开启，提醒可能延后':''
  const left=active(db).filter(t=>!t.forks?.length)
  const today=left.filter(t=>t.dateStr&&t.dateStr<=dateKey()||t.receiptStatus==='fired_dismissed')
  const future=left.filter(t=>t.dateStr>dateKey()&&!today.includes(t))
  const unscheduled=left.filter(t=>!t.dateStr&&!today.includes(t))
  const done=db.todos.filter(t=>t.completedOn===dateKey()&&!db.removed.includes(t.id))
  const justDone=done.find(t=>t.id===next)
  const position=justDone?today.findIndex(t=>t.eventTimeMs!>justDone.eventTimeMs!):-1
  function fold(title:string,rows:Reminder[]){
    return <details className="fold"><summary><ChevronRight size={16}/>{title} · {rows.length}</summary>
      <div className="card">{rows.map(t=><TaskRow key={t.id} task={t} showDay={title==='接下来'}/>)}
        {!rows.length&&<Empty>暂无事项</Empty>}</div></details>
  }
  return <>
    {warn&&<div className="card"><Action onClick={()=>open({kind:'连接'})}><span className="warm">{warn}</span></Action></div>}
    <Decision/>
    <h3>今日待办 <em>{today.length}</em></h3>
    <div className="card list">
      {today.map((t,i)=><div key={t.id}>
        {i===position&&<NextStep key={next}/>}
        <TaskRow task={t}/>
      </div>)}
      {justDone&&position<0&&<NextStep key={next}/>}
      {!today.length&&<Empty>今天的事情都办好了</Empty>}
    </div>
    <div className="folds">{fold('待安排',unscheduled)}{fold('今日已办结',done)}{!!future.length&&fold('接下来',future)}</div>
  </>
}

export function TaskDrawer({id,edit}:{id:string,edit:boolean}){
  const {db,open,remove,complete,update,say}=useApp()
  const t=db.todos.find(t=>t.id===id)!
  const [date,setDate]=useState(t.dateStr||dateKey())
  const [time,setTime]=useState(t.eventTime??'')
  if(edit)return <Drawer title="改时间">
    <div className="dates"><input type="date" aria-label="日期" value={date} onChange={e=>setDate(e.target.value)}/>
      <input type="time" aria-label="时间" value={time} onChange={e=>setTime(e.target.value)}/></div>
    <button className="primary" disabled={!date||!time} onClick={()=>{
      update(d=>reschedule(d,id,wallTimeToMs(date,time,zone)))
      open(null);say('已改到 '+briefDate(date)+' '+time)
    }}>确认改期</button></Drawer>
  return <Drawer title={t.title}>
    <p>{t.completed?'已办结':t.eventTime?t.dateStr+' '+t.eventTime+' · '+(t.receiptStatus==='fired_dismissed'?t.receiptLabel:t.remindTime+' 提醒'):'待安排'}</p>
    {t.forks?.length?<Fork task={t}/>:<Action icon={CheckCheck} onClick={()=>complete(id)}>{t.completed?'恢复待办':'完成'}</Action>}
    {!t.completed&&<Action icon={CalendarClock} onClick={()=>open({kind:'改期',id})}>改期</Action>}
    <Action icon={FolderInput} onClick={()=>open({kind:'归属',id,target:'todos'})}>改项目</Action>
    <Action icon={Trash2} danger onClick={()=>remove(id)}>删除</Action>
  </Drawer>
}
