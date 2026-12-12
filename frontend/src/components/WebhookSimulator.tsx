import React, { useEffect, useState } from 'react';
import { X, Ban, IndianRupee, CheckCircle2, AlertTriangle, Send } from 'lucide-react';
import { axiosClient } from '../api/axiosClient';

interface ContactOption {
  id: string;
  name: string;
  phone: string;
  optedOut: boolean;
  pendingFee: string | number;
}

interface OutboundMessageItem {
  id: string;
  providerMsgId: string | null;
  status: string;
  direction: string;
  renderedBody: string;
  contact: { name: string; phone: string };
}

interface WebhookSimulatorProps {
  isOpen: boolean;
  onClose: () => void;
}

export const WebhookSimulator: React.FC<WebhookSimulatorProps> = ({ isOpen, onClose }) => {
  const [contacts, setContacts] = useState<ContactOption[]>([]);
  const [selectedPhone, setSelectedPhone] = useState<string>('');
  const [customText, setCustomText] = useState<string>('Hi, confirming my appointment.');
  const [providerMsgId, setProviderMsgId] = useState<string>('');
  const [isSending, setIsSending] = useState<boolean>(false);
  const [resultLog, setResultLog] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    const loadContext = async () => {
      try {
        const [contactsRes, msgsRes] = await Promise.all([
          axiosClient.get<{ contacts: ContactOption[] }>('/contacts'),
          axiosClient.get<{ messages: OutboundMessageItem[] }>('/messages', {
            params: { direction: 'OUTBOUND', limit: 10 },
          }),
        ]);

        setContacts(contactsRes.data.contacts);
        if (!selectedPhone && contactsRes.data.contacts.length > 0) {
          setSelectedPhone(contactsRes.data.contacts[0].phone);
        }

        const latestWithProviderId = msgsRes.data.messages.find(
          (m) => Boolean(m.providerMsgId) && m.status === 'SENT'
        ) ?? msgsRes.data.messages.find((m) => Boolean(m.providerMsgId));

        if (latestWithProviderId?.providerMsgId) {
          setProviderMsgId(latestWithProviderId.providerMsgId);
        }
      } catch {
        // Ignore silent fetch error in drawer
      }
    };

    loadContext();
  }, [isOpen]);

  if (!isOpen) return null;

  const postWebhook = async (payload: Record<string, unknown>, label: string) => {
    setIsSending(true);
    setErrorMsg(null);
    setResultLog(null);

    try {
      const { data } = await axiosClient.post('/webhooks/whatsapp', payload);
      setResultLog(`${label}: ${JSON.stringify(data, null, 2)}`);
      window.dispatchEvent(new CustomEvent('webhook-simulated'));
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Webhook simulation failed';
      setErrorMsg(msg);
    } finally {
      setIsSending(false);
    }
  };

  const handleMarkLastMessage = async (status: 'DELIVERED' | 'FAILED') => {
    let targetId = providerMsgId.trim();

    if (!targetId) {
      try {
        const { data } = await axiosClient.get<{ messages: OutboundMessageItem[] }>('/messages', {
          params: { direction: 'OUTBOUND', limit: 10 },
        });
        const match = data.messages.find((m) => Boolean(m.providerMsgId));
        if (match?.providerMsgId) {
          targetId = match.providerMsgId;
          setProviderMsgId(targetId);
        }
      } catch {
        // handled below
      }
    }

    if (!targetId) {
      setErrorMsg('No outbound message with a providerMsgId found yet. Send a message first.');
      return;
    }

    await postWebhook(
      {
        messageId: targetId,
        status,
        ...(status === 'FAILED' ? { error: 'SIMULATED_DELIVERY_FAILURE' } : {}),
      },
      `Status Update (${status})`
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-md bg-slate-900 border-l border-slate-800 h-full flex flex-col shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-white">Live Webhook Simulator</h2>
            <p className="text-xs text-slate-400">
              Mock inbound replies &amp; delivery receipts without ngrok
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-6 overflow-y-auto flex-1">
          {/* Inbound Message Section */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Inbound Reply
            </h3>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Sender Contact
              </label>
              <select
                value={selectedPhone}
                onChange={(e) => setSelectedPhone(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
              >
                {contacts.map((c) => (
                  <option key={c.id} value={c.phone}>
                    {c.name} ({c.phone}) {c.optedOut ? '[OPTED OUT]' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isSending || !selectedPhone}
                onClick={() =>
                  postWebhook({ from: selectedPhone, text: 'STOP' }, 'Inbound STOP')
                }
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/25 disabled:opacity-50"
              >
                <Ban className="w-3.5 h-3.5" />
                Send STOP
              </button>

              <button
                type="button"
                disabled={isSending || !selectedPhone}
                onClick={() =>
                  postWebhook({ from: selectedPhone, text: 'FEES' }, 'Inbound FEES')
                }
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 disabled:opacity-50"
              >
                <IndianRupee className="w-3.5 h-3.5" />
                Send FEES
              </button>
            </div>

            <div className="pt-2 space-y-2">
              <label className="block text-xs font-medium text-slate-300">
                Custom Inbound Text
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                  placeholder="Type reply..."
                  className="flex-1 rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                />
                <button
                  type="button"
                  disabled={isSending || !selectedPhone || !customText.trim()}
                  onClick={() =>
                    postWebhook(
                      { from: selectedPhone, text: customText },
                      'Custom Inbound'
                    )
                  }
                  className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  Send
                </button>
              </div>
            </div>
          </div>

          <hr className="border-slate-800" />

          {/* Delivery Receipt Section */}
          <div className="space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              Delivery Receipt
            </h3>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Provider Message ID
              </label>
              <input
                type="text"
                value={providerMsgId}
                onChange={(e) => setProviderMsgId(e.target.value)}
                placeholder="wamid_mock_..."
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-xs font-mono text-slate-200 focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={isSending}
                onClick={() => handleMarkLastMessage('DELIVERED')}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25 disabled:opacity-50"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Mark Last Message DELIVERED
              </button>

              <button
                type="button"
                disabled={isSending}
                onClick={() => handleMarkLastMessage('FAILED')}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-semibold bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/25 disabled:opacity-50"
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                Mark FAILED
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {errorMsg}
            </div>
          )}

          {resultLog && (
            <div className="space-y-1">
              <span className="text-xs font-medium text-emerald-400">Webhook Response</span>
              <pre className="p-3 rounded-lg bg-slate-950 border border-slate-800 text-[11px] text-slate-300 overflow-x-auto">
                {resultLog}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
