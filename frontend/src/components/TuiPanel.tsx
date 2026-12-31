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
      className={`panel-frame ${active ? 'panel-frame-active' : ''} ${className}`}
    >
      <div className="panel-header">
        <div className="panel-title">
          <span>{title}</span>
        </div>
        {rightLabel && <div className="panel-right">{rightLabel}</div>}
      </div>
      <div className={`panel-body ${bodyClassName}`}>{children}</div>
    </section>
  );
}
