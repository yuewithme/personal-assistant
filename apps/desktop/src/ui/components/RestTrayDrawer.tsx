import { BellOff, CheckCheck, Inbox, X } from 'lucide-react';
import { useAssistant } from '../context/AssistantContext';

export function RestTrayDrawer() {
  const { state, isRestTrayOpen, setRestTrayOpen, isFocusMode, markRestTrayAllRead, navigate } =
    useAssistant();

  if (!isRestTrayOpen) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-[#1C211E]/15"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setRestTrayOpen(false);
      }}
    >
      <div className="w-[380px] max-w-[92vw] h-full bg-white border-l border-[#E5E7E2] shadow-xl flex flex-col">
        <div className="px-4 py-3.5 border-b border-[#E5E7E2] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Inbox className="w-4 h-4 text-[#137660]" />
            <h2 className="text-[14px] font-semibold text-[#1C211E]">休息托盘</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={markRestTrayAllRead}
              className="flex items-center gap-1 text-[12px] text-[#5B6660] hover:text-[#137660] cursor-pointer"
            >
              <CheckCheck className="w-3.5 h-3.5" />
              <span>全部已知悉</span>
            </button>
            <button
              type="button"
              onClick={() => setRestTrayOpen(false)}
              className="p-1 rounded text-[#7B857F] hover:bg-[#F1F3EF] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="px-4 py-2.5 bg-[#F6F8F5] border-b border-[#E5E7E2] text-[12px] text-[#5B6660] flex items-center gap-2">
          <BellOff className="w-3.5 h-3.5 text-[#137660] shrink-0" />
          <span>
            {isFocusMode
              ? '心流免打扰已开启 · 仅硬时间红线允许穿透，其余低优提醒静默收纳于此。'
              : '仅硬时间红线允许穿透打断；低优快递与记账核对平时温和折叠于此。'}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-[#ECEFE9]">
          {state.restTray.map((item) => (
            <div
              key={item.id}
              className={`px-4 py-3.5 transition-colors ${
                item.read ? 'bg-white opacity-70' : 'bg-[#FCFDFB]'
              }`}
            >
              <div className="flex items-center justify-between text-[11.5px] text-[#7B857F] mb-1">
                <span>{item.source}</span>
                <span className="font-mono tabular-nums">{item.time}</span>
              </div>
              <p className="text-[13px] text-[#1C211E] leading-relaxed">{item.title}</p>
              <div className="mt-2 flex items-center gap-3 text-[12px]">
                {item.route && (
                  <button
                    type="button"
                    onClick={() => {
                      navigate(item.route!,item.target);
                      setRestTrayOpen(false);
                    }}
                    className="text-[#137660] hover:underline cursor-pointer"
                  >
                    前往查看 →
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
