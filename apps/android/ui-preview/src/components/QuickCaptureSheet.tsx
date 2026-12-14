import { useEffect, useRef, useState } from 'react'
import { ArrowUp, Camera, Mic, Square } from 'lucide-react'
import { clock } from '../../../../desktop/src/shared'
import { useApp } from '../context/AssistantContext'
import { capture, collect, uid } from '../data/actions'
import { parseChineseCapture, type Capture } from '../utils/chineseParser'
import type { ScreenshotAsset } from '../types/assistant'
import { Drawer } from './Controls'

function dataUrl(file:Blob){
  return new Promise<string>((resolve,reject)=>{
    const reader=new FileReader()
    reader.onload=()=>resolve(String(reader.result))
    reader.onerror=reject
    reader.readAsDataURL(file)
  })
}
export function PhotoButton({add,label}:{add:(photos:ScreenshotAsset[])=>void,label?:string}){
  const {say}=useApp()
  const input=useRef<HTMLInputElement>(null)
  return <>
    <input hidden multiple ref={input} type="file" accept="image/*" onChange={async e=>{
      const files=Array.from(e.target.files??[])
      e.target.value=''
      try{
        const photos=await Promise.all(files.filter(f=>f.type.startsWith('image/')).map(async f=>({
          id:uid(),timestamp:clock(Date.now()),caption:f.name,src:await dataUrl(f)
        })))
        if(photos.length)add(photos)
      }catch{say('没能读取图片，请再选一次')}
    }}/>
    <button className={label?'inline':'icon'} type="button" aria-label="添加照片" onClick={()=>input.current?.click()}><Camera/>{label}</button>
  </>
}
export function Composer({send,initial='',placeholder,main=false,force=false}:{send:(result:Capture)=>void,initial?:string,placeholder:string,main?:boolean,force?:boolean}){
  const {bar,draft,setDraft,open,say,update}=useApp()
  const [text,setText]=useState(initial)
  const value=main?draft:text
  const set=main?setDraft:setText
  function parse(choice?:string){
    try{return parseChineseCapture(value,choice,force?'reminder':undefined)}
    catch{return null}
  }
  const parsed=value.trim()?parse():null
  function submit(choice?:string){
    if(!value.trim())return
    const result=choice?parse(choice):parsed
    if(!result)return say('请核对日期和时间')
    if(result.options.length)return say('请选个钟点')
    try{send(result);set('')}catch(e){say((e as Error).message)}
  }
  return <div className="composer">
    {!!parsed?.options.length&&<div className="choices">几点提醒？{parsed.options.map(t=>
      <button key={t} onClick={()=>submit(t)}>{t}</button>)}</div>}
    <form onSubmit={e=>{e.preventDefault();submit()}}>
      {main&&<button type="button" className="icon" aria-label="语音" onClick={()=>open({kind:'录音'})}><Mic/></button>}
      <input ref={main?bar:undefined} autoFocus={!main} value={value} placeholder={placeholder}
        enterKeyHint="send" onChange={e=>set(e.target.value)} onKeyDown={e=>{if(e.nativeEvent.isComposing&&e.key==='Enter')e.preventDefault()}}/>
      {main&&!value.trim()?<PhotoButton add={photos=>{update(d=>collect(d,{photos}));say('图片已收进收集流')}}/>:
        <button className="send" aria-label="发送" disabled={!value.trim()}><ArrowUp size={20}/></button>}
    </form>
  </div>
}
export function CaptureBar(){
  const {update,say}=useApp()
  return <Composer main placeholder="随手记件事、一笔账或东西放哪…" send={result=>{
    let message=''
    update(d=>{message=capture(d,result)})
    say(message)
  }}/>
}

export function VoiceRecorder(){
  const {open,say,update,sheet,scenario,go}=useApp()
  const recorder=useRef<MediaRecorder|null>(null)
  const [seconds,setSeconds]=useState(0)
  const [error,fail]=useState(false)
  useEffect(()=>{
    let canceled=false
    let timer:number
    async function record(){
      const stream=await navigator.mediaDevices.getUserMedia({audio:true})
      const release=()=>stream.getTracks().forEach(track=>track.stop())
      if(canceled){release();return}
      try{
        const r=recorder.current=new MediaRecorder(stream)
        const chunks:Blob[]=[]
        r.ondataavailable=e=>chunks.push(e.data)
        const start=Date.now()
        r.onstop=async()=>{
          release()
          if(canceled||!chunks.length)return
          const audio=await dataUrl(new Blob(chunks,{type:r.mimeType}))
          if(canceled)return
          update(d=>collect(d,{sourceType:'voice_memo',sourceLabel:'语音',audio,
            photos:sheet?.kind==='录音'&&sheet.photos?.length?sheet.photos:undefined,
            spokenNote:sheet?.kind==='录音'?sheet.note:undefined,
            audioDurationSec:Math.max(1,Math.round((Date.now()-start)/1000))}))
          if(scenario==='截屏浮层')go({tab:'收集流'})
          else open(null)
          say('原音已存入收集流')
        }
        r.start()
        timer=window.setInterval(()=>setSeconds(Math.floor((Date.now()-start)/1000)),500)
      }catch{release();fail(true)}
    }
    record().catch(()=>fail(true))
    return ()=>{canceled=true;clearInterval(timer);if(recorder.current?.state==='recording')recorder.current.stop()}
  },[])
  return <Drawer title="说一句">{error?<p>请允许使用麦克风，再试一次。</p>:
    <button className="primary" onClick={()=>recorder.current?.stop()}><Square size={14} fill="currentColor"/>结束并保存 · {seconds} 秒</button>}</Drawer>
}
