import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useAssistant } from '../context/AssistantContext';

export function QuickCreateModal() {
  const { state, quickCreateKind, quickCreateFolderId, closeQuickCreate, createWorkspaceItem } =
    useAssistant();
  const [name, setName] = useState('');
  const [folderId, setFolderId] = useState(state.folders[0]?.id || 'root');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (quickCreateKind) {
      setName('');
      setFolderId(quickCreateFolderId || 'root');
      window.setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [quickCreateKind, quickCreateFolderId]);

  if (!quickCreateKind || quickCreateKind === 'todo' || quickCreateKind === 'study') return null;

  const titleMap: Record<string, string> = {
    folder:'新建文件夹',
    md: '新建本地 Markdown 文档 (.md)',
    bitable: '新建本地多维表格 (Bitable)',
    xlsx: '新建电子表格 (.sheet.json)',
    project: '新立一个动态项目',
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    createWorkspaceItem({
      kind: quickCreateKind,
      name: name.trim(),
      folderId: quickCreateKind === 'project' ? undefined : folderId,
    });
    closeQuickCreate();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1C211E]/30 flex items-center justify-center px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeQuickCreate();
      }}
    >
      <div className="w-full max-w-[440px] bg-white rounded-xl border border-[#DCE0D8] shadow-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#E5E7E2] flex items-center justify-between">
          <h3 className="text-[14.5px] font-semibold text-[#1C211E]">
            {titleMap[quickCreateKind]}
          </h3>
          <button
            type="button"
            onClick={closeQuickCreate}
            className="p-1 text-[#7B857F] hover:text-[#1C211E] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <label className="block text-[12px] font-medium text-[#515B55] mb-1.5">
              名称
            </label>
            <input
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={
                quickCreateKind === 'project'
                  ? '例如：阳台绿植自动滴灌改造'
                  : '例如：书房照明验收清单'
              }
              className="w-full px-3 py-2 rounded-lg border border-[#D5D9D1] text-[13.5px] outline-none focus:border-[#137660]"
            />
          </div>

          {quickCreateKind !== 'project' && (
            <div>
              <label className="block text-[12px] font-medium text-[#515B55] mb-1.5">
                存放目录
              </label>
              <select
                value={folderId}
                onChange={(e) => setFolderId(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-[#D5D9D1] text-[13px] bg-white outline-none focus:border-[#137660]"
              >
                {state.folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={closeQuickCreate}
              className="px-3.5 py-1.5 rounded-md border border-[#DCE0D8] text-[12.5px] text-[#515B55] hover:bg-[#F5F7F3] cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="px-4 py-1.5 rounded-md bg-[#137660] hover:bg-[#0F6250] disabled:bg-[#C6D5D0] text-white text-[12.5px] font-medium cursor-pointer"
            >
              确认新建
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
