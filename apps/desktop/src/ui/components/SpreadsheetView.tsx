import { useEffect, useRef } from 'react'
import { createUniver, CommandType, defaultTheme, LocaleType, mergeLocales } from '@univerjs/presets'
import { UniverSheetsCorePreset } from '@univerjs/preset-sheets-core'
import { UniverSheetsFilterPreset } from '@univerjs/preset-sheets-filter'
import { UniverSheetsSortPreset } from '@univerjs/preset-sheets-sort'
import zh from '@univerjs/preset-sheets-core/locales/zh-CN'
import filterZh from '@univerjs/preset-sheets-filter/locales/zh-CN'
import sortZh from '@univerjs/preset-sheets-sort/locales/zh-CN'
import '@univerjs/preset-sheets-core/lib/index.css'
import '@univerjs/preset-sheets-filter/lib/index.css'
import '@univerjs/preset-sheets-sort/lib/index.css'
import { FileUp } from 'lucide-react'
import { useAssistant } from '../context/AssistantContext'
import type { WorkspaceFile } from '../types/assistant'
import './canvas.css'

export function SpreadsheetView({file}:{file:WorkspaceFile}) {
  const {saveTable,flush,refresh,navigate}=useAssistant()
  const container=useRef<HTMLDivElement>(null)
  const status=useRef<HTMLSpanElement>(null)
  const hasWorkbook=Boolean(file.workbook)
  useEffect(()=>{
    if(!file.workbook||!container.current)return
    const {univerAPI,univer}=createUniver({
      locale:LocaleType.ZH_CN,
      locales:{[LocaleType.ZH_CN]:mergeLocales(zh,filterZh,sortZh)},
      theme:{...defaultTheme,primary:{...defaultTheme.primary,500:'#3370FF',600:'#3370FF'}},
      presets:[
        UniverSheetsCorePreset({container:container.current!,formulaBar:true,footer:{statisticBar:false}}),
        UniverSheetsFilterPreset(),UniverSheetsSortPreset(),
      ],
    })
    const book=univerAPI.createWorkbook(structuredClone(file.workbook!))
    const stats=()=>{
      const range=book.getActiveRange()
      if(!range||!status.current)return
      let count=0,numbers=0,total=0
      // Avoid allocating a dense matrix for entire-column selections.
      range.forEach((_row,_column,cell)=>{
        const v=cell?.v??cell?.p?.body?.dataStream
        if(v!==null&&v!==undefined&&v!=='')count++
        if(typeof v==='number'&&cell.t!==3){numbers++;total+=v}
      })
      status.current.textContent='求和  '+Number(total.toPrecision(12))+'      平均值  '+(numbers?Number((total/numbers).toPrecision(10)):'—')+'      计数  '+count
    }
    const selection=univerAPI.addEvent(univerAPI.Event.SelectionChanged,stats)
    let pending=false,disposed=false
    const changes=book.onCommandExecuted(cmd=>{
      if(pending||cmd.type!==CommandType.MUTATION||!/^sheet(s)?[.-]/.test(cmd.id))return
      pending=true
      queueMicrotask(()=>{
        pending=false
        if(disposed)return
        saveTable(file.id,{workbook:structuredClone(book.save())})
        stats()
      })
    })
    return ()=>{disposed=true;changes.dispose();selection.dispose();univer.dispose()}
  },[file.id,hasWorkbook,saveTable])
  const load=async(source:File)=>{
    await flush()
    const id=await window.assistant.importExcel(source.name,new Uint8Array(await source.arrayBuffer()),file.folderId,file.projectId)
    await refresh()
    navigate({type:'file',fileId:id})
  }
  return <div className="suite sheet-canvas">
    <div ref={container} className="sheet-host"/>
    <div className="sheet-status">
      <label><FileUp size={15}/>导入 Excel<input type="file" hidden accept=".xlsx" onChange={e=>{
        const source=e.target.files?.[0]
        if(source)void load(source)
        e.target.value=''
      }}/></label>
      <span ref={status}>求和  0      平均值  —      计数  0</span>
    </div>
  </div>
}
