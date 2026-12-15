import {useEffect,useState} from 'react'
import {Inbox,Plus} from 'lucide-react'
import {media} from '../../shared'
import {useAssistant} from '../context/AssistantContext'
import type {PhoneStreamItem} from '../types/assistant'

const api=window.assistant
export function PhoneStreamView(){
  const {state,navigate,highlightId,openCapsule,deleteStreamItem,flush,refresh,showToast}=useAssistant()
  const [filter,choose]=useState('全部'), [source,type]=useState(''),[project,bind]=useState(''),[date,setDate]=useState('')
  const [target,select]=useState('')
  const [light,zoom]=useState<{paths:string[],i:number}>()
  const [draft,edit]=useState<{id:string,text:string}>()
  const [options,times]=useState<string[]>([])
  const docs=state.files.filter(f=>f.kind==='md')
  const upload=async(files:FileList)=>{
    for(const file of Array.from(files)) await api.attach(file.name,new Uint8Array(await file.arrayBuffer()),project||undefined)
    await refresh()
  }
  useEffect(()=>{
    if(highlightId){
      choose('全部');type('');bind('');setDate('')
      requestAnimationFrame(()=>document.getElementById(highlightId)?.scrollIntoView({block:'center'}))
    }
  },[highlightId])
  useEffect(()=>{
    function paste(e:ClipboardEvent){if(e.clipboardData?.files.length){e.preventDefault();void upload(e.clipboardData.files)}}
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape')zoom(undefined)}
    window.addEventListener('paste',paste);window.addEventListener('keydown',key)
    return ()=>{window.removeEventListener('paste',paste);window.removeEventListener('keydown',key)}
  },[project])
  async function append(r:PhoneStreamItem,create:boolean) {
    await flush()
    const path=create?await api.createDoc('收集-'+r.dateStr+'-'+r.id.slice(-8)):target
    if(!path)return showToast('请先选择目标文档')
    await api.appendRecord(r.id,path)
    await refresh()
    showToast('已追加到文档并保留回链')
  }
  async function derive(t=''){
    if(!draft?.text.trim())return
    const text=draft.text+t
    const p=await api.preview(text)
    if(p.needsClarification)return times(p.slot==='MORNING'?['07:00','08:00']:p.slot==='AFTERNOON'?['14:00','16:00']:['18:00','20:00'])
    await api.capture({mode:'reminder',category:'reminder',text,source:draft.id})
    edit(undefined);times([]);await refresh()
  }
  const groups=new Map<string,PhoneStreamItem[]>()
  for(const r of state.streamItems){
    if((source&&r.sourceLabel!==source)||(project&&project!==r.projectId)||(date&&date!==r.dateStr)||
      (filter==='待整理'&&r.archived)||(filter==='已归档'&&!r.archived))continue
    const key=r.group??r.id
    groups.set(key,[...groups.get(key)??[],r])
  }
  return <div className="h-full overflow-y-auto p-6" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();void upload(e.dataTransfer.files)}}>
    <div className="max-w-[960px] mx-auto space-y-4">
      <header className="flex items-center justify-between"><h1 className="text-xl font-semibold flex gap-2"><Inbox className="text-[#137660]"/>收集与记录流</h1>
        <button className="chip chosen" onClick={()=>openCapsule('study')}><Plus size={14}/>学习速记</button></header>
      <div className="flex flex-wrap gap-y-2">
        {['待整理','全部','已归档'].map(x=><button className={'chip '+(x===filter?'chosen':'')} key={x} onClick={()=>choose(x)}>{x}</button>)}
        <select className="chip" value={source} onChange={e=>type(e.target.value)}><option value="">全部类型</option>
          {[...new Set(state.streamItems.map(r=>r.sourceLabel))].map(s=><option key={s}>{s}</option>)}</select>
        <select className="chip" value={project} onChange={e=>bind(e.target.value)}><option value="">全部项目</option>
          {state.projects.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <input className="chip" type="date" value={date} onChange={e=>setDate(e.target.value)}/>
        <select className="chip ml-auto max-w-52" value={target} onChange={e=>select(e.target.value)}><option value="">选择追加目标</option>
          {docs.map(f=><option key={f.id} value={f.path}>{f.path?.slice(5)}</option>)}</select>
      </div>
      {!groups.size&&<p className="paper">暂无记录。按 Ctrl+V 粘贴截图，或将文件拖到这里。</p>}
      {[...groups].map(([key,rows])=>{
        const paths=rows.flatMap(r=>r.asset&&/\.(png|jpg|jpeg|webp|bmp|gif|avif)$/i.test(r.asset)?[media(r.asset)]:[])
        return <section className="paper space-y-3" key={key}>
          <div className="flex justify-between text-xs"><strong className="text-[#137660]">{rows[0].sourceLabel} {rows.length>1?' · '+rows.length+' 张连截':''}</strong>
            {rows[0].projectName} {rows[0].dateStr} · {rows[0].timestamp}</div>
          {!!paths.length&&<div className="flex gap-2 overflow-x-auto">{paths.map((p,i)=><img key={i} className="h-40 rounded cursor-zoom-in" loading="lazy" src={p} onClick={()=>zoom({paths,i})}/>)}</div>}
          {rows.map(r=><article id={r.id} key={r.id} className={highlightId===r.id?'jump-highlight':''}>
            <p className="whitespace-pre-wrap break-words">{[r.spokenNote,r.ocrText].filter(Boolean).join('\n')}</p>
            {r.audio&&<audio src={media(r.audio)} controls preload="none"/>}
            <div className="mt-2">
              <button className="chip" onClick={()=>append(r,false)}>追加到文档</button>
              <button className="chip" onClick={()=>append(r,true)}>转新文档</button>
              <button className="chip" onClick={()=>{edit({id:r.id,text:r.spokenNote||r.ocrText||'查看附件'});times([])}}>派生待办</button>
              {r.linkedDocIds.map(d=><button className="chip" key={d.id} onClick={()=>navigate({type:'file',fileId:d.id})}>↗ {d.title}</button>)}
              {r.tasks?.map(t=><button key={t} className="chip" onClick={()=>navigate({type:'today'},t)}>↗ 查看待办</button>)}
              {!api.web&&(r.asset||r.audio)&&<button className="chip" onClick={()=>api.locateAsset(r.id)}>定位原件</button>}
              <button className="chip" onClick={()=>deleteStreamItem(r.id)}>删除</button>
            </div>
            {draft?.id===r.id&&<div className="mt-3"><input className="field mb-2" autoFocus value={draft.text} onChange={e=>edit({...draft,text:e.target.value})}/>
              {options.map(o=><button key={o} className="chip" onClick={()=>derive(' '+o)}>{o}</button>)}
              <button className="chip chosen" onClick={()=>derive()}>创建</button><button className="chip" onClick={()=>edit(undefined)}>取消</button></div>}
          </article>)}
        </section>
      })}
    </div>
    {light&&<div className="fixed inset-0 z-50 bg-black/85 flex flex-col items-center justify-center gap-3" onClick={()=>zoom(undefined)}>
      <img className="max-h-[84vh] max-w-[92vw]" src={light.paths[light.i]}/>
      <div onClick={e=>e.stopPropagation()}><button className="chip" disabled={!light.i} onClick={()=>zoom({...light,i:light.i-1})}>上一张</button>
        <button className="chip" disabled={light.i+1===light.paths.length} onClick={()=>zoom({...light,i:light.i+1})}>下一张</button>
        <button className="chip" onClick={()=>zoom(undefined)}>关闭</button></div>
    </div>}
  </div>
}
