import { useRef, useState } from 'react'
import { Bell, LockKeyhole, X } from 'lucide-react'
import { clock } from '../../../../desktop/src/shared'
import { useApp } from '../context/AssistantContext'
import { active, dismiss, reschedule } from '../data/actions'

export default function Alarm(){
  const {db,update,go,open,complete,say}=useApp()
  const [unlocked,unlock]=useState(false)
  const start=useRef(0)
  const [offset,drag]=useState(0)
  const task=active(db).find(t=>!!t.eventTime&&!t.forks?.length&&t.receiptStatus!=='fired_dismissed')
  const back=()=>go({tab:'今天'})
  function swipe(){
    if(task)update(d=>dismiss(d,task.id))
    back();say('已移到待处理')
  }
  return <section className="wall alarm">
    {!unlocked&&<LockKeyhole size={17}/>}
    <strong>{clock(Date.now())}</strong>
    <small>{new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'})}</small>
    {task&&db.permissions.notifications?<div className="notice" style={{transform:'translateX('+offset+'px)'}}
      onPointerDown={e=>{start.current=e.clientX}}
      onPointerMove={e=>{if(e.buttons&&Math.abs(e.clientX-start.current)>6){e.currentTarget.setPointerCapture(e.pointerId);drag(e.clientX-start.current)}}}
      onPointerUp={()=>Math.abs(offset)>65?swipe():drag(0)} onPointerCancel={()=>drag(0)}>
      <header><button className="inline" onClick={()=>unlock(true)}><Bell size={18}/>个人秘书 · 1 项到期提醒</button>
        <button className="icon" aria-label="划掉通知" onClick={swipe}><X size={17}/></button></header>
      {unlocked&&<><h2>{task.title}</h2><div className="options">
        <button onClick={()=>{complete(task.id);back()}}>完成</button>
        <button onClick={()=>{update(d=>reschedule(d,task.id,Date.now()+600000));back()}}>10 分钟后</button>
        <button onClick={()=>{back();open({kind:'改期',id:task.id})}}>改时间</button></div></>}
    </div>:<p>暂无通知</p>}
    <button className="unlock" onClick={()=>unlocked?back():unlock(true)}>{unlocked?'进入今天':'解锁'}</button>
  </section>
}
