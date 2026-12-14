import { lazy, Suspense } from 'react'
import { PhoneStreamView } from './views/PhoneStreamView'
import { CheckCircle2 } from 'lucide-react';
const BitableView = lazy(()=>import('./components/BitableView').then(m=>({default:m.BitableView})))
import { ContactDrawer } from './components/ContactDrawer';
import { ContextMenu } from './components/ContextMenu';
const DocumentEditorPane = lazy(()=>import('./components/DocumentEditorPane').then(m=>({default:m.DocumentEditorPane})))
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { QuickCreateModal } from './components/QuickCreateModal';
import { RenameModal } from './components/RenameModal';
import { RestTrayDrawer } from './components/RestTrayDrawer';
import { Sidebar } from './components/Sidebar';
const SpreadsheetView = lazy(()=>import('./components/SpreadsheetView').then(m=>({default:m.SpreadsheetView})))
import { TopBar } from './components/TopBar';
import { AssistantProvider, useAssistant } from './context/AssistantContext';
import { CollectionView } from './views/CollectionView';
import { CommitmentsView } from './views/CommitmentsView';
import { DevicesView } from './views/DevicesView';
import { LedgerView } from './views/LedgerView';
import { ProjectWorkbenchView } from './views/ProjectWorkbenchView';
import { TodayView } from './views/TodayView';

function MainWorkspace() {
  const { state, route } = useAssistant();

  if(route.type==='stream') return <PhoneStreamView/>
  if (route.type === 'today') return <TodayView />;
  if (route.type === 'commitments') return <CommitmentsView />;
  if (route.type === 'ledger') return <LedgerView />;
  if (route.type === 'favorites') return <CollectionView mode="favorites" />;
  if (route.type === 'recent') return <CollectionView mode="recent" />;
  if (route.type === 'devices') return <DevicesView />;
  if (route.type === 'project') return <ProjectWorkbenchView projectId={route.projectId} />;

  if (route.type === 'file') {
    const file = state.files.find((f) => f.id === route.fileId);
    if (!file) {
      return (
        <div className="p-8 text-center text-[13.5px] text-[#7B857F]">
          未找到该本地文件，请从左侧资料目录树重新选择。
        </div>
      );
    }
    if (file.kind === 'md') return <DocumentEditorPane key={file.id} file={file} />;
    if (file.kind === 'bitable') return <BitableView key={file.id} file={file} />;
    return <SpreadsheetView key={file.id} file={file} />;
  }

  return <TodayView />;
}

function ToastBar() {
  const { toast } = useAssistant();
  if (!toast) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex items-center gap-2.5 bg-[#1C211E] text-white px-4 py-2.5 rounded-lg shadow-lg text-[12.5px] max-w-[420px]">
      <CheckCircle2 className="w-4 h-4 text-[#4ECBA8] shrink-0" />
      <span className="leading-snug">{toast.message}</span>
      {toast.undoLabel && toast.onUndo && (
        <button
          type="button"
          onClick={toast.onUndo}
          className="ml-1 text-[#7EE2C5] hover:underline font-medium shrink-0 cursor-pointer"
        >
          {toast.undoLabel}
        </button>
      )}
    </div>
  );
}

function WorkbenchShell() {
  const { contextMenu, closeContextMenu } = useAssistant();

  return (
    <div className="h-screen w-screen overflow-hidden flex bg-[#F7F8F6] text-[#1C211E]">
      <Sidebar />

      <div className="flex-1 min-w-0 h-full flex flex-col overflow-hidden">
        <TopBar />
        <main className="flex-1 min-h-0 overflow-hidden">
          <Suspense fallback={<div className="paper">正在打开…</div>}><MainWorkspace /></Suspense>
        </main>
      </div>

      {/* Contextual Drawers & Global Floating Overlays */}
      <RestTrayDrawer />
      <ContactDrawer />
      <GlobalSearchModal />
      <QuickCreateModal />
      <RenameModal />
      <ContextMenu menu={contextMenu} onClose={closeContextMenu} />
      <ToastBar />
    </div>
  );
}

export default function App() {
  return (
    <AssistantProvider>
      <WorkbenchShell />
    </AssistantProvider>
  );
}
