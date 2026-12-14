import { useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarCheck2,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Search,
  Table2,
  X,
} from 'lucide-react';
import { useAssistant } from '../context/AssistantContext';

export function GlobalSearchModal() {
  const { state, isSearchOpen, setSearchOpen, navigate } = useAssistant();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const {openContactDrawer}=useAssistant()
  type Result=Awaited<ReturnType<typeof window.assistant.search>>[number]
  const [results,setResults]=useState<Result[]>([])
  useEffect(()=>{
    if(!isSearchOpen)return
    const prior=document.activeElement as HTMLElement|null
    const selection=window.getSelection()
    const range=selection?.rangeCount?selection.getRangeAt(0).cloneRange():null
    inputRef.current?.focus()
    return ()=>{
      prior?.focus({preventScroll:true})
      if(selection&&range?.startContainer.isConnected){selection.removeAllRanges();selection.addRange(range)}
      setQuery('')
    }
  },[isSearchOpen])
  useEffect(()=>{
    let live=true
    if(!query.trim())setResults([])
    else void window.assistant.search(query).then(r=>{if(live)setResults(r)})
    return ()=>{live=false}
  },[query])
  const formalResults=results.filter(h=>h.curation_tier==='LINKED_EVIDENCE')
  const raw=results.filter(h=>h.curation_tier==='RAW_STREAM')
  const label:Record<string,string>={RECORD:'记录',DOCUMENT:'文档',PROJECT:'项目',REMINDER:'待办',DECISION:'决定',CONTACT:'人脉',INVENTORY:'库存',BILL:'账单',COMMITMENT:'承诺'}
  function hit(r:Result){
    return <button key={r.kind+r.uid} className="entry hit truncate" onClick={()=>{
      setSearchOpen(false)
      if(r.kind==='PROJECT'||r.kind==='DECISION') navigate({type:'project',projectId:r.projectId??r.uid},r.uid)
      else if(r.kind==='CONTACT')openContactDrawer(r.uid)
      else if(r.kind==='DOCUMENT'){
        const f=state.files.find(f=>f.path===r.uid)
        if(f)navigate({type:'file',fileId:f.id})
      } else if(r.kind==='COMMITMENT')navigate({type:'commitments'},r.uid)
      else if(r.kind==='RECORD')navigate({type:'stream'},r.uid)
      else if(r.kind==='REMINDER')navigate({type:'today'},r.uid)
      else navigate({type:'ledger'},r.uid)
    }}><small className="text-[#137660] mr-2">{label[r.kind]}</small>{r.body}</button>
  }
  if (!isSearchOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C211E]/35 backdrop-blur-[1px] flex items-start justify-center pt-[10vh] px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setSearchOpen(false);
      }}
    >
      <div className="w-full max-w-[660px] bg-white rounded-xl border border-[#DCE0D8] shadow-2xl overflow-hidden flex flex-col max-h-[74vh]">
        {/* Search Input Header */}
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#E5E7E2]">
          <Search className="w-4 h-4 text-[#137660] shrink-0" />
          <input
            ref={inputRef}
            type="text" maxLength={250} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing)document.querySelector<HTMLButtonElement>('.hit')?.click()}}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索正式文档、项目、有效决定、待办、人脉、库存、账单与手机记录…"
            className="flex-1 text-[14px] text-[#1C211E] placeholder:text-[#8E9892] outline-none bg-transparent"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="p-1 text-[#7B857F] hover:text-[#1C211E] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          <kbd>Esc</kbd>
        </div>

        {/* Two-tier Results */}
        <div className="overflow-y-auto flex-1 divide-y divide-[#ECEFE9]">
          {/* Tier 1: Formal Workspace & Verified Evidence */}
          <div className="p-2.5">
            <div className="px-2 py-1 flex items-center justify-between text-[11.5px] text-[#6B7670]">
              <span className="font-medium text-[#137660]">
                正式资料与已挂接凭证（高信噪比优先）
              </span>
              <span className="font-mono tabular-nums">{formalResults.length} 条</span>
            </div>

            {formalResults.map(hit)}
            {!results.length&&<div className="p-4 text-center text-xs text-[#7B857F]">{query?'没有找到相关内容':'搜索文档、项目、待办、人脉、往来、库存或账单'}</div>}
          </div>
          {!!raw.length&&<details className="p-4 text-xs text-[#6B7670]"><summary className="cursor-pointer">手机原始记录流 (RAW_STREAM) · {raw.length}</summary>{raw.map(hit)}</details>}
        </div></div></div>
  )
}
