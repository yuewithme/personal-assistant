import { useState } from 'react'
import { Bell, FileText, Image, NotebookPen, Plus } from 'lucide-react'
import type { Item } from '../shared'
import { api, dateKey, mask, media, stamp, today, type View } from './common'

const sources = { QUICK_NOTE:'速记', DESKTOP_INPUT:'电脑录入', SCREENSHOT:'截图', CLIPBOARD_PASTE:'粘贴', SHARE:'分享', VOICE:'语音' }
export function Records({ view }: { view: View }) {
  const { data, go, reveal, derive } = view
  const [day, setDay] = useState('')
  const [project, setProject] = useState('')
  const [source, setSource] = useState('')
  const [dest, setDest] = useState(data.docs[0]?.id ?? '')
  const [saved, setSaved] = useState('')
  const [full, zoom] = useState('')
  const groups = new Map<string, Item[]>()
  for (const row of data.records) {
    if ((day && dateKey(row.captured_at_ms)!==day) || (source && row.source_type!==source) ||
      (project && project!==row.project_uid)) continue
    const key = row.group_uid ?? row.record_uid
    groups.set(key,[...groups.get(key)??[],row])
  }
  return <section><div className="line"><h1>记录流</h1><button className="primary" onClick={()=>api.quick('note')}><Plus/>学习速记</button></div>
    <div className="filters">
      <input type="date" title="日期" value={day} onChange={e=>setDay(e.target.value)}/>
      <select value={source} onChange={e=>setSource(e.target.value)}><option value="">全部来源</option>
        {Object.entries(sources).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
      <select value={project} onChange={e=>setProject(e.target.value)}><option value="">全部项目</option>
        {data.projects.map(p=><option key={p.id} value={p.id}>{mask(p.name,reveal)}</option>)}</select>
      <button className="link" onClick={()=>{setSource('');setDay('');setProject('')}}>重置</button>
      <select className="push" title="追加目标" value={dest} onChange={e=>setDest(e.target.value)}>
        <option value="">选择目标文档</option>{data.docs.map(d=><option key={d.id} value={d.id}>{mask(d.id.slice(5),reveal)}</option>)}
      </select>
    </div>
    {!groups.size && <div className="empty panel"><NotebookPen/><h3>还没有符合条件的记录</h3><p>按 Ctrl + Alt + N 记下你的想法</p></div>}
    {[...groups].map(([id, list])=><article className="panel record" key={id}>
      <div className="line"><h2>{list.length>1?<Image/>:<NotebookPen/>}{sources[list[0].source_type]}
        {list.length>1 && ' · '+list.length+' 张连截'}</h2><small>{stamp(list[0].captured_at_ms)}</small></div>
      {list.map(r=>{
        const hidden = !reveal && r.privacy_scope!=='NORMAL'
        const path = r.asset_rel_path && media(r.asset_rel_path)
        return <div key={r.record_uid} id={'record-'+r.record_uid} className="entry">
          <p>{mask(r.raw_text || r.ocr_text,reveal,hidden)}</p>
          {r.raw_text && r.ocr_text && !hidden && <p>{mask(r.ocr_text,reveal)}</p>}
          {path && !hidden && <button className="image" onClick={()=>zoom(full===path?'':path)}>
            <img className={full===path?'original':''} loading="lazy" src={path} alt="点击查看原图"/></button>}
          {r.audio_rel_path && !hidden && <audio controls preload="none" src={media(r.audio_rel_path)}/>}
          <div className="tools"><button disabled={hidden || !dest} onClick={async()=>{
            await api.appendRecord(r.record_uid,dest);setSaved(r.record_uid)
          }}><FileText/>{saved===r.record_uid?'已追加':'追加到文档'}</button>
          <button disabled={hidden} onClick={()=>derive({text:r.raw_text||r.ocr_text||'查看附件',source:r.record_uid})}><Bell/>建待办</button>
          {r.documents.map(path=><button className="link" key={path} onClick={()=>go({kind:'doc',id:path,name:path.split('/').at(-1)!})}>↗ {mask(path.slice(5),reveal)}</button>)}
          {r.tasks.map(uid=><button key={uid} className="link" onClick={()=>go({...today,id:uid})}>↗ {mask(data.tasks.find(t=>t.task_uid===uid)?.title??'查看待办',reveal,hidden)}</button>)}
          </div>
        </div>
      })}
    </article>)}
  </section>
}
