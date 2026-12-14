import { useState } from 'react'
import { BookOpen, Briefcase, Check, ChevronRight, FileSpreadsheet, FileText, Folder, Plane, Plus, Table2 } from 'lucide-react'
import { parseMarkdownToBlocks } from '../../../../desktop/src/ui/services/markdown'
import { useApp } from '../context/AssistantContext'
import { append, changeStatus, money, textOf } from '../data/actions'
import { album } from '../data/seedData'
import type { ProjectItem, ScreenshotAsset, WorkspaceFile } from '../types/assistant'
import { Action, CheckBox, clickable, Drawer, Empty, Tabs } from '../components/Controls'
import { PhotoButton } from '../components/QuickCaptureSheet'
import { Photos, RecordCard } from './RecordsView'
import { NextStep } from './TodayView'

function FileRow({file:f,project}:{file:WorkspaceFile,project?:string}){
  const {go}=useApp()
  const Icon={md:FileText,bitable:Table2,xlsx:FileSpreadsheet}[f.kind]
  return <button className="row file" onClick={()=>go({tab:'资料',file:f.id,project})}>
    <Icon size={19} color={{md:'#3370FF',bitable:'#00a896',xlsx:'#15a164'}[f.kind]}/>{f.name}
  </button>
}

export default function LibraryView(){
  const {db,page,go}=useApp()
  const file=db.files.find(f=>f.id===page.file)
  if(file)return file.kind==='md'?<Document file={file}/>:file.kind==='bitable'?<Base file={file}/>:<Spreadsheet file={file}/>
  const project=db.projects.find(p=>p.id===page.project)
  if(project)return <Project project={project}/>
  return <>
    <h3>进行中</h3>
    <div className="card list">{db.projects.filter(p=>p.status!=='completed').map((p,i)=>{
      const Icon=[BookOpen,Briefcase,Plane][i]??Briefcase
      return <button className="row item" key={p.id} onClick={()=>go({tab:'资料',project:p.id})}>
        <span className={'badge tone'+i}><Icon size={19}/></span>
        <span className="grow">{p.name}<small className="truncate">{p.currentNodeTitle}</small></span><ChevronRight size={15}/>
      </button>
    })}</div>
    <h3>资料目录</h3>
    <div className="card tree">{db.folders.map(folder=>
      <details key={folder.id} open={folder.expanded}>
        <summary><ChevronRight size={15}/><Folder color="#e2ab4e" fill="#f9cb70" size={19}/>{folder.name}</summary>
        {db.files.filter(f=>f.folderId===folder.id).map(f=><FileRow key={f.id} file={f}/>)}
      </details>)}</div>
  </>
}
function Project({project:p}:{project:ProjectItem}){
  const {db,page,go,next}=useApp()
  const tab=page.section??'关键结论'
  const a=p.procurement
  const files=db.files.filter(f=>f.projectId===p.id)
  const records=db.streamItems.filter(r=>!db.removed.includes(r.id)&&r.projectId===p.id)
  return <>
    <div className="focus"><small>当前步骤</small><h2>{p.currentNodeTitle}</h2>
      {a&&<p>总价 {money(a.totalQuote)} · 已付 {money(a.paidDeposit)} · 待付尾款 {money(a.remainingBalance)}</p>}</div>
    <Tabs items={['关键结论','步骤进度','项目资料']} value={tab} select={section=>go({...page,section})}/>
    {tab==='关键结论'&&p.briefItems.filter(x=>!x.supersededBy).map(x=>
      <article className="card record" key={x.id}><small>{x.date}</small><p>{x.statement}</p></article>)}
    {tab==='步骤进度'&&<div className="card list">{p.steps.map(s=>
      <div key={s.id}>
        <div className="task step">{s.reminderId?<CheckBox id={s.reminderId}/>:<Check size={18}/>}
          <div className="grow">{s.title}<small>{s.status==='done'?'已完成':s.followUpTime||s.ownerLabel}</small></div></div>
        {next===s.reminderId&&next&&<NextStep/>}
      </div>)}</div>}
    {tab==='项目资料'&&<>
      <div className="card">{files.map(f=><FileRow file={f} project={p.id} key={f.id}/>)}</div>
      {records.map(r=><RecordCard item={r} key={r.id}/>)}
      {!files.length&&!records.length&&<Empty>暂无关联资料</Empty>}
    </>}
  </>
}

function inline(text:string){
  return text.split(/(\*\*.+?\*\*)/g).map((part,i)=>part.startsWith('**')?<b key={i}>{part.slice(2,-2)}</b>:part)
}
function Document({file:f}:{file:WorkspaceFile}){
  const {db,open}=useApp()
  const blocks=parseMarkdownToBlocks(f.markdownContent??'')
  return <article className="document">
    {blocks.map((b,i)=>{
      if(b.tableData){
        const {headers,rows}=b.tableData
        return <div key={i} className="gridbox"><table><thead><tr>{headers.map((v,c)=><th key={c}>{inline(v)}</th>)}</tr></thead>
          <tbody>{rows.map((row,r)=><tr key={r}>{row.map((v,c)=><td key={c}>{inline(v)}</td>)}</tr>)}</tbody></table></div>
      }
      const photo=/^!\[(.*?)\]\((data:image\/.*|preview:.*)\)$/.exec(b.text)
      if(photo){
        const image=photo[2].startsWith('data:')?{id:b.id,timestamp:f.updatedAt,caption:photo[1],src:photo[2]}:
          album.find(a=>'preview:'+a.template===photo[2])
        if(image)return <Photos key={i} assets={[image]}/>
      }
      if(b.fence?.startsWith(':::details'))return <details key={i}>
        <summary>{b.fence.slice(10).trim()||'查看详情'}</summary><p>{inline(b.text)}</p>
      </details>
      const Tag=b.type==='h1'||b.type==='h2'||b.type==='h3'?b.type:'p'
      return <Tag key={i} className={b.type}>{b.type==='todo'?(b.checked?'☑ ':'☐ '):''}{inline(b.text)}</Tag>
    })}
    {db.streamItems.filter(r=>f.linkedStreamIds?.includes(r.id)&&!db.removed.includes(r.id)).map(r=>
      <Action key={r.id} onClick={()=>open({kind:'记录',id:r.id})}>原始记录 · {textOf(r)}</Action>)}
  </article>
}
export function AppendBar({id}:{id:string}){
  const {open}=useApp()
  return <button className="append" onClick={()=>open({kind:'文末',id})}><Plus size={17}/>在文末补一句现场笔记 / 照片</button>
}
export function AppendDrawer({id}:{id:string}){
  const {update,open,say}=useApp()
  const [text,setText]=useState('')
  const [photos,set]=useState<ScreenshotAsset[]>([])
  return <Drawer title="追加到文末">
    <textarea rows={3} placeholder="写下现场笔记…" autoFocus value={text} onChange={e=>setText(e.target.value)}/>
    <PhotoButton add={p=>set([...photos,...p])} label={photos.length?photos.length+' 张照片':'添加照片'}/>
    <button className="primary" disabled={!text.trim()&&!photos.length} onClick={()=>{
      update(d=>append(d,id,text,photos))
      open(null);say('已追加到文末')
      requestAnimationFrame(()=>{const el=document.querySelector('.scroll')!;el.scrollTop=el.scrollHeight})
    }}>追加</button>
  </Drawer>
}

function Base({file:f}:{file:WorkspaceFile}){
  const {db,open}=useApp()
  const options=f.base?.fields.find(x=>x.id==='status')?.options
  return <>{f.base?.records.map(({id,cells:c})=>{
    const person=db.people.find(p=>p.id===c.person)
    return <article className="card record" key={id} {...clickable(()=>open({kind:'表格记录',id:f.id,row:id}))}>
      <header><b>{String(c.title)}</b>
        <button className="tag" style={{background:options?.find(o=>o.label===c.status)?.color}}
          onClick={e=>{e.stopPropagation();open({kind:'状态',id:f.id,row:id})}}>{String(c.status)}</button>
      </header>
      <p>{String(c.vendorOrPlace)} · {money(Number(c.amount))}</p>
      {person&&<button className="person" onClick={e=>{e.stopPropagation();open({kind:'名片',id:person.id})}}>{person.name}</button>}
    </article>
  })}</>
}
export function BaseDrawer({id,row,status}:{id:string,row:string,status:boolean}){
  const {db,open,update}=useApp()
  const base=db.files.find(f=>f.id===id)!.base!
  const cells=base.records.find(r=>r.id===row)!.cells
  if(status)return <Drawer title="选择状态">{base.fields.find(f=>f.id==='status')?.options?.map(o=>
    <Action key={o.label} onClick={()=>{update(d=>changeStatus(d,id,row,o.label));open(null)}}>
      <span className="tag" style={{background:o.color}}>{o.label}</span>{cells.status===o.label&&' ✓'}
    </Action>)}</Drawer>
  return <Drawer title={String(cells.title)}>{base.fields.filter(f=>f.id!=='title'&&cells[f.id]).map(f=>{
    const value=String(cells[f.id])
    if(f.kind==='person')return <Action key={f.id} onClick={()=>open({kind:'名片',id:value})}>{db.people.find(p=>p.id===value)?.name}</Action>
    if(f.id==='status')return <Action key={f.id} onClick={()=>open({kind:'状态',id,row})}>{value}</Action>
    return <p key={f.id}><small>{f.name}</small>{f.currency?money(Number(value)):value}</p>
  })}</Drawer>
}

function Spreadsheet({file:f}:{file:WorkspaceFile}){
  const [index,set]=useState(0)
  const sheets=f.sheets!
  const {columns,rows}=sheets[index]
  const data=rows.slice(1)
  const total=data.find(r=>r.cells.A==='合计')
  const sums=columns.map(k=>{
    const values=data.map(r=>r.cells[k]).filter(Boolean)
    return values.length&&values.every(v=>Number.isFinite(Number(v)))?
      values.reduce((sum,v)=>sum+Number(v),0).toLocaleString('zh-CN'):''
  })
  return <>
    <Tabs items={sheets.map(s=>s.name)} value={sheets[index].name} select={v=>set(sheets.findIndex(s=>s.name===v))}/>
    <div className="gridbox"><table>
      <thead><tr>{columns.map(k=><th key={k}>{rows[0].cells[k]}</th>)}</tr></thead>
      <tbody>{data.filter(r=>r!==total).map(r=><tr key={r.id}>{columns.map(k=><td key={k}>{r.cells[k]}</td>)}</tr>)}</tbody>
      <tfoot><tr>{columns.map((k,i)=><td key={k}>{total?total.cells[k]:i?sums[i]:'合计 '+data.length+' 条'}</td>)}</tr></tfoot>
    </table></div>
  </>
}
