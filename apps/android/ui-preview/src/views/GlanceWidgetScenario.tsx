import { useEffect, useState } from 'react'
import { Clipboard, EyeOff, Mic, PenLine } from 'lucide-react'
import { active } from '../data/actions'
import { CheckBox } from '../components/Controls'
import { useApp } from '../context/AssistantContext'

export default function Widget(){
  const {db,go,open,setDraft,bar,say,update}=useApp()
  const rows=active(db).filter(t=>!t.forks?.length&&t.eventTime).slice(0,3)
  function focus(){go({tab:'今天'});requestAnimationFrame(()=>bar.current?.focus())}
  const [now,refresh]=useState(Date.now)
  const paused=db.pauseUntil>now
  useEffect(()=>{
    if(!paused)return
    const timer=setTimeout(()=>refresh(Date.now()),Math.max(0,db.pauseUntil-Date.now()))
    return ()=>clearTimeout(timer)
  },[paused,db.pauseUntil])
  return <section className="wall">
    <div className="widget">
      <header><button onClick={focus}><h2>今天</h2></button><small>{new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric'})}</small></header>
      {rows.map(t=><div key={t.id} className="task">
        <CheckBox id={t.id}/><button className="row" onClick={()=>{go({tab:'今天'});open({kind:'待办',id:t.id})}}>
          <span className="truncate">{t.title}</span><small>{t.eventTime}</small>
        </button>
      </div>)}
      <nav>
        <button onClick={()=>open({kind:'录音'})}><Mic/>说一句</button>
        <button onClick={()=>{setDraft('速记 ');focus()}}><PenLine/>速记</button>
        <button onClick={async()=>{
          try{setDraft(await navigator.clipboard.readText());focus()}catch{say('无法读取剪贴板，请手动粘贴')}
        }}><Clipboard/>粘进来</button>
        <button onClick={()=>{
          update(d=>{d.pauseUntil=paused?0:Date.now()+3600000})
          say(paused?'已恢复收集':'暂停自动收集 1 小时')
        }}><EyeOff/>{paused?'恢复收集':'闭眼 1 小时'}</button>
      </nav>
    </div>
  </section>
}
