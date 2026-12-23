import React from 'react';

interface TuiPanelProps {
  title: string;
  rightLabel?: React.ReactNode;
  active?: boolean;
  className?: string;
  bodyClassName?: string;
  children: React.ReactNode;
}

export function TuiPanel({
  title,
  rightLabel,
  active = false,
  className = '',
  bodyClassName = '',
  children,
}: TuiPanelProps) {
  return (
    <section
      className={`relative bg-[#11131b] border ${
        active ? 'border-[#7dcfff]' : 'border-[#262b3d]'
      } transition-colors ${className}`}
    >
      {/* Embedded system24 / TUI top-border title */}
      <div className="absolute -top-[0.62rem] left-3 px-1.5 bg-[#11131b] text-[0.72rem] uppercase tracking-wider flex items-center gap-1.5 select-none">
        <span className={active ? 'text-[#7dcfff] font-semibold' : 'text-[#7982a9]'}>
          {title}
        </span>
      </div>
      {rightLabel && (
        <div className="absolute -top-[0.62rem] right-3 px-1.5 bg-[#11131b] text-[0.72rem] text-[#565f89] flex items-center gap-2 select-none">
          {rightLabel}
        </div>
      )}
      <div className={`p-3 pt-4 ${bodyClassName}`}>{children}</div>
    </section>
  );
}
