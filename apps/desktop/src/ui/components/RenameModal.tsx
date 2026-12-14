import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useAssistant } from '../context/AssistantContext';

export function RenameModal() {
  const { renameTarget, closeRenameModal, confirmRename } = useAssistant();
  const [value, setValue] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (renameTarget) {
      setValue(renameTarget.currentName);
      window.setTimeout(() => {
        inputRef.current?.focus();
        inputRef.current?.select();
      }, 30);
    }
  }, [renameTarget]);

  if (!renameTarget) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return;
    confirmRename(value.trim());
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-[#1C211E]/30 flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeRenameModal();
      }}
    >
      <div className="w-full max-w-[400px] bg-white rounded-xl border border-[#DCE0D8] shadow-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E5E7E2] flex items-center justify-between">
          <h3 className="text-[14px] font-semibold text-[#1C211E]">
            重命名{renameTarget.kind === 'folder' ? '目录' : renameTarget.kind === 'project' ? '项目' : '文件'}
          </h3>
          <button
            type="button"
            onClick={closeRenameModal}
            className="p-1 text-[#7B857F] hover:text-[#1C211E] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-4">
          <input
            ref={inputRef}
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[#D5D9D1] text-[13.5px] outline-none focus:border-[#137660]"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={closeRenameModal}
              className="px-3 py-1.5 rounded-md border border-[#DCE0D8] text-[12.5px] text-[#515B55] cursor-pointer"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={!value.trim()}
              className="px-4 py-1.5 rounded-md bg-[#137660] hover:bg-[#0F6250] disabled:bg-[#C6D5D0] text-white text-[12.5px] font-medium cursor-pointer"
            >
              保存名称
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
