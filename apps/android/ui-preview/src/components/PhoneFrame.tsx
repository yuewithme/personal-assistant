import { useState, useEffect, type ReactNode } from 'react'
import { BatteryFull, Bell, Signal, Wifi } from 'lucide-react'
import { clock } from '../../../../desktop/src/shared'
import { useApp } from '../context/AssistantContext'

export function PhoneFrame({children}:{children:ReactNode}){
  const {scenario,switchTo,toast}=useApp()
  const [time,setTime]=useState(Date.now)
  const [,resize]=useState(0)
  const [menu,setMenu]=useState(false)
  useEffect(()=>{
    const tick=setInterval(()=>setTime(Date.now()),15000)
    const resized=()=>resize(v=>v+1)
    window.addEventListener('resize',resized)
    return ()=>{clearInterval(tick);window.removeEventListener('resize',resized)}
  },[])
  const scale=Math.min(1,(innerHeight-(innerWidth<920?100:54))/844)
  return <div className="stage">
    <main className="phone" style={{transform:'scale('+scale+')'}}>
      <div className="status">
        <button onClick={()=>setMenu(v=>!v)} aria-label="预览场景">{clock(time)}</button>
        <i/><div className="inline"><Signal size={15}/><Wifi size={15}/><BatteryFull size={20}/></div>
      </div>
      {children}
      {toast&&<div role="status" className="toast">{toast.text}{toast.undo&&<button onClick={toast.undo}>撤销</button>}</div>}
      <div className="gesture"/>
    </main>
    <aside className={'preview '+(menu?'expanded':'')}>预览：
      {(['App','小组件','截屏浮层','通知'] as const).map(s=><button key={s} aria-label={s==='通知'?'通知预览':s} aria-pressed={s===scenario}
        onClick={()=>{switchTo(s);setMenu(false)}}>{s==='通知'?<Bell size={14}/>:s}</button>)}
    </aside>
  </div>
}
