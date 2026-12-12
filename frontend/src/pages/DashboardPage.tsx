import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  RefreshCw,
  Search,
  XCircle,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { axiosClient } from '../api/axiosClient';
import { MessageStatus, StatusBadge } from '../components/StatusBadge';

interface MessageRow {
  id: string;
  direction: 'OUTBOUND' | 'INBOUND';
  renderedBody: string;
  status: MessageStatus;
  providerMsgId: string | null;
  scheduledFor: string | null;
  attempts: number;
  errorReason: string | null;
  createdAt: string;
  contact: {
    id: string;
    name: string;
    phone: string;
    optedOut: boolean;
  };
  template: {
    id: string;
    name: string;
  } | null;
}

interface PaginationInfo {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export const DashboardPage: React.FC = () => {
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [pagination, setPagination] = useState<PaginationInfo>({
    page: 1,
    limit: 15,
    total: 0,
    totalPages: 1,
  });

  const [statusFilter, setStatusFilter] = useState<string>('');
  const [directionFilter, setDirectionFilter] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date>(new Date());

  const fetchMessages = useCallback(
    async (silent = false) => {
      if (!silent) setIsLoading(true);
      try {
        const { data } = await axiosClient.get<{
          messages: MessageRow[];
          pagination: PaginationInfo;
        }>('/messages', {
          params: {
            page,
            limit: 15,
            ...(statusFilter ? { status: statusFilter } : {}),
            ...(directionFilter ? { direction: directionFilter } : {}),
            ...(search.trim() ? { search: search.trim() } : {}),
          },
        });
        setMessages(data.messages);
        setPagination(data.pagination);
        setLastSyncedAt(new Date());
      } catch {
        // Error handled silently on background poll
      } finally {
        if (!silent) setIsLoading(false);
      }
    },
    [page, statusFilter, directionFilter, search]
  );

  // Initial fetch & 5-second live polling
  useEffect(() => {
    fetchMessages(false);
    const interval = setInterval(() => {
      fetchMessages(true);
    }, 5000);

    const onWebhook = () => fetchMessages(true);
    window.addEventListener('webhook-simulated', onWebhook);

    return () => {
      clearInterval(interval);
      window.removeEventListener('webhook-simulated', onWebhook);
    };
  }, [fetchMessages]);

  const handleCancelScheduled = async (id: string) => {
    try {
      await axiosClient.patch(`/messages/${id}/cancel`);
      fetchMessages(true);
    } catch {
      // Ignore if already dispatched
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Message Logs</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Auto-refreshes every 5s (last synced {lastSyncedAt.toLocaleTimeString()})
          </p>
        </div>

        <button
          type="button"
          onClick={() => fetchMessages(false)}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          Refresh Now
        </button>
      </div>

      {/* Filters */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-900 border border-slate-800 p-4 rounded-xl">
        <div className="sm:col-span-2 relative">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search phone, contact name, or message..."
            className="w-full rounded-lg bg-slate-950 border border-slate-700 pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
          />
        </div>

        <select
          value={statusFilter}
          onChange={(e) => {
            setPage(1);
            setStatusFilter(e.target.value);
          }}
          className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
        >
          <option value="">All Statuses</option>
          <option value="QUEUED">QUEUED</option>
          <option value="SENT">SENT</option>
          <option value="DELIVERED">DELIVERED</option>
          <option value="FAILED">FAILED</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>

        <select
          value={directionFilter}
          onChange={(e) => {
            setPage(1);
            setDirectionFilter(e.target.value);
          }}
          className="rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
        >
          <option value="">All Directions</option>
          <option value="OUTBOUND">OUTBOUND</option>
          <option value="INBOUND">INBOUND</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-950/70 text-xs uppercase text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-4 py-3">Dir</th>
                <th className="px-4 py-3">Contact</th>
                <th className="px-4 py-3">Message</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Attempts</th>
                <th className="px-4 py-3">Time / Schedule</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {messages.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-500 text-sm">
                    {isLoading ? 'Loading messages...' : 'No messages match the current filters.'}
                  </td>
                </tr>
              ) : (
                messages.map((msg) => {
                  const isFutureScheduled =
                    msg.status === 'QUEUED' &&
                    msg.scheduledFor &&
                    new Date(msg.scheduledFor).getTime() > Date.now();

                  return (
                    <tr key={msg.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="px-4 py-3 whitespace-nowrap">
                        {msg.direction === 'OUTBOUND' ? (
                          <span className="inline-flex items-center gap-1 text-xs text-sky-400">
                            <ArrowUpRight className="w-3.5 h-3.5" />
                            OUT
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs text-emerald-400">
                            <ArrowDownLeft className="w-3.5 h-3.5" />
                            IN
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-medium text-white">{msg.contact.name}</div>
                        <div className="text-xs text-slate-400 font-mono">
                          {msg.contact.phone}
                        </div>
                      </td>
                      <td className="px-4 py-3 max-w-md">
                        {msg.template && (
                          <span className="inline-block text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 mb-1">
                            {msg.template.name}
                          </span>
                        )}
                        <p className="text-slate-200 text-xs leading-relaxed break-words">
                          {msg.renderedBody}
                        </p>
                        {msg.errorReason && (
                          <p className="text-[11px] text-rose-400 mt-1 font-mono">
                            {msg.errorReason}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <StatusBadge status={msg.status} />
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-300">
                        {msg.attempts}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-slate-400">
                        <div>{new Date(msg.createdAt).toLocaleString()}</div>
                        {msg.scheduledFor && (
                          <div className="text-amber-400 text-[11px]">
                            Sched: {new Date(msg.scheduledFor).toLocaleString()}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-right">
                        {isFutureScheduled && (
                          <button
                            type="button"
                            onClick={() => handleCancelScheduled(msg.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/25"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            Cancel
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
          <span>
            Showing page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              disabled={page >= pagination.totalPages}
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
