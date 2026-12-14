import React from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { ScreenshotAsset } from '../types/assistant';

interface ScreenshotGraphicProps {
  template: ScreenshotAsset['template'];
  compact?: boolean;
}

export const ScreenshotGraphic: React.FC<ScreenshotGraphicProps> = ({ template, compact = false }) => {
  if (template === 'quote_sheet') {
    return (
      <svg
        viewBox="0 0 220 280"
        className="w-full h-full object-cover select-none"
        role="img"
        aria-label="微信木作报价单截图"
      >
        <rect width="220" height="280" fill="#EDEDED" />
        {/* WeChat header */}
        <rect width="220" height="34" fill="#F5F5F5" />
        <line x1="0" y1="34" x2="220" y2="34" stroke="#E2E2E2" strokeWidth="1" />
        <text x="110" y="21" textAnchor="middle" fill="#1C211E" fontSize="11" fontWeight="600">
          张师傅 · 定制木作
        </text>
        {/* Avatar & quote card bubble */}
        <rect x="12" y="46" width="24" height="24" rx="4" fill="#137660" />
        <text x="24" y="62" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="600">
          张
        </text>
        <rect x="44" y="46" width="160" height="148" rx="8" fill="#FFFFFF" stroke="#E5E7E2" strokeWidth="1" />
        <text x="54" y="64" fill="#137660" fontSize="10" fontWeight="600">
          书房北墙书柜报价单
        </text>
        <line x1="54" y1="71" x2="194" y2="71" stroke="#EEF0EC" strokeWidth="1" />
        <text x="54" y="88" fill="#4A524D" fontSize="9.5">
          主材：18mm 多层板 W980
        </text>
        <text x="54" y="105" fill="#4A524D" fontSize="9.5">
          门板：极窄黑框长虹玻璃 ×3
        </text>
        <text x="54" y="122" fill="#4A524D" fontSize="9.5">
          尺寸：1840 × 2400 × 350mm
        </text>
        <text x="54" y="139" fill="#4A524D" fontSize="9.5">
          五金：含缓冲铰链与防撞条
        </text>
        <rect x="54" y="150" width="140" height="32" rx="6" fill="#EBF5F2" />
        <text x="62" y="164" fill="#646E68" fontSize="8.5">
          整套实报总价
        </text>
        <text x="62" y="177" fill="#137660" fontSize="13" fontWeight="700">
          ¥1,280 元
        </text>
        {/* User reply bubble */}
        <rect x="74" y="206" width="104" height="32" rx="6" fill="#95EC69" />
        <text x="84" y="220" fill="#1C211E" fontSize="9.5">
          好的，长虹玻璃门
        </text>
        <text x="84" y="232" fill="#1C211E" fontSize="9.5">
          是包安装上楼吧？
        </text>
        <rect x="184" y="206" width="24" height="24" rx="4" fill="#646E68" />
        <text x="196" y="222" textAnchor="middle" fill="#FFFFFF" fontSize="10">
          我
        </text>
        {!compact && (
          <text x="110" y="264" textAnchor="middle" fill="#8C948E" fontSize="8.5">
            11:24
          </text>
        )}
      </svg>
    );
  }

  if (template === 'board_chat') {
    return (
      <svg
        viewBox="0 0 220 280"
        className="w-full h-full object-cover select-none"
        role="img"
        aria-label="微信多层板色卡与玻璃讨论截图"
      >
        <rect width="220" height="280" fill="#EDEDED" />
        <rect width="220" height="34" fill="#F5F5F5" />
        <line x1="0" y1="34" x2="220" y2="34" stroke="#E2E2E2" strokeWidth="1" />
        <text x="110" y="21" textAnchor="middle" fill="#1C211E" fontSize="11" fontWeight="600">
          张师傅 · 定制木作
        </text>
        <rect x="12" y="48" width="24" height="24" rx="4" fill="#137660" />
        <text x="24" y="64" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="600">
          张
        </text>
        <rect x="44" y="48" width="156" height="92" rx="8" fill="#FFFFFF" stroke="#E5E7E2" />
        <text x="54" y="66" fill="#1C211E" fontSize="9.5" fontWeight="600">
          色卡样板对比（自然光）
        </text>
        {/* Two color swatches */}
        <rect x="54" y="76" width="62" height="44" rx="5" fill="#E9DEC9" stroke="#D5C8B0" />
        <text x="85" y="102" textAnchor="middle" fill="#5A4D3B" fontSize="8.5" fontWeight="600">
          浅橡木 W980
        </text>
        <rect x="124" y="76" width="66" height="44" rx="5" fill="#DCE6E4" stroke="#B6C9C5" />
        <line x1="134" y1="76" x2="134" y2="120" stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="2" />
        <line x1="144" y1="76" x2="144" y2="120" stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="2" />
        <line x1="154" y1="76" x2="154" y2="120" stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="2" />
        <line x1="164" y1="76" x2="164" y2="120" stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="2" />
        <line x1="174" y1="76" x2="174" y2="120" stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="2" />
        <text x="157" y="102" textAnchor="middle" fill="#1C211E" fontSize="8.5" fontWeight="600">
          超白长虹玻
        </text>
        <text x="54" y="132" fill="#646E68" fontSize="8.5">
          封边用 PUR 同色，不会发黄
        </text>
        {/* Second chat bubble */}
        <rect x="44" y="152" width="150" height="42" rx="8" fill="#FFFFFF" stroke="#E5E7E2" />
        <text x="54" y="169" fill="#1C211E" fontSize="9.5">
          长虹玻璃选超白钢化，不泛绿，
        </text>
        <text x="54" y="184" fill="#1C211E" fontSize="9.5">
          背板帮你留好插座开孔位置。
        </text>
      </svg>
    );
  }

  if (template === 'deposit_term') {
    return (
      <svg
        viewBox="0 0 220 280"
        className="w-full h-full object-cover select-none"
        role="img"
        aria-label="微信订金与排期约定截图"
      >
        <rect width="220" height="280" fill="#EDEDED" />
        <rect width="220" height="34" fill="#F5F5F5" />
        <line x1="0" y1="34" x2="220" y2="34" stroke="#E2E2E2" strokeWidth="1" />
        <text x="110" y="21" textAnchor="middle" fill="#1C211E" fontSize="11" fontWeight="600">
          张师傅 · 定制木作
        </text>
        {/* Transfer card */}
        <rect x="52" y="54" width="152" height="66" rx="8" fill="#F29B38" />
        <circle cx="72" cy="78" r="11" fill="#FFFFFF" fillOpacity="0.22" />
        <text x="72" y="82" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="700">
          ✓
        </text>
        <text x="90" y="75" fill="#FFFFFF" fontSize="12" fontWeight="700">
          ¥300.00
        </text>
        <text x="90" y="89" fill="#FFF7EB" fontSize="8.5">
          已被接收 · 书柜订金
        </text>
        <rect x="52" y="102" width="152" height="18" rx="0" fill="#FFFFFF" />
        <text x="62" y="114" fill="#646E68" fontSize="8">
          微信转账 · 尾款 ¥980 验收后付
        </text>
        {/* Reply */}
        <rect x="12" y="136" width="24" height="24" rx="4" fill="#137660" />
        <text x="24" y="152" textAnchor="middle" fill="#FFFFFF" fontSize="11" fontWeight="600">
          张
        </text>
        <rect x="44" y="136" width="158" height="52" rx="8" fill="#FFFFFF" stroke="#E5E7E2" />
        <text x="54" y="153" fill="#1C211E" fontSize="9.5">
          收到订金 300！今天下单开料，
        </text>
        <text x="54" y="168" fill="#1C211E" fontSize="9.5">
          周四下午先沟通复尺细节，下周
        </text>
        <text x="54" y="182" fill="#1C211E" fontSize="9.5">
          三上午准时上门装好。
        </text>
      </svg>
    );
  }

  if (template === 'property_notice') {
    return (
      <svg
        viewBox="0 0 220 280"
        className="w-full h-full object-cover select-none"
        role="img"
        aria-label="物业装修报备说明单"
      >
        <rect width="220" height="280" fill="#F8F6F0" />
        <rect x="16" y="18" width="188" height="244" rx="6" fill="#FFFFFF" stroke="#DDDCD5" />
        <text x="110" y="46" textAnchor="middle" fill="#1C211E" fontSize="12" fontWeight="700">
          住宅局部改造报备须知
        </text>
        <line x1="32" y1="58" x2="188" y2="58" stroke="#E5E7E2" />
        <text x="32" y="80" fill="#4A524D" fontSize="9">
          1. 静音作业时段：
        </text>
        <text x="40" y="96" fill="#137660" fontSize="9.5" fontWeight="600">
          工作日 08:30–12:00 / 14:00–18:00
        </text>
        <text x="32" y="118" fill="#4A524D" fontSize="9">
          2. 进场前须提交材料：
        </text>
        <text x="40" y="134" fill="#4A524D" fontSize="8.5">
          • 业主报备回执表（签字拍照）
        </text>
        <text x="40" y="149" fill="#4A524D" fontSize="8.5">
          • 施工师傅出入证登记
        </text>
        <rect x="32" y="170" width="156" height="44" rx="6" fill="#FDF6E7" />
        <text x="42" y="188" fill="#9A5B13" fontSize="8.5" fontWeight="600">
          物业服务中心电话：021-5892-3100
        </text>
        <text x="42" y="203" fill="#9A5B13" fontSize="8">
          电梯保护垫可至 B1 值班室免费借用
        </text>
      </svg>
    );
  }

  // site_measure / default
  return (
    <svg
      viewBox="0 0 220 280"
      className="w-full h-full object-cover select-none"
      role="img"
      aria-label="书房北墙尺寸实测草图"
    >
      <rect width="220" height="280" fill="#F2F4F0" />
      <rect x="20" y="34" width="180" height="212" rx="6" fill="#FFFFFF" stroke="#D5DBD5" />
      <text x="110" y="58" textAnchor="middle" fill="#1C211E" fontSize="11" fontWeight="600">
        书房北墙实测尺寸
      </text>
      {/* Cabinet elevation drawing */}
      <rect x="44" y="76" width="132" height="128" fill="#EBF5F2" stroke="#137660" strokeWidth="1.5" />
      <line x1="110" y1="76" x2="110" y2="204" stroke="#137660" strokeWidth="1" strokeDasharray="3 2" />
      <line x1="44" y1="146" x2="176" y2="146" stroke="#137660" strokeWidth="1" />
      <text x="110" y="70" textAnchor="middle" fill="#137660" fontSize="9.5" fontWeight="600">
        净宽 1840 mm
      </text>
      <text x="33" y="142" textAnchor="middle" fill="#137660" fontSize="9" transform="rotate(-90 33 142)">
        高 2400 mm
      </text>
      {/* Socket marker */}
      <rect x="56" y="182" width="16" height="12" rx="2" fill="#FDF6E7" stroke="#9A5B13" />
      <text x="78" y="191" fill="#9A5B13" fontSize="8.5" fontWeight="600">
        五孔插座（离地 320mm）
      </text>
      <text x="110" y="226" textAnchor="middle" fill="#646E68" fontSize="8.5">
        踢脚线厚 14mm · 深度限 350mm
      </text>
    </svg>
  );
};

interface LightboxProps {
  assets: ScreenshotAsset[];
  initialIndex: number;
  onClose: () => void;
}

export const ScreenshotLightbox: React.FC<LightboxProps> = ({
  assets,
  initialIndex,
  onClose,
}) => {
  const [idx, setIdx] = React.useState(initialIndex);
  const current = assets[idx];

  if (!current) return null;

  return (
    <div className="absolute inset-0 z-50 bg-[#141816]/95 flex flex-col animate-fade-fast">
      {/* Header */}
      <div className="flex items-center justify-between px-4 pt-3 pb-2 text-white">
        <div className="text-sm font-medium tabular-nums">
          {idx + 1} / {assets.length}
        </div>
        <button
          onClick={onClose}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-white/80 hover:text-white active:bg-white/10"
          aria-label="关闭大图预览"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Preview */}
      <div className="flex-1 flex items-center justify-center px-6 py-2 relative">
        <div className="w-full max-w-[320px] max-h-[60dvh] aspect-[220/280] rounded-2xl overflow-hidden shadow-2xl border border-white/15 bg-white">
          {current.src ? <img src={current.src} alt={current.caption} className="w-full h-full object-contain" /> : <ScreenshotGraphic template={current.template} />}
        </div>

        {assets.length > 1 && idx > 0 && (
          <button
            onClick={() => setIdx((i) => Math.max(0, i - 1))}
            className="absolute left-2 min-h-[44px] min-w-[44px] rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/70"
            aria-label="上一张"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        {assets.length > 1 && idx < assets.length - 1 && (
          <button
            onClick={() => setIdx((i) => Math.min(assets.length - 1, i + 1))}
            className="absolute right-2 min-h-[44px] min-w-[44px] rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/70"
            aria-label="下一张"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Caption & Thumbnail Strip */}
      <div className="px-5 pb-6 pt-2 text-center">
        <p className="text-sm text-white font-medium">{current.caption}</p>
        <p className="text-xs text-white/60 mt-1 tabular-nums">
          截屏时间 {current.timestamp}
        </p>
        {assets.length > 1 && (
          <div className="flex items-center justify-center gap-2 mt-3">
            {assets.map((item, i) => (
              <button
                key={item.id+i}
                onClick={() => setIdx(i)}
                className={`h-1.5 rounded-full transition-all ${
                  i === idx ? 'w-6 bg-[#5CC8AE]' : 'w-1.5 bg-white/30'
                }`}
                aria-label={`切换到第 ${i + 1} 张`}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
