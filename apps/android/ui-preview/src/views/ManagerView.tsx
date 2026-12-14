import { useState } from 'react'
import { ChevronRight, MapPin, Search } from 'lucide-react'
import { dateKey } from '../../../../desktop/src/shared'
import { useApp } from '../context/AssistantContext'
import { money } from '../data/actions'
import { Action, CheckBox, Drawer, Empty, Tabs } from '../components/Controls'
import { Duplicate } from './TodayView'

function Commitments(){
  const {db,open}=useApp()
  function section(title:string,direction:string){
    const items=db.commitments.filter(c=>c.direction===direction&&c.status==='open'&&!db.removed.includes(c.reminderId!))
    return <><h3>{title}</h3><div className="card list">
      {items.map(c=><div className="task" key={c.id}>
        {c.reminderId&&<CheckBox id={c.reminderId}/>}
        <button className="row" onClick={()=>open({kind:'往来',id:c.id})}>
          <span className="grow">{c.title}<small>{c.personName} · {c.dueLabel}</small></span>
        </button></div>)}
      {!items.length&&<Empty>暂无待跟进的事</Empty>}
    </div></>
  }
  return <>
    {section('我在等对方','waiting_on')}{section('我答应别人','i_owe')}
    <h3>联系人</h3>
    <div className="card list">{db.people.map((p,i)=><button className="row item" key={p.id} onClick={()=>open({kind:'名片',id:p.id})}>
      <span className={'badge tone'+(i%3)}>{p.name[0]}</span><span className="grow">{p.name}<small>{p.contactInfo}</small></span>
      <ChevronRight size={15}/></button>)}</div>
  </>
}
function Ledger(){
  const {db,open}=useApp()
  const total=db.ledgerEntries.filter(b=>b.dateStr===dateKey()&&b.type==='expense').reduce((v,b)=>v+b.amount,0)
  const pair=db.candidatePairs.find(p=>p.status==='pending')
  return <>
    <div className="focus"><small>今日支出</small><h1>{money(total)}</h1></div>
    {pair&&<div className="card"><Action onClick={()=>open({kind:'账单',id:pair.id})}>疑似同笔 · {pair.merchant.split('（')[0]} {money(pair.amount)}　合并</Action></div>}
    <h3>流水</h3>
    <div className="card list">{db.ledgerEntries.map(b=>
      <button className="row item" key={b.id} onClick={()=>open({kind:'账单',id:b.id})}>
        <span className="grow">{b.merchant}<small>{b.dateStr===dateKey()?'今天':b.dateStr} {b.time} · {b.category}</small></span>
        <span className={b.type==='refund'?'positive':''}>{b.type==='refund'?'+':''}{money(b.amount)}</span>
      </button>)}</div>
  </>
}
function Inventory(){
  const {db,open}=useApp()
  const [q,set]=useState('')
  const rows=db.inventory.filter(i=>[i.name,i.location,...i.keywords].join(' ').toLowerCase().includes(q.trim().toLowerCase()))
  return <>
    <label className="query"><Search size={17}/><input placeholder="找东西放哪了…" value={q} onChange={e=>set(e.target.value)}/></label>
    <div className="card list">{rows.map(i=><button className="row item" key={i.id} onClick={()=>open({kind:'物品',id:i.id})}>
      <span>{i.name}<small><MapPin size={13}/> {i.location}</small></span></button>)}</div>
    {!rows.length&&<Empty>没找到这件东西</Empty>}
  </>
}
export default function ManagerView(){
  const {page,go}=useApp()
  const section=page.section??'往来'
  return <>
    <Tabs value={section} items={['往来','账本','抽屉']} select={section=>go({...page,section})}/>
    {section==='往来'?<Commitments/>:section==='账本'?<Ledger/>:<Inventory/>}
  </>
}
export function Detail({id,kind}:{id:string,kind:'名片'|'往来'|'物品'|'账单'}){
  const {db,open,complete}=useApp()
  if(kind==='名片'){
    const p=db.people.find(p=>p.id===id)!
    return <Drawer title={p.name}>
      <p>{p.role}<small>{p.contactInfo}</small></p>
      {[p.resources,p.communicationPref,p.privateNote,...p.lifeHooks].filter(Boolean).map((s,i)=><p key={i}>{s}</p>)}
      {db.commitments.filter(c=>c.personId===id&&!db.removed.includes(c.reminderId!)).map(c=>
        <Action key={c.id} onClick={()=>open({kind:'往来',id:c.id})}>{c.status==='done'?'已办结 · ':''}{c.title}</Action>)}
    </Drawer>
  }
  if(kind==='往来'){
    const c=db.commitments.find(c=>c.id===id)!
    return <Drawer title={c.title}>
      <p>{c.contextNote}<small>{c.dueLabel}</small></p>
      <Action onClick={()=>open({kind:'名片',id:c.personId})}>{c.personName}</Action>
      {!!c.reminderId&&<>
        <Action onClick={()=>complete(c.reminderId!)}>{c.status==='done'?'恢复待办':'完成'}</Action>
        {c.status==='open'&&<Action onClick={()=>open({kind:'改期',id:c.reminderId!})}>改期</Action>}
      </>}
    </Drawer>
  }
  if(kind==='物品'){
    const i=db.inventory.find(i=>i.id===id)!
    return <Drawer title={i.name}><p>{i.location}</p><p>{i.quantity}<small>最近确认 · {i.lastChecked}</small></p></Drawer>
  }
  const bill=db.ledgerEntries.find(b=>b.id===id)
  const pair=db.candidatePairs.find(p=>p.status==='pending'&&(p.id===id||bill?.verified===false&&p.amount===bill.amount))
  if(pair)return <Drawer title={'疑似同一笔 · '+money(pair.amount)}>
    <p>{pair.sourceA.rawText}</p><p>{pair.sourceB.rawText}</p><Duplicate pair={pair}/>
  </Drawer>
  return <Drawer title={bill!.merchant}><p>{money(bill!.amount)} · {bill!.category}</p><p>{bill!.channel} · {bill!.dateStr} {bill!.time}</p></Drawer>
}
