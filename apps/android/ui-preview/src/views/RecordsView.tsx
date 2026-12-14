import { useEffect, useRef, useState } from 'react'
import { CalendarPlus, FilePlus2, FolderInput, Pause, Play, Trash2 } from 'lucide-react'
import { dateKey } from '../../../../desktop/src/shared'
import { append, briefDate, capture, textOf } from '../data/actions'
import { useApp } from '../context/AssistantContext'
import type { Entry, ScreenshotAsset } from '../types/assistant'
import { Action, clickable, Drawer, Empty, Tabs } from '../components/Controls'
import { Composer } from '../components/QuickCaptureSheet'
import { ScreenshotGraphic } from '../components/SimulatedScreenshots'

export function Photos({assets}:{assets:ScreenshotAsset[]}){
  const {show}=useApp()
  return <div className="photos">{assets.map((p,i)=><button key={p.id+i} aria-label={p.caption}
    onClick={e=>{e.stopPropagation();show({assets,index:i})}}>
    {p.src?<img src={p.src} alt={p.caption}/>:<ScreenshotGraphic template={p.template} compact/>}
  </button>)}</div>
}

function Recording({item}:{item:Entry}){
  const {say}=useApp()
  const [playing,set]=useState(false)
  const stop=useRef<()=>void>(()=>{})
  useEffect(()=>()=>stop.current(),[])
  const seconds=item.audioDurationSec??0
  function play(){
    if(playing){stop.current();set(false);return}
    const end=()=>set(false)
    if(item.audio){
      const audio=new Audio(item.audio)
      audio.onended=end
      audio.play().catch(()=>{end();say('无法播放原音')})
      stop.current=()=>audio.pause()
    }else{
      const voice=window.speechSynthesis?.getVoices().find(v=>v.localService&&v.lang.startsWith('zh'))
      if(!voice)return say('没有可用的本地中文朗读声音')
      const speech=new SpeechSynthesisUtterance(item.spokenNote)
      speech.voice=voice
      speech.rate=0.8
      speech.onend=speech.onerror=end
      speechSynthesis.speak(speech)
      stop.current=()=>speechSynthesis.cancel()
    }
    set(true)
  }
  return <button className="voice" aria-label={playing?'暂停':'播放语音'} onClick={e=>{e.stopPropagation();play()}}>
    {playing?<Pause size={13}/>:<Play size={13} fill="currentColor"/>}
    {[5,10,13,8,16,9,4,12,17,10,6,13,6].map((h,i)=><i key={i} style={{height:h}}/>)}
    <span>{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</span>
  </button>
}
export function RecordCard({item:r}:{item:Entry}){
  const {db,open}=useApp()
  return <article className="card record" {...clickable(()=>open({kind:'记录',id:r.id}))}>
    <small>{r.dateStr===dateKey()?'今天':briefDate(r.dateStr)} {r.timestamp} · {r.sourceLabel}
      {r.projectId&&<span>{db.projects.find(p=>p.id===r.projectId)?.name}</span>}</small>
    {r.photos&&<Photos assets={r.photos}/>}
    {r.sourceType==='voice_memo'&&<Recording item={r}/>}
    {(r.spokenNote||r.ocrText)&&<p>{textOf(r)}</p>}
  </article>
}
export default function RecordsView(){
  const {db}=useApp()
  const [tab,set]=useState('待整理')
  const items=db.streamItems.filter(r=>!db.removed.includes(r.id)&&(tab==='全部'||!r.archived))
  return <>
    <Tabs items={['待整理','全部']} value={tab} select={set}/>
    {items.map(r=><RecordCard item={r} key={r.id}/>)}
    {!items.length&&<Empty>这里已经整理好了</Empty>}
  </>
}
export function RecordDrawer({id,kind}:{id:string,kind:'记录'|'派生'|'追加'}){
  const {db,open,remove,update,say,go}=useApp()
  const r=db.streamItems.find(r=>r.id===id)!
  if(kind==='派生')return <Drawer title="设为待办"><Composer initial={textOf(r)} force placeholder="要做什么…" send={input=>{
    let message=''
    update(d=>{message=capture(d,input,d.streamItems.find(x=>x.id===id))})
    open(null);say(message)
  }}/></Drawer>
  if(kind==='追加')return <Drawer title="追加到文档">
    {db.files.filter(f=>f.kind==='md').map(f=><Action key={f.id} onClick={()=>{
      update(d=>append(d,f.id,r.spokenNote||r.ocrText||r.sourceLabel,r.photos,id))
      open(null);say('已追加到 '+f.name)
    }}>{f.name}</Action>)}</Drawer>
  return <Drawer title={r.sourceLabel}>
    {r.photos&&<Photos assets={r.photos}/>}
    <p>{textOf(r)}</p>
    {r.linkedDocIds.map(f=><Action key={f.id} onClick={()=>go({tab:'资料',file:f.id})}>{f.title}</Action>)}
    <Action icon={CalendarPlus} onClick={()=>open({kind:'派生',id})}>设为待办</Action>
    <Action icon={FilePlus2} onClick={()=>open({kind:'追加',id})}>追加到文档</Action>
    <Action icon={FolderInput} onClick={()=>open({kind:'归属',id,target:'streamItems'})}>归入项目</Action>
    <Action icon={Trash2} onClick={()=>remove(id)} danger>删除</Action>
  </Drawer>
}
export function Assign({id,target}:{id:string,target:'streamItems'|'todos'}){
  const {db,open,update,say}=useApp()
  return <Drawer title="归入项目">{db.projects.map(p=>
    <Action key={p.id} onClick={()=>{
      update(d=>{
        const row=d[target].find(x=>x.id===id)!
        row.projectId=p.id
        row.projectName=p.name
        if(target==='streamItems')d.streamItems.find(r=>r.id===id)!.archived=true
      })
      open(null);say('已归入 '+p.name)
    }}>{p.name}</Action>)}</Drawer>
}
