import {
  BellOff,
  Inbox,
  PanelLeftClose,
  PanelLeftOpen,
  Star,
  Zap,
} from 'lucide-react';
import { useAssistant } from '../context/AssistantContext';

export function TopBar() {
  const {
    state,
    route,
    sidebarCollapsed,
    setSidebarCollapsed,
    toggleStarCurrent,
    isFocusMode,
    toggleFocusMode,
    isRestTrayOpen,
    setRestTrayOpen,
    travel,
    openCapsule,
  } = useAssistant();

  const unreadRestCount = state.restTray.filter((n) => !n.read).length;

  let breadcrumbs: string[] = ['秘书中枢', '今天'];
  let canStar = false;
  let isStarred = false;

  if (route.type === 'today') breadcrumbs = ['秘书中枢', '今天指挥台'];
  else if(route.type==='stream') breadcrumbs=['秘书中枢','收集与记录流'];
  else if (route.type === 'commitments') breadcrumbs = ['秘书中枢', '人脉关系表'];
  else if (route.type === 'ledger') breadcrumbs = ['秘书中枢', '账本与契约'];
  else if (route.type === 'favorites') breadcrumbs = ['本地资料空间', '收藏'];
  else if (route.type === 'recent') breadcrumbs = ['本地资料空间', '最近使用'];
  else if (route.type === 'devices') breadcrumbs = window.assistant.web ? ['网页版','客户端与资料库'] : ['系统舱', '设备配对与系统体检'];
  else if (route.type === 'project') {
    const proj = state.projects.find((p) => p.id === route.projectId);
    breadcrumbs = ['进行中的项目', proj?.name || '项目'];
    canStar = Boolean(proj);
    isStarred = Boolean(proj?.starred);
  } else if (route.type === 'file') {
    const file = state.files.find((f) => f.id === route.fileId);
    breadcrumbs = ['资料空间', file?.folderName || '目录', file?.name || '文档'];
    canStar = Boolean(file);
    isStarred = Boolean(file?.starred);
  }

  if (window.assistant.web && breadcrumbs[0] === '本地资料空间') breadcrumbs[0]='共享资料空间'
  return (
    <header className="h-12 shrink-0 bg-[#FFFFFF] border-b border-[#E5E7E2] px-4 flex items-center justify-between gap-4 select-none">
      {/* Left: Collapse + Breadcrumb + Star */}
      <div className="flex items-center gap-2 min-w-0">
        <button className="nav-arrow" title="后退 Alt+Left" onClick={()=>travel(-1)}>←</button>
        <button className="nav-arrow" title="前进 Alt+Right" onClick={()=>travel(1)}>→</button>
        <button
          type="button"
          onClick={() => setSidebarCollapsed((v) => !v)}
          title={sidebarCollapsed ? '展开侧边栏' : '折叠侧边栏'}
          className="p-1.5 rounded-md text-[#636E68] hover:bg-[#F1F3EF] hover:text-[#1C211E] transition-colors cursor-pointer shrink-0"
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="w-4 h-4" />
          ) : (
            <PanelLeftClose className="w-4 h-4" />
          )}
        </button>

        <nav aria-label="面包屑" className="flex items-center gap-1.5 text-[13px] min-w-0">
          {breadcrumbs.map((seg, idx) => (
            <span key={seg + idx} className="flex items-center gap-1.5 min-w-0">
              {idx > 0 && <span className="text-[#B8C0BA] shrink-0">/</span>}
              <span
                className={
                  idx === breadcrumbs.length - 1
                    ? 'font-medium text-[#1C211E] truncate'
                    : 'text-[#737E78] whitespace-nowrap shrink-0'
                }
              >
                {seg}
              </span>
            </span>
          ))}
        </nav>

        {canStar && (
          <button
            type="button"
            onClick={toggleStarCurrent}
            title={isStarred ? '取消星标收藏' : '星标收藏'}
            className={`p-1 rounded-md transition-colors cursor-pointer shrink-0 ${
              isStarred
                ? 'text-[#C27D16] hover:bg-[#FDF6E7]'
                : 'text-[#9BA59F] hover:bg-[#F1F3EF] hover:text-[#515B55]'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${isStarred ? 'fill-current' : ''}`} />
          </button>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {/* 1. Focus DND + Rest Tray */}
        <div className="flex items-center rounded-md border border-[#E2E6DF] bg-[#F8F9F7] p-0.5">
          <button
            type="button"
            onClick={toggleFocusMode}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[12px] transition-colors cursor-pointer whitespace-nowrap ${
              isFocusMode
                ? 'bg-[#137660] text-white font-medium'
                : 'text-[#4B554F] hover:text-[#1C211E]'
            }`}
            title="开启心流免打扰（仅硬时间红线允许穿透）"
          >
            <BellOff className="w-3.5 h-3.5 shrink-0" />
            <span>{isFocusMode ? '心流免打扰中' : '心流免打扰'}</span>
          </button>
          <span className="w-px h-3.5 bg-[#DCE0D8] mx-0.5" />
          <button
            type="button"
            onClick={() => setRestTrayOpen(!isRestTrayOpen)}
            className={`flex items-center gap-1.5 px-2 py-1 rounded text-[12px] transition-colors cursor-pointer whitespace-nowrap ${
              isRestTrayOpen
                ? 'bg-white text-[#137660] font-medium shadow-2xs'
                : 'text-[#4B554F] hover:text-[#1C211E]'
            }`}
          >
            <Inbox className="w-3.5 h-3.5 shrink-0" />
            <span>休息托盘</span>
            <span className="font-mono tabular-nums text-[11px] text-[#737E78]">
              ({unreadRestCount > 0 ? unreadRestCount : state.restTray.length})
            </span>
          </button>
        </div>

        {/* 4. Floating Quick Capture Capsule Trigger */}
        <button
          type="button"
          onClick={() => openCapsule('reminder')}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-[#137660] hover:bg-[#0F6250] text-white text-[12px] font-medium transition-colors cursor-pointer whitespace-nowrap"
          title="打开极速胶囊"
        >
          <Zap className="w-3.5 h-3.5 shrink-0" />
          <span>极速胶囊</span>
          {!window.assistant.web && <span className="hidden xl:inline text-[10px] font-mono opacity-85 ml-0.5">
            Ctrl+Alt+R/N
          </span>}
        </button>
      </div>
    </header>
  );
}
