import { useEffect } from 'react'
import { CalendarDays, ChevronLeft, FolderOpen, Inbox, Search, Wallet } from 'lucide-react'
import { AssistantProvider, useApp } from './context/AssistantContext'
import { PhoneFrame } from './components/PhoneFrame'
import { CaptureBar, VoiceRecorder } from './components/QuickCaptureSheet'
import LocalSearchModal from './components/LocalSearchModal'
import { ScreenshotLightbox } from './components/SimulatedScreenshots'
import TodayView, { TaskDrawer } from './views/TodayView'
import RecordsView, { Assign, RecordDrawer } from './views/RecordsView'
import LibraryView, { AppendBar, AppendDrawer, BaseDrawer } from './views/LibraryView'
import ManagerView, { Detail } from './views/ManagerView'
import { Connection } from './views/DiagnosticsScenario'
import Widget from './views/GlanceWidgetScenario'
import QuickTile from './views/QuickTileScenario'
import Alarm from './views/AlarmLockscreenScenario'
import type { MainTabId } from './types/assistant'

const tabs={'今天':CalendarDays,'收集流':Inbox,'资料':FolderOpen,'管家':Wallet}
const views={'今天':TodayView,'收集流':RecordsView,'资料':LibraryView,'管家':ManagerView}

function Home(){
  const {db,page,go,open}=useApp()
  const file=db.files.find(f=>f.id===page.file)
  const project=db.projects.find(p=>p.id===page.project)
  const View=views[page.tab]
  const healthy=db.connected&&Object.values(db.permissions).every(Boolean)
  return <>
    <header className="top">
      {(file||project)&&<button className="icon" aria-label="返回" onClick={()=>go(file&&project?{tab:'资料',project:project.id,section:'项目资料'}:{tab:'资料'})}><ChevronLeft/></button>}
      <h1 className={'truncate '+(file||project?'detail':'')}>{file?.name??project?.name??page.tab}</h1>
      {page.tab==='今天'&&<small>{new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'short'})}</small>}
      <button className="icon searchbtn" aria-label="搜索" onClick={()=>open({kind:'搜索'})}><Search/></button>
      <button className="icon connection" aria-label="连接与权限" onClick={()=>open({kind:'连接'})}><i className={healthy?'':'warn'}/></button>
    </header>
    <section className={'scroll '+(file?.kind==='md'?'paper':'')} key={[page.tab,page.file,page.project].join('/')}>
      <View/>
    </section>
    <footer>
      {file?.kind==='md'?<AppendBar id={file.id}/>:<CaptureBar/>}
      <nav>{(Object.keys(tabs) as MainTabId[]).map(tab=>{
        const Icon=tabs[tab]
        return <button key={tab} aria-pressed={page.tab===tab} onClick={()=>go({tab})}><Icon/>{tab}</button>
      })}</nav>
    </footer>
  </>
}

function Overlay(){
  const {sheet:s}=useApp()
  if(!s)return null
  switch(s.kind){
    case '连接':return <Connection/>
    case '搜索':return <LocalSearchModal/>
    case '录音':return <VoiceRecorder/>
    case '待办':case '改期':return <TaskDrawer id={s.id} edit={s.kind==='改期'}/>
    case '追加':case '记录':case '派生':return <RecordDrawer id={s.id} kind={s.kind}/>
    case '归属':return <Assign id={s.id} target={s.target}/>
    case '文末':return <AppendDrawer id={s.id}/>
    case '状态':case '表格记录':return <BaseDrawer id={s.id} row={s.row} status={s.kind==='状态'}/>
    case '名片':case '往来':case '账单':case '物品':return <Detail id={s.id} kind={s.kind}/>
  }
}

function Screen(){
  const {scenario,light,show,open,sheet}=useApp()
  useEffect(()=>{
    function close(e:KeyboardEvent){
      if(e.key==='Escape')light?show(null):open(null)
    }
    window.addEventListener('keydown',close)
    return ()=>window.removeEventListener('keydown',close)
  },[light,open,show])
  const Scene={App:Home,'小组件':Widget,'截屏浮层':QuickTile,'通知':Alarm}[scenario]
  return <PhoneFrame><Scene/><Overlay key={sheet?.kind}/>
    {light&&<ScreenshotLightbox assets={light.assets} initialIndex={light.index} onClose={()=>show(null)}/>}
  </PhoneFrame>
}
export default function App(){return <AssistantProvider><Screen/></AssistantProvider>}
