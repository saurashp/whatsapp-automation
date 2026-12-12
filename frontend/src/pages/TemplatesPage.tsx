import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Lock } from 'lucide-react';
import { axiosClient } from '../api/axiosClient';
import { useAuth } from '../context/AuthContext';

interface TemplateItem {
  id: string;
  name: string;
  body: string;
  variables: string[];
  createdAt: string;
}

export const TemplatesPage: React.FC = () => {
  const { isOwner } = useAuth();
  const [templates, setTemplates] = useState<TemplateItem[]>([]);
  const [name, setName] = useState('');
  const [body, setBody] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const loadTemplates = async () => {
    try {
      const { data } = await axiosClient.get<{ templates: TemplateItem[] }>('/templates');
      setTemplates(data.templates);
    } catch {
      setErrorMsg('Failed to load templates.');
    }
  };

  useEffect(() => {
    loadTemplates();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      await axiosClient.post('/templates', { name, body });
      setName('');
      setBody('');
      await loadTemplates();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Failed to create template.';
      setErrorMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await axiosClient.delete(`/templates/${id}`);
      await loadTemplates();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: string } } })?.response?.data?.error ||
        'Failed to delete template.';
      setErrorMsg(msg);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Message Templates</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Placeholders like <code>{'{{name}}'}</code> are auto-extracted on save
          </p>
        </div>

        {!isOwner && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-slate-300 border border-slate-700">
            <Lock className="w-3.5 h-3.5" />
            Read-only (Staff)
          </span>
        )}
      </div>

      {isOwner && (
        <form
          onSubmit={handleCreate}
          className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-white">Create New Template</h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Template Name
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="fee_reminder"
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Template Body
              </label>
              <input
                type="text"
                required
                value={body}
                onChange={(e) => setBody(e.target.value)}
                placeholder="Hi {{name}}, your fee of ₹{{amount}} is due on {{date}}."
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            {isSubmitting ? 'Saving...' : 'Create Template'}
          </button>
        </form>
      )}

      <div className="bg-slate-900 border border-slate-800 rounded-xl divide-y divide-slate-800">
        {templates.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            No templates created yet.
          </div>
        ) : (
          templates.map((t) => (
            <div
              key={t.id}
              className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-800/30 transition-colors"
            >
              <div className="space-y-1.5">
                <div className="flex items-center gap-3">
                  <h3 className="font-semibold text-white text-sm">{t.name}</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {(t.variables ?? []).map((v) => (
                      <span
                        key={v}
                        className="px-1.5 py-0.5 rounded text-[11px] font-mono bg-slate-800 text-emerald-300"
                      >
                        {`{{${v}}}`}
                      </span>
                    ))}
                  </div>
                </div>
                <p className="text-sm text-slate-300 leading-relaxed">{t.body}</p>
              </div>

              {isOwner && (
                <button
                  type="button"
                  onClick={() => handleDelete(t.id)}
                  className="self-start sm:self-center p-2 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0"
                  title="Delete template"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
};
