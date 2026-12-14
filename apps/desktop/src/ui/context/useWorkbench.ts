import { useCallback, useEffect, useRef, useState } from 'react'
import { crmKeys, decisionsFor, emptyState, type AssistantStateSnapshot as State, type WorkChange } from '../services/assistantService'
import type { ToastNotice } from './AssistantContext'

const api=window.assistant
function diff(a:State,b:State) {
  const change:WorkChange={}
  for(const k of [...crmKeys,'files','folders','projects'] as const) {
    if(a[k]===b[k]) continue
    const before=new Map(a[k].map(x=>[x.id,x] as const))
    const rows=b[k].filter(row=>before.get(row.id)!==row)
    if(rows.length) Object.assign(change,{[k]:rows})
    if(k!=='files'&&k!=='folders'&&k!=='projects') {
      const ids=a[k].filter(row=>!b[k].some(x=>x.id===row.id)).map(x=>x.id)
      if(ids.length) (change.removed??={})[k]=ids
    }
  }
  if(a.recentFileIds!==b.recentFileIds) change.recentFileIds=b.recentFileIds
  if(a.recentProjectIds!==b.recentProjectIds) change.recentProjectIds=b.recentProjectIds
  return change
}
function reduced(a:unknown,b:unknown):boolean {
  if(a===b || !a || !b || typeof a!=='object' || typeof b!=='object') return false
  if(Array.isArray(a)&&Array.isArray(b)) {
    if(a.length>b.length)return true
    const byId=new Map(b.map(x=>[x?.id,x]))
    return a.some((v,i)=>v?.id ? !byId.has(v.id)||reduced(v,byId.get(v.id)):reduced(v,b[i]))
  }
  if('comments' in a && Object.keys(a.comments??{}).length>Object.keys(Reflect.get(b,'comments')??{}).length)return true
  return Object.keys(a).some(k=>reduced(Reflect.get(a,k),Reflect.get(b,k)))
}

export function useWorkbench(toast:(message:string,opts?:Partial<ToastNotice>)=>void) {
  const [state,render]=useState(emptyState)
  const [ready,loaded]=useState(false)
  const live=useRef(state), disk=useRef(state), timer=useRef(0), saving=useRef<Promise<void>|null>(null)
  const refresh=useCallback(async()=>{
    const next=await api.workbench()
    if(live.current!==disk.current || saving.current) {
      const files=live.current.files.map(f=>{
        const updated=next.files.find(x=>x.id===f.id)
        if(f.kind!=='md'||!updated||updated.version===f.version||updated.markdownContent===f.markdownContent) return f
        return {...f,externalDiskContent:updated.markdownContent,version:updated.version}
      })
      live.current={...live.current,files}
      render(live.current)
      return
    }
    next.decisions=decisionsFor(next)
    live.current=disk.current=next
    render(next);loaded(true)
  },[])
  const undoToast=useCallback((token:string)=>{
    toast('已移入回收站',{undoLabel:'撤销',onUndo:async()=>{await api.restore(token);await refresh();toast('已撤销删除')}})
  },[toast,refresh])
  const flush=useCallback(async function flush():Promise<void> {
    clearTimeout(timer.current)
    if(saving.current) {await saving.current;return flush()}
    const a=disk.current,b=live.current
    if(a===b) return
    if(b.files.some(f=>f.externalDiskContent!==undefined)) throw new Error('请先对照磁盘修改')
    const changes=diff(a,b)
    const removed=!!changes.removed || (['projects','people','files'] as const).some(k=>reduced(a[k],b[k]))
    const request=api.saveWork(changes,removed?diff(b,a):undefined).then(({versions,token})=>{
      for(const f of b.files) if(versions[f.id]) {
        f.version=versions[f.id]
        const current=live.current.files.find(x=>x.id===f.id)
        if(current) current.version=f.version
      }
      disk.current=b
      if(token) undoToast(token)
    })
    saving.current=request
    try {await request} catch(error) {
      saving.current=null
      await refresh()
      throw error
    } finally {saving.current=null}
    if(live.current!==b) return flush()
    await refresh()
  },[refresh,undoToast])
  const setState=useCallback((change:(s:State)=>State)=>{
    const next=change(live.current)
    if(next===live.current) return
    live.current={...next,decisions:decisionsFor(next)}
    render(live.current)
    clearTimeout(timer.current)
    timer.current=window.setTimeout(()=>void flush(),600)
  },[flush])
  useEffect(()=>{
    void refresh()
    const off=api.onNotice(n=>{if(n.type==='changed'||n.type==='file') void refresh()})
    const close=(e:BeforeUnloadEvent)=>{
      if(live.current===disk.current && !saving.current) return
      e.preventDefault()
      e.returnValue=false
      void flush().then(()=>window.close())
    }
    const fail=(e:PromiseRejectionEvent)=>{e.preventDefault();toast(String(e.reason).split('Error: ').at(-1)!)}
    const interval=setInterval(()=>{if(live.current===disk.current) void refresh()},60000)
    window.addEventListener('beforeunload',close)
    window.addEventListener('unhandledrejection',fail)
    return ()=>{off();clearInterval(interval);window.removeEventListener('beforeunload',close);window.removeEventListener('unhandledrejection',fail)}
  },[refresh,flush,toast])
  return {state,setState,flush,refresh,ready,undoToast,live}
}
