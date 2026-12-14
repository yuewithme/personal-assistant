interface SensitiveValueProps {
  value: string | number;
  kind?: 'currency' | 'note';
  className?: string;
}

export function SensitiveValue({ value, kind = 'currency', className = '' }: SensitiveValueProps) {
    const formatted =
      kind === 'currency'
        ? typeof value === 'number'
          ? `¥${value.toLocaleString('zh-CN', { minimumFractionDigits: value % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}`
          : value
        : String(value);

    return (
      <span
        className={`tabular-nums rounded px-1 py-0.5 bg-[#EBF5F2] text-[#137660] transition-colors ${className}`}
      >
        {formatted}
      </span>
    );
}
