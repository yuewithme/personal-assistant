import React, { createContext, useCallback, useContext, useEffect, useState, useRef } from 'react';
import {
  AssistantStateSnapshot,
  createNextProjectStep,
} from '../services/assistantService';
import {
  BitableRow,
  BriefEvidenceItem,
  CommitmentItem,
  ContractRadarItem,
  FileKind,
  IdleSubscription,
  InventoryItem,
  LedgerEntry,
  NavRoute,
  PersonProfile,
  PhoneStreamItem,
  ProjectStep,
  SpreadsheetSheet,
  StepOwnerMode,
  StreamSourceType,
  TodoItem,
  WorkspaceFile,
} from '../types/assistant';

import { ContextMenuItem, ContextMenuState } from '../components/ContextMenu';

export interface ToastNotice {
  id: string;
  message: string;
  undoLabel?: string;
  onUndo?: () => void;
}

export interface RenameTarget {
  kind: 'file' | 'folder' | 'project';
  id: string;
  currentName: string;
}

import { useWorkbench } from './useWorkbench'
import { dateKey, dayAfter, type FileCommand, type Capture } from '../../shared'
const api=window.assistant
type QuickKind=FileKind|'project'|'todo'|'study'|'folder'
interface AssistantContextValue {
  state: AssistantStateSnapshot;
  flush():Promise<void>;
  refresh():Promise<void>;
  undoToast(id:string):void;
  travel(step:number):void;
  manage(cmd:FileCommand):Promise<void>;
  intake(data:Capture):Promise<void>;
  tonight(todo:TodoItem):void;
  shift(todo:TodoItem, date:string,time?:string):Promise<void>;
  setProcurement(id:string,total:number,paid:number):void;
  setDocumentVersion(id:string, disk:boolean):void;
  saveEvidence(projectId:string,stepId:string,file:File):Promise<void>;

  route: NavRoute;
  navigate: (route: NavRoute, highlightId?: string) => void;
  highlightId: string | null;
  clearHighlight: () => void;
  // Shell UI states
  sidebarCollapsed: boolean;
  setSidebarCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
  sidebarWidth: number;
  setSidebarWidth: (w: number) => void;
  // Global Context Menu & Rename Modal
  contextMenu: ContextMenuState | null;
  openContextMenu: (e: React.MouseEvent, items: ContextMenuItem[], title?: string) => void;
  closeContextMenu: () => void;
  renameTarget: RenameTarget | null;
  openRenameModal: (target: RenameTarget) => void;
  closeRenameModal: () => void;
  confirmRename: (newName: string) => void;
  // Focus
  isFocusMode: boolean;
  toggleFocusMode: () => void;
  isRestTrayOpen: boolean;
  setRestTrayOpen: (v: boolean) => void;
  markRestTrayAllRead: () => void;
  // Floating overlays & drawers
  isSearchOpen: boolean;
  setSearchOpen: (v: boolean) => void;
  openCapsule: (mode?: 'reminder' | 'study') => void;
  activeContactId: string | null;
  openContactDrawer: (personId: string) => void;
  closeContactDrawer: () => void;
  quickCreateKind: QuickKind | null;
  quickCreateFolderId: string | null;
  openQuickCreate: (
    kind: QuickKind,
    folderId?: string
  ) => void;
  closeQuickCreate: () => void;
  toast: ToastNotice | null;
  showToast: (message: string, opts?: { undoLabel?: string; onUndo?: () => void }) => void;
  // Domain Actions (clean boundary for future Electron IPC)
  toggleFolder: (folderId: string) => void;
  toggleStarCurrent: () => void;
  toggleStarFile: (fileId: string) => void;
  toggleStarProject: (projectId: string) => void;
  duplicateFile: (fileId: string) => void;
  deleteFile: (fileId: string) => void;
  addTodo: (todo: Omit<TodoItem, 'id' | 'completed'>) => void;
  updateTodo: (
    todoId: string,
    patch: Partial<
      Pick<TodoItem, 'title' | 'dateStr' | 'eventTime' | 'remindTime' | 'note' | 'projectId' | 'projectName'>
    >
  ) => void;
  toggleTodo: (todoId: string) => void;
  deleteTodo: (todoId: string) => void;
  deferTodoToTomorrow: (todoId: string) => void;
  splitTodoQuick: (todoId: string) => void;
  deleteStreamItem: (streamId: string) => void;
  adoptDraftToProject: (projectId: string, draftId: string) => void;
  archiveDraft: (projectId: string, draftId: string) => void;
  advanceProjectStep: (
    projectId: string,
    payload: {
      resultNote: string;
      nextTitle: string;
      ownerMode: StepOwnerMode;
      contactId?: string;
      contactName?: string;
      followUpTime?: string;
      evidenceLabel?: string;
    }
  ) => void;
  updateProjectStep: (
    projectId: string,
    stepId: string,
    patch: Partial<Pick<ProjectStep, 'title' | 'resultNote' | 'followUpTime'>>
  ) => void;
  deleteProjectStep: (projectId: string, stepId: string) => void;
  addBriefEvidence: (projectId: string, item: Omit<BriefEvidenceItem, 'id'>) => void;
  supersedeBriefEvidence: (projectId: string, itemId: string, reason: string) => void;
  deleteBriefEvidence: (projectId: string, itemId: string) => void;
  addProjectBlocker: (projectId: string, text: string) => void;
  deleteProjectBlocker: (projectId: string, idx: number) => void;
  pauseProjectNextStep: (projectId: string, resultNote: string) => void;
  completeProject: (projectId: string) => void;
  saveDocumentMarkdown: (fileId: string, content: string) => void;
  createAnchoredTodoFromDoc: (fileId: string, quote: string) => void;
  updateBitableRow: (fileId: string, row: BitableRow, dateChanged?: boolean) => void;
  addBitableRow: (fileId: string, row: Omit<BitableRow, 'id'>) => void;
  deleteBitableRow: (fileId: string, rowId: string) => void;
  updateSpreadsheetCell: (fileId: string, sheetId: string, rowId: string, colKey: string, value: string) => void;
  saveSpreadsheetSheets: (fileId: string, sheets: SpreadsheetSheet[]) => void;
  addSpreadsheetRow: (fileId: string, sheetId: string) => void;
  deleteSpreadsheetRow: (fileId: string, sheetId: string, rowId: string) => void;
  addSpreadsheetSheet: (fileId: string, name: string) => void;
  createWorkspaceItem: (params: {
    kind: FileKind | 'project' | 'folder';
    name: string;
    folderId?: string;
  }) => void;
  // People & Relationships CRUD
  addPerson: (p: Omit<PersonProfile, 'id'>) => string;
  updatePerson: (p: PersonProfile) => void;
  deletePerson: (personId: string) => void;
  // Commitments CRUD
  addCommitment: (c: Omit<CommitmentItem, 'id' | 'status'>) => void;
  updateCommitment: (c: CommitmentItem) => void;
  deleteCommitment: (commitmentId: string) => void;
  toggleCommitmentDone: (commitmentId: string) => void;
  // Ledger, Subscriptions, Inventory & Contracts CRUD
  addLedgerEntry: (e: Omit<LedgerEntry, 'id'>) => void;
  updateLedgerEntry: (e: LedgerEntry) => void;
  deleteLedgerEntry: (id: string) => void;
  resolveCandidatePair: (pairId: string, action: 'merged' | 'split') => void;
  addSubscription: (s: Omit<IdleSubscription, 'id' | 'handled'>) => void;
  updateSubscription: (s: IdleSubscription) => void;
  deleteSubscription: (id: string) => void;
  markSubscriptionHandled: (subId: string) => void;
  addInventoryItem: (item: Omit<InventoryItem, 'id'>) => void;
  updateInventoryItem: (item: InventoryItem) => void;
  deleteInventoryItem: (id: string) => void;
  addContract: (c: Omit<ContractRadarItem, 'id' | 'acknowledged'>) => void;
  updateContract: (c: ContractRadarItem) => void;
  deleteContract: (id: string) => void;
  acknowledgeContract: (contractId: string) => void;

}

const AssistantContext = createContext<AssistantContextValue | null>(null);

export function AssistantProvider({ children }: { children: React.ReactNode }) {
  const [route, setRoute] = useState<NavRoute>({ type: 'today' });
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarWidth, setSidebarWidthState] = useState<number>(() => {
    try {
      const saved = window.localStorage.getItem('ps_sidebar_width');
      if (saved) {
        const parsed = parseInt(saved, 10);
        if (!Number.isNaN(parsed)) return Math.min(400, Math.max(200, parsed));
      }
    } catch {
      // ignore storage failure
    }
    return 248;
  });
  const setSidebarWidth = useCallback((w: number) => {
    const clamped = Math.min(400, Math.max(200, Math.round(w)));
    setSidebarWidthState(clamped);
    try {
      window.localStorage.setItem('ps_sidebar_width', String(clamped));
    } catch {
      // ignore
    }
  }, []);

  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const openContextMenu = useCallback(
    (e: React.MouseEvent, items: ContextMenuItem[], title?: string) => {
      e.preventDefault();
      e.stopPropagation();
      setContextMenu({ x: e.clientX, y: e.clientY, items, title });
    },
    []
  );
  const closeContextMenu = useCallback(() => setContextMenu(null), []);

  const [renameTarget, setRenameTarget] = useState<RenameTarget | null>(null);

  const [isFocusMode, setFocusMode] = useState(false);
  const [isRestTrayOpen, setRestTrayOpen] = useState(false);
  const [isSearchOpen, setSearchOpen] = useState(false);
  const [activeContactId, setActiveContactId] = useState<string | null>(null);
  const [quickCreateKind, setQuickCreateKind] = useState<
    QuickKind | null
  >(null);
  const [quickCreateFolderId, setQuickCreateFolderId] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const openQuickCreate = useCallback(
    (kind: QuickKind, folderId?: string) => {
      setQuickCreateKind(kind);
      setQuickCreateFolderId(folderId || null);
    },
    []
  );
  const closeQuickCreate = useCallback(() => {
    setQuickCreateKind(null);
    setQuickCreateFolderId(null);
  }, []);


  const focus=useRef(false)
  const quiet=useRef<(message:string,target?:string)=>void>(()=>{})
  const showToast=useCallback((message:string,opts?:Partial<ToastNotice>)=>{
    if(focus.current && !opts?.onUndo && /同步|已入账|已记录账单/.test(message)) {quiet.current(message);return}
    setToast({id:crypto.randomUUID(),message,...opts})
  },[])
  const {state,setState,flush,refresh,ready,undoToast,live}=useWorkbench(showToast)
  focus.current=isFocusMode
  quiet.current=(message,target)=>setState(s=>({...s,restTray:[{id:crypto.randomUUID(),time:new Date().toLocaleTimeString(),title:message,target,
    source:/入账/.test(message)?'账本':'设备',priority:'low',read:false,route:/入账/.test(message)?{type:'ledger'}:{type:'devices'}},...s.restTray]}))
  useEffect(()=>{
    if(!toast) return
    const timer=setTimeout(()=>setToast(null),toast.onUndo?5000:3200)
    return ()=>clearTimeout(timer)
  },[toast])
  const history=useRef<NavRoute[]>([{type:'today'}]), cursor=useRef(0)
  const navigate=useCallback(async(nextRoute:NavRoute,targetHighlightId?:string,back=false)=>{
    await flush()
    if(!back) {
      history.current.splice(cursor.current+1,Infinity,nextRoute)
      cursor.current++
    }
    if(nextRoute.type==='project') await api.openProject(nextRoute.projectId)
    if(nextRoute.type==='file') {
      const f=live.current.files.find(x=>x.id===nextRoute.fileId)
      if(f?.kind==='md' && f.path) await api.openDoc(f.path)
    }
    setRoute(nextRoute);
    if (targetHighlightId) {
      setHighlightId(targetHighlightId);
      window.setTimeout(() => setHighlightId(null), 2400);
    } else {
      setHighlightId(null);
    }
    if (nextRoute.type === 'project') {
      setState((prev) => ({
        ...prev,
        recentProjectIds: [
          nextRoute.projectId,
          ...prev.recentProjectIds.filter((id) => id !== nextRoute.projectId),
        ].slice(0, 5),
      }));
    } else if (nextRoute.type === 'file') {
      setState((prev) => ({
        ...prev,
        recentFileIds: [
          nextRoute.fileId,
          ...prev.recentFileIds.filter((id) => id !== nextRoute.fileId),
        ].slice(0, 8),
      }));
    }
  }, [flush]);


  useEffect(()=>api.onNotice(n=>{
    if(n.type==='posted'&&focus.current)quiet.current('已入账 · '+n.text,n.id)
  }),[])
  const travel=(step:number)=>{
    const target=cursor.current+step
    if(!history.current[target]) return
    cursor.current=target
    void navigate(history.current[target],undefined,true)
  }
  const openCapsule=(mode:'reminder'|'study'='reminder')=>void api.quick(mode==='study'?'note':'reminder')
  useEffect(()=>{
    const key=(e:KeyboardEvent)=>{
      if(e.altKey && (e.key==='ArrowLeft'||e.key==='ArrowRight')) {e.preventDefault();travel(e.key==='ArrowLeft'?-1:1)}
      if(e.ctrlKey&&e.key.toLowerCase()==='k'){e.preventDefault();setSearchOpen(true)}
      if(e.ctrlKey&&e.key.toLowerCase()==='s'){e.preventDefault();void flush()}
      if(e.ctrlKey&&e.key.toLowerCase()==='z'&&toast?.onUndo){e.preventDefault();e.stopImmediatePropagation();toast.onUndo()}
      if(e.key==='Escape'){setSearchOpen(false);setActiveContactId(null);setRestTrayOpen(false);closeQuickCreate();closeContextMenu()}
    }
    const side=(e:MouseEvent)=>{if(e.button===3||e.button===4){e.preventDefault();travel(e.button===3?-1:1)}}
    window.addEventListener('keydown',key,true);window.addEventListener('mouseup',side)
    return ()=>{window.removeEventListener('keydown',key,true);window.removeEventListener('mouseup',side)}
  })
  async function manage(cmd:FileCommand) {
    await flush()
    const token=await api.manage(cmd)
    if(token) undoToast(token)
    await refresh()
    if(cmd.action==='trash'&&route.type==='file'&&cmd.id===route.fileId) void navigate({type:'today'})
  }
  const intake=async(input:Capture)=>{
    await flush()
    const result=await api.capture(input)
    await refresh()
    if(input.category==='ledger') {if(focus.current)quiet.current('已入账 · '+input.text,result.recordId);else showToast('已入账')}
    else showToast(result.taskId?'已记录待办':'已收好')
  }
  const [clarify,ask]=useState<{options:string[],accept:(time:string)=>void}>()
  const checked=async(text:string,accept:(s:string)=>void)=>{
    const result=await api.preview(text)
    if(!result.needsClarification) return accept(text)
    ask({options:result.slot==='MORNING'?['07:00','08:00','09:00']:result.slot==='AFTERNOON'?['13:00','15:00','16:00']:['18:00','20:00','21:00'],
      accept:t=>accept(text+' '+t)})
  }
  const toggleFocusMode = useCallback(() => {
    const next=!focus.current;setFocusMode(next)
    showToast(next ? '已开启心流免打扰，低优通知将静默折入休息托盘' : '已退出心流模式');
  }, [showToast]);

  const markRestTrayAllRead = useCallback(() => {
    setState((prev) => ({
      ...prev,
      restTray: prev.restTray.map((item) => ({ ...item, read: true })),
    }));
  }, []);

  const toggleFolder = useCallback((folderId: string) => {
    setState((prev) => ({
      ...prev,
      folders: prev.folders.map((f) => (f.id === folderId ? { ...f, expanded: !f.expanded } : f)),
    }));
  }, []);

  const toggleStarCurrent = useCallback(() => {
    if (route.type === 'file') {
      setState((prev) => ({
        ...prev,
        files: prev.files.map((f) => (f.id === route.fileId ? { ...f, starred: !f.starred } : f)),
      }));
    } else if (route.type === 'project') {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === route.projectId ? { ...p, starred: !p.starred } : p
        ),
      }));
    }
  }, [route]);

  const toggleStarFile = useCallback(
    (fileId: string) => {
      setState((prev) => ({
        ...prev,
        files: prev.files.map((f) => (f.id === fileId ? { ...f, starred: !f.starred } : f)),
      }));
      showToast('已更新星标收藏状态');
    },
    [showToast]
  );

  const toggleStarProject = useCallback(
    (projectId: string) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId ? { ...p, starred: !p.starred } : p
        ),
      }));
      showToast('已更新项目星标状态');
    },
    [showToast]
  );


  function confirmRename(name:string) {
    if(!renameTarget) return
    const {kind,id}=renameTarget
    if(kind==='project') setState(s=>({...s,projects:s.projects.map(p=>p.id===id?{...p,name}:p)}))
    else void manage({action:'rename',id,name})
    setRenameTarget(null)
  }
  const duplicateFile=(id:string)=>void manage({action:'copy',id})
  const deleteFile=(id:string)=>void manage({action:'trash',id})
  const remove=async(kind:'todo'|'record',id:string)=>{await flush();undoToast(await api.removeItem(kind,id));await refresh()}
  const deleteStreamItem=(id:string)=>void remove('record',id)
  const deleteTodo=(id:string)=>void remove('todo',id)
  const addTodo:AssistantContextValue['addTodo']=t=>void checked(t.title,text=>void intake({mode:'reminder',category:'reminder',text,
    at:t.eventTime?{date:t.dateStr||dateKey(),time:t.eventTime}:undefined,note:t.note,energy:t.energy,
    target:t.projectId?{kind:'project',id:t.projectId,name:t.projectName??''}:undefined}))
  const toggleTodo=async(id:string)=>{
    await flush()
    const t=live.current.todos.find(x=>x.id===id)
    if(!t||t.completed) return
    await api.complete(id,t.head!)
    await refresh()
  }
  const shift=async(t:TodoItem,date:string,time=t.eventTime)=>{
    if(!time) {ask({options:['09:00','14:00','20:00'],accept:time=>void shift(t,date,time)});return}
    await flush()
    await api.reschedule(t.id,t.head!,date,time)
    await refresh()
  }
  const deferTodoToTomorrow=(id:string)=>{
    const t=state.todos.find(x=>x.id===id)
    if(t) void shift(t,dayAfter(t.dateStr>dateKey()?t.dateStr:dateKey(),1))
  }
  const updateTodo:AssistantContextValue['updateTodo']=async(id,patch)=>{
    const t=state.todos.find(x=>x.id===id)!
    await api.editTask(id,t.head!,patch)
    if(patch.eventTime && (patch.eventTime!==t.eventTime||patch.dateStr!==t.dateStr)) await shift(t,patch.dateStr||dateKey(),patch.eventTime)
    else await refresh()
  }
  const splitTodoQuick=async(id:string)=>{
    const t=state.todos.find(x=>x.id===id)!
    await api.editTask(id,t.head!,{title:'先做 10 分钟 · '+t.title,energy:'low_20m'})
    await refresh()
  }
  const adoptDraftToProject = useCallback(
    (projectId: string, draftId: string) => {
      setState((prev) => {
        const proj = prev.projects.find((p) => p.id === projectId);
        const draft = proj?.drafts.find((d) => d.id === draftId);
        if (!proj || !draft) return prev;
        const nextStepIndex = proj.steps.length + 1;
        return {
          ...prev,
          projects: prev.projects.map((p) =>
            p.id === projectId
              ? {
                  ...p,
                  drafts: p.drafts.map((dr) =>
                    dr.id === draftId ? { ...dr, status: 'adopted' } : dr
                  ),
                  steps: [
                    ...p.steps,
                    {
                      id: `step-adopted-${Date.now()}`,
                      index: nextStepIndex,
                      title: `复核并采购：${draft.title}`,
                      status: 'pending_next',
                      ownerMode: 'self',
                      ownerLabel: '我来做',
                      resultNote: `由草稿舱采纳转入：${draft.summary}`,
                      evidences: [{ id: `ev-d-${Date.now()}`, label: draft.title, type: 'quote' }],
                    },
                  ],
                  briefItems: [
                    {
                      id: `br-adopted-${Date.now()}`,
                      tier: 'E2_DECIDED',
                      statement: `已采纳草稿《${draft.title}》。`,
                      date: '今天',
                      artifactRef: '草稿舱转正',
                    },
                    ...p.briefItems,
                  ],
                }
              : p
          ),
        };
      });
      showToast('草稿已采纳并转入对应项目节点');
    },
    [showToast]
  );

  const archiveDraft = useCallback(
    (projectId: string, draftId: string) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                drafts: p.drafts.map((dr) =>
                  dr.id === draftId ? { ...dr, status: 'archived' } : dr
                ),
              }
            : p
        ),
      }));
      showToast('已暂存归档该草稿，未改动项目正式正文');
    },
    [showToast]
  );


  const advanceProjectStep:AssistantContextValue['advanceProjectStep']=(id,payload)=>{
    if(payload.ownerMode==='waiting_other'&&!payload.contactId) return showToast('请选择联系人')
    void checked(payload.followUpTime??'',time=>{
      setState(s=>({...s,projects:s.projects.map(p=>p.id===id?createNextProjectStep(p,{...payload,followUpTime:time}):p)}))
      void flush()
    })
  }
  async function saveEvidence(projectId:string,stepId:string,file:File){
    const asset=await api.attach(file.name,new Uint8Array(await file.arrayBuffer()),projectId)
    setState(s=>({...s,projects:s.projects.map(p=>p.id!==projectId?p:{...p,steps:p.steps.map(step=>step.id!==stepId?step:{
      ...step,evidences:[...step.evidences,{id:asset.id,type:'stream',label:file.name,targetStreamId:asset.id,hash:asset.hash}]})})}))
  }
  const pauseProjectNextStep = useCallback(
    (projectId: string, resultNote: string) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) => {
          if (p.id !== projectId) return p;
          const updatedSteps = p.steps.map((s) =>
            s.status === 'current'
              ? { ...s, status: 'done' as const, completedAt: '刚刚', resultNote: resultNote || s.resultNote }
              : s
          );
          return {
            ...p,
            summaryText: `已走过 ${updatedSteps.length} 步 · 当前状态：待补下一步`,
            currentNodeTitle: '待补下一步（可随时接着推进）',
            steps: updatedSteps,
          };
        }),
      }));
      showToast('已收起，项目保留为「待补下一步」状态');
    },
    [showToast]
  );

  const completeProject = useCallback(
    (projectId: string) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                status: 'completed',
                statusColor: 'emerald',
                summaryText: `已圆满结项 · 共走过 ${p.steps.length} 步`,
                currentNodeTitle: '项目已完成结项',
                steps: p.steps.map((s) => ({ ...s, status: 'done' as const })),
              }
            : p
        ),
      }));
      showToast('该项目已完成结项，全部历史证据已保留归档');
    },
    [showToast]
  );

  const saveDocumentMarkdown = useCallback(
    (fileId: string, content: string) => {
      setState((prev) => ({
        ...prev,
        files: prev.files.map((f) =>
          f.id === fileId ? { ...f, markdownContent: content, updatedAt: '刚刚' } : f
        ),
      }));
    },
    [showToast]
  );


  const setDocumentVersion=(id:string,disk:boolean)=>{
    setState(s=>({...s,files:s.files.map(f=>f.id!==id?f:{...f,markdownContent:disk?f.externalDiskContent:f.markdownContent,externalDiskContent:undefined})}))
    void flush()
  }
  const createAnchoredTodoFromDoc=(fileId:string,quote:string)=>{
    const f=state.files.find(f=>f.id===fileId)
    void checked(quote,text=>void intake({mode:'reminder',category:'reminder',text,fromDoc:f?.path}))
  }
  const updateBitableRow = useCallback(
    (fileId: string, row: BitableRow, dateChanged?: boolean) => {
      setState((prev) => ({
        ...prev,
        files: prev.files.map((f) =>
          f.id === fileId
            ? {
                ...f,
                updatedAt: '刚刚',
                bitableRows: (f.bitableRows || []).map((r) => (r.id === row.id ? row : r)),
              }
            : f
        ),
      }))
      const t=live.current.todos.find(t=>t.id===row.linkedReminderId)
      if(dateChanged && t?.eventTime && row.keyDate) void shift(t,row.keyDate)
    },[state])
  const addBitableRow = useCallback(
    (fileId: string, row: Omit<BitableRow, 'id'>) => {
      setState((prev) => ({
        ...prev,
        files: prev.files.map((f) =>
          f.id === fileId
            ? {
                ...f,
                updatedAt: '刚刚',
                bitableRows: [{ ...row, id: `bt-${Date.now()}` }, ...(f.bitableRows || [])],
              }
            : f
        ),
      }));
      showToast('已新增一条台账记录');
    },
    [showToast]
  );

  const updateSpreadsheetCell = useCallback(
    (fileId: string, sheetId: string, rowId: string, colKey: string, value: string) => {
      setState((prev) => ({
        ...prev,
        files: prev.files.map((f) => {
          if (f.id !== fileId || !f.sheets) return f;
          return {
            ...f,
            updatedAt: '刚刚',
            sheets: f.sheets.map((sh) => {
              if (sh.id !== sheetId) return sh;
              return {
                ...sh,
                rows: sh.rows.map((r) => {
                  if (r.id !== rowId) return r;
                  const nextCells = { ...r.cells, [colKey]: value };
                  // Recalculate simple formula E = C - D on decoration sheet
                  if (r.formulas?.E === '=C2-D2' || r.formulas?.E?.includes('-D')) {
                    const cNum = parseFloat(nextCells.C || '0');
                    const dNum = parseFloat(nextCells.D || '0');
                    if (!Number.isNaN(cNum) && !Number.isNaN(dNum)) {
                      nextCells.E = String(Math.max(0, cNum - dNum));
                    }
                  }
                  return { ...r, cells: nextCells };
                }),
              };
            }),
          };
        }),
      }));
    },
    []
  );

  const saveSpreadsheetSheets = useCallback(
    (fileId: string, sheets: SpreadsheetSheet[]) => {
      setState((prev) => ({
        ...prev,
        files: prev.files.map((f) =>
          f.id === fileId ? { ...f, updatedAt: '刚刚', sheets } : f
        ),
      }));
    },
    []
  );

  const createWorkspaceItem = useCallback(
    (params: { kind: FileKind | 'project' | 'folder'; name: string; folderId?: string }) => {
      const trimmed = params.name.trim();
      if (!trimmed) return;
      if (params.kind === 'project') {
        const id = `proj-${Date.now()}`;
        setState((prev) => ({
          ...prev,
          projects: [
            {
              id,
              name: trimmed,
              status: 'active',
              statusColor: 'emerald',
              summaryText: '刚刚立项 · 当前节点：明确第一步目标与所需凭证',
              currentNodeTitle: '明确第一步目标与所需凭证',
              starred: false,
              lastVisitedAt: '刚刚',
              steps: [
                {
                  id: `step-init-${Date.now()}`,
                  index: 1,
                  title: '明确第一步目标与所需凭证',
                  status: 'current',
                  ownerMode: 'self',
                  ownerLabel: '我来做',
                  evidences: [],
                },
              ],
              briefItems: [
                {
                  id: `br-init-${Date.now()}`,
                  tier: 'E2_DECIDED',
                  statement: `新建本地项目「${trimmed}」，所有相关文档与手机记录可随时归入。`,
                  date: '今天',
                },
              ],
              blockers: [],
              drafts: [],
            },
            ...prev.projects,
          ],
        }));
        navigate({ type: 'project', projectId: id });
        showToast(`已新立项目「${trimmed}」`);
        return;
      }

      if(params.kind==='folder') { void manage({action:'folder',name:trimmed,target:params.folderId});return }
      const folderId = params.folderId || 'root';
      const fileId = `file-${Date.now()}`;
      setState((prev) => {
        const folder = prev.folders.find((f) => f.id === folderId) || prev.folders[0];
        const suffix = params.kind === 'md' ? '.md' : params.kind === 'xlsx' ? '.sheet.json' : '.bitable.json';
        const finalName =
          suffix && !trimmed.endsWith(suffix) ? `${trimmed}${suffix}` : trimmed;
        const newFile: WorkspaceFile = {
          id: fileId, projectId:route.type==='project'?route.projectId:undefined,
          folderId: folder.id,
          folderName: folder.name,
          name: finalName,
          kind: params.kind as FileKind,
          starred: false,
          updatedAt: '刚刚',
          markdownContent:
            params.kind === 'md'
              ? `# ${trimmed}\n\n:::callout\n在这里补充要点。\n:::\n\n## 要点记录\n\n- 在此开始记录…\n`
              : undefined,
          bitableRows:params.kind==='bitable'?[]:undefined,
          sheets:params.kind==='xlsx'?[{id:'sheet-1',name:'工作表 1',columns:'ABCDEFGH'.split(''),rows:Array.from({length:20},(_,i)=>({id:'row-'+i,cells:{}}))}]:undefined,
        }
        return {...prev,files:[newFile,...prev.files]}
      })
      void navigate({type:'file',fileId})
    },[navigate,route])
  const toggleCommitmentDone = useCallback((commitmentId: string) => {
    setState((prev) => ({
      ...prev,
      commitments: prev.commitments.map((c) =>
        c.id === commitmentId ? { ...c, status: c.status === 'open' ? 'done' : 'open' } : c
      ),
    }));
  }, []);


  const resolveCandidatePair=(id:string,action:'merged'|'split')=>{
    setState(s=>{
      const pair=s.candidatePairs.find(x=>x.id===id&&x.status==='pending')
      if(!pair)return s
      const prior=s.ledgerEntries.find(e=>!e.verified&&e.amount===pair.amount&&pair.time.includes(e.time))
      const entries=(action==='merged'?[pair.sourceA]:[pair.sourceA,pair.sourceB]).map((source,i)=>({
        id:(!i&&prior?.id)||crypto.randomUUID(),merchant:pair.merchant,time:source.time,channel:action==='merged'?pair.sourceA.channel+' + '+pair.sourceB.channel:source.channel,
        category:prior?.category??'日常',verified:true,type:'expense' as const,amount:pair.amount}))
      return {...s,candidatePairs:s.candidatePairs.map(x=>x.id===id?{...x,status:action}:x),ledgerEntries:[...entries,...s.ledgerEntries.filter(x=>x!==prior)]}
    })
    showToast('已入账，原始凭证已保留')
  }
  const markSubscriptionHandled = useCallback(
    (subId: string) => {
      setState((prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.map((s) =>
          s.id === subId ? { ...s, handled: true } : s
        ),
      }));
      showToast('已标记处理该订阅续费提醒');
    },
    [showToast]
  );

  const acknowledgeContract = useCallback(
    (contractId: string) => {
      setState((prev) => ({
        ...prev,
        contracts: prev.contracts.map((c) =>
          c.id === contractId ? { ...c, acknowledged: true } : c
        ),
      }));
      showToast('已设为重点关注并确认提前通知节点');
    },
    [showToast]
  );

  const updateProjectStep = useCallback(
    (
      projectId: string,
      stepId: string,
      patch: Partial<Pick<ProjectStep, 'title' | 'resultNote' | 'followUpTime'>>
    ) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                lastVisitedAt: '刚刚',
                steps: p.steps.map((st) => (st.id === stepId ? { ...st, ...patch } : st)),
              }
            : p
        ),
      }));
      showToast('项目步骤已更新');
    },
    [showToast]
  );

  const deleteProjectStep = useCallback(
    (projectId: string, stepId: string) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                lastVisitedAt: '刚刚',
                steps: p.steps
                  .filter((st) => st.id !== stepId)
                  .map((st, idx) => ({ ...st, index: idx + 1 })),
              }
            : p
        ),
      }));
      showToast('已删除该项目步骤');
    },
    [showToast]
  );

  const addBriefEvidence = useCallback(
    (projectId: string, item: Omit<BriefEvidenceItem, 'id'>) => {
      const id = `ev-${Date.now()}`;
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                lastVisitedAt: '刚刚',
                briefItems: [{ ...item, id }, ...p.briefItems],
              }
            : p
        ),
      }));
      showToast('已写入活交接单并登记来源证据');
    },
    [showToast]
  );

  const supersedeBriefEvidence = useCallback(
    (projectId: string, itemId: string, reason: string) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                lastVisitedAt: '刚刚',
                briefItems: p.briefItems.map((ev) =>
                  ev.id === itemId
                    ? { ...ev, tier: 'SUPERSEDED', supersededBy: reason || '已被新结论覆盖' }
                    : ev
                ),
              }
            : p
        ),
      }));
      showToast('已将该条历史结论标为已作废（保留溯源痕迹）');
    },
    [showToast]
  );

  const deleteBriefEvidence = useCallback(
    (projectId: string, itemId: string) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? {
                ...p,
                lastVisitedAt: '刚刚',
                briefItems: p.briefItems.filter((ev) => ev.id !== itemId),
              }
            : p
        ),
      }));
      showToast('已移除该条交接单记录');
    },
    [showToast]
  );

  const addProjectBlocker = useCallback(
    (projectId: string, text: string) => {
      const clean = text.trim();
      if (!clean) return;
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? { ...p, lastVisitedAt: '刚刚', blockers: [...p.blockers, clean] }
            : p
        ),
      }));
      showToast('已新增阻塞点');
    },
    [showToast]
  );

  const deleteProjectBlocker = useCallback(
    (projectId: string, idx: number) => {
      setState((prev) => ({
        ...prev,
        projects: prev.projects.map((p) =>
          p.id === projectId
            ? { ...p, lastVisitedAt: '刚刚', blockers: p.blockers.filter((_, i) => i !== idx) }
            : p
        ),
      }));
      showToast('已消除该阻塞点');
    },
    [showToast]
  );

  const deleteBitableRow = useCallback(
    (fileId: string, rowId: string) => {
      setState((prev) => ({
        ...prev,
        files: prev.files.map((f) =>
          f.id === fileId && f.bitableRows
            ? { ...f, updatedAt: '刚刚', bitableRows: f.bitableRows.filter((r) => r.id !== rowId) }
            : f
        ),
      }));
      showToast('已删除该条多维表格记录');
    },
    [showToast]
  );

  const addSpreadsheetRow = useCallback(
    (fileId: string, sheetId: string) => {
      setState((prev) => ({
        ...prev,
        files: prev.files.map((f) => {
          if (f.id !== fileId || !f.sheets) return f;
          return {
            ...f,
            updatedAt: '刚刚',
            sheets: f.sheets.map((sh) => {
              if (sh.id !== sheetId) return sh;
              return {
                ...sh,
                rows: [
                  ...sh.rows,
                  {
                    id: `row-${Date.now()}`,
                    cells: { A: '新增条目', B: '', C: '0', D: '0', E: '0', F: '' },
                  },
                ],
              };
            }),
          };
        }),
      }));
      showToast('已在当前工作表末尾新增一行');
    },
    [showToast]
  );

  const deleteSpreadsheetRow = useCallback(
    (fileId: string, sheetId: string, rowId: string) => {
      setState((prev) => ({
        ...prev,
        files: prev.files.map((f) => {
          if (f.id !== fileId || !f.sheets) return f;
          return {
            ...f,
            updatedAt: '刚刚',
            sheets: f.sheets.map((sh) =>
              sh.id === sheetId
                ? { ...sh, rows: sh.rows.filter((r) => r.id !== rowId) }
                : sh
            ),
          };
        }),
      }));
      showToast('已删除该行数据');
    },
    [showToast]
  );

  const addSpreadsheetSheet = useCallback(
    (fileId: string, name: string) => {
      const clean = name.trim();
      if (!clean) return;
      setState((prev) => ({
        ...prev,
        files: prev.files.map((f) => {
          if (f.id !== fileId || !f.sheets) return f;
          const templateCols = f.sheets[0]?.columns ?? [
            'A 事项',
            'B 分类',
            'C 预算',
            'D 已付',
            'E 待付',
            'F 备注',
          ];
          return {
            ...f,
            updatedAt: '刚刚',
            sheets: [
              ...f.sheets,
              {
                id: `sheet-${Date.now()}`,
                name: clean,
                columns: templateCols,
                rows: [
                  {
                    id: `row-${Date.now()}`,
                    cells: { A: '示例行', B: '', C: '0', D: '0', E: '0', F: '' },
                  },
                ],
              },
            ],
          };
        }),
      }));
      showToast(`已新建工作表「${clean}」`);
    },
    [showToast]
  );

  const addPerson = useCallback(
    (p: Omit<PersonProfile, 'id'>) => {
      const id = `person-${Date.now()}`;
      setState((prev) => ({
        ...prev,
        people: [{ ...p, id }, ...prev.people],
      }));
      showToast(`已新增联系人「${p.name}」到人脉关系表`);
      return id;
    },
    [showToast]
  );

  const updatePerson = useCallback(
    (p: PersonProfile) => {
      setState((prev) => ({
        ...prev,
        people: prev.people.map((item) => (item.id === p.id ? p : item)),
        commitments: prev.commitments.map((c) =>
          c.personId === p.id ? { ...c, personName: p.name } : c
        ),
      }));
      showToast(`已保存「${p.name}」的人脉档案`);
    },
    [showToast]
  );

  const deletePerson = useCallback(
    (personId: string) => {
      setState((prev) => {
        const target = prev.people.find((p) => p.id === personId);
        if (target) {
          showToast(`已从人脉关系表移除「${target.name}」`);
        }
        return {
          ...prev,
          people: prev.people.filter((p) => p.id !== personId),
        };
      });
      setActiveContactId((cur) => (cur === personId ? null : cur));
    },
    [showToast]
  );

  const addCommitment = useCallback(
    (c: Omit<CommitmentItem, 'id' | 'status'>) => {
      const id = `comm-${Date.now()}`;
      setState((prev) => ({
        ...prev,
        commitments: [{ ...c, id, status: 'open' }, ...prev.commitments],
      }));
      showToast(`已新增往来承诺「${c.title}」`);
    },
    [showToast]
  );

  const updateCommitment = useCallback(
    (c: CommitmentItem) => {
      setState((prev) => ({
        ...prev,
        commitments: prev.commitments.map((item) => (item.id === c.id ? c : item)),
      }));
      showToast('承诺记录已更新');
    },
    [showToast]
  );

  const deleteCommitment = useCallback(
    (commitmentId: string) => {
      setState((prev) => ({
        ...prev,
        commitments: prev.commitments.filter((c) => c.id !== commitmentId),
      }));
      showToast('已删除该条往来承诺');
    },
    [showToast]
  );

  const addLedgerEntry = useCallback(
    (e: Omit<LedgerEntry, 'id'>) => {
      const id = `led-${Date.now()}`;
      setState((prev) => ({
        ...prev,
        ledgerEntries: [{ ...e, id }, ...prev.ledgerEntries],
      }));
      if(focus.current)quiet.current('已入账 · '+e.merchant,id)
      else showToast(`已入账「${e.merchant}」`);
    },
    [showToast]
  );

  const updateLedgerEntry = useCallback(
    (e: LedgerEntry) => {
      setState((prev) => ({
        ...prev,
        ledgerEntries: prev.ledgerEntries.map((item) => (item.id === e.id ? e : item)),
      }));
      showToast('账目记录已更新');
    },
    [showToast]
  );

  const deleteLedgerEntry = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        ledgerEntries: prev.ledgerEntries.filter((item) => item.id !== id),
      }));
      showToast('已删除该条账目');
    },
    [showToast]
  );

  const addSubscription = useCallback(
    (s: Omit<IdleSubscription, 'id' | 'handled'>) => {
      const id = `sub-${Date.now()}`;
      setState((prev) => ({
        ...prev,
        subscriptions: [{ ...s, id, handled: false }, ...prev.subscriptions],
      }));
      showToast(`已添加订阅监测「${s.name}」`);
    },
    [showToast]
  );

  const updateSubscription = useCallback(
    (s: IdleSubscription) => {
      setState((prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.map((item) => (item.id === s.id ? s : item)),
      }));
      showToast('订阅记录已更新');
    },
    [showToast]
  );

  const deleteSubscription = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        subscriptions: prev.subscriptions.filter((item) => item.id !== id),
      }));
      showToast('已删除该订阅监测');
    },
    [showToast]
  );

  const addInventoryItem = useCallback(
    (item: Omit<InventoryItem, 'id'>) => {
      const id = `inv-${Date.now()}`;
      setState((prev) => ({
        ...prev,
        inventory: [{ ...item, id }, ...prev.inventory],
      }));
      showToast(`已入库「${item.name}」`);
    },
    [showToast]
  );

  const updateInventoryItem = useCallback(
    (item: InventoryItem) => {
      setState((prev) => ({
        ...prev,
        inventory: prev.inventory.map((x) => (x.id === item.id ? item : x)),
      }));
      showToast(`已更新库存「${item.name}」`);
    },
    [showToast]
  );

  const deleteInventoryItem = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        inventory: prev.inventory.filter((x) => x.id !== id),
      }));
      showToast('已从抽屉库存移除该物品');
    },
    [showToast]
  );

  const addContract = useCallback(
    (c: Omit<ContractRadarItem, 'id' | 'acknowledged'>) => {
      const id = `ct-${Date.now()}`;
      setState((prev) => ({
        ...prev,
        contracts: [{ ...c, id, acknowledged: false }, ...prev.contracts],
      }));
      showToast(`已新增契约雷达节点「${c.title}」`);
    },
    [showToast]
  );

  const updateContract = useCallback(
    (c: ContractRadarItem) => {
      setState((prev) => ({
        ...prev,
        contracts: prev.contracts.map((item) => (item.id === c.id ? c : item)),
      }));
      showToast('契约节点已更新');
    },
    [showToast]
  );

  const deleteContract = useCallback(
    (id: string) => {
      setState((prev) => ({
        ...prev,
        contracts: prev.contracts.filter((item) => item.id !== id),
      }));
      showToast('已删除该契约节点');
    },
    [showToast]
  );

  return (
    <AssistantContext.Provider
      value={{
        setProcurement:(id,totalQuote,paidDeposit)=>setState(s=>({...s,projects:s.projects.map(p=>p.id!==id?p:{...p,procurement:{
          totalQuote,paidDeposit,remainingBalance:Math.round((totalQuote-paidDeposit)*100)/100,balanceTriggerNote:'验收或结项后提醒支付'}})})),
        tonight:t=>ask({options:['18:00','20:00','21:00'],accept:time=>void shift(t,dateKey(),time)}),
        state, travel, undoToast, flush, refresh, manage, shift, intake, setDocumentVersion, saveEvidence,
        route,
        navigate,
        highlightId,
        clearHighlight: () => setHighlightId(null),
        sidebarCollapsed,
        setSidebarCollapsed,
        sidebarWidth,
        setSidebarWidth,
        contextMenu,
        openContextMenu,
        closeContextMenu,
        renameTarget,
        openRenameModal: setRenameTarget,
        closeRenameModal: () => setRenameTarget(null),
        confirmRename,
        isFocusMode,
        toggleFocusMode,
        isRestTrayOpen,
        setRestTrayOpen,
        markRestTrayAllRead,
        isSearchOpen,
        setSearchOpen,
        openCapsule,
        activeContactId,
        openContactDrawer: setActiveContactId,
        closeContactDrawer: () => setActiveContactId(null),
        quickCreateKind,
        quickCreateFolderId,
        openQuickCreate,
        closeQuickCreate,
        toast,
        showToast,
        toggleFolder,
        toggleStarCurrent,
        toggleStarFile,
        toggleStarProject,
        duplicateFile,
        deleteFile,
        addTodo,
        updateTodo,
        toggleTodo,
        deleteTodo,
        deferTodoToTomorrow,
        splitTodoQuick,
        deleteStreamItem,
        adoptDraftToProject,
        archiveDraft,
        advanceProjectStep,
        updateProjectStep:(p,s,value)=>void checked(value.followUpTime??'',text=>updateProjectStep(p,s,{...value,followUpTime:text})),
        deleteProjectStep,
        addBriefEvidence,
        supersedeBriefEvidence,
        deleteBriefEvidence,
        addProjectBlocker,
        deleteProjectBlocker,
        pauseProjectNextStep,
        completeProject,
        saveDocumentMarkdown,
        createAnchoredTodoFromDoc,
        updateBitableRow,
        addBitableRow,
        deleteBitableRow,
        updateSpreadsheetCell,
        saveSpreadsheetSheets,
        addSpreadsheetRow,
        deleteSpreadsheetRow,
        addSpreadsheetSheet,
        createWorkspaceItem,
        addPerson,
        updatePerson,
        deletePerson,
        addCommitment: c=>void checked(c.dueLabel,text=>addCommitment({...c,dueLabel:text})),
        updateCommitment: c=>void checked(c.dueLabel,text=>updateCommitment({...c,dueLabel:text})),
        deleteCommitment,
        toggleCommitmentDone,
        addLedgerEntry,
        updateLedgerEntry,
        deleteLedgerEntry,
        resolveCandidatePair,
        addSubscription,
        updateSubscription,
        deleteSubscription,
        markSubscriptionHandled,
        addInventoryItem,
        updateInventoryItem,
        deleteInventoryItem,
        addContract,
        updateContract,
        deleteContract,
        acknowledgeContract,
      }}
    >
      {ready?children:<div className="p-10">正在打开本地工作台… {toast?.message}</div>}
      {clarify&&<div className="fixed inset-0 z-[100] grid place-items-center bg-black/20" onMouseDown={()=>ask(undefined)}>
        <div className="paper" onMouseDown={e=>e.stopPropagation()}>请补充具体钟点
        {clarify.options.map(t=><button className="chip" key={t} onClick={()=>{ask(undefined);clarify.accept(t)}}>{t}</button>)}</div></div>}
    </AssistantContext.Provider>
  );
}

export function useAssistant() {
  const ctx = useContext(AssistantContext);
  if (!ctx) throw new Error('useAssistant must be used inside AssistantProvider');
  return ctx;
}
