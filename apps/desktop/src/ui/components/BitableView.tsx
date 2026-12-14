import { useEffect, useMemo, useRef, useState } from 'react'
import { getCoreRowModel, useReactTable, type ColumnDef } from '@tanstack/react-table'
import { useVirtualizer } from '@tanstack/react-virtual'
import { ArrowDownUp, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Columns3, Filter, GalleryHorizontal, GripVertical, Kanban, Layers, Maximize2, Plus, Rows3, Table2, Trash2, X } from 'lucide-react'
import { useAssistant } from '../context/AssistantContext'
import { cellValue, colors, kinds, matchesFilter, operations, upgradeBase, views, type Field, type Row, type Value, type View } from '../../bitable'
import { dateKey,media } from '../../shared'
import { BaseCell, CellEditor, coerce, list, symbols, total } from './BaseCell'
import type { WorkspaceFile } from '../types/assistant'
import './canvas.css'
import './bitable.css'

const uid=()=>crypto.randomUUID()
const viewIcons={grid:Table2,board:Kanban,calendar:CalendarDays,gallery:GalleryHorizontal}
type Point={r:number,c:number}
type Group={label:string,rows:Row[]}
type Line={group:Group}|{row:Row,index:number}
const tools=[['字段配置',Columns3],['筛选',Filter],['分组',Layers],['排序',ArrowDownUp],['行高',Rows3]] as const

export function BitableView({file}:{file:WorkspaceFile}){
  const {state,saveTable}=useAssistant()
  const base=useMemo(()=>file.base??upgradeBase(file.bitableRows),[file.base,file.bitableRows])
  const {fields,records}=base
  const view=base.views.find(v=>v.id===base.active)??base.views[0]
  const grid=useRef<HTMLDivElement>(null), title=useRef<HTMLInputElement>(null)
  const [panel,menu]=useState('')
  const [column,focusColumn]=useState('')
  const field=fields.find(f=>f.id===column)
  const [checked,select]=useState<string[]>([])
  const [detail,expand]=useState('')
  const [light,preview]=useState('')
  const [selection,mark]=useState<{start:Point,end:Point}>()
  const [editing,edit]=useState<{row:string,field:string,initial?:string}>()
  const [month,monthTo]=useState(()=>new Date())
  const [position,place]=useState({top:82,left:8})
  const dragging=useRef(false)
  const drag=useRef('')
  const height=view.height??40
  const [newKind,setKind]=useState<View['kind']>('grid')
  const [newName,setName]=useState('')
  const save=(patch:Partial<typeof base>)=>saveTable(file.id,{base:{...base,...patch}})
  const configure=(patch:Partial<View>)=>save({views:base.views.map(v=>v===view?{...v,...patch}:v)})
  const patchField=(f:Field,patch:Partial<Field>)=>save({fields:fields.map(x=>x===f?{...x,...patch}:x)})
  const update=(row:Row,f:Field,value:Value,options?:Field['options'])=>{
    save({records:records.map(r=>r.id===row.id?{...r,cells:{...r.cells,[f.id]:value}}:r),
      fields:options?fields.map(x=>x===f?{...x,options}:x):fields})
  }
  function addField(index:number){
    const f:Field={name:'新字段',id:uid(),kind:'text'}
    save({fields:[...fields.slice(0,index),f,...fields.slice(index)]})
    focusColumn(f.id);menu('列')
    requestAnimationFrame(()=>title.current?.select())
  }
  const addRow=(cells:Row['cells']={})=>{
    const row={id:uid(),cells}
    save({records:[...records,row]})
    expand(row.id)
  }
  const remove=(ids:string[])=>{
    save({records:records.filter(r=>!ids.includes(r.id))})
    select([]);expand('');mark(undefined)
  }
  const sort=(f:Field,desc=false)=>configure({sort:{field:f.id,desc}})
  const visible=fields.filter(f=>!view.hidden.includes(f.id))
  const label=(r:Row,f:Field)=>{
    const v=String(cellValue(f,r,fields))
    return f.kind==='person'?state.people.find(p=>p.id===v)?.name??v:f.kind==='reminder'?state.todos.find(t=>t.id===v)?.title??v:v
  }
  const rows=useMemo(()=>{
    const data=records.filter(r=>view.filters.every(filter=>{
      const f=fields.find(x=>x.id===filter.field)
      return !f||matchesFilter(label(r,f),filter)
    }))
    const by=fields.find(f=>f.id===view.sort?.field)
    if(by)data.sort((a,b)=>{
      const x=label(a,by),y=label(b,by)
      return (view.sort?.desc?-1:1)*(by.kind==='number'||by.kind==='formula'?Number(x)-Number(y):x.localeCompare(y,'zh-CN',{numeric:true}))
    })
    return data
  },[records,fields,view,state.people,state.todos])
  const columns=useMemo<ColumnDef<Row>[]>(()=>fields.map(f=>({id:f.id,accessorFn:r=>cellValue(f,r,fields),
    size:f.width??165,minSize:95,maxSize:640,header:f.name})),[fields])
  const table=useReactTable({data:rows,columns,getRowId:r=>r.id,getCoreRowModel:getCoreRowModel(),
    state:{columnVisibility:Object.fromEntries(view.hidden.map(k=>[k,false]))},columnResizeMode:'onChange',
    onColumnSizingChange:updater=>{
      const sizes=typeof updater==='function'?updater(table.getState().columnSizing):updater
      save({fields:fields.map(f=>sizes[f.id]?{...f,width:sizes[f.id]}:f)})
    }})
  const cols=table.getVisibleLeafColumns()
  const groups=useMemo(()=>{
    const by=fields.find(f=>f.id===view.group)
    const map=new Map<string,Group>()
    for(const item of table.getRowModel().rows){
      const key=by?label(item.original,by)||'未填写':''
      if(!map.has(key))map.set(key,{label:key,rows:[]})
      map.get(key)!.rows.push(item.original)
    }
    return [...map.values()]
  },[rows,view,fields])
  const lines:Line[]=[],ordered:Row[]=[]
  for(const group of groups){
    if(group.label)lines.push({group})
    if(!view.collapsed?.includes(group.label))for(const row of group.rows)lines.push({row,index:ordered.push(row)-1})
  }
  const virtual=useVirtualizer({count:lines.length,getScrollElement:()=>grid.current,estimateSize:()=>height,overscan:10})
  useEffect(()=>virtual.measure(),[height,view.kind])
  useEffect(()=>{
    const end=()=>{dragging.current=false}
    const outside=(e:MouseEvent)=>{
      const el=e.target as Element
      if(!el.closest('.bt-pop,.bt-tools,.bt-new,.bt-head-cell'))menu('')
      if(!el.closest('.bt-editing,.bt-options'))edit(undefined)
    }
    const esc=(e:KeyboardEvent)=>{
      if(e.key==='Escape'){menu('');edit(undefined);if(light)preview('');else expand('')}
    }
    document.addEventListener('mousedown',outside)
    window.addEventListener('mouseup',end)
    window.addEventListener('keydown',esc)
    return ()=>{document.removeEventListener('mousedown',outside);window.removeEventListener('mouseup',end);window.removeEventListener('keydown',esc)}
  },[light])
  function show(name:string,el:HTMLElement){
    const rect=el.getBoundingClientRect()
    place({left:Math.max(4,Math.min(rect.left,innerWidth-(name==='筛选'?550:285))),top:Math.min(rect.bottom+5,innerHeight-240)})
    menu(panel===name&&name!=='列'?'':name)
  }
  const open=(row:Row,f:Field,el:HTMLElement,initial?:string)=>{
    if(f.kind==='formula'||f.kind==='check')return
    const rect=el.getBoundingClientRect()
    place({left:Math.min(rect.left,innerWidth-252),top:rect.bottom+265>innerHeight?Math.max(5,rect.top-250):rect.bottom})
    edit({row:row.id,field:f.id,initial})
    if(initial!=null)update(row,f,coerce(f,initial))
  }
  const attach=async(row:Row,f:Field,files:File[])=>{
    const added=await Promise.all(files.filter(x=>x.type.startsWith('image/')).map(async x=>
      (await window.assistant.attach(x.name||'截图.png',new Uint8Array(await x.arrayBuffer()),file.projectId)).path))
    if(added.length)update(row,f,[...new Set([...list(row.cells[f.id]),...added])])
    edit(undefined)
  }
  const editor=(row:Row,f:Field)=><CellEditor key={row.id+f.id} field={f} value={row.cells[f.id]??''}
    initial={editing?.initial} change={(v,options)=>update(row,f,v,options)} update={p=>patchField(f,p)}
    upload={files=>void attach(row,f,files)} close={()=>edit(undefined)}/>
  const cell=(row:Row,f:Field,editable=false)=>{
    const active=editable&&editing?.row===row.id&&editing.field===f.id
    return active&&['number','text','date'].includes(f.kind)?editor(row,f):
      <BaseCell row={row} field={f} fields={fields} preview={preview} save={editable?v=>update(row,f,v):undefined}/>
  }
  const point=selection?.end
  const range=selection&&{r1:Math.min(selection.start.r,selection.end.r),r2:Math.max(selection.start.r,selection.end.r),
    c1:Math.min(selection.start.c,selection.end.c),c2:Math.max(selection.start.c,selection.end.c)}
  function key(e:React.KeyboardEvent){
    if(!point||e.nativeEvent.isComposing||e.ctrlKey||e.metaKey||e.altKey)return
    const row=ordered[point.r],f=visible[point.c]
    if(!row||!f)return
    if(editing&&!['Tab','Enter','Escape'].includes(e.key))return
    let {r,c}=point
    switch(e.key){
      case 'Escape':break
      case 'ArrowUp':r--;break
      case 'ArrowDown':r++;break
      case 'ArrowLeft':c--;break
      case 'ArrowRight':c++;break
      case 'Tab':
        c+=e.shiftKey?-1:1
        if(c===visible.length){r++;c=0}
        if(c<0){r--;c=visible.length-1}
        break
      case 'Enter':r+=e.shiftKey?-1:1;break
      case 'Backspace':case 'Delete':if(f.kind!=='formula')update(row,f,'');break
      default:{
        if(e.key.length!==1&&e.key!=='F2')return
        const el=grid.current?.querySelector<HTMLElement>('[data-active=true]')
        e.preventDefault()
        if(f.kind==='check')update(row,f,!row.cells[f.id])
        else if(el)open(row,f,el,e.key==='F2'?undefined:e.key)
        return
      }
    }
    e.preventDefault();edit(undefined);grid.current?.focus()
    if(!ordered[r]||!visible[c])return
    mark({start:e.shiftKey&&e.key.startsWith('Arrow')?selection!.start:{r,c},end:{r,c}})
    const line=lines.findIndex(l=>'index' in l&&l.index===r)
    virtual.scrollToIndex(line,{align:'auto'})
    requestAnimationFrame(()=>grid.current?.querySelector('[data-active=true]')?.scrollIntoView({block:'nearest',inline:'nearest'}))
  }
  function paste(e:React.ClipboardEvent){
    const r=editing?records.find(x=>x.id===editing.row):point&&ordered[point.r]
    const f=editing?fields.find(x=>x.id===editing.field):point&&visible[point.c]
    if(!r||!f)return
    if(e.clipboardData.files.length&&f.kind==='attachment'){
      e.preventDefault();void attach(r,f,Array.from(e.clipboardData.files));return
    }
    if(editing||!point||view.kind!=='grid'||e.target!==grid.current)return
    const text=e.clipboardData.getData('text/plain')
    if(!text)return
    e.preventDefault()
    const data=text.replace(/\r/g,'').replace(/\n$/,'').split('\n').map(s=>s.split('\t'))
    const next=records.slice()
    const cols=fields.map(f=>({...f}))
    data.forEach((line,i)=>{
      const row=ordered[point.r+i]
      const cells={...row?.cells}
      line.forEach((v,j)=>{
        const field=cols.find(x=>x.id===visible[point.c+j]?.id)
        if(!field||field.kind==='formula')return
        const val=coerce(field,v)
        if(field.kind==='multiple'||field.kind==='single')for(const label of list(val)){
          const choices=field.options??[]
          if(!choices.some(o=>o.label===label))field.options=[...choices,{label,color:colors[choices.length%colors.length]}]
        }
        cells[field.id]=field.kind==='person'?state.people.find(p=>p.name===v)?.id??v:
          field.kind==='reminder'?state.todos.find(t=>t.title===v)?.id??v:val
      })
      if(row)next[records.indexOf(row)]={...row,cells}
      else next.push({id:uid(),cells})
    })
    save({records:next,fields:cols})
  }
  const active=records.find(r=>r.id===detail)
  const editingRow=records.find(r=>r.id===editing?.row),editingField=fields.find(f=>f.id===editing?.field)
  const freeze=visible.findIndex(f=>f.id===view.frozen)
  const sizing=(i:number)=>({width:cols[i].getSize(),...(i<=freeze?{position:'sticky' as const,left:66+cols.slice(0,i).reduce((a,c)=>a+c.getSize(),0),zIndex:2}:{})})
  const status=fields.find(x=>x.id===view.status)??fields.find(x=>x.kind==='single')
  const date=fields.find(x=>x.id===view.date)??fields.find(x=>x.kind==='date')
  const choose=(value:string|undefined,options:Field[],fn:(id:string)=>void,empty?:string)=><select value={value??''} onChange={e=>fn(e.target.value)}>
    {empty&&<option value="">{empty}</option>}{options.map(f=><option key={f.id} value={f.id}>{f.name}</option>)}</select>
  const tab=(id:string)=>{menu('');mark(undefined);select([]);save({active:id})}
  const card=(row:Row)=><article className="bt-card" key={row.id} draggable onDragStart={()=>drag.current=row.id} onClick={()=>expand(row.id)}>
    {visible.map(f=><div key={f.id}>{f!==visible[0]&&<small>{f.name}</small>}{cell(row,f)}</div>)}
  </article>
  const board=()=>status?<div className="bt-board">
    {[...new Set([...(status.options??[]).map(o=>o.label),...rows.map(r=>label(r,status)),''])].map((s,i)=>{
      const items=rows.filter(r=>label(r,status)===s)
      return <section key={s} onDragOver={e=>e.preventDefault()} onDrop={()=>{
        const row=records.find(r=>r.id===drag.current)
        if(row)update(row,status,s)
      }}>
        <header><span className="bt-chip" style={{background:status.options?.find(o=>o.label===s)?.color??colors[i%colors.length]}}>{s||'未填写'}</span> {items.length}
        <button onClick={()=>addRow({[status.id]:s})}><Plus size={15}/></button></header>{items.map(card)}
      </section>
    })}
  </div>:<p>请添加一个单选字段，用来移动卡片。</p>
  const calendar=()=>{
    const y=month.getFullYear(),m=month.getMonth()
    const offset=(new Date(y,m,1).getDay()+6)%7
    return date?<div className="bt-calendar">
      {'一二三四五六日'.split('').map(day=><b key={day}>周{day}</b>)}
      {Array.from({length:42},(_,i)=>{
        const day=new Date(y,m,i+1-offset),key=dateKey(day.getTime())
        return <section key={key} data-dim={day.getMonth()!==m}>
          <button data-now={key===dateKey()} onClick={()=>addRow({[date.id]:key})}>{day.getDate()}</button>
          {rows.filter(r=>r.cells[date.id]===key).map(r=><button key={r.id} onClick={()=>expand(r.id)}>{label(r,visible[0]??fields[0])||'未命名'}</button>)}
        </section>
      })}
    </div>:<p>请添加日期字段，按月查看记录。</p>
  }
  return <div className="suite bt" onPaste={paste}>
    <nav>{base.views.map(v=>{
      const Icon=viewIcons[v.kind]
      return <button key={v.id} data-on={view.id===v.id} onClick={()=>tab(v.id)}><Icon size={15}/>{v.name}</button>
    })}<button className="bt-new" onClick={e=>show('新建',e.currentTarget)}><Plus size={16}/>新建保存视图</button></nav>
    <div className="bt-tools">
      <button className="bt-primary" onClick={()=>addRow()}><Plus size={15}/>添加记录</button>
      {tools.map(([name,Icon])=><button key={name} data-on={panel===name||name==='筛选'&&!!view.filters.length||name==='分组'&&!!view.group||name==='排序'&&!!view.sort}
        onClick={e=>show(name,e.currentTarget)}><Icon size={15}/>{name}</button>)}
      {!!checked.length&&<button onClick={()=>remove(checked)}><Trash2 size={14}/>删除 {checked.length} 条</button>}
      {view.kind==='calendar'&&<>
        {choose(date?.id,fields.filter(f=>f.kind==='date'),date=>configure({date}))}
        <button onClick={()=>monthTo(new Date(month.getFullYear(),month.getMonth()-1))}><ChevronLeft size={14}/></button>
        {month.getFullYear()} 年 {month.getMonth()+1} 月
        <button onClick={()=>monthTo(new Date(month.getFullYear(),month.getMonth()+1))}><ChevronRight size={14}/></button>
      </>}
      {view.kind==='board'&&choose(status?.id,fields.filter(f=>f.kind==='single'),status=>configure({status}))}
    </div>
    {view.kind==='gallery'?<div className="bt-gallery">{rows.map(card)}</div>:view.kind==='calendar'?calendar():view.kind==='board'?board():
      <div className="bt-grid" ref={grid} tabIndex={0} onKeyDown={key}
        onCopy={e=>{
          if(!range||editing)return
          e.preventDefault()
          e.clipboardData.setData('text/plain',ordered.slice(range.r1,range.r2+1).map(r=>
            visible.slice(range.c1,range.c2+1).map(f=>label(r,f).replace(/[\r\n\t]/g,' ')).join('\t')).join('\n'))
        }}>
        <div className="bt-table" style={{width:table.getTotalSize()+116}}>
          <div className="bt-head">
            <div className="bt-num"><input type="checkbox" checked={!!ordered.length&&ordered.every(r=>checked.includes(r.id))}
              onChange={e=>select(e.target.checked?ordered.map(r=>r.id):[])}/></div>
            {table.getHeaderGroups()[0].headers.filter(h=>h.column.getIsVisible()).map((header,i)=>{
              const f=visible[i]
              return <div key={f.id} className="bt-head-cell" style={sizing(i)}>
                <small>{symbols[f.kind]}</small><span>{f.name}</span>
                <button title="字段菜单" onClick={e=>{focusColumn(f.id);show('列',e.currentTarget)}}><ChevronDown size={15}/></button>
                <i onMouseDown={header.getResizeHandler()}/>
              </div>
            })}
            <button className="bt-plus" title="新增字段" onClick={e=>{show('列',e.currentTarget);addField(fields.length)}}><Plus size={17}/></button>
          </div>
          <div style={{height:virtual.getTotalSize(),position:'relative'}}>
            {virtual.getVirtualItems().map(item=>{
              const line=lines[item.index],style={top:item.start,height}
              if(!line)return null
              if('group'in line){
                const {label,rows}=line.group,collapsed=view.collapsed??[]
                return <div className="bt-group" key={label} style={style}><button onClick={()=>configure({collapsed:collapsed.includes(label)?collapsed.filter(x=>x!==label):[...collapsed,label]})}>
                  {collapsed.includes(label)?'▸':'▾'} <span className="bt-chip" style={{background:colors[groups.indexOf(line.group)%colors.length]}}>{label}</span> {rows.length} 条</button></div>
              }
              const {row,index:r}=line
              return <div className="bt-row" key={row.id} data-selected={checked.includes(row.id)} style={style}>
                <div className="bt-num"><span>{r+1}</span><div><input type="checkbox" checked={checked.includes(row.id)}
                  onChange={e=>select(e.target.checked?[...checked,row.id]:checked.filter(x=>x!==row.id))}/>
                  <button title="展开记录" onClick={()=>expand(row.id)}><Maximize2 size={13}/></button></div></div>
                {visible.map((f,c)=>{
                  const here=editing?.row===row.id&&editing.field===f.id
                  return <div key={f.id} style={sizing(c)} className={'bt-cell'+(here?' bt-editing':'')}
                    data-active={r===point?.r&&c===point.c} data-in={!!range&&r>=range.r1&&r<=range.r2&&c>=range.c1&&c<=range.c2}
                    onMouseDown={e=>{
                      if(here||e.button!==0)return
                      e.preventDefault();grid.current?.focus({preventScroll:true});dragging.current=true
                      mark({start:e.shiftKey&&selection?selection.start:{r,c},end:{r,c}})
                    }} onMouseEnter={e=>{if(dragging.current&&e.buttons===1)mark(x=>x&&({...x,end:{r,c}}))}}
                    onClick={e=>{if(['single','multiple','attachment'].includes(f.kind))open(row,f,e.currentTarget)}}
                    onDoubleClick={e=>open(row,f,e.currentTarget)}>
                    {cell(row,f,true)}
                  </div>
                })}
              </div>
            })}
          </div>
          <div className="bt-footer">
            <button onClick={()=>addRow()}><Plus size={15}/>添加一行</button>
            <div><div className="bt-num">{rows.length} 条</div>
              {visible.map((f,i)=>{
                const op=view.stats?.[f.id]??'未选择'
                return <label key={f.id} style={sizing(i)}>{op} {total(rows.map(r=>cellValue(f,r,fields)),op)}
                  <select title={f.name+'统计'} value={op} onChange={e=>configure({stats:{...view.stats,[f.id]:e.target.value}})}>
                    {['未选择','记录总数','求和','平均值','已填写占比'].map(v=><option key={v}>{v}</option>)}
                  </select>
                </label>
              })}
            </div>
          </div>
        </div>
      </div>}
    {editingRow&&editingField&&!['date','number','text'].includes(editingField.kind)&&
      <div className="bt-pop bt-editing" style={position}>{editor(editingRow,editingField)}</div>}
    {active&&<div className="bt-modal" onMouseDown={e=>{if(e.target===e.currentTarget)expand('')}}>
      <section><header>记录详情<button onClick={()=>remove([active.id])}><Trash2 size={15}/>删除记录</button><button onClick={()=>expand('')}><X size={18}/></button></header>
        {fields.map(f=><div className="bt-line" key={f.id}><label>{symbols[f.kind]}　{f.name}</label>
          <div className={editing?.field===f.id?'bt-editing':''} onClick={e=>{
            if(editing?.field!==f.id)open(active,f,e.currentTarget)
          }}>{cell(active,f,true)}</div>
        </div>)}
      </section>
    </div>}
    {light&&<div className="bt-modal bt-light" onClick={()=>preview('')}><img alt="附件预览" src={media(light)}/></div>}
    {panel&&<div className="bt-pop" style={position}>
      <header>{panel==='列'?'字段设置':panel}<button onClick={()=>menu('')}><X size={15}/></button></header>
      {panel==='新建'&&<>
        <input placeholder="视图名称" value={newName} onChange={e=>setName(e.target.value)}/>
        <select value={newKind} onChange={e=>setKind(e.target.value as View['kind'])}>{Object.entries(views).map(([k,v])=><option key={k} value={k}>{v}</option>)}</select>
        <button className="bt-primary" onClick={()=>{
          const id=uid()
          save({active:id,views:[...base.views,{...view,id,name:newName.trim()||views[newKind]+' '+(base.views.length+1),kind:newKind}]})
          setName('');menu('')
        }}>保存当前配置为新视图</button>
      </>}
      {panel==='字段配置'&&fields.map(f=><label draggable key={f.id} onDragStart={()=>drag.current=f.id} onDragOver={e=>e.preventDefault()}
        onDrop={()=>{
          const from=fields.find(x=>x.id===drag.current)
          if(!from)return
          const next=fields.filter(x=>x!==from)
          next.splice(fields.indexOf(f),0,from)
          save({fields:next})
        }}><GripVertical size={14}/><input type="checkbox" checked={!view.hidden.includes(f.id)}
          disabled={visible.length===1&&visible[0]===f} onChange={e=>configure({hidden:e.target.checked?view.hidden.filter(id=>id!==f.id):[...view.hidden,f.id]})}/>{f.name}</label>)}
      {panel==='分组'&&choose(view.group,fields.filter(f=>['text','single','person'].includes(f.kind)),group=>configure({group,collapsed:[]}),'不分组')}
      {panel==='排序'&&<>
        {choose(view.sort?.field,fields,field=>configure({sort:field?{field,desc:false}:undefined}),'不排序')}
        {view.sort&&<button onClick={()=>configure({sort:{...view.sort!,desc:!view.sort!.desc}})}>{view.sort.desc?'降序 ↓':'升序 ↑'}</button>}
      </>}
      {panel==='行高'&&[32,40,64,96].map((h,i)=><button key={h} data-on={height===h} onClick={()=>{configure({height:h});menu('')}}>{['紧凑','中等','高','超高'][i]}</button>)}
      {panel==='筛选'&&<>
        {view.filters.map((filter,i)=>{
          const update=(patch:Partial<typeof filter>)=>configure({filters:view.filters.map((x,j)=>j===i?{...x,...patch}:x)})
          return <div className="bt-filter" key={i}>
            {choose(filter.field,fields,field=>update({field}))}
            <select value={filter.op} onChange={e=>update({op:e.target.value as typeof filter.op})}>{operations.map(o=><option key={o}>{o}</option>)}</select>
            {!filter.op.includes('为空')&&<input value={filter.value} placeholder="填写值" onChange={e=>update({value:e.target.value})}/>}
            <button onClick={()=>configure({filters:view.filters.filter(x=>x!==filter)})}><X size={14}/></button>
          </div>
        })}
        <button onClick={()=>configure({filters:[...view.filters,{field:fields[0].id,op:'包含',value:''}]})}><Plus size={15}/>添加条件</button>
      </>}
      {panel==='列'&&field&&<>
        <input ref={title} value={field.name} aria-label="字段名称" onChange={e=>patchField(field,{name:e.target.value})}/>
        <select value={field.kind} onChange={e=>{
          const kind=e.target.value as Field['kind']
          const labels=[...new Set(records.flatMap(r=>list(r.cells[field.id])))]
          const options=labels.map((label,i)=>({label,color:colors[i%colors.length]}))
          save({fields:fields.map(f=>f!==field?f:{...f,kind,options:['single','multiple'].includes(kind)?options:undefined}),
            records:records.map(r=>({...r,cells:{...r.cells,[field.id]:coerce({...field,kind},String(r.cells[field.id]??''))}}))})
        }}>{Object.entries(kinds).map(([key,label])=><option key={key} value={key}>{symbols[key as Field['kind']]}　{label}</option>)}</select>
        {field.kind==='number'&&<label><input type="checkbox" checked={!!field.currency} onChange={e=>patchField(field,{currency:e.target.checked})}/>人民币</label>}
        {field.kind==='formula'&&<input placeholder="如 [数量] * [单价]" value={field.formula??''} onChange={e=>patchField(field,{formula:e.target.value})}/>}
        <button onClick={()=>addField(fields.indexOf(field))}>向左插入字段</button>
        <button onClick={()=>addField(fields.indexOf(field)+1)}>向右插入字段</button>
        <button onClick={()=>{sort(field);menu('')}}>升序</button><button onClick={()=>{sort(field,true);menu('')}}>降序</button>
        <button onClick={()=>{configure({frozen:view.frozen===field.id?undefined:field.id});menu('')}}>{view.frozen===field.id?'取消冻结':'冻结至此列'}</button>
        <button disabled={visible.length<=1} onClick={()=>{configure({hidden:[...view.hidden,field.id]});menu('')}}>隐藏字段</button>
        <button disabled={fields.length===1} onClick={()=>{
          const remaining=fields.filter(f=>f!==field)
          const views=base.views.map(v=>({...v,
            hidden:remaining.every(f=>v.hidden.includes(f.id))?[]:v.hidden.filter(id=>id!==field.id),
            filters:v.filters.filter(rule=>rule.field!==field.id),
            sort:v.sort?.field===field.id?undefined:v.sort,
            frozen:v.frozen===field.id?undefined:v.frozen,
            group:v.group===field.id?undefined:v.group,
          }))
          save({fields:remaining,views,records:records.map(r=>{
            const cells={...r.cells};delete cells[field.id];return {...r,cells}
          })})
          menu('')
        }}><Trash2 size={15}/>删除字段</button>
      </>}
    </div>}
  </div>
}
