import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BellOff,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  ChevronRight,
  Clock,
  CloudSun,
  CornerDownLeft,
  Edit3,
  FileText,
  FolderKanban,
  GitCompare,
  Navigation,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Scissors,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { useAssistant } from '../context/AssistantContext';
import {useEffect} from 'react'
import {visibleTodos} from '../services/assistantService'
import {dateKey,dayAfter,clock,categories,classify,type Category} from '../../shared'
import { PhoneReceiptStatus, TodoItem } from '../types/assistant';

type TodoFilterTab = 'today'|'all'|'unscheduled'|'low_20m'|'deep_work'

type TodaySubPage =
  | { kind: 'root' }
  | { kind: 'todo'; todoId: string };

function ReceiptBadge({
  status,
  label,
  onClickPermission,
}: {
  status: PhoneReceiptStatus;
  label: string;
  onClickPermission: () => void;
}) {
  if (status === 'exact') {
    return (
      <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#137660] bg-[#EBF5F2] px-2 py-0.5 rounded tabular-nums shrink-0">
        <CheckCircle2 className="w-3 h-3 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  if (status === 'pending_sync') {
    return (
      <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#9A5B13] bg-[#FDF6E7] px-2 py-0.5 rounded tabular-nums shrink-0">
        <Clock className="w-3 h-3 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  if (status === 'approx_degraded') {
    return (
      <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#B35B1A] bg-[#FFF4EB] px-2 py-0.5 rounded tabular-nums shrink-0">
        <AlertTriangle className="w-3 h-3 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  if (status === 'permission_denied') {
    return (
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onClickPermission();
        }}
        className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#B43832] bg-[#FDF0EF] px-2 py-0.5 rounded hover:bg-[#FCE3E1] transition-colors cursor-pointer shrink-0"
      >
        <BellOff className="w-3 h-3 shrink-0" />
        <span>{label}</span>
      </button>
    );
  }
  if (status === 'fired_dismissed') {
    return (
      <span className="inline-flex items-center gap-1 text-[11.5px] font-medium text-[#35547A] bg-[#EEF3F9] px-2 py-0.5 rounded shrink-0">
        <Clock className="w-3 h-3 shrink-0" />
        <span>{label}</span>
      </span>
    );
  }
  return <span className="text-[11.5px] text-[#7B857F] shrink-0">{label}</span>;
}

export function TodayView() {
  const {
    state,
    navigate,
    highlightId,
    addTodo,
    updateTodo,
    toggleTodo,
    deleteTodo,
    deferTodoToTomorrow,
    splitTodoQuick,
    shift,tonight,intake,refresh,adoptDraftToProject,archiveDraft,resolveCandidatePair,acknowledgeContract,markSubscriptionHandled,
    openContextMenu,
    showToast,
  } = useAssistant();

  const [subPage, setSubPage] = useState<TodaySubPage>({ kind: 'root' });
  const [editingTodo, setEditingTodo] = useState<TodoItem | null>(null);
  const [inlineEditingTodo, setInlineEditingTodo] = useState<TodoItem | null>(null);
  const [showInlineAddTodo, setShowInlineAddTodo] = useState(false);
  const [inlineNewTodo, setInlineNewTodo] = useState({
    title: '',
    dateStr:dateKey(),
    eventTime: '',
    projectId: '',
    note: '',
  });
  const [composerText, setComposerText] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [chosenAmbiguousTime, setChosenAmbiguousTime] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<TodoFilterTab>('today');
  const today=dateKey()
  const [selection,setSelectedDateStr]=useState('')
  const selectedDateStr=selection||today
  useEffect(()=>setSelectedDateStr(''),[today])
  const first=new Date(selectedDateStr.slice(0,7)+'-01T12:00:00')
  const days=Array.from({length:new Date(first.getFullYear(),first.getMonth()+1,0).getDate()},(_,i)=>({
    day:i+1,dateStr:dayAfter(dateKey(+first),i),tag:''}))
  useEffect(()=>{if(highlightId){setSubPage({kind:'todo',todoId:highlightId})}},[highlightId])
  const [rightRailOpen, setRightRailOpen] = useState(true);

  const [manual,pick]=useState<Category>()
  const category=manual??classify(composerText)
  const [result,preview]=useState<Awaited<ReturnType<typeof window.assistant.preview>>>()
  useEffect(()=>{
    let active=true
    preview(undefined)
    if(composerText) void window.assistant.preview(composerText).then(x=>{if(active)preview(x)})
    return ()=>{active=false}
  },[composerText])
  const parsed={
    hasAmbiguousTime:result?.needsClarification&&['reminder','commitment'].includes(category),
    ambiguousPrompt:'请选择具体钟点',ambiguousOptions:result?.needsClarification&&result.slot==='MORNING'?['07:00','08:00','09:00']:
      result?.needsClarification&&result.slot==='AFTERNOON'?['13:00','14:00','16:00']:['18:00','20:00','21:00'],
    eventDateLabel:result&&!result.needsClarification&&result.event_time_ms?dateKey(result.event_time_ms):'',
    eventTime:result&&!result.needsClarification&&result.event_time_ms?clock(result.event_time_ms):'',
    remindTime:result&&!result.needsClarification&&result.notify_time_ms?clock(result.notify_time_ms):'',
    cleanedTitle:result&&!result.needsClarification?result.title:composerText
  }
  const effectiveProjectId=selectedProjectId
  const handleSubmitComposer=async(time?:string)=>{
    if(!composerText.trim())return
    const text=composerText+(time?' '+time:'')
    const target=state.projects.find(p=>p.id===selectedProjectId)
    await intake({mode:'reminder',category,text,target:target&&{kind:'project',id:target.id,name:target.name},
      energy:/深潜|专注|写方案|研究|设计/.test(text)?'deep_work':/分钟|顺手|拿快递|电话/.test(text)?'low_20m':'normal'})
    if(category==='reminder')setFilterTab(!parsed.eventTime&&!time?'unscheduled':parsed.eventDateLabel===today?'today':'all')
    setComposerText('');setChosenAmbiguousTime(null);pick(undefined)
  }
  const pendingDecisions=state.decisions
  const filteredTodos=visibleTodos(state.todos,filterTab,selectedDateStr,today)
  const finished=state.todos.filter(t=>t.completed&&t.completedOn===today)
  const handleInlineAddTodo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inlineNewTodo.title.trim()) return;
    const proj = state.projects.find((p) => p.id === inlineNewTodo.projectId);
    const hasTime = Boolean(inlineNewTodo.eventTime.trim());
    const dateVal = filterTab === 'unscheduled' ? '' : inlineNewTodo.dateStr;
    addTodo({
      title: inlineNewTodo.title.trim(),
      dateStr: dateVal,
      eventTime: hasTime ? inlineNewTodo.eventTime.trim() : undefined,
      remindTime: hasTime ? inlineNewTodo.eventTime.trim() : undefined,
      receiptStatus:'pending_sync',receiptLabel:'',
      energy: 'low_20m',
      projectId: proj?.id,
      projectName: proj?.name,
      note: inlineNewTodo.note.trim() || undefined,
    });
    setInlineNewTodo({
      title: '',
      dateStr: selectedDateStr,
      eventTime: '',
      projectId: '',
      note: '',
    });
    setShowInlineAddTodo(false);
  };

  const todoDatesSet = useMemo(
    () => new Set(state.todos.filter((t) => !t.completed && t.dateStr).map((t) => t.dateStr)),
    [state.todos]
  );

  if (subPage.kind === 'todo') {
    const todo = state.todos.find((t) => t.id === subPage.todoId);
    if (!todo) {
      return (
        <div className="p-8 text-center">
          <button
            type="button"
            onClick={() => setSubPage({ kind: 'root' })}
            className="text-[13px] text-[#137660] hover:underline cursor-pointer"
          >
            ← 返回今天指挥台
          </button>
        </div>
      );
    }

    return (
      <div className="h-full overflow-y-auto px-6 py-6">
        <div className="max-w-[740px] mx-auto space-y-5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setEditingTodo(null);
                setSubPage({ kind: 'root' });
              }}
              className="inline-flex items-center gap-1.5 text-[13px] text-[#5B6660] hover:text-[#137660] cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>返回今天</span>
              <span className="text-[#C6CDC4]">/</span>
              <span className="text-[#1C211E] font-medium">待办与跨端回执详情</span>
            </button>

            <button
              type="button"
              onClick={() =>
                setEditingTodo(editingTodo?.id === todo.id ? null : { ...todo })
              }
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#DCE0D8] bg-white text-[12px] text-[#454E49] hover:border-[#137660] hover:text-[#137660] cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span>{editingTodo?.id === todo.id ? '取消编辑' : '编辑待办'}</span>
            </button>
          </div>

          {editingTodo?.id === todo.id && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!editingTodo.title.trim()) return;
                updateTodo(todo.id, {
                  title: editingTodo.title.trim(),
                  dateStr: editingTodo.dateStr,
                  eventTime: editingTodo.eventTime || undefined,
                  remindTime: editingTodo.remindTime || undefined,
                  note: editingTodo.note || undefined,
                  projectId: editingTodo.projectId || undefined,
                });
                setEditingTodo(null);
              }}
              className="bg-white rounded-xl border border-[#137660]/40 p-5 space-y-3.5"
            >
              <div className="text-[13.5px] font-semibold text-[#1C211E]">修改待办安排</div>
              <div>
                <label className="block text-[11.5px] text-[#6B7670] mb-1">待办标题</label>
                <input
                  required
                  value={editingTodo.title}
                  onChange={(e) => setEditingTodo({ ...editingTodo, title: e.target.value })}
                  className="w-full h-9 px-3 rounded-lg border border-[#DCE0D8] text-[13px] outline-none focus:border-[#137660]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[11.5px] text-[#6B7670] mb-1">日期</label>
                  <input
                    type="date"
                    value={editingTodo.dateStr}
                    onChange={(e) => setEditingTodo({ ...editingTodo, dateStr: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] font-mono outline-none focus:border-[#137660]"
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] text-[#6B7670] mb-1">正事时间</label>
                  <input
                    value={editingTodo.eventTime ?? ''}
                    onChange={(e) => setEditingTodo({ ...editingTodo, eventTime: e.target.value })}
                    placeholder="如 15:00"
                    className="w-full h-9 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] font-mono outline-none focus:border-[#137660]"
                  />
                </div>
                <div>
                  <label className="block text-[11.5px] text-[#6B7670] mb-1">关联项目</label>
                  <select
                    value={editingTodo.projectId ?? ''}
                    onChange={(e) => setEditingTodo({ ...editingTodo, projectId: e.target.value })}
                    className="w-full h-9 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] bg-white"
                  >
                    <option value="">不关联项目</option>
                    {state.projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-[11.5px] text-[#6B7670] mb-1">补充备注</label>
                <textarea
                  rows={2}
                  value={editingTodo.note ?? ''}
                  onChange={(e) => setEditingTodo({ ...editingTodo, note: e.target.value })}
                  placeholder="补充地点、注意事项或背景说明"
                  className="w-full p-2.5 rounded-lg border border-[#DCE0D8] text-[13px] outline-none focus:border-[#137660]"
                />
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingTodo(null)}
                  className="px-3 py-1.5 rounded-lg border border-[#DCE0D8] text-[12px] text-[#5B6660] cursor-pointer"
                >
                  取消
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-lg bg-[#137660] text-white text-[12px] font-medium cursor-pointer"
                >
                  保存修改
                </button>
              </div>
            </form>
          )}

          <div className="bg-white rounded-xl border border-[#E5E7E2] p-6 space-y-5">
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-[12px] text-[#737E78] font-mono tabular-nums">
                  <span>{todo.dateStr || '待安排（无具体钟点）'}</span>
                  {todo.eventTime && (
                    <>
                      <span>·</span>
                      <span>正事时间 {todo.eventTime}</span>
                    </>
                  )}
                </div>
                <h1
                  className={`text-[19px] font-semibold ${
                    todo.completed ? 'line-through text-[#8E9892]' : 'text-[#1C211E]'
                  }`}
                >
                  {todo.title}
                </h1>
              </div>

              <button
                type="button"
                onClick={() => toggleTodo(todo.id)}
                className={`px-3.5 py-1.5 rounded-lg border text-[12.5px] font-medium cursor-pointer shrink-0 ${
                  todo.completed
                    ? 'bg-[#EBF5F2] border-[#C4E0D8] text-[#137660]'
                    : 'bg-[#137660] border-[#137660] text-white hover:bg-[#0F6250]'
                }`}
              >
                {todo.completed ? '✓ 已完成' : '标记完成'}
              </button>
            </div>

            <div className="p-3.5 rounded-lg bg-[#FAFBF9] border border-[#E5E7E2] flex flex-wrap items-center justify-between gap-2">
              <span className="text-[12.5px] text-[#515B55]">{window.assistant.web?'网页版待办':'手机端真实排程回执'}</span>
              <ReceiptBadge
                status={todo.receiptStatus}
                label={todo.receiptLabel}
                onClickPermission={() => navigate({ type: 'devices' })}
              />
            </div>

            {todo.note && (
              <div className="text-[13.5px] text-[#3F4843] leading-relaxed">{todo.note}</div>
            )}

            {todo.anchorQuote && (
              <div className="p-3 rounded-lg bg-[#F5F7F3] text-[12.5px] text-[#454E49]">
                文档划词锚点：“{todo.anchorQuote}”
              </div>
            )}

            {/* Provenance Jump Links */}
            <div className="pt-4 border-t border-[#ECEFE9] space-y-2.5">
              <div className="text-[12px] font-medium text-[#737E78]">关联上下文与原件溯源</div>
              <div className="flex flex-wrap gap-2">
                {todo.projectId && todo.projectName && (
                  <button
                    type="button"
                    onClick={() => navigate({ type: 'project', projectId: todo.projectId! })}
                    className="px-3 py-1.5 rounded-lg bg-[#F7F8F6] border border-[#DCE0D8] hover:border-[#137660] hover:text-[#137660] text-[12.5px] flex items-center gap-1.5 cursor-pointer"
                  >
                    <FolderKanban className="w-3.5 h-3.5 text-[#137660]" />
                    <span>所属项目：{todo.projectName}</span>
                  </button>
                )}
                {todo.documentId && todo.documentTitle && (
                  <button
                    type="button"
                    onClick={() => navigate({ type: 'file', fileId: todo.documentId! })}
                    className="px-3 py-1.5 rounded-lg bg-[#F7F8F6] border border-[#DCE0D8] hover:border-[#137660] hover:text-[#137660] text-[12.5px] flex items-center gap-1.5 cursor-pointer"
                  >
                    <FileText className="w-3.5 h-3.5" />
                    <span>打开来源文档：{todo.documentTitle}</span>
                  </button>
                )}
                {todo.streamItemId&&<button className="chip" onClick={()=>navigate({type:'stream'},todo.streamItemId)}>原始记录</button>}
              </div>
            </div>

            <div className="pt-4 border-t border-[#ECEFE9] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => deferTodoToTomorrow(todo.id)}
                  className="px-3 py-1.5 rounded-md border border-[#DCE0D8] text-[12.5px] text-[#454E49] hover:border-[#137660] cursor-pointer"
                >
                  顺延至明天
                </button>
                <button
                  type="button"
                  onClick={() => splitTodoQuick(todo.id)}
                  className="px-3 py-1.5 rounded-md border border-[#DCE0D8] text-[12.5px] text-[#454E49] hover:border-[#137660] cursor-pointer"
                >
                  拆成 10 分钟第一步
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  deleteTodo(todo.id);
                  setSubPage({ kind: 'root' });
                }}
                className="px-3 py-1.5 rounded-md text-[12.5px] text-[#B43832] hover:bg-[#FDF0EF] cursor-pointer"
              >
                移除该待办
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // =========================================================================
  // LAYER 1: Clean, Airy Today Command Desk Overview
  // =========================================================================
  return (
    <div className="h-full overflow-y-auto px-6 py-6">
      <div
        className={`mx-auto grid grid-cols-1 gap-6 items-start ${
          rightRailOpen ? 'max-w-[1160px] lg:grid-cols-[minmax(0,1fr)_284px]' : 'max-w-[820px]'
        }`}
      >
        {/* Main Column */}
        <div className="space-y-6 min-w-0">
          {/* 1. Calm Morning Header (Unboxed editorial typography) */}
          <header className="flex items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-baseline gap-2.5">
                <h1 className="text-[22px] font-semibold tracking-tight text-[#1C211E]">
                  {new Date().toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'short'})}
                </h1>
              </div>
              <p className="mt-1.5 text-[13.5px] text-[#515B55] leading-relaxed">
                今天有 {state.todos.filter(t=>!t.completed&&t.dateStr===today).length} 项安排、{pendingDecisions.length} 项等你拍板。
              </p>
            </div>

            <button
              type="button"
              onClick={() => setRightRailOpen((v) => !v)}
              title={rightRailOpen ? '收起右侧月历与速记栏' : '展开右侧月历与速记栏'}
              className="hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-[#E2E6DF] bg-white text-[12px] text-[#636E68] hover:text-[#137660] hover:border-[#C4E0D8] transition-colors cursor-pointer shrink-0"
            >
              {rightRailOpen ? (
                <>
                  <PanelRightClose className="w-3.5 h-3.5" />
                  <span>专注列表</span>
                </>
              ) : (
                <>
                  <PanelRightOpen className="w-3.5 h-3.5" />
                  <span>月历与速记</span>
                </>
              )}
            </button>
          </header>

          {/* 2. Single-Line Natural Language Composer */}
          <section className="bg-white rounded-xl border border-[#DCE0D8] px-4 py-3">
            <div className="flex items-center gap-2.5">
              <input
                type="text"
                value={composerText}
                onChange={(e) => {
                  setComposerText(e.target.value);
                  setChosenAmbiguousTime(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing && !parsed.hasAmbiguousTime) {
                    e.preventDefault();
                    handleSubmitComposer();
                  }
                }}
                placeholder="一句话交代事情，如：明天下午三点给张师傅打电话，提前二十分钟叫我…"
                className="flex-1 text-[14px] text-[#1C211E] placeholder:text-[#8E9892] outline-none bg-transparent py-0.5"
              />
              <button
                type="button"
                disabled={!composerText.trim() || (parsed.hasAmbiguousTime && !chosenAmbiguousTime)}
                onClick={() => handleSubmitComposer()}
                className="px-3.5 py-1.5 rounded-lg bg-[#137660] hover:bg-[#0F6250] disabled:bg-[#C6D5D0] text-white text-[12.5px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer disabled:cursor-not-allowed shrink-0"
              >
                <span>交代</span>
                <CornerDownLeft className="w-3.5 h-3.5" />
              </button>
            </div>

            {composerText.trim() ? (
              <div className="mt-3 pt-3 border-t border-[#ECEFE9]">
                <div className="mb-2">{(Object.keys(categories) as Category[]).map(k=><button key={k} className={'chip '+(category===k?'chosen':'')} onClick={()=>pick(k)}>{categories[k]}</button>)}</div>
                {parsed.hasAmbiguousTime ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-[#FDF6E7]/75 border border-[#F0D9A8] rounded-lg px-3 py-2">
                    <div className="flex items-center gap-2 text-[12.5px] text-[#9A5B13]">
                      <Clock className="w-3.5 h-3.5 shrink-0" />
                      <span className="font-medium">{parsed.ambiguousPrompt}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {(parsed.ambiguousOptions || []).map((opt) => (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => {
                            setChosenAmbiguousTime(opt);
                            handleSubmitComposer(opt);
                          }}
                          className="px-2.5 py-1 rounded-md bg-white border border-[#E6C687] text-[12px] font-mono tabular-nums text-[#8A5110] hover:bg-[#137660] hover:border-[#137660] hover:text-white transition-colors cursor-pointer"
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2 bg-[#F4F8F6] border border-[#D4E6DF] rounded-lg px-3 py-2 text-[12.5px]">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[#2A312D] tabular-nums">
                      {parsed.eventTime ? (
                        <>
                          <span className="text-[#137660] font-medium">
                            正事：{parsed.eventDateLabel || '今天'} {parsed.eventTime}
                          </span>
                          <span className="text-[#B8C0BA]">·</span>
                          <span className="text-[#137660] font-medium">
                            {window.assistant.web?'计划提醒时间':'手机提醒'} {parsed.remindTime}
                          </span>
                          <span className="text-[#B8C0BA]">·</span>
                        </>
                      ) : (
                        <>
                          <span className="text-[#6B7670]">{category==='reminder'?'归入待安排':categories[category]}</span>
                          <span className="text-[#B8C0BA]">·</span>
                        </>
                      )}
                      <span>标题：{parsed.cleanedTitle}</span>
                    </div>

                    <select
                      value={effectiveProjectId}
                      onChange={(e) => setSelectedProjectId(e.target.value)}
                      className="text-[12px] bg-white border border-[#D5D9D1] rounded px-2 py-0.5 text-[#1C211E] outline-none"
                    >
                      <option value="">不关联项目</option>
                      {state.projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap items-center gap-2 text-[11.5px] text-[#86918B]">
                <span>试试：</span>
                <button
                  type="button"
                  onClick={() =>
                    setComposerText('明天下午三点给张师傅打电话，提前二十分钟叫我')
                  }
                  className="hover:text-[#137660] underline decoration-[#DCE0D8] underline-offset-2 cursor-pointer"
                >
                  明天下午三点给张师傅打电话，提前二十分钟叫我
                </button>
                <span>·</span>
                <button
                  type="button"
                  onClick={() => setComposerText('明晚记得拿快递')}
                  className="hover:text-[#137660] underline decoration-[#DCE0D8] underline-offset-2 cursor-pointer"
                >
                  明晚记得拿快递
                </button>
              </div>
            )}
          </section>

          {!!pendingDecisions.length&&<section className="space-y-2">
            <h2 className="text-[14px] font-semibold">等你拍板 · {pendingDecisions.length}</h2>
            <div className="paper divide-y divide-[#ECEFE9]">{pendingDecisions.map(d=>{
              const todo=state.todos.find(t=>t.id===d.id)
              return <div className="py-2 flex flex-wrap gap-1 items-center" key={d.kind+d.id}>
                <strong className="mr-auto">{{offline_conflict:'两端离线改期冲突',draft_ready:'备料草稿',gentle_relief:'顺延多次',bill:'双证据待核',contract:'临期契约',subscription:'吃灰续费'}[d.kind]} · {d.title}</strong>
                {d.kind==='offline_conflict'&&todo&&<>
                  <div className="text-amber-700 w-full">手机当前排程 {d.phoneActiveSchedule}</div>
                  {todo.forks!.map(f=><button key={f.opId} className="chip" onClick={async()=>{await window.assistant.chooseTime(todo.id,todo.forks!.map(x=>x.opId),f.opId);await refresh()}}>
                    采用 {f.deviceId} · {new Date(f.eventTimeMs).toLocaleString()} / {clock(f.notifyTimeMs)} 提醒 {todo.scheduled===f.opId?'· 手机当前分支':''}</button>)}</>}
                {d.kind==='draft_ready'&&<><span className="w-full text-xs text-[#6B7670]">{d.summary}</span>
                  <button className="chip" onClick={()=>adoptDraftToProject(d.projectId,d.draftId)}>采纳</button><button className="chip" onClick={()=>archiveDraft(d.projectId,d.draftId)}>归档</button></>}
                {d.kind==='gentle_relief'&&<><button className="chip" onClick={()=>splitTodoQuick(d.id)}>拆成小步</button><button className="chip" onClick={()=>deleteTodo(d.id)}>暂时放下</button></>}
                {d.kind==='bill'&&<><button className="chip" onClick={()=>resolveCandidatePair(d.id,'merged')}>合并一笔</button><button className="chip" onClick={()=>resolveCandidatePair(d.id,'split')}>拆为两笔</button></>}
                {d.kind==='contract'&&<button className="chip" onClick={()=>acknowledgeContract(d.id)}>已确认</button>}
                {d.kind==='subscription'&&<button className="chip" onClick={()=>markSubscriptionHandled(d.id)}>已处理</button>}
              </div>
            })}</div></section>}

          {/* 4. Simplified Todo List with Direct Inline Create / Edit / Delete */}
          <section className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1 bg-[#ECEFE9] p-1 rounded-lg">
                {[
                  {
                    id: 'today' as const,
                    label:
                    selectedDateStr===today?'当日':selectedDateStr.slice(5),
                  },
                  { id: 'unscheduled' as const, label: '待安排' },
                  {id:'low_20m' as const,label:'20分钟顺手活'},
                  {id:'deep_work' as const,label:'高脑力深潜'},
                  { id: 'all' as const, label: '全部' },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterTab(tab.id)}
                    className={`px-3 py-1 rounded-md text-[12px] transition-colors cursor-pointer whitespace-nowrap ${
                      filterTab === tab.id
                        ? 'bg-white text-[#137660] font-medium shadow-2xs'
                        : 'text-[#5B6660] hover:text-[#1C211E]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  setInlineNewTodo((prev) => ({
                    ...prev,
                    dateStr: filterTab === 'unscheduled' ? '' : selectedDateStr,
                  }));
                  setShowInlineAddTodo((v) => !v);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#DCE0D8] hover:border-[#137660] text-[12px] text-[#3F4843] hover:text-[#137660] font-medium transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{showInlineAddTodo ? '收起新建' : '新增待办'}</span>
              </button>
            </div>

            {showInlineAddTodo && (
              <form
                onSubmit={handleInlineAddTodo}
                className="bg-white rounded-xl border border-[#137660]/45 p-4 space-y-2.5"
              >
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    required
                    value={inlineNewTodo.title}
                    onChange={(e) =>
                      setInlineNewTodo((d) => ({ ...d, title: e.target.value }))
                    }
                    placeholder="输入待办标题 *"
                    className="sm:col-span-2 h-8 px-2.5 rounded-lg border border-[#DCE0D8] text-[12.5px] outline-none focus:border-[#137660]"
                  />
                  <input
                    type="date"
                    value={inlineNewTodo.dateStr}
                    onChange={(e) =>
                      setInlineNewTodo((d) => ({ ...d, dateStr: e.target.value }))
                    }
                    className="h-8 px-2 rounded-lg border border-[#DCE0D8] text-[12px] font-mono outline-none focus:border-[#137660]"
                  />
                  <input
                    value={inlineNewTodo.eventTime}
                    onChange={(e) =>
                      setInlineNewTodo((d) => ({ ...d, eventTime: e.target.value }))
                    }
                    placeholder="时间（如 15:30）"
                    className="h-8 px-2.5 rounded-lg border border-[#DCE0D8] text-[12px] font-mono outline-none focus:border-[#137660]"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={inlineNewTodo.projectId}
                    onChange={(e) =>
                      setInlineNewTodo((d) => ({ ...d, projectId: e.target.value }))
                    }
                    className="h-8 px-2.5 rounded-lg border border-[#DCE0D8] text-[12px] bg-white"
                  >
                    <option value="">不关联项目</option>
                    {state.projects.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                  <input
                    value={inlineNewTodo.note}
                    onChange={(e) =>
                      setInlineNewTodo((d) => ({ ...d, note: e.target.value }))
                    }
                    placeholder="补充备注（选填）"
                    className="flex-1 min-w-[160px] h-8 px-2.5 rounded-lg border border-[#DCE0D8] text-[12px] outline-none focus:border-[#137660]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowInlineAddTodo(false)}
                    className="px-2.5 h-8 rounded-lg border border-[#DCE0D8] text-[12px] text-[#5B6660] cursor-pointer"
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 h-8 rounded-lg bg-[#137660] hover:bg-[#0F6250] text-white text-[12px] font-medium cursor-pointer"
                  >
                    添加
                  </button>
                </div>
              </form>
            )}

            <div className="bg-white rounded-xl border border-[#E5E7E2] divide-y divide-[#F0F2EE] overflow-hidden">
              {filteredTodos.length === 0 ? (
                <div className="px-6 py-10 text-center text-[13px] text-[#7B857F]">
                  当前筛选下暂无安排，点击右上角「新增待办」即可添加。
                </div>
              ) : (
                filteredTodos.map((todo: TodoItem) => {
                  const isHighlighted = highlightId === todo.id;
                  const isInlineEditing = inlineEditingTodo?.id === todo.id;

                  if (isInlineEditing && inlineEditingTodo) {
                    return (
                      <form
                        key={todo.id}
                        onSubmit={(e) => {
                          e.preventDefault();
                          if (!inlineEditingTodo.title.trim()) return;
                          updateTodo(todo.id, {
                            title: inlineEditingTodo.title.trim(),
                            dateStr: inlineEditingTodo.dateStr,
                            eventTime: inlineEditingTodo.eventTime || undefined,
                            remindTime: inlineEditingTodo.eventTime || undefined,
                            projectId: inlineEditingTodo.projectId || undefined,
                            note: inlineEditingTodo.note || undefined,
                          });
                          setInlineEditingTodo(null);
                        }}
                        className="p-4 bg-[#FAFBF9] space-y-2.5"
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                          <input
                            required
                            value={inlineEditingTodo.title}
                            onChange={(e) =>
                              setInlineEditingTodo({ ...inlineEditingTodo, title: e.target.value })
                            }
                            placeholder="待办标题"
                            className="sm:col-span-2 h-8 px-2.5 rounded border border-[#DCE0D8] text-[12.5px] bg-white outline-none focus:border-[#137660]"
                          />
                          <input
                            type="date"
                            value={inlineEditingTodo.dateStr}
                            onChange={(e) =>
                              setInlineEditingTodo({
                                ...inlineEditingTodo,
                                dateStr: e.target.value,
                              })
                            }
                            className="h-8 px-2 rounded border border-[#DCE0D8] text-[12px] font-mono bg-white"
                          />
                          <input
                            value={inlineEditingTodo.eventTime ?? ''}
                            onChange={(e) =>
                              setInlineEditingTodo({
                                ...inlineEditingTodo,
                                eventTime: e.target.value,
                              })
                            }
                            placeholder="时间（如 15:00）"
                            className="h-8 px-2.5 rounded border border-[#DCE0D8] text-[12px] font-mono bg-white outline-none focus:border-[#137660]"
                          />
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            value={inlineEditingTodo.projectId ?? ''}
                            onChange={(e) =>
                              setInlineEditingTodo({
                                ...inlineEditingTodo,
                                projectId: e.target.value,
                              })
                            }
                            className="h-8 px-2.5 rounded border border-[#DCE0D8] text-[12px] bg-white"
                          >
                            <option value="">不关联项目</option>
                            {state.projects.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                          </select>
                          <input
                            value={inlineEditingTodo.note ?? ''}
                            onChange={(e) =>
                              setInlineEditingTodo({ ...inlineEditingTodo, note: e.target.value })
                            }
                            placeholder="补充备注（选填）"
                            className="flex-1 min-w-[160px] h-8 px-2.5 rounded border border-[#DCE0D8] text-[12px] bg-white outline-none focus:border-[#137660]"
                          />
                          <button
                            type="button"
                            onClick={() => setInlineEditingTodo(null)}
                            className="px-2.5 h-8 rounded border border-[#DCE0D8] text-[12px] text-[#5B6660] bg-white cursor-pointer"
                          >
                            取消
                          </button>
                          <button
                            type="submit"
                            className="px-3 h-8 rounded bg-[#137660] text-white text-[12px] font-medium cursor-pointer"
                          >
                            保存
                          </button>
                        </div>
                      </form>
                    );
                  }

                  return (
                    <div
                      key={todo.id}
                      onClick={() => setSubPage({ kind: 'todo', todoId: todo.id })}
                      onContextMenu={(e) =>
                        openContextMenu(
                          e,
                          [
                            {
                              id: 'td-toggle',
                              label: todo.completed ? '标为未完成' : '标记已完成',
                              icon: CheckCircle2,
                              onClick: () => toggleTodo(todo.id),
                            },
                            {
                              id: 'td-edit',
                              label: '就地编辑待办',
                              icon: Edit3,
                              onClick: () => setInlineEditingTodo({ ...todo }),
                            },
                            {
                              id: 'td-detail',
                              label: '查看溯源详情',
                              icon: ArrowRight,
                              onClick: () => setSubPage({ kind: 'todo', todoId: todo.id }),
                            },
                            {
                              id: 'td-defer',
                              label: '顺延至明天',
                              icon: Clock,
                              onClick: () => deferTodoToTomorrow(todo.id),
                            },
                            {
                              id: 'td-split',
                              label: '拆成 10 分钟微步',
                              icon: Scissors,
                              onClick: () => splitTodoQuick(todo.id),
                            },
                            ...(todo.projectId
                              ? [
                                  {
                                    id: 'td-proj',
                                    label: `前往项目：${todo.projectName}`,
                                    icon: FolderKanban,
                                    dividerBefore: true,
                                    onClick: () =>
                                      navigate({ type: 'project', projectId: todo.projectId! }),
                                  },
                                ]
                              : []),
                            {
                              id: 'td-del',
                              label: '移除该待办',
                              icon: Trash2,
                              danger: true,
                              dividerBefore: true,
                              onClick: () => deleteTodo(todo.id),
                            },
                          ],
                          todo.title.slice(0, 18)
                        )
                      }
                      className={`px-4 py-3 flex items-center gap-3 hover:bg-[#FAFBF9] transition-colors cursor-pointer group ${
                        isHighlighted ? 'jump-highlight' : ''
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleTodo(todo.id);
                        }}
                        aria-label="切换完成状态"
                        className={`w-[18px] h-[18px] rounded-[5px] border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                          todo.completed
                            ? 'bg-[#137660] border-[#137660] text-white'
                            : 'border-[#C6CDC4] hover:border-[#137660] bg-white'
                        }`}
                      >
                        {todo.completed && <Check className="w-3 h-3 stroke-[2.5]" />}
                      </button>

                      <div className="min-w-0 flex-1">
                        {todo.dateStr&&todo.dateStr<today&&<div className="text-xs text-[#9A5B13]" onClick={e=>e.stopPropagation()}>前日未完 · {todo.dateStr}
                          <button className="chip" onClick={()=>shift(todo,today)}>归入今天</button>
                          <button className="chip" onClick={()=>deferTodoToTomorrow(todo.id)}>顺延</button></div>}
                        <div className="flex items-center gap-2 min-w-0">
                          {todo.eventTime && (
                            <span className="font-mono tabular-nums text-[12px] font-medium text-[#515B55] shrink-0">
                              {todo.eventTime}
                            </span>
                          )}
                          <span
                            className={`text-[13.5px] font-medium truncate ${
                              todo.completed
                                ? 'line-through text-[#94A099]'
                                : 'text-[#1C211E] group-hover:text-[#137660]'
                            }`}
                          >
                            {todo.title}
                          </span>
                        </div>

                        {(todo.projectName || todo.note) && (
                          <div className="text-[11.5px] text-[#7B857F] mt-0.5 truncate">
                            {[todo.projectName, todo.documentTitle, todo.note]
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                      </div>

                      <ReceiptBadge
                        status={todo.receiptStatus}
                        label={todo.receiptLabel}
                        onClickPermission={() => navigate({ type: 'devices' })}
                      />

                      <div
                        className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button className="chip" onClick={()=>tonight(todo)} title="选择今晚的具体钟点">今晚</button>
                        <button className="chip" onClick={()=>shift(todo,dayAfter(today,1))}>明天</button>
                        <button className="chip" onClick={()=>setInlineEditingTodo({...todo})}>改时间</button>
                        <button
                          type="button"
                          onClick={() => setInlineEditingTodo({ ...todo })}
                          title="编辑待办"
                          className="p-1.5 rounded-md text-[#86918B] hover:text-[#137660] hover:bg-[#EBF5F2] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => deleteTodo(todo.id)}
                          title="删除待办"
                          className="p-1.5 rounded-md text-[#86918B] hover:text-[#A24336] hover:bg-[#FDF2F0] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
            <details className="paper"><summary className="cursor-pointer">今日已办结 ({finished.length})</summary>
              {finished.map(t=><div key={t.id} className="entry">✓ {t.title}</div>)}</details>
          </section>
        </div>

        {/* Optional Compact Right Rail: Monthly Calendar + Live Traffic */}
        {rightRailOpen && (
          <aside className="space-y-4">
            <div className="bg-white rounded-xl border border-[#E5E7E2] p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#1C211E]">
                  <CalendarIcon className="w-3.5 h-3.5 text-[#137660]" />
              <button onClick={()=>setSelectedDateStr(dayAfter(dateKey(+first),-1))}>‹</button>
              <span>{selectedDateStr.slice(0,7)}</span>
              <button onClick={()=>setSelectedDateStr(dayAfter(dateKey(+first),days.length))}>›</button>
                </div>
                {selectedDateStr !== today && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDateStr(today);
                      setFilterTab('today');
                    }}
                    className="text-[11.5px] text-[#137660] hover:underline cursor-pointer"
                  >
                    回到今天
                  </button>
                )}
              </div>

              <div className="grid grid-cols-7 text-center text-[11px] text-[#86918B] mb-1">
                {['一', '二', '三', '四', '五', '六', '日'].map((d) => (
                  <span key={d} className="py-1">
                    {d}
                  </span>
                ))}
              </div>

              <div className="grid grid-cols-7 gap-y-0.5 text-center">
                {Array.from({length:(first.getDay()+6)%7},(_,i)=><span key={i}/>)}
                {days.map(d=>{
                  const isToday = d.dateStr === today;
                  const isSelected = d.dateStr === selectedDateStr;
                  const hasTodo = todoDatesSet.has(d.dateStr);
                  return (
                    <button
                      key={d.dateStr}
                      type="button"
                      onClick={() => {
                        setSelectedDateStr(d.dateStr);
                        setFilterTab('today');
                      }}
                      className={`relative h-8 rounded-md flex flex-col items-center justify-center transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-[#137660] text-white font-medium'
                          : isToday
                            ? 'bg-[#EBF5F2] text-[#137660] font-medium'
                            : 'hover:bg-[#F2F4F0] text-[#2A312D]'
                      }`}
                    >
                      <span className="text-[11.5px] tabular-nums leading-none">{d.day}</span>
                      {d.tag && (
                        <span
                          className={`text-[9px] leading-none mt-0.5 ${
                            isSelected
                              ? 'text-white/85'
                              : d.tag === '班'
                                ? 'text-[#9A5B13]'
                                : 'text-[#137660]'
                          }`}
                        >
                          {d.tag}
                        </span>
                      )}
                      {hasTodo && (
                        <span
                          className={`w-1 h-1 rounded-full absolute bottom-0.5 ${
                            isSelected ? 'bg-white' : 'bg-[#137660]'
                          }`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <section className="paper"><b>最近速记</b>
              {state.streamItems.filter(r=>r.sourceType==='study_note').slice(0,3).map(r=>
                <button className="entry truncate" key={r.id} onClick={()=>navigate({type:'stream'},r.id)}>{r.timestamp} · {r.spokenNote}</button>)}
              <button className="chip" onClick={()=>navigate({type:'stream'})}>查看记录流 →</button></section>
          </aside>
        )}
      </div>
    </div>
  );
}
