import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LucideIcon } from 'lucide-react';

export interface ContextMenuItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  dividerBefore?: boolean;
  onClick: () => void;
}

export interface ContextMenuState {
  x: number;
  y: number;
  title?: string;
  items: ContextMenuItem[];
}

export function ContextMenu({
  menu,
  onClose,
}: {
  menu: ContextMenuState | null;
  onClose: () => void;
}) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!menu) return;
    const el = menuRef.current;
    const width = el?.offsetWidth || 210;
    const height = el?.offsetHeight || 240;
    const padding = 8;
    const left = Math.min(menu.x, window.innerWidth - width - padding);
    const top = Math.min(menu.y, window.innerHeight - height - padding);
    setPos({ left: Math.max(padding, left), top: Math.max(padding, top) });
  }, [menu]);

  useEffect(() => {
    if (!menu) return;
    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleScroll = () => onClose();
    window.addEventListener('mousedown', handleMouseDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('wheel', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('mousedown', handleMouseDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('wheel', handleScroll);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  return (
    <div
      ref={menuRef}
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
      className="fixed z-[90] min-w-[204px] bg-white rounded-lg border border-[#D8DDD5] shadow-[0_10px_30px_rgba(28,33,30,0.14)] py-1.5 select-none text-[12.5px]"
    >
      {menu.title && (
        <div className="px-3 py-1 mb-0.5 text-[11px] font-medium text-[#7B857F] truncate max-w-[220px] border-b border-[#F0F2EE]">
          {menu.title}
        </div>
      )}
      {menu.items.map((item) => {
        const Icon = item.icon;
        return (
          <div key={item.id}>
            {item.dividerBefore && <div className="my-1 border-t border-[#ECEFE9]" />}
            <button
              type="button"
              disabled={item.disabled}
              onClick={() => {
                if (item.disabled) return;
                onClose();
                item.onClick();
              }}
              className={`w-full px-3 py-1.5 flex items-center justify-between gap-4 text-left transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                item.danger
                  ? 'text-[#B43832] hover:bg-[#FDF0EF]'
                  : 'text-[#242B27] hover:bg-[#F2F5F1] hover:text-[#137660]'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                {Icon && <Icon className="w-3.5 h-3.5 shrink-0 opacity-80" />}
                <span className="truncate">{item.label}</span>
              </span>
              {item.shortcut && (
                <span className="text-[10.5px] font-mono text-[#8E9892] shrink-0">
                  {item.shortcut}
                </span>
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
}
