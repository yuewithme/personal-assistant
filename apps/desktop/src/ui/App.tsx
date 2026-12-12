import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { CalendarDays, Check, ChevronRight, Clock, Eye, EyeOff, FileText, Folder, FolderKanban,
  LockKeyhole, MonitorSmartphone, NotebookPen, PanelLeft, Plus, Search, SquarePen, Star } from 'lucide-react'
import { targetKey, type Capture, type Overview, type Target } from '../shared'
import { api, Composer, Dialog, health, mask, timeline, today, type Page, type View } from './common'
import { Today } from './Today'
import { Records } from './Records'
import { Devices } from './Devices'
import './style.css'

const Editor = lazy(()=>import('./Editor'))
const favorites:Page = { kind:'favorites', name:'收藏' }
const recent:Page = { kind:'recent', name:'最近使用' }
const label = (err:unknown) => String(err).split('Error: ').at(-1) || '操作失败'

function Tree({ items, go, reveal, active, prefix='docs/' }: {
  items:Target[], go:View['go'], reveal:boolean, active?:string, prefix?:string
}) {
  const files=items.filter(i=>i.id.startsWith(prefix))
  const folders=new Set(files.map(i=>i.id.slice(prefix.length)).filter(s=>s.includes('/')).map(s=>s.split('/')[0]))
  return <div className="tree">{[...folders].map(name=><details key={name} open>
    <summary><ChevronRight/><Folder/>{mask(name,reveal)}</summary>
    <Tree items={files} go={go} reveal={reveal} active={active} prefix={prefix+name+'/'}/>
  </details>)}
  {files.filter(i=>!i.id.slice(prefix.length).includes('/')).map(d=>
    <button key={d.id} onClick={()=>go(d)} className={d.id===active?'selected':''}><FileText/><span>{mask(d.name,reveal)}</span></button>)}</div>
}

function Finder({ view, close }: { view:View, close():void }) {
  const [q,set] = useState('')
  const [results,hits] = useState<Awaited<ReturnType<typeof api.search>>>([])
  useEffect(()=>{
    let live=true
    if (q.trim()) void api.search(q).then(value=>{ if(live) hits(value) })
    else hits([])
    return ()=>{live=false}
  },[q])
  const group = (tier: 'RAW_STREAM'|'LINKED_EVIDENCE') => results.filter(r=>r.curation_tier===tier).map(r=>
    <button className="hit" key={r.kind+r.uid} onClick={()=>{
      close()
      if (r.kind==='RECORD') view.go({...timeline,id:r.uid})
      else if (r.kind==='REMINDER') view.go({...today,id:r.uid})
      else if (r.kind==='DOCUMENT') view.go({kind:'doc',id:r.uid,name:r.uid.split('/').at(-1)!})
      else {
        const p=view.data.projects.find(t=>t.id===(r.projectId??r.uid))
        if (p) view.go(p)
      }
    }}><small>{{RECORD:'记录', DOCUMENT:'文档', PROJECT:'项目', DECISION:'决定', REMINDER:'待办'}[r.kind]}</small>
    <span>{mask(r.body,view.reveal,r.sensitive)}</span></button>)
  const raw=group('RAW_STREAM')
  return <Dialog close={close}>
    <div className="find"><Search/><input autoFocus placeholder="搜索文档、项目、待办和记录" maxLength={250} value={q}
      onChange={e=>set(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing) document.querySelector<HTMLButtonElement>('.hit')?.click()}}/></div>
    {q && <div className="results">{results.length ? <><h4>正式资料与已挂接凭证</h4>{group('LINKED_EVIDENCE')}
      {!!raw.length && <details><summary>手机记录流 · {raw.length}</summary>{raw}</details>}</> : <p>没有找到相关内容</p>}</div>}
  </Dialog>
}

function App() {
  const [data,set] = useState<Overview>()
  const [page,navigate] = useState<Page>(today)
  const [brief,project] = useState('')
  const [collapsed,collapse] = useState(false)
  const [search,find] = useState(false)
  const [seed,derive] = useState<Partial<Capture>>()
  const [creating,create] = useState(false)
  const [name,rename] = useState('')
  const [reveal,expose] = useState(false)
  const [locked,lock] = useState(false)
  const [message,tell] = useState('')
  const dirty = useRef(false)
  const restore = useRef<()=>void>(()=>{})
  const refresh = () => { void api.overview().then(v=>{set(v);lock(v.locked)}) }
  function go(p:Page) {
    if(page.kind===p.kind && page.id===p.id) return
    if(dirty.current && !confirm('草稿尚未保存，确定放弃本次修改？')) return
    dirty.current=false
    navigate(p)
    document.querySelector('.scroll')?.scrollTo(0,0)
  }
  function openSearch() {
    if (locked||search||creating||seed) return
    const prior=document.activeElement as HTMLElement
    const selection=window.getSelection()
    const range=selection?.rangeCount ? selection.getRangeAt(0).cloneRange() : null
    restore.current=()=>{
      prior?.focus({preventScroll:true})
      if (selection && range && range.startContainer.isConnected) {selection.removeAllRanges();selection.addRange(range)}
    }
    find(true)
  }
  function closeSearch() {find(false);requestAnimationFrame(restore.current)}
  useEffect(()=>{
    refresh()
    const off=api.onNotice(notice=>{
      if(notice.type==='changed')refresh()
      if(notice.type==='lock'){
        lock(notice.locked);expose(false);find(false);derive(undefined);create(false)
        if (!notice.locked) refresh()
      }
    })
    const fail=(e:PromiseRejectionEvent)=>{e.preventDefault();tell(label(e.reason))}
    const exit=(e:BeforeUnloadEvent)=>{ if(dirty.current && !confirm('尚有未保存的内容，确定关闭工作台？')) {e.preventDefault();e.returnValue=false} }
    window.addEventListener('unhandledrejection',fail)
    window.addEventListener('beforeunload',exit)
    return ()=>{off();window.removeEventListener('unhandledrejection',fail);window.removeEventListener('beforeunload',exit)}
  },[])
  useEffect(()=>{
    if(page.kind==='project' && !locked) void api.openProject(page.id).then(body=>{project(body);refresh()})
    if (page.id && (page.kind==='records'||page.kind==='today')) {
      const id=(page.kind==='records'?'record-':'task-')+page.id
      requestAnimationFrame(()=>{
        const node=document.getElementById(id)
        if(node){node.scrollIntoView({block:'center'});node.classList.add('flash')}
        else tell('该事项已结束或无法定位')
      })
    }
  },[page,locked])
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if (locked) return
      if(e.ctrlKey && e.key.toLowerCase()==='k'){e.preventDefault();openSearch()}
      if(e.key==='Escape'){if(search)closeSearch();create(false);derive(undefined)}
    }
    window.addEventListener('keydown',key)
    return ()=>window.removeEventListener('keydown',key)
  })
  useEffect(()=>{if(reveal){const id=setTimeout(()=>expose(false),15000);return ()=>clearTimeout(id)}},[reveal])
  useEffect(()=>{if(message){const id=setTimeout(()=>tell(''),3500);return ()=>clearTimeout(id)}},[message])
  if(!data) return <div className="center">{message||'正在打开工作台…'}</div>
  const view:View={data,go,reveal,derive}
  const target = page.kind==='doc'||page.kind==='project' ? page : null
  const starred=target&&data.favorites.some(t=>targetKey(t)===targetKey(target))
  const nav = (p:Page, Icon:typeof CalendarDays, count?:number) =>
    <button className={page.kind===p.kind?'selected':''} onClick={()=>go(p)}><Icon/>{p.name}{!!count&&<em>{count}</em>}</button>
  return <>
    {locked && <div className="center"><LockKeyhole/><h2>防窥锁已开启</h2><button className="primary" onClick={()=>api.privacy(false)}>解除防窥锁</button></div>}
    <div className={'shell'+(collapsed?' folded':'')} hidden={locked}>
    <aside className="side">
      <div className="brand"><span><Check/></span>个人助理</div>
      <button className="search" onMouseDown={e=>e.preventDefault()} onClick={openSearch}><Search/>搜索<kbd>Ctrl K</kbd></button>
      <nav>
        {nav(today,CalendarDays,data.tasks.length)}
        {nav(timeline,NotebookPen)}
        {nav(favorites,Star)}
        {nav(recent,Clock)}
        <div className="section"><span>文档</span><button className="icon" title="新建文档" onClick={()=>{rename('');create(true)}}><Plus/></button></div>
        {data.docs.length?<Tree items={data.docs} go={go} active={page.id} reveal={reveal}/>:
          <button className="sub" onClick={()=>{rename('');create(true)}}><FileText/>新建文档</button>}
        <div className="section"><span>项目</span></div>
        {data.projects.length?data.projects.map(p=><button className={p.id===page.id?'selected':''} key={p.id} onClick={()=>go(p)}>
          <FolderKanban/><span>{mask(p.name,reveal)}</span></button>):<div className="none">暂无项目</div>}
      </nav>
      <button className="system" onClick={()=>go(health)}><MonitorSmartphone/><div>设备与体检<small>
        <i className={data.paired?'online':''}/>{data.paired?'手机已配对':'手机未配对'}</small></div><ChevronRight/></button>
    </aside>
    <main className="work">
      <header className="bar">
        <button className="icon" onClick={()=>collapse(!collapsed)} title="切换侧边栏"><PanelLeft/></button>
        <span>工作台</span><ChevronRight/><b>{mask(page.name,reveal)}</b>
        {target && <button onClick={()=>api.favorite(target)} className="icon" title="收藏"><Star fill={starred?'#e8ae53':'none'}/></button>}
        {collapsed && <button className="icon" title="搜索" onClick={openSearch}><Search/></button>}
        <div className="push inline">
          <button className={'plain'+(reveal?' accent':'')} onClick={()=>expose(!reveal)} title="显影敏感内容 15 秒">
            {reveal?<Eye/>:<EyeOff/>}{reveal?'隐藏敏感内容':'临时显影'}</button>
          <button className="plain" onClick={()=>api.privacy(true)}><LockKeyhole/>防窥锁</button>
          <button className="primary" onClick={()=>api.quick('note')} title="Ctrl + Alt + N"><SquarePen/>速记</button>
        </div>
      </header>
      <div className="scroll"><div className="body">
      {page.kind==='today'&&<Today key={page.id} focus={page.id} view={view}/>}
      {page.kind==='records'&&<Records key={page.id} view={view}/>}
      {page.kind==='health'&&!locked&&<Devices reveal={reveal}/>}
      {page.kind==='project'&&<div className="panel page"><h1>{mask(page.name,reveal)}</h1><pre>{mask(brief,reveal)}</pre></div>}
      {(page.kind==='recent'||page.kind==='favorites')&&<div className="panel page">
        <h1>{page.name}</h1>
        {data[page.kind].map(t=><button key={targetKey(t)} className="hit" onClick={()=>go(t)}>{t.kind==='doc'?<FileText/>:<FolderKanban/>}{mask(t.name,reveal)}</button>)}
        {!data[page.kind].length&&<p>{page.kind==='favorites'?'打开文档或项目，点击标题旁的星标即可收藏。':'最近打开的文档与项目会显示在这里。'}</p>}
      </div>}
      {page.kind==='doc'&&<Suspense fallback={<p>正在打开编辑器…</p>}><Editor key={page.id} path={page.id} view={view}
        dirty={v=>{dirty.current=v}} refresh={refresh}/></Suspense>}
      </div></div>
    </main>
    {search&&<Finder view={view} close={closeSearch}/>}
    {creating&&<Dialog close={()=>create(false)}><h2>新建文档</h2><form className="new" onSubmit={async e=>{
      e.preventDefault(); const path=await api.createDoc(name)
      create(false);go({kind:'doc',id:path,name:path.split('/').at(-1)!})
    }}><input autoFocus required value={name} onChange={e=>rename(e.target.value)} placeholder="文档名称，可用 / 新建子目录"/>
    <button className="primary">创建</button></form></Dialog>}
    {seed && <Dialog close={()=>derive(undefined)}><h2>从原文建立待办</h2><Composer seed={seed} saved={()=>{derive(undefined);tell('已关联原文，可在全部待办中查看')}}/></Dialog>}
    {message && <div className="toast">{message}</div>}
    </div>
  </>
}
createRoot(document.getElementById('root')!).render(<App/>)
