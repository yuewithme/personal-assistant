import { Check, ChevronRight, X, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useApp } from '../context/AssistantContext'

export function CheckBox({id}:{id:string}){
  const {db,complete}=useApp()
  const t=db.todos.find(t=>t.id===id)
  if(!t||db.removed.includes(id))return null
  return <button role="checkbox" aria-checked={t.completed} aria-label={t.title} className="check"
    onClick={()=>complete(id)}><span>{t.completed&&<Check size={14}/>}</span></button>
}
export function Tabs({items,value,select}:{items:string[],value:string,select:(label:string)=>void}){
  return <nav className="tabs">{items.map(i=><button key={i} aria-pressed={value===i} onClick={()=>select(i)}>{i}</button>)}</nav>
}
export function Drawer({title,children}:{title:string,children:ReactNode}){
  const {open}=useApp()
  return <div className="veil" onClick={()=>open(null)}>
    <section role="dialog" aria-label={title} className="drawer" onClick={e=>e.stopPropagation()}>
      <header><h2>{title}</h2><button className="icon" aria-label="关闭" onClick={()=>open(null)}><X/></button></header>
      {children}
    </section>
  </div>
}
export function Action({icon:Icon,children,onClick,danger}:{icon?:LucideIcon,children:ReactNode,onClick:()=>void,danger?:boolean}){
  return <button className={'action '+(danger?'danger':'')} onClick={onClick}>
    {Icon&&<Icon size={18}/>}<span>{children}</span><ChevronRight size={15}/>
  </button>
}
export function Empty({children}:{children:ReactNode}){
  return <p className="empty">{children}</p>
}
export function clickable(action:()=>void){
  return {role:'button',tabIndex:0,onClick:action,onKeyDown:(e:React.KeyboardEvent)=>{
    if(e.key==='Enter'&&e.currentTarget===e.target)action()
  }}
}
