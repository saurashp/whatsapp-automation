import React from 'react';

export type MessageStatus = 'QUEUED' | 'SENT' | 'DELIVERED' | 'FAILED' | 'CANCELLED';

const STATUS_STYLES: Record<MessageStatus, string> = {
  QUEUED: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  SENT: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  DELIVERED: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
  FAILED: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  CANCELLED: 'bg-slate-500/20 text-slate-300 border-slate-500/30',
};

export const StatusBadge: React.FC<{ status: MessageStatus }> = ({ status }) => {
  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium border ${STATUS_STYLES[status]}`}
    >
      {status}
    </span>
  );
};
