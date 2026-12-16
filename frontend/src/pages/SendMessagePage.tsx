import React, { useEffect, useMemo, useState } from 'react';
import { Calendar, Send, Upload, Users, CheckCircle2, AlertCircle } from 'lucide-react';
import { axiosClient } from '../api/axiosClient';

interface ContactOption {
  id: string;
  name: string;
  phone: string;
  optedOut: boolean;
  pendingFee: string | number;
}

interface TemplateOption {
  id: string;
  name: string;
  body: string;
  variables: string[];
}

interface BulkRecipient {
  phone: string;
  variables: Record<string, string>;
}

interface BulkResponse {
  queuedCount: number;
  skippedOptOutCount: number;
  deduplicatedCount: number;
  invalidRows: Array<{ index: number; phone?: string; reason: string }>;
}

export const SendMessagePage: React.FC = () => {
  const [mode, setMode] = useState<'single' | 'bulk'>('single');
  const [contacts, setContacts] = useState<ContactOption[]>([]);
  const [templates, setTemplates] = useState<TemplateOption[]>([]);

  const [selectedContactId, setSelectedContactId] = useState<string>('');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [variablesMap, setVariablesMap] = useState<Record<string, string>>({});
  const [scheduledFor, setScheduledFor] = useState<string>('');

  const [bulkRecipients, setBulkRecipients] = useState<BulkRecipient[]>([]);
  const [csvFileName, setCsvFileName] = useState<string>('');

  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [successInfo, setSuccessInfo] = useState<string | null>(null);
  const [bulkSummary, setBulkSummary] = useState<BulkResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const loadData = async () => {
      try {
        const [cRes, tRes] = await Promise.all([
          axiosClient.get<{ contacts: ContactOption[] }>('/contacts'),
          axiosClient.get<{ templates: TemplateOption[] }>('/templates'),
        ]);
        setContacts(cRes.data.contacts);
        setTemplates(tRes.data.templates);

        if (cRes.data.contacts.length > 0) {
          setSelectedContactId(cRes.data.contacts[0].id);
        }
        if (tRes.data.templates.length > 0) {
          const first = tRes.data.templates[0];
          setSelectedTemplateId(first.id);
          const initialVars: Record<string, string> = {};
          (first.variables ?? []).forEach((v) => {
            initialVars[v] = '';
          });
          setVariablesMap(initialVars);
        }
      } catch {
        setErrorMsg('Failed to load contacts or templates.');
      }
    };
    loadData();
  }, []);

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) ?? null,
    [templates, selectedTemplateId]
  );

  const handleTemplateSelect = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const tmpl = templates.find((t) => t.id === templateId);
    const nextVars: Record<string, string> = {};
    (tmpl?.variables ?? []).forEach((key) => {
      nextVars[key] = variablesMap[key] ?? '';
    });
    setVariablesMap(nextVars);
    setSuccessInfo(null);
    setBulkSummary(null);
    setErrorMsg(null);
  };

  const livePreviewText = useMemo(() => {
    if (!selectedTemplate) return '';
    return selectedTemplate.body.replace(/\{\{(\w+)\}\}/g, (match, key: string) => {
      const val = variablesMap[key];
      return val && val.trim().length > 0 ? val : match;
    });
  }, [selectedTemplate, variablesMap]);

  const handleCsvParse = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setCsvFileName(file.name);
    setErrorMsg(null);
    setBulkSummary(null);

    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      setErrorMsg('CSV must have a header row (e.g. phone,name,amount,date) and at least one data row.');
      setBulkRecipients([]);
      return;
    }

    const headers = lines[0].split(',').map((h) => h.trim());
    const phoneIdx = headers.findIndex((h) => h.toLowerCase() === 'phone');

    if (phoneIdx === -1) {
      setErrorMsg('CSV header must include a "phone" column.');
      setBulkRecipients([]);
      return;
    }

    const parsedRows: BulkRecipient[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map((c) => c.trim());
      const phone = cols[phoneIdx] || '';
      const rowVars: Record<string, string> = {};
      headers.forEach((header, idx) => {
        if (idx !== phoneIdx && cols[idx] !== undefined) {
          rowVars[header] = cols[idx];
        }
      });
      parsedRows.push({ phone, variables: rowVars });
    }

    setBulkRecipients(parsedRows);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTemplateId) return;

    setIsSubmitting(true);
    setErrorMsg(null);
    setSuccessInfo(null);
    setBulkSummary(null);

    const idempotencyKey = crypto.randomUUID();
    const scheduledIso = scheduledFor ? new Date(scheduledFor).toISOString() : null;

    try {
      if (mode === 'single') {
        const { data } = await axiosClient.post('/messages/send', {
          mode: 'single',
          contactId: selectedContactId,
          templateId: selectedTemplateId,
          variables: variablesMap,
          scheduledFor: scheduledIso,
          idempotencyKey,
        });

        if (data.deduplicated) {
          setSuccessInfo('Duplicate send prevented via idempotency.');
        } else if (scheduledIso) {
          setSuccessInfo(`Message scheduled for ${new Date(scheduledIso).toLocaleString()}.`);
        } else {
          setSuccessInfo('Message queued for immediate delivery!');
        }
      } else {
        if (bulkRecipients.length === 0) {
          setErrorMsg('Please upload a valid CSV file with at least one recipient.');
          setIsSubmitting(false);
          return;
        }

        const { data } = await axiosClient.post<BulkResponse>('/messages/send', {
          mode: 'bulk',
          templateId: selectedTemplateId,
          scheduledFor: scheduledIso,
          recipients: bulkRecipients.map((r, idx) => ({
            phone: r.phone,
            variables: r.variables,
            idempotencyKey: `${idempotencyKey}_${idx}`,
          })),
        });
        setBulkSummary(data);
      }
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string; reason?: string } } })?.response?.data
          ?.error ||
        (err as { response?: { data?: { reason?: string } } })?.response?.data?.reason ||
        'Failed to queue message(s).';
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Send &amp; Schedule Messages</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Dispatch single messages, bulk CSV campaigns, or future reminders
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-slate-900 border border-slate-800 p-1">
          <button
            type="button"
            onClick={() => {
              setMode('single');
              setErrorMsg(null);
              setBulkSummary(null);
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
              mode === 'single'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            Single Send
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('bulk');
              setErrorMsg(null);
              setSuccessInfo(null);
            }}
            className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors inline-flex items-center gap-1.5 ${
              mode === 'bulk'
                ? 'bg-emerald-600 text-white'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            Bulk CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-2 bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-5"
        >
          {/* Template Selection */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Message Template
            </label>
            <select
              value={selectedTemplateId}
              onChange={(e) => handleTemplateSelect(e.target.value)}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
            >
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          {mode === 'single' ? (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Recipient Contact
                </label>
                <select
                  value={selectedContactId}
                  onChange={(e) => setSelectedContactId(e.target.value)}
                  className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2.5 text-sm text-white focus:outline-none focus:border-emerald-500"
                >
                  {contacts.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone}) {c.optedOut ? '— OPTED OUT' : ''}
                    </option>
                  ))}
                </select>
              </div>

              {selectedTemplate && selectedTemplate.variables.length > 0 && (
                <div className="space-y-3 pt-1">
                  <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Template Variables
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {selectedTemplate.variables.map((varKey) => (
                      <div key={varKey}>
                        <label className="block text-xs font-medium text-slate-300 mb-1">
                          {`{{${varKey}}}`}
                        </label>
                        <input
                          type="text"
                          required
                          value={variablesMap[varKey] ?? ''}
                          onChange={(e) =>
                            setVariablesMap((prev) => ({
                              ...prev,
                              [varKey]: e.target.value,
                            }))
                          }
                          placeholder={`Enter ${varKey}`}
                          className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <label className="block text-xs font-medium text-slate-300">
                Upload Recipients CSV (headers: <code>phone</code> + template variables)
              </label>
              <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-700 hover:border-emerald-500/60 rounded-xl p-6 cursor-pointer bg-slate-950/60 transition-colors">
                <Upload className="w-6 h-6 text-slate-400 mb-2" />
                <span className="text-sm text-slate-200 font-medium">
                  {csvFileName || 'Click to choose a .csv file'}
                </span>
                <span className="text-xs text-slate-500 mt-1">
                  Example: phone,name,amount,date
                </span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleCsvParse}
                  className="hidden"
                />
              </label>

              {bulkRecipients.length > 0 && (
                <div className="text-xs text-emerald-400">
                  Parsed {bulkRecipients.length} recipient row(s) ready for dispatch.
                </div>
              )}
            </div>
          )}

          {/* Optional Future Schedule */}
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5 flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              Schedule For (Optional — leave empty for immediate send)
            </label>
            <input
              type="datetime-local"
              value={scheduledFor}
              onChange={(e) => setScheduledFor(e.target.value)}
              className="w-full sm:w-auto rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white [color-scheme:dark] focus:outline-none focus:border-emerald-500"
            />
          </div>

          {errorMsg && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {successInfo && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successInfo}</span>
            </div>
          )}

          {bulkSummary && (
            <div className="p-4 rounded-lg bg-slate-950 border border-slate-800 space-y-2 text-xs">
              <div className="font-semibold text-white">Bulk Dispatch Summary</div>
              <div className="flex flex-wrap gap-4">
                <span className="text-emerald-400">Queued: {bulkSummary.queuedCount}</span>
                <span className="text-amber-400">
                  Skipped (Opted Out): {bulkSummary.skippedOptOutCount}
                </span>
                <span className="text-slate-400">
                  Deduplicated: {bulkSummary.deduplicatedCount}
                </span>
                <span className="text-rose-400">
                  Invalid Rows: {bulkSummary.invalidRows.length}
                </span>
              </div>
              {bulkSummary.invalidRows.length > 0 && (
                <ul className="text-rose-300 list-disc pl-4 space-y-0.5 pt-1">
                  {bulkSummary.invalidRows.map((r) => (
                    <li key={r.index}>
                      Row {r.index + 1} ({r.phone || 'no phone'}): {r.reason}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting || !selectedTemplateId}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            {isSubmitting
              ? 'Dispatching...'
              : scheduledFor
                ? 'Schedule Message'
                : mode === 'bulk'
                  ? 'Queue Bulk Campaign'
                  : 'Send Message'}
          </button>
        </form>

        {/* Live WhatsApp Bubble Preview */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 space-y-4 h-fit">
          <h2 className="text-sm font-semibold text-white">Live WhatsApp Preview</h2>
          <div className="rounded-xl bg-[#0b141a] border border-slate-800 p-4 min-h-[180px] flex flex-col justify-end">
            <div className="self-end max-w-[90%] rounded-lg rounded-tr-none bg-[#005c4b] text-[#e9edef] px-3.5 py-2.5 text-sm shadow">
              <p className="whitespace-pre-wrap break-words leading-relaxed">
                {livePreviewText || 'Select a template to preview message text...'}
              </p>
              <div className="text-[10px] text-emerald-200/70 text-right mt-1">
                {scheduledFor
                  ? `Scheduled for ${new Date(scheduledFor).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : 'Just now ✓✓'}
              </div>
            </div>
          </div>
          <p className="text-[11px] text-slate-500">
            Variables wrapped in <code>{'{{key}}'}</code> update in real time as you type.
          </p>
        </div>
      </div>
    </div>
  );
};
