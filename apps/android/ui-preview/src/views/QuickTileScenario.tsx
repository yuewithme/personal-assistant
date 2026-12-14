import { useState } from 'react'
import { Check, Mic, X } from 'lucide-react'
import { useApp } from '../context/AssistantContext'
import { album } from '../data/seedData'
import { collect } from '../data/actions'
import { PhotoButton } from '../components/QuickCaptureSheet'
import { ScreenshotGraphic } from '../components/SimulatedScreenshots'
import type { ScreenshotAsset } from '../types/assistant'

export default function QuickTile(){
  const {go,switchTo,update,open,say}=useApp()
  const [images,set]=useState<ScreenshotAsset[]>([])
  const [text,write]=useState('')
  function save(){
    update(d=>collect(d,{photos:images.length?images:undefined,spokenNote:text.trim()}))
    go({tab:'收集流'});say('已存入收集流')
  }
  return <section className="tile">
    <ScreenshotGraphic template="board_chat"/>
    <div className="veil">
      <section className="drawer">
        <header><h2>截屏并交代</h2><button className="icon" aria-label="关闭" onClick={()=>switchTo('App')}><X/></button></header>
        <small>最近一分钟的截图</small>
        <div className="photos">{album.map(p=>{
          const picked=images.some(i=>i.id===p.id)
          return <button key={p.id} aria-label={p.caption} aria-pressed={picked}
            onClick={()=>set(picked?images.filter(i=>i.id!==p.id):[...images,p])}>
            <ScreenshotGraphic template={p.template} compact/>{picked&&<Check size={20}/>}</button>
        })}</div>
        <textarea placeholder="想交代什么…" rows={2} value={text} onChange={e=>write(e.target.value)}/>
        <header><PhotoButton label={images.length?'已选 '+images.length+' 张':'从相册选'} add={p=>set([...images,...p])}/>
          <button className="icon" aria-label="录音" onClick={()=>open({kind:'录音',photos:images,note:text.trim()})}><Mic/></button></header>
        <button className="primary" disabled={!images.length&&!text.trim()} onClick={save}>收进收集流</button>
      </section>
    </div>
  </section>
}
