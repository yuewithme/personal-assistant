import { useEffect, useRef, useState } from 'react'
import { Bell, Check, FileText } from 'lucide-react'
import { Crepe } from '@milkdown/crepe'
import '@milkdown/crepe/theme/common/style.css'
import '@milkdown/crepe/theme/frame.css'
import { api, mask, timeline, type View } from './common'
import type { DocumentData } from '../shared'

type Version = Omit<DocumentData,'related'|'sensitive'>
export default function Editor({ path, view, dirty, refresh }: {
  path: string, view: View, dirty(value: boolean):void, refresh():void
}) {
  const root = useRef<HTMLDivElement>(null)
  const editor = useRef<Crepe | null>(null)
  const version = useRef('')
  const baseline = useRef('')
  const [data,set] = useState<DocumentData>()
  const [changed,mark] = useState(false)
  const [external,compare] = useState<Version>()
  const [missing,lost] = useState(false)
  const [selection,select] = useState('')
  const [ready,show] = useState(false)
  function update(value:boolean) { mark(value); dirty(value) }
  function accept(doc: Version) {
    const current = editor.current!
    current.setMarkdown(doc.body)
    version.current = doc.version
    baseline.current = current.getMarkdown()
    set(prev=>prev && {...prev,...doc})
    update(false); compare(undefined)
  }
  async function save() {
    const current = editor.current
    if (!current || external || !ready || missing) return
    const body = current.getMarkdown()
    if (body === baseline.current) return
    const result = await api.saveDoc(path, version.current, body)
    if (result.conflict) return compare(result.disk)
    version.current = result.disk.version
    baseline.current = body
    set(prev=>prev && {...prev,...result.disk})
    update(current.getMarkdown()!==body)
  }
  useEffect(()=>{
    let live = true
    const container = root.current!
    const mount = document.createElement('div')
    container.appendChild(mount)
    const init = async () => {
      const doc = await api.openDoc(path)
      if (!live) return
      version.current = doc.version
      set(doc);refresh()
      const crepe = new Crepe({
        root:mount, defaultValue:doc.body, preserveSource:true,
        features:{ [Crepe.Feature.AI]:false, [Crepe.Feature.CodeMirror]:false, [Crepe.Feature.Latex]:false },
        featureConfigs:{
          [Crepe.Feature.ImageBlock]:{ proxyDomURL:src=>{
            const url = new URL(src,'vault-media://local/'+path.split('/').map(encodeURIComponent).join('/'))
            return url.protocol==='vault-media:' && url.pathname.startsWith('/assets/') ? url.href : ''
          }},
          [Crepe.Feature.Placeholder]:{text:'开始写作…'},
        },
      })
      crepe.on(listener=>listener.markdownUpdated(()=>{
        if (editor.current===crepe) update(crepe.getMarkdown()!==baseline.current)
      }))
      await crepe.create()
      if (!live) { await crepe.destroy();return }
      editor.current = crepe
      baseline.current = crepe.getMarkdown()
      show(true)
    }
    void init()
    const unsubscribe = api.onNotice(async event=>{
      if (event.type!=='file' || event.path!==path || !editor.current) return
      try {
        const doc = await api.openDoc(path,false)
        if (!live) return
        lost(false)
        if (doc.version===version.current) return
        if (editor.current.getMarkdown()!==baseline.current) compare(doc)
        else accept(doc)
      } catch { lost(true) }
    })
    const check = () => {
      const range=window.getSelection()
      select(range?.anchorNode && mount.contains(range.anchorNode) ? range.toString().trim() : '')
    }
    document.addEventListener('selectionchange',check)
    return ()=>{
      live=false;unsubscribe();document.removeEventListener('selectionchange',check)
      void editor.current?.destroy();editor.current=null;mount.remove()
    }
  },[path])
  useEffect(()=>{
    const onKey=(e:KeyboardEvent)=>{if(e.ctrlKey && e.key.toLowerCase()==='s'){e.preventDefault();void save()}}
    window.addEventListener('keydown',onKey)
    return ()=>window.removeEventListener('keydown',onKey)
  })
  const hidden = !view.reveal && (data?.sensitive || mask(data?.body??'')!==data?.body || (external && mask(external.body)!==external.body))
  return <section className="document">
    <div className="line"><h2><FileText/>{mask(path.slice(5),view.reveal)}</h2><div className="inline">
      <button disabled={!selection || hidden} onMouseDown={e=>e.preventDefault()} onClick={()=>view.derive({text:selection,fromDoc:path})}><Bell/>划词建待办</button>
      <button disabled={!changed||!!external||missing} className="primary" onClick={save}><Check/>{changed?'保存':'已保存'}</button>
    </div></div>
    {missing && <div className="conflict">磁盘文件已移走，本地内容仍在，请先恢复文件。</div>}
    {hidden && data && <p className="conflict">此文档含敏感内容，点击顶栏的显影按钮查看 15 秒。</p>}
    {external && <div className="conflict"><b>文档在外部改过，当前草稿已保留</b>
      <div className="tools"><button onClick={()=>accept(external)}>使用磁盘版本</button>
        <button onClick={()=>{version.current=external.version;compare(undefined);update(true)}}>保留草稿，手动保存</button></div></div>}
    <div className={external?'compare':''} hidden={!!hidden}>
      <div className="panel paper" ref={root} onInput={()=>update(true)} onClickCapture={e=>{
        const a=(e.target as HTMLElement).closest('a')
        if (!a) return
        e.preventDefault()
        if (a.href.startsWith('assistant://record/')) view.go({...timeline,id:decodeURIComponent(new URL(a.href).pathname.slice(1))})
      }}/>
      {external && <div className="panel disk"><b>磁盘版本</b><pre>{external.body}</pre></div>}
    </div>
    <div className="tools">{data?.related.map((id,i)=><button key={id} onClick={()=>view.go({...timeline,id})}>↗ 关联记录 {i+1}</button>)}</div>
  </section>
}
