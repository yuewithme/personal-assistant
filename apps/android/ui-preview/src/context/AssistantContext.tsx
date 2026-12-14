import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { seed } from '../data/seedData'
import { finish } from '../data/actions'
import type { Library, Page, ScenarioId, ScreenshotAsset, Sheet } from '../types/assistant'

function connect() {
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('assistant-mobile-preview',1)
    request.onupgradeneeded=()=>request.result.createObjectStore('library')
    request.onerror=()=>reject(request.error)
    request.onsuccess=()=>resolve(request.result)
  })
}

type Toast={text:string,undo?:()=>void}
function useAssistant(initial:Library,store?:IDBDatabase){
  const [db,setDb]=useState(initial)
  const latest=useRef(db)
  const [page,setPage]=useState<Page>({tab:'今天'})
  const [sheet,open]=useState<Sheet|null>(null)
  const [scenario,setScenario]=useState<ScenarioId>('App')
  const [light,show]=useState<{assets:ScreenshotAsset[],index:number}|null>(null)
  const [next,setNext]=useState<string>()
  const [toast,setToast]=useState<Toast>()
  const [draft,setDraft]=useState('')
  const bar=useRef<HTMLInputElement>(null)

  function say(text:string,undo?:()=>void){setToast({text,undo})}
  useEffect(()=>{
    if(!toast)return
    const timer=setTimeout(()=>setToast(undefined),toast.undo?5000:2400)
    return ()=>clearTimeout(timer)
  },[toast])
  function update(change:(data:Library)=>void){
    const data=structuredClone(latest.current)
    change(data)
    latest.current=data
    setDb(data)
    if(!store)return
    const tx=store.transaction('library','readwrite')
    tx.onabort=()=>say('浏览器空间不足，本次修改仅在当前页保留')
    tx.objectStore('library').put(data,'current')
  }
  function switchTo(s:ScenarioId){open(null);show(null);setNext(undefined);setScenario(s)}
  function go(p:Page){
    switchTo('App')
    setPage(p)
  }
  function remove(id:string){
    update(data=>data.removed.push(id))
    open(null)
    say('已移入回收站',()=>{
      update(data=>{data.removed=data.removed.filter(x=>x!==id)})
      setToast(undefined)
    })
  }
  function complete(id:string){
    const t=db.todos.find(t=>t.id===id)
    if(!t||db.removed.includes(id))return
    if(t.forks?.length){open({kind:'待办',id});return}
    update(data=>finish(data,id,!t.completed))
    const linked=db.projects.some(p=>p.steps.some(s=>s.reminderId===id&&s.status==='current'))
    const inView=scenario==='App'&&(page.tab==='今天'||page.project===t.projectId&&page.section==='步骤进度')
    setNext(!t.completed&&linked&&inView?id:undefined)
    open(null)
    if(!linked||t.completed||!inView)say(t.completed?'已恢复待办':'已办结')
  }
  return {db,update,page,go,sheet,open,scenario,switchTo,light,show,next,setNext,toast,say,complete,remove,draft,setDraft,bar}
}

const Context=createContext<ReturnType<typeof useAssistant>|null>(null)
export const useApp=()=>useContext(Context)!

function Ready({children,initial,store}:{children:ReactNode,initial:Library,store?:IDBDatabase}){
  const value=useAssistant(initial,store)
  return <Context.Provider value={value}>{children}</Context.Provider>
}

export function AssistantProvider({children}:{children:ReactNode}){
  const [local,setLocal]=useState<{initial:Library,store?:IDBDatabase}>()
  useEffect(()=>{
    const fallback=()=>setLocal({initial:seed()})
    connect().then(store=>{
      const load=store.transaction('library').objectStore('library').get('current')
      load.onsuccess=()=>setLocal({store,initial:load.result??seed()})
      load.onerror=fallback
    }).catch(fallback)
  },[])
  return local?<Ready {...local}>{children}</Ready>:null
}
