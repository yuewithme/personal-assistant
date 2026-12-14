import { useState } from 'react'
import { Search, ChevronRight } from 'lucide-react'
import { useApp } from '../context/AssistantContext'
import { textOf } from '../data/actions'
import { Action, Empty } from './Controls'

export default function LocalSearchModal(){
  const {db,go,open}=useApp()
  const [input,set]=useState('')
  const query=input.trim().toLowerCase()
  const matches=(...values:unknown[])=>query&&values.join(' ').toLowerCase().includes(query)
  const results=[
    ...db.todos.filter(t=>!db.removed.includes(t.id)&&matches(t.title)).map(t=>
      <Action key={t.id} onClick={()=>open({kind:'待办',id:t.id})}><small>{t.completed?'已办结':'待办'}</small>{t.title}</Action>),
    ...db.projects.filter(p=>matches(p.name,p.currentNodeTitle,...p.briefItems.map(i=>i.statement))).map(p=>
      <Action key={p.id} onClick={()=>go({tab:'资料',project:p.id})}><small>项目</small>{p.name}</Action>),
    ...db.files.filter(f=>matches(f.name,f.folderName,f.markdownContent?.replace(/data:image[^)]+/g,''),
      ...f.base?.records.map(r=>Object.values(r.cells))??[],...f.sheets?.map(s=>[s.name,...s.rows.map(r=>Object.values(r.cells))])??[])).map(f=>
      <Action key={f.id} onClick={()=>go({tab:'资料',file:f.id})}><small>{f.folderName}</small>{f.name}</Action>),
    ...db.people.filter(p=>matches(p.name,p.contactInfo,p.role,p.resources,p.privateNote)).map(p=>
      <Action key={p.id} onClick={()=>open({kind:'名片',id:p.id})}><small>联系人</small>{p.name}</Action>),
    ...db.commitments.filter(c=>!db.removed.includes(c.reminderId!)&&matches(c.personName,c.title,c.contextNote)).map(c=>
      <Action key={c.id} onClick={()=>open({kind:'往来',id:c.id})}><small>往来 · {c.personName}</small>{c.title}</Action>),
    ...db.ledgerEntries.filter(b=>matches(b.merchant,b.category,b.amount)).map(b=>
      <Action key={b.id} onClick={()=>open({kind:'账单',id:b.id})}><small>账本</small>{b.merchant}</Action>),
    ...db.inventory.filter(i=>matches(i.name,i.keywords,i.location)).map(i=>
      <Action key={i.id} onClick={()=>open({kind:'物品',id:i.id})}><small>抽屉</small>{i.name}</Action>),
  ]
  const raw=db.streamItems.filter(r=>!db.removed.includes(r.id)&&matches(r.spokenNote,r.ocrText,r.photos?.map(p=>p.caption)))
  return <section className="search" role="dialog" aria-label="全局搜索">
    <header><label className="query"><Search size={17}/><input autoFocus value={input} onChange={e=>set(e.target.value)} placeholder="搜待办、资料、人或物品…"/></label>
      <button onClick={()=>open(null)}>取消</button></header>
    <div className="scroll">
      <div className="card">{results}</div>
      {raw.length>0&&<details className="fold"><summary><ChevronRight size={15}/>收集流 · {raw.length}</summary>
        {raw.map(r=><Action key={r.id} onClick={()=>open({kind:'记录',id:r.id})}>{textOf(r)}</Action>)}</details>}
      {query&&!results.length&&!raw.length&&<Empty>没有找到相关内容</Empty>}
    </div>
  </section>
}
