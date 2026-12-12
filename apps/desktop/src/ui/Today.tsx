import { useState } from 'react'
import { ArrowRight, CalendarDays, Check, ChevronLeft, ChevronRight, Circle, Clock, NotebookPen, Plus, Smartphone } from 'lucide-react'
import { api, clock, Composer, dateKey, health, mask, stamp, timeline, type View } from './common'
import type { Task } from '../shared'

function Hills() {
  return <svg className="land" viewBox="0 0 530 168" preserveAspectRatio="xMaxYMax meet" fill="none" aria-hidden>
    <defs>
      <linearGradient id="haze"><stop stopColor="white" stopOpacity="0"/><stop offset="1" stopColor="white"/></linearGradient>
      <mask id="fade"><path fill="url(#haze)" d="M0 0H250V168H0z"/><path fill="white" d="M249 0H530V168H249z"/></mask>
      <linearGradient id="ridge" x2="0.3" y2="1"><stop stopColor="#9dceba"/><stop offset="1" stopColor="#62a997"/></linearGradient>
    </defs>
    <circle cx="359" cy="72" r="38" fill="#ffcf87"/>
    <path fill="#fafffb" d="M235 75q0-9 14-10 15-26 39-5 22-4 26 15zM413 43q3-9 16-9 15-22 36 1 11-1 17 8z"/>
    <g mask="url(#fade)">
    <path fill="#c2e0d4" d="M0 151Q115 105 147 122Q195 87 233 95T326 91L369 104Q433 61 530 84V168H0"/>
    <path fill="url(#ridge)" d="M0 155Q95 83 210 119T370 124Q465 91 530 94V168H0"/>
    <path fill="#408c7a" d="M174 168Q277 117 387 137Q457 101 530 106V168"/>
    <path fill="#256a60" d="M343 168Q437 124 530 131V168"/>
    {[387,417,434,448,473,487,507,522].map((x,i)=><path key={x} transform={`translate(${x} ${148-i*3}) scale(${.42+(i%3)*.22})`}
      fill={i%2 ? '#286c5e':'#307969'} d="M-3 7h6v-14h12L7-24h5L5-40h4L0-67l-9 27h4l-7 16h5L-15-7h12z"/>)}
    </g>
    <path d="M47 136C126 145 218 47 158 54C122 60 174 119 240 53" stroke="#559a89" strokeDasharray="4 6" strokeWidth="1.7" strokeLinecap="round"/>
    <path fill="#227c6a" d="m225 41 71-25-33 57-10-22z"/><path fill="#fafefb" d="m225 41 71-25-43 35z"/>
    <path fill="#0f5a50" d="m253 51 43-35-39 44-9 7z"/>
  </svg>
}

function Month({ date, choose, times }: { date: string, choose(d: string): void, times: Set<string> }) {
  const [year, month] = date.split('-').map(Number)
  const start = new Date(year, month - 1, 1)
  const offset = (start.getDay()+6)%7
  const count = new Date(year, month, 0).getDate()
  return <div className="month panel">
    <div className="line"><b>{year} 年 {month} 月</b><div className="inline">
      <button className="icon" title="上个月" onClick={() => choose(dateKey(+new Date(year, month-2, 1)))}><ChevronLeft/></button>
      <button className="icon" title="下个月" onClick={() => choose(dateKey(+new Date(year, month, 1)))}><ChevronRight/></button></div></div>
    <div className="grid">{[...'一二三四五六日'].map(d => <small key={d}>{d}</small>)}
      {Array.from({length: Math.ceil((count+offset)/7)*7}, (_, i) => {
        const d = new Date(year, month - 1, i + 1 - offset)
        const key = dateKey(+d)
        return <button key={key} className={[key===date ? 'picked' : '', times.has(key) ? 'dot' : '',
          d.getMonth() !== month-1 ? 'other' : '', key === dateKey(Date.now()) ? 'current' : ''].join(' ')}
          onClick={() => choose(key)}>{d.getDate()}</button>
      })}
    </div>
    <button className="link homeDate" onClick={() => choose(dateKey(Date.now()))}>回到今天</button>
  </div>
}

function TaskRow({ task:t, view }: { task:Task, view:View }) {
  const { go, reveal, data } = view
  const source = data.records.find(r => r.record_uid === t.source_record_uid)
  const privateText = !!source && source.privacy_scope !== 'NORMAL'
  const active = data.projects.find(p => p.id===t.project_uid)
  const actual = t.actual_notify_time_ms
  return <div className="task" id={'task-'+t.task_uid}>
    <button className="done icon" disabled={!!t.forks.length} title="完成" onClick={() => api.complete(t.task_uid,t.latest_op_id)}><Circle/><Check/></button>
    <div className="grow"><strong>{mask(t.title, reveal, privateText)}</strong>
      <div className="meta">
        {t.event_time_ms !== null && <span><Clock/>{stamp(t.event_time_ms)}</span>}
        {active && <button onClick={()=>go(active)}>{mask(active.name,reveal)}</button>}
        {source && <button onClick={()=>go({...timeline, id:source.record_uid})}>原记录</button>}
        {t.origin && <button onClick={()=>go({kind:'doc', id:t.origin!, name:t.origin!.split('/').at(-1)!})}>来源文档</button>}
      </div>
      {t.detail_note && <p>{mask(t.detail_note, reveal, true)}</p>}
      <div className={'status '+t.state}><Smartphone/>{t.label}
        {actual !== null && ['EXACT_SCHEDULED','INEXACT_FALLBACK'].includes(t.state) && ' · '+stamp(actual)}</div>
      {t.forks.length > 0 ? <div className="conflict">
        <div>手机当前排程　{actual !== null ? stamp(actual) : '尚未确认'}</div>
        <div className="options">{t.forks.map(f => <button key={f.opId} onClick={()=>api.chooseTime(t.task_uid,t.forks.map(x=>x.opId),f.opId)}>
          <small>{f.deviceId}{f.opId===t.scheduled_op_id ? ' · 手机当前分支' : ''}</small>
          <b>{stamp(f.eventTimeMs)}</b><span>采用 · {clock(f.notifyTimeMs)} 提醒</span></button>)}</div>
      </div> : t.state==='RECORDED_UNSYNCED' && actual !== null && <small>手机仍可能按 {stamp(actual)} 响铃</small>}
    </div>
  </div>
}

export function Today({ view, focus }: { view: View, focus?: string }) {
  const { data, reveal, go } = view
  const [date, setDate] = useState(dateKey(Date.now()))
  const [filter, setFilter] = useState(focus ? '全部' : '当日')
  const times = new Set(data.tasks.flatMap(t => t.event_time_ms ? [dateKey(t.event_time_ms)] : []))
  const list = data.tasks.filter(t => filter==='全部' || (filter==='待安排' ? t.event_time_ms==null :
    !!t.forks.length || (t.state==='FIRED' && date===dateKey(Date.now())) || (t.event_time_ms !== null && dateKey(t.event_time_ms)===date)))
  const isToday = date === dateKey(Date.now())
  const current = new Date(date+'T12:00:00')
  return <div className="home">
    <div className="hero"><Hills/><div><div className="daytitle"><h1>{isToday?'今天':current.getDate()+' 日'}</h1>
      <span>{current.toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'})}</span></div>
      <p>{list.length ? '还有 '+list.length+' 件待办' : isToday ? '今天还没有安排' : '这一天还没有安排'}</p>
    </div></div>
    <div className="columns"><div className="panel agenda">
      <div className="line"><h2><CalendarDays/>待办事项</h2><div className="tabs">{['当日','全部','待安排'].map(f=>
        <button key={f} className={filter===f?'on':''} onClick={()=>setFilter(f)}>{f}</button>)}</div></div>
      <Composer saved={()=>setFilter('全部')}/>
      {list.map(t=><TaskRow key={t.task_uid} task={t} view={view}/>)}
      {!list.length && <div className="empty"><div className="sheet"><Check/><i/><i/></div>
        <h3>{filter==='待安排'?'没有待安排的事项':'待办清单是空的'}</h3>
        <p>输入一句话，或按 <kbd>Ctrl + Alt + R</kbd> 快速添加</p></div>}
      {!data.paired && <button className="connect" onClick={()=>go(health)}><Smartphone/>配对手机后可接收到点提醒 <ArrowRight/></button>}
    </div><aside><Month date={date} times={times} choose={d=>{setDate(d);setFilter('当日')}}/>
      <div className="panel clips"><div className="line"><h2><NotebookPen/>最近记录</h2>
        <button title="添加速记" className="icon" onClick={()=>api.quick('note')}><Plus/></button></div>
        {data.records.slice(0,3).map(r=><button key={r.record_uid} className="clip" onClick={()=>go({...timeline,id:r.record_uid})}>
          <span>{mask(r.raw_text||r.ocr_text||'附件',reveal,r.privacy_scope!=='NORMAL')}</span><small>{clock(r.captured_at_ms)}</small></button>)}
        {!data.records.length && <button className="shortcut" onClick={()=>api.quick('note')}>随手记一条 <kbd>Ctrl + Alt + N</kbd></button>}
      </div></aside></div>
  </div>
}
