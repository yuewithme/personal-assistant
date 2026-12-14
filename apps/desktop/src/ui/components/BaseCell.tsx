import { useState } from 'react'
import { Check, Paperclip, Plus, X } from 'lucide-react'
import { cellValue, colors, type Field, type Row, type Value } from '../../bitable'
import { media } from '../../shared'
import { useAssistant } from '../context/AssistantContext'

export const list=(v:Value)=>Array.isArray(v)?v:v?[String(v)]:[]
export function coerce(f:Field,value:string):Value {
  if(!value)return ''
  if(f.kind==='multiple'||f.kind==='attachment')return value.split(/[,，]/).map(x=>x.trim()).filter(Boolean)
  if(f.kind==='check')return /^(true|1|是|✓|已完成)$/i.test(value)
  if(f.kind==='number'){
    const n=Number(value.replace(/[¥￥,]/g,''))
    return Number.isFinite(n)?n:value
  }
  return value
}
export const symbols={text:'Aa',number:'#',single:'◉',multiple:'☰',date:'📅',check:'☑',person:'👤',reminder:'🔗',attachment:'📎',formula:'ƒx'}
export function total(values:Value[],op:string){
  if(op==='记录总数')return values.length
  const filled=values.filter(v=>v!=null&&String(v)!=='')
  if(op==='已填写占比')return (filled.length*100/(values.length||1)).toFixed(1)+'%'
  const nums=filled.filter((n):n is number=>typeof n==='number')
  const sum=nums.reduce((a,b)=>a+b,0)
  if(op==='求和')return +sum.toFixed(8)
  if(op==='平均值')return nums.length?+(sum/nums.length).toFixed(4):'—'
  return ''
}
export function BaseCell({row,field,fields,edit,save,preview}:{
  row:Row,field:Field,fields:Field[],edit?:()=>void,save?:(value:Value)=>void,preview:(url:string)=>void
}){
  const {state,openContactDrawer,navigate}=useAssistant()
  const value=cellValue(field,row,fields)
  const label=String(value)
  if(field.kind==='check')return <input type="checkbox" checked={value===true} readOnly={!save} onChange={()=>save?.(!value)}/>
  if(field.kind==='number'&&field.currency&&typeof value==='number')return <>¥ {value.toLocaleString('zh-CN',{minimumFractionDigits:2})}</>
  if(field.kind==='attachment')return <>{list(value).map(p=><button key={p} onClick={e=>{e.stopPropagation();preview(p)}}><img src={media(p)} alt="附件"/></button>)}</>
  if(field.kind==='person'&&label)return <button className="bt-chip" onClick={e=>{e.preventDefault();e.stopPropagation();openContactDrawer(label)}}>{state.people.find(p=>p.id===label)?.name??label}</button>
  if(field.kind==='reminder'&&label)return <button className="bt-chip" onClick={e=>{e.preventDefault();e.stopPropagation();navigate({type:'today'},label)}}>🔗 {state.todos.find(t=>t.id===label)?.title??label}</button>
  if(field.id==='linkedDocTitle'&&row.cells.linkedDocId)return <button className="bt-chip" onClick={e=>{e.stopPropagation();navigate({type:'file',fileId:String(row.cells.linkedDocId)})}}>{label}</button>
  if(field.kind==='single'||field.kind==='multiple')return <>{list(value).map(v=><button key={v} className="bt-chip" onClick={edit}
    style={{background:field.options?.find(o=>o.label===v)?.color??colors[0]}}>{v}</button>)}</>
  return <span className="bt-text">{label}</span>
}

export function CellEditor({field,value,change,update,upload,close,initial}:{
  field:Field,value:Value,change:(v:Value,options?:Field['options'])=>void,update:(patch:Partial<Field>)=>void,
  upload:(files:File[])=>void,close:()=>void,initial?:string
}){
  const {state}=useAssistant()
  const [query,setQuery]=useState(initial??'')
  const selected=list(value)
  if(field.kind==='attachment')return <div className="bt-options">
    <label><Paperclip size={15}/>上传图片或粘贴截图<input type="file" multiple accept="image/*" hidden onChange={e=>upload(Array.from(e.target.files??[]))}/></label>
    {selected.map(p=><button key={p} onClick={()=>change(selected.filter(x=>x!==p))}><img src={media(p)} alt=""/>移除<X size={13}/></button>)}
  </div>
  if(['person','reminder','single','multiple'].includes(field.kind)){
    const select=field.kind==='single'||field.kind==='multiple'
    const options=field.options??[]
    const items=field.kind==='person'?state.people.map(p=>({id:p.id,label:p.name})):
      field.kind==='reminder'?state.todos.filter(t=>!t.completed).map(t=>({id:t.id,label:t.title})):
      options.map(o=>({id:o.label,label:o.label}))
    const choose=(id:string,next=field.options)=>{
      if(field.kind==='multiple')change(selected.includes(id)?selected.filter(v=>v!==id):[...selected,id],next)
      else {change(id,next);close()}
    }
    const add=()=>{
      const label=query.trim()
      if(!label||!select)return
      choose(label,options.some(o=>o.label===label)?options:[...options,{label,color:colors[options.length%colors.length]}])
      setQuery('')
    }
    return <div className="bt-options">
      <input autoFocus placeholder={select?'搜索或创建选项':'搜索'} value={query} onChange={e=>setQuery(e.target.value)}
        onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing)add()}}/>
      {items.filter(o=>o.label.includes(query)).map(({id,label})=>{
        const color=options.find(o=>o.label===label)?.color
        return <div className="bt-option" key={id}>
          <button onClick={()=>choose(id)}><span className="bt-chip" style={{background:color}}>{label}</span>{selected.includes(id)&&<Check size={13}/>}</button>
          {select&&<input type="color" title="更改选项颜色" value={color}
            onChange={e=>update({options:options.map(o=>o.label===label?{...o,color:e.target.value}:o)})}/>}
        </div>
      })}
      {select&&query.trim()&&!items.some(o=>o.label===query.trim())&&<button onClick={add}><Plus size={14}/>新建「{query}」</button>}
      <button onClick={()=>{change('');close()}}>清除选择</button>
    </div>
  }
  return <input className="bt-input" autoFocus type={field.kind==='date'?'date':field.kind==='number'?'number':'text'}
    defaultValue={initial??String(value)} onFocus={e=>{
      if(field.kind==='date'&&navigator.userActivation.isActive)e.target.showPicker()
      else if(initial===undefined)e.target.select()
    }} onChange={e=>change(coerce(field,e.target.value))}/>
}
