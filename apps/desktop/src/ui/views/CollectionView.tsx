import { Clock, FileSpreadsheet, FileText, FolderKanban, Star, Table2 } from 'lucide-react';
import { useAssistant } from '../context/AssistantContext';

export function CollectionView({ mode }: { mode: 'favorites' | 'recent' }) {
  const { state, navigate } = useAssistant();

  const projects =
    mode === 'favorites'
      ? state.projects.filter((p) => p.starred)
      : state.recentProjectIds
          .map((id) => state.projects.find((p) => p.id === id))
          .filter((p): p is NonNullable<typeof p> => Boolean(p));

  const files =
    mode === 'favorites'
      ? state.files.filter((f) => f.starred)
      : state.recentFileIds
          .map((id) => state.files.find((f) => f.id === id))
          .filter((f): f is NonNullable<typeof f> => Boolean(f));

  return (
    <div className="h-full overflow-y-auto px-6 py-5">
      <div className="max-w-[980px] mx-auto space-y-6">
        <div className="flex items-center gap-2">
          {mode === 'favorites' ? (
            <Star className="w-5 h-5 text-[#C27D16]" />
          ) : (
            <Clock className="w-5 h-5 text-[#137660]" />
          )}
          <h1 className="text-[19px] font-semibold text-[#1C211E]">
            {mode === 'favorites' ? '星标收藏置顶' : '最近使用的项目与资料'}
          </h1>
        </div>

        <section className="space-y-2.5">
          <h2 className="text-[13px] font-semibold text-[#515B55]">项目</h2>
          {projects.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#E5E7E2] p-6 text-[13px] text-[#7B857F]">
              暂无收藏的项目，可在项目顶部点亮星标置顶。
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => navigate({ type: 'project', projectId: p.id })}
                  className="bg-white rounded-xl border border-[#E5E7E2] hover:border-[#137660]/50 p-4 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 text-[14px] font-semibold text-[#1C211E]">
                    <FolderKanban className="w-4 h-4 text-[#137660]" />
                    <span>{p.name}</span>
                  </div>
                  <p className="text-[12.5px] text-[#636E68] mt-1.5 line-clamp-2">
                    {p.summaryText}
                  </p>
                </button>
              ))}
            </div>
          )}
        </section>

        <section className="space-y-2.5">
          <h2 className="text-[13px] font-semibold text-[#515B55]">本地文档与表格</h2>
          <div className="bg-white rounded-xl border border-[#E5E7E2] divide-y divide-[#F0F2EE]">
            {files.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => navigate({ type: 'file', fileId: f.id })}
                className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[#FAFBF9] text-left transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {f.kind === 'md' && <FileText className="w-4 h-4 text-[#35547A] shrink-0" />}
                  {f.kind === 'bitable' && <Table2 className="w-4 h-4 text-[#137660] shrink-0" />}
                  {f.kind === 'xlsx' && (
                    <FileSpreadsheet className="w-4 h-4 text-[#9A5B13] shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-medium text-[#1C211E] truncate">
                      {f.name}
                    </div>
                    <div className="text-[11.5px] text-[#7B857F]">
                      {f.folderName}
                      {f.projectName ? ` · ${f.projectName}` : ''}
                    </div>
                  </div>
                </div>
                <span className="text-[11.5px] font-mono text-[#7B857F] shrink-0">
                  {f.updatedAt}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
