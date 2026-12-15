import {useEffect, useState} from 'react'
import {Download, Monitor, Smartphone, X} from 'lucide-react'
import {useAssistant} from '../ui/context/AssistantContext'
import {classify} from '../shared'

function Downloads() {
  return <div className="h-full overflow-auto p-6">
    <div className="max-w-3xl mx-auto space-y-5">
      <h1 className="text-xl font-semibold">下载客户端</h1>
      <div className="grid gap-4 sm:grid-cols-2">
        <a href="./downloads/personal-assistant-windows.zip" download className="rounded-xl border border-[#dce2db] bg-white p-5 space-y-3 hover:border-[#137660]">
          <Monitor color="#137660"/><h2 className="font-semibold">Windows · 64 位</h2>
          <p className="text-sm text-[#626e68]">解压整个 ZIP，运行 PersonalAssistant.exe。支持托盘速记、文档编辑和手机配对。</p>
          <span className="chip chosen"><Download size={14}/>下载便携版 · ZIP</span>
        </a>
        <a href="./downloads/personal-assistant-android.apk" download className="rounded-xl border border-[#dce2db] bg-white p-5 space-y-3 hover:border-[#137660]">
          <Smartphone color="#137660"/><h2 className="font-semibold">Android · 13 及以上</h2>
          <p className="text-sm text-[#626e68]">安装后打开通知和精确闹钟权限，在手机「今天」页扫码连接 Windows 客户端。</p>
          <span className="chip chosen"><Download size={14}/>下载安装包 · APK</span>
        </a>
      </div>
      <section className="rounded-xl bg-white p-5 space-y-3 text-sm">
        <h2 className="font-semibold">网页版资料库</h2>
        <p>所有访问者都能查看、编辑和删除网页上的资料，请勿填写私人信息。Windows 与 Android 客户端的本地资料库与网页分开，网页待办不会触发手机闹钟。</p>
      </section>
    </div>
  </div>
}

function Capture() {
  const {intake}=useAssistant()
  const [mode,open]=useState<string>()
  const [text,edit]=useState('')
  const [times,pick]=useState<string[]>([])
  const [busy,lock]=useState(false)
  useEffect(()=>{
    const listen=(e:Event)=>{open((e as CustomEvent).detail);edit('');pick([])}
    window.addEventListener('assistant-quick',listen)
    return ()=>window.removeEventListener('assistant-quick',listen)
  },[])
  if(!mode)return null
  const submit=async(time='')=>{
    if (!text.trim()||busy) return
    lock(true)
    try {
      const value=text.trim()+(time?' '+time:'')
      const category=mode==='note'?'note':classify(value)
      if(category==='reminder'){
        const result=await window.assistant.preview(value)
        if(result.needsClarification)return pick(result.slot==='MORNING'?['07:00','08:00','09:00']:result.slot==='AFTERNOON'?['13:00','15:00','16:00']:['18:00','20:00','21:00'])
      }
      await intake({mode:category==='note'?'note':'reminder',category,text:value})
      open(undefined)
    }finally{lock(false)}
  }
  return <div className="fixed inset-0 z-50 bg-black/20 flex justify-center items-start pt-[20vh]" onMouseDown={e=>{if(e.currentTarget===e.target)open(undefined)}}>
    <form className="w-[min(560px,95vw)] bg-white rounded-2xl p-4 shadow-xl space-y-3" onSubmit={e=>{e.preventDefault();void submit()}}>
      <div className="flex items-center gap-3">
        <input className="flex-1 outline-none" autoFocus placeholder={mode==='note'?'写一条速记…':'随手记件事、一笔账或东西放哪…'} value={text}
          onChange={e=>{edit(e.target.value);pick([])}} onKeyDown={e=>{if(e.key==='Escape')open(undefined)}}/>
        <button className="chip chosen" disabled={busy}>保存</button>
        <button type="button" aria-label="关闭" onClick={()=>open(undefined)}><X size={17}/></button>
      </div>
      {times.length>0&&<div>选个时间 {times.map(t=><button className="chip" key={t} type="button" onClick={()=>void submit(t)}>{t}</button>)}</div>}
    </form>
  </div>
}
export default function WebTools({downloads=false}) {
  return downloads ? <Downloads/> : <Capture/>
}
