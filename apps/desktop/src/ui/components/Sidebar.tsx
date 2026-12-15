import { Inbox } from 'lucide-react'
import {dateKey} from '../../shared'
import { useEffect, useRef, useState } from 'react';
import {
  BellRing,
  BookOpen,
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  CopyPlus,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  FolderPlus,
  Handshake,
  LayoutGrid,
  PanelLeftClose,
  Plus,
  Search,
  ShieldCheck,
  Star,
  Table2,
  Trash2,
  Wallet,
} from 'lucide-react';
import { useAssistant } from '../context/AssistantContext';
import { FileKind } from '../types/assistant';

function FileTypeIcon({ kind }: { kind: FileKind }) {
  if (kind === 'md') return <FileText className="w-3.5 h-3.5 text-[#35547A] shrink-0" />;
  if (kind === 'bitable') return <Table2 className="w-3.5 h-3.5 text-[#137660] shrink-0" />;
  return <FileSpreadsheet className="w-3.5 h-3.5 text-[#9A5B13] shrink-0" />;
}

export function Sidebar() {
  const {
    state, manage,
    route,
    navigate,
    sidebarCollapsed,
    setSidebarCollapsed,
    sidebarWidth,
    setSidebarWidth,
    setSearchOpen,
    openQuickCreate,
    toggleFolder,
    openCapsule,
    openContextMenu,
    openRenameModal,
    toggleStarFile,
    toggleStarProject,
    duplicateFile,
    deleteFile,
    completeProject,
    showToast,
  } = useAssistant();

  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const [isResizing, setIsResizing] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setCreateMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, []);

  // Drag-to-resize sidebar handler
  useEffect(() => {
    if (!isResizing) return;
    const prevCursor = document.body.style.cursor;
    const prevSelect = document.body.style.userSelect;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';

    const onMouseMove = (e: MouseEvent) => {
      setSidebarWidth(e.clientX);
    };
    const onMouseUp = () => {
      setIsResizing(false);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevSelect;
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [isResizing, setSidebarWidth]);

  const pendingDecisionCount=state.decisions.length
  const openTodayTodoCount=state.todos.filter(t=>!t.completed&&t.dateStr&&t.dateStr<=dateKey()).length
  const completed=state.projects.filter(p=>p.status==='completed')
  const drop=(action:'move'|'bind',target:string)=>({
    onDragOver:(e:React.DragEvent)=>{if(e.dataTransfer.types.includes('application/x-material'))e.preventDefault()},
    onDrop:(e:React.DragEvent)=>{const id=e.dataTransfer.getData('application/x-material')
      if(id){e.preventDefault();e.stopPropagation();void manage({action,id,target})}}
  })
  const drag=(id:string)=>({draggable:true,onDragStart:(e:React.DragEvent)=>{e.stopPropagation();e.dataTransfer.setData('application/x-material',id)}})
  const tree=(parentId?:string):React.ReactNode=>state.folders.filter(f=>f.parentId===parentId).map(folder=>{
                const folderFiles = state.files.filter((f) => f.folderId === folder.id);
                return (
                  <div key={folder.id} {...drop("move",folder.id)}>
                    <div
                      {...(folder.id==="root"?{}:drag(folder.id))}
                    onContextMenu={(e) =>
                        openContextMenu(
                          e,
                          [
                            {
                              id: 'fo-new-md',
                              label: '在此目录新建文档 (.md)',
                              icon: FileText,
                              onClick: () => openQuickCreate('md', folder.id),
                            },
                            {
                              id: 'fo-new-bt',
                              label: '在此目录新建多维表格',
                              icon: Table2,
                              onClick: () => openQuickCreate('bitable', folder.id),
                            },
                            {
                              id: 'fo-new-xl',
                              label: '在此目录新建电子表格',
                              icon: FileSpreadsheet,
                              onClick: () => openQuickCreate('xlsx', folder.id),
                            },
                            {id:'newdir',label:'新建子文件夹',icon:Folder,onClick:()=>openQuickCreate('folder',folder.id)},
                            ...(folder.id==='root'?[]:[
                              {id:'duplicate',label:'创建目录副本',icon:CopyPlus,onClick:()=>void manage({action:'copy',id:folder.id})},
                              {id:'rename',label:'重命名目录',icon:Edit3,onClick:()=>openRenameModal({kind:'folder' as const,id:folder.id,currentName:folder.name})},
                              ...(window.assistant.web?[]:[{id:'locate',label:'在资源管理器中定位',icon:ExternalLink,onClick:()=>void manage({action:'locate',id:folder.id})}]),
                              {id:'trash',label:'移至回收站',icon:Trash2,onClick:()=>void manage({action:'trash',id:folder.id})},
                            ]),
                            {
                              id: 'fo-toggle',
                              label: folder.expanded ? '折叠此目录' : '展开此目录',
                              icon: folder.expanded ? ChevronDown : ChevronRight,
                              onClick: () => toggleFolder(folder.id),
                            },
                          ],
                          `目录 · ${folder.name}`
                        )
                      }
                      className="group flex items-center rounded-md hover:bg-[#E6EAE3]/70"
                    >
                      <button
                        type="button"
                        onClick={() => toggleFolder(folder.id)}
                        className="flex-1 min-w-0 flex items-center gap-1.5 px-2 py-1.5 text-[12.5px] text-[#454E49] cursor-pointer text-left"
                      >
                        {folder.expanded ? (
                          <ChevronDown className="w-3.5 h-3.5 text-[#7B857F] shrink-0" />
                        ) : (
                          <ChevronRight className="w-3.5 h-3.5 text-[#7B857F] shrink-0" />
                        )}
                        {folder.expanded ? (
                          <FolderOpen className="w-3.5 h-3.5 text-[#6D7972] shrink-0" />
                        ) : (
                          <Folder className="w-3.5 h-3.5 text-[#6D7972] shrink-0" />
                        )}
                        <span className="truncate font-medium">{folder.name}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openQuickCreate('md', folder.id)}
                        title={`在「${folder.name}」新建文档`}
                        className="opacity-0 group-hover:opacity-100 p-1 mr-1 text-[#7B857F] hover:text-[#137660] cursor-pointer transition-opacity shrink-0"
                      >
                        <Plus className="w-3 h-3" />
                      </button>
                    </div>

                    {folder.expanded && (
                      <div className="pl-4 mt-0.5 space-y-0.5">
                        {tree(folder.id)}
                          {folderFiles.map((file) => {
                          const active = route.type === 'file' && route.fileId === file.id;
                          return (
                            <button
                              key={file.id} {...drag(file.id)}
                              type="button"
                              onClick={() => navigate({ type: 'file', fileId: file.id })}
                              onContextMenu={(e) =>
                                openContextMenu(
                                  e,
                                  [
                                    {
                                      id: 'f-open',
                                      label: '打开文件',
                                      icon: ExternalLink,
                                      onClick: () => navigate({ type: 'file', fileId: file.id }),
                                    },
                                    {
                                      id: 'f-star',
                                      label: file.starred ? '取消星标收藏' : '星标置顶收藏',
                                      icon: Star,
                                      onClick: () => toggleStarFile(file.id),
                                    },
                                    {
                                      id: 'f-rename',
                                      label: '重命名',
                                      icon: Edit3,
                                      shortcut: 'F2',
                                      onClick: () =>
                                        openRenameModal({
                                          kind: 'file',
                                          id: file.id,
                                          currentName: file.name,
                                        }),
                                    },
                                    ...(window.assistant.web?[]:[{id:'locate',label:'在资源管理器中定位',icon:ExternalLink,onClick:()=>void manage({action:'locate',id:file.id})}]),
                                    {
                                      id: 'f-dup',
                                      label: '创建本地副本',
                                      icon: CopyPlus,
                                      onClick: () => duplicateFile(file.id),
                                    },
                                    {
                                      id: 'f-del',
                                      label: '移至本地回收站',
                                      icon: Trash2,
                                      danger: true,
                                      dividerBefore: true,
                                      onClick: () => deleteFile(file.id),
                                    },
                                  ],
                                  file.name
                                )
                              }
                              className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-md text-[12.5px] transition-colors cursor-pointer ${
                                active
                                  ? 'bg-white text-[#137660] font-medium shadow-[0_1px_2px_rgba(28,33,30,0.05)]'
                                  : 'text-[#4B554F] hover:bg-[#E6EAE3]/70 hover:text-[#1C211E]'
                              }`}
                            >
                              <FileTypeIcon kind={file.kind} />
                              <span className="truncate flex-1 text-left">{file.name}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
  })
  const todayBadge = openTodayTodoCount + pendingDecisionCount;

  const hasPermissionDegraded = state.deviceHealth.permissions.some((p) => !p.ok);
  const deviceDotColor = window.assistant.web ? 'bg-[#137660]' : !state.deviceHealth.connected
    ? 'bg-[#B43832]'
    : hasPermissionDegraded
      ? 'bg-[#D98218]'
      : 'bg-[#137660]';

  const navItemCls = (active: boolean) =>
    `w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[13px] transition-colors cursor-pointer whitespace-nowrap ${
      active
        ? 'bg-[#FFFFFF] text-[#137660] font-medium shadow-[0_1px_2px_rgba(28,33,30,0.05)]'
        : 'text-[#3F4843] hover:bg-[#E6EAE3]/70 hover:text-[#1C211E]'
    }`;

  if (sidebarCollapsed) {
    return (
      <aside className="w-[60px] shrink-0 h-full bg-[#F0F2EE] border-r border-[#E5E7E2] flex flex-col items-center py-3 justify-between select-none">
        <div className="flex flex-col items-center gap-2 w-full px-2">
          <button
            type="button"
            onClick={() => navigate({ type: 'today' })}
            title="个人助理"
            className="w-9 h-9 rounded-lg bg-[#137660] text-white font-semibold text-sm flex items-center justify-center shadow-xs cursor-pointer"
          >
            秘
          </button>
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            title="全局搜索 (Ctrl+K)"
            className="w-9 h-9 rounded-md text-[#515B55] hover:bg-[#E4E8E0] flex items-center justify-center cursor-pointer"
          >
            <Search className="w-4 h-4" />
          </button>
          <div className="w-6 h-px bg-[#DDE1D9] my-1" />
          {[
            { id: 'today', label: '今天', icon: CalendarCheck2, active: route.type === 'today', onClick: () => navigate({ type: 'today' }) },
              {id:'stream',label:'收集与记录流',icon:Inbox,active:route.type==='stream',onClick:()=>navigate({type:'stream'})},
            { id: 'commitments', label: '人脉关系表', icon: Handshake, active: route.type === 'commitments', onClick: () => navigate({ type: 'commitments' }) },
            { id: 'ledger', label: '账本与契约', icon: Wallet, active: route.type === 'ledger', onClick: () => navigate({ type: 'ledger' }) },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              title={item.label}
              className={`w-9 h-9 rounded-md flex items-center justify-center relative cursor-pointer transition-colors ${
                item.active
                  ? 'bg-white text-[#137660] shadow-xs'
                  : 'text-[#515B55] hover:bg-[#E4E8E0]'
              }`}
            >
              <item.icon className="w-4 h-4" />
              {item.id === 'today' && todayBadge > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#137660] text-white text-[10px] font-mono tabular-nums flex items-center justify-center">
                  {todayBadge}
                </span>
              )}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => navigate({ type: 'devices' })}
          title={window.assistant.web?'下载客户端':state.deviceHealth.connectionLabel}
          className={`w-9 h-9 rounded-md flex items-center justify-center relative cursor-pointer ${
            route.type === 'devices' ? 'bg-white text-[#137660]' : 'text-[#515B55] hover:bg-[#E4E8E0]'
          }`}
        >
          <ShieldCheck className="w-4 h-4" />
          <span className={`w-2 h-2 rounded-full ${deviceDotColor} absolute top-1.5 right-1.5 ring-2 ring-[#F0F2EE]`} />
        </button>
      </aside>
    );
  }

  return (
    <aside
      style={{ width: sidebarWidth }}
      onContextMenu={(e) =>
        openContextMenu(
          e,
          [
            {
              id: 'sb-new-md',
              label: '新建文档 (.md)',
              icon: FileText,
              onClick: () => openQuickCreate('md'),
            },
            {
              id: 'sb-new-bt',
              label: '新建多维表格',
              icon: Table2,
              onClick: () => openQuickCreate('bitable'),
            },
            {
              id: 'sb-new-proj',
              label: '新立一个项目',
              icon: FolderPlus,
              onClick: () => openQuickCreate('project'),
            },
            {
              id: 'sb-collapse',
              label: '收起侧边栏',
              icon: PanelLeftClose,
              dividerBefore: true,
              onClick: () => setSidebarCollapsed(true),
            },
          ],
          '侧边栏快捷操作'
        )
      }
      className="relative shrink-0 h-full bg-[#F0F2EE] border-r border-[#E5E7E2] flex flex-col select-none"
    >
      {/* Top Brand + Quick Search + Quick Create */}
      <div className="px-3 pt-3 pb-2.5 space-y-2.5 border-b border-[#E5E7E2]/80">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => navigate({ type: 'today' })}
            className="flex items-center gap-2 text-left cursor-pointer group min-w-0"
          >
            <span className="w-6 h-6 rounded-md bg-[#137660] text-white text-xs font-semibold flex items-center justify-center tracking-tight shrink-0">
              秘
            </span>
            <span className="text-[14px] font-semibold tracking-tight text-[#1C211E] group-hover:text-[#137660] transition-colors truncate">
              个人助理
            </span>
          </button>

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setCreateMenuOpen((v) => !v)}
              title="快速新建"
              className="w-7 h-7 rounded-md bg-white border border-[#DCE0D8] text-[#3F4843] hover:text-[#137660] hover:border-[#137660]/40 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>

            {createMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-48 bg-white rounded-lg border border-[#DCE0D8] shadow-lg py-1.5 z-50 text-[13px]">
                <div className="px-3 py-1 text-[11px] text-[#7B857F]">快速新建到本地空间</div>
                {[
                  { label: '新建文档 (.md)', icon: FileText, color: 'text-[#35547A]', action: () => openQuickCreate('md') },
                  { label: '新建多维表格', icon: Table2, color: 'text-[#137660]', action: () => openQuickCreate('bitable') },
                  { label: '新建电子表格 (.xlsx)', icon: FileSpreadsheet, color: 'text-[#9A5B13]', action: () => openQuickCreate('xlsx') },
                  { label: '新立一个项目', icon: FolderPlus, color: 'text-[#137660]', action: () => openQuickCreate('project') },
                  { label: '随手交代提醒', icon: BellRing, color: 'text-[#9A5B13]', action: () => openCapsule('reminder') },
                  { label: '学习速记', icon: BookOpen, color: 'text-[#35547A]', action: () => openCapsule('study') },
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      setCreateMenuOpen(false);
                      item.action();
                    }}
                    className="w-full px-3 py-1.5 flex items-center gap-2.5 text-left text-[#2A312D] hover:bg-[#F3F5F1] transition-colors cursor-pointer"
                  >
                    <item.icon className={`w-3.5 h-3.5 ${item.color} shrink-0`} />
                    <span>{item.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-white border border-[#DFE3DB] text-[12px] text-[#758079] hover:border-[#C7CEC2] hover:text-[#3F4843] transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-1.5 truncate">
            <Search className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">搜索文档、项目、待办…</span>
          </span>
          <kbd className="shrink-0">Ctrl K</kbd>
        </button>
      </div>

      {/* Scrollable Navigation Body */}
      <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
        {/* Group 1: 秘书中枢 */}
        <div>
          <div className="px-2.5 mb-1.5 text-[11px] font-medium text-[#7B857F]">秘书中枢</div>
          <nav className="space-y-0.5">
            <button
              type="button"
              onClick={() => navigate({ type: 'today' })}
              className={navItemCls(route.type === 'today')}
            >
              <CalendarCheck2 className="w-4 h-4 shrink-0" />
              <span className="flex-1 text-left truncate">今天</span>
              {todayBadge > 0 && (
                <span className="text-[11px] font-mono tabular-nums px-1.5 py-0.5 rounded bg-[#EBF5F2] text-[#137660] font-medium">
                  {todayBadge}
                </span>
              )}
            </button>
            <button onClick={()=>navigate({type:'stream'})} className={navItemCls(route.type==='stream')}>
              <Inbox className="w-4 h-4"/><span>收集与记录流</span>
            </button>
            <button
              type="button"
              onClick={() => navigate({ type: 'commitments' })}
              className={navItemCls(route.type === 'commitments')}
            >
              <Handshake className="w-4 h-4 shrink-0" />
              <span className="flex-1 text-left truncate">人脉关系表</span>
              <span className="text-[11px] font-mono tabular-nums text-[#7B857F]">
                {state.people.length}
              </span>
            </button>

            <button
              type="button"
              onClick={() => navigate({ type: 'ledger' })}
              className={navItemCls(route.type === 'ledger')}
            >
              <Wallet className="w-4 h-4 shrink-0" />
              <span className="flex-1 text-left truncate">账本与契约</span>
              {state.candidatePairs.some((p) => p.status === 'pending') && (
                <span className="text-[11px] font-mono tabular-nums text-[#9A5B13]">
                  待核 1
                </span>
              )}
            </button>
          </nav>
        </div>

        {/* Group 2: 本地资料空间 */}
        <div className="space-y-3.5">
          <div>
            <div className="px-2.5 mb-1.5 text-[11px] font-medium text-[#7B857F]">{window.assistant.web?'共享资料空间':'本地资料空间'}</div>
            <nav className="space-y-0.5">
              <button
                type="button"
                onClick={() => navigate({ type: 'favorites' })}
                className={navItemCls(route.type === 'favorites')}
              >
                <Star className="w-3.5 h-3.5 shrink-0" />
                <span className="flex-1 text-left truncate">收藏</span>
              </button>
              <button
                type="button"
                onClick={() => navigate({ type: 'recent' })}
                className={navItemCls(route.type === 'recent')}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" />
                <span className="flex-1 text-left truncate">最近使用</span>
              </button>
            </nav>
          </div>

          {/* Active Projects */}
          <div>
            <div className="px-2.5 mb-1 flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#7B857F]">进行中的项目</span>
              <button
                type="button"
                onClick={() => openQuickCreate('project')}
                title="新立项目"
                className="text-[#7B857F] hover:text-[#137660] p-0.5 rounded cursor-pointer"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
            <div className="space-y-0.5">
              {state.projects.filter(p=>p.status!=='completed').map((proj) => {
                const active = route.type === 'project' && route.projectId === proj.id;
                const dotCls =
                  proj.status === 'completed'
                    ? 'bg-[#94A39B]'
                    : proj.statusColor === 'amber'
                      ? 'bg-[#D98218]'
                      : proj.statusColor === 'emerald'
                        ? 'bg-[#137660]'
                        : 'bg-[#4E719A]';
                return (
                  <button
                  key={proj.id} {...drop('bind',proj.id)}
                    type="button"
                    onClick={() => navigate({ type: 'project', projectId: proj.id })}
                    onContextMenu={(e) =>
                      openContextMenu(
                        e,
                        [
                          {
                            id: 'p-open',
                            label: '打开项目工作台',
                            icon: ExternalLink,
                            onClick: () => navigate({ type: 'project', projectId: proj.id }),
                          },
                          {
                            id: 'p-star',
                            label: proj.starred ? '取消星标收藏' : '星标置顶项目',
                            icon: Star,
                            onClick: () => toggleStarProject(proj.id),
                          },
                          {
                            id: 'p-rename',
                            label: '重命名项目',
                            icon: Edit3,
                            onClick: () =>
                              openRenameModal({
                                kind: 'project',
                                id: proj.id,
                                currentName: proj.name,
                              }),
                          },
                          {
                            id: 'p-done',
                            label: '标记整个项目结项',
                            icon: CheckCircle2,
                            disabled: proj.status === 'completed',
                            dividerBefore: true,
                            onClick: () => completeProject(proj.id),
                          },
                        ],
                        `项目 · ${proj.name}`
                      )
                    }
                    className={navItemCls(active)}
                  >
                    <LayoutGrid className="w-3.5 h-3.5 shrink-0 opacity-70" />
                    <span className="flex-1 text-left truncate">{proj.name}</span>
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotCls}`}
                      title={
                        proj.status === 'waiting'
                          ? '等待对方回复'
                          : proj.status === 'completed'
                            ? '已结项'
                            : '推进中'
                      }
                    />
                  </button>
                );
              })}
              {!!completed.length&&<details className="text-xs text-[#7B857F] px-2 py-1"><summary className="cursor-pointer">已结项 ({completed.length})</summary>
              {completed.map(p=><button key={p.id} {...drop('bind',p.id)} className={navItemCls(false)} onClick={()=>navigate({type:'project',projectId:p.id})}>{p.name}</button>)}</details>}
            </div>
          </div>

          {/* Folder Tree */}
          <div>
            <div className="px-2.5 mb-1 flex items-center justify-between">
              <span className="text-[11px] font-medium text-[#7B857F]">资料目录树</span>
                <button title="新建文件夹" className="ml-auto mr-2 cursor-pointer" onClick={()=>openQuickCreate('folder')}><Folder className="w-3 h-3"/></button>
              <button
                type="button"
                onClick={() => openQuickCreate('md')}
                title="新建本地文档"
                className="text-[#7B857F] hover:text-[#137660] p-0.5 rounded cursor-pointer"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
            <div className="space-y-0.5">
              {tree()}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Dock: Device Pairing & System Health */}
      <div className="p-2.5 border-t border-[#E5E7E2] bg-[#ECEFE9]/70">
        <button
          type="button"
          onClick={() => navigate({ type: 'devices' })}
          className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-md text-left transition-colors cursor-pointer ${
            route.type === 'devices'
              ? 'bg-white text-[#137660] shadow-xs'
              : 'hover:bg-white/80 text-[#343C37]'
          }`}
        >
          <span className={`w-2 h-2 rounded-full shrink-0 ${deviceDotColor}`} />
          <div className="min-w-0 flex-1">
            <div className="text-[12px] font-medium truncate">{window.assistant.web?'客户端与资料库':'设备配对与系统体检'}</div>
            <div className="text-[11px] text-[#6B7670] truncate">
              {window.assistant.web?'网页共享 · 下载客户端':state.deviceHealth.connectionLabel}
            </div>
          </div>
        </button>
      </div>

      {/* Draggable Right Resize Handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="拖动调整侧边栏宽度（双击恢复默认）"
        title="左右拖动调整侧边栏宽度（双击恢复默认 248px）"
        onMouseDown={(e) => {
          e.preventDefault();
          setIsResizing(true);
        }}
        onDoubleClick={() => setSidebarWidth(248)}
        className={`absolute top-0 right-0 bottom-0 w-1.5 -mr-[3px] z-20 cursor-col-resize group transition-colors ${
          isResizing ? 'bg-[#137660]/40' : 'hover:bg-[#137660]/25'
        }`}
      />
    </aside>
  );
}
