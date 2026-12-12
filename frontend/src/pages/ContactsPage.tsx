import React, { useCallback, useEffect, useState } from 'react';
import { Check, Lock, Pencil, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { axiosClient } from '../api/axiosClient';
import { useAuth } from '../context/AuthContext';

interface ContactItem {
  id: string;
  name: string;
  phone: string;
  optedOut: boolean;
  pendingFee: string | number;
  updatedAt: string;
}

export const ContactsPage: React.FC = () => {
  const { isOwner } = useAuth();
  const [contacts, setContacts] = useState<ContactItem[]>([]);
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Add contact form state
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newFee, setNewFee] = useState('0');
  const [isCreating, setIsCreating] = useState(false);

  // Edit row state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editFee, setEditFee] = useState('0');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const loadContacts = useCallback(async () => {
    setIsLoading(true);
    try {
      const { data } = await axiosClient.get<{ contacts: ContactItem[] }>('/contacts', {
        params: search.trim() ? { search: search.trim() } : undefined,
      });
      setContacts(data.contacts);
    } finally {
      setIsLoading(false);
    }
  }, [search]);

  useEffect(() => {
    loadContacts();
    const onWebhook = () => loadContacts();
    window.addEventListener('webhook-simulated', onWebhook);
    return () => window.removeEventListener('webhook-simulated', onWebhook);
  }, [loadContacts]);

  const extractApiError = (err: unknown, fallback: string) => {
    const resp = (err as { response?: { data?: { error?: string; details?: Record<string, string[]> } } })
      ?.response?.data;
    if (resp?.details) {
      const firstFieldErr = Object.values(resp.details).flat()[0];
      if (firstFieldErr) return firstFieldErr;
    }
    return resp?.error || fallback;
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsCreating(true);
    try {
      await axiosClient.post('/contacts', {
        name: newName,
        phone: newPhone,
        pendingFee: Number(newFee) || 0,
      });
      setNewName('');
      setNewPhone('');
      setNewFee('0');
      setShowAddForm(false);
      await loadContacts();
    } catch (err) {
      setErrorMsg(extractApiError(err, 'Failed to add contact.'));
    } finally {
      setIsCreating(false);
    }
  };

  const startEdit = (c: ContactItem) => {
    setErrorMsg(null);
    setEditingId(c.id);
    setEditName(c.name);
    setEditPhone(c.phone);
    setEditFee(String(Number(c.pendingFee)));
  };

  const cancelEdit = () => {
    setEditingId(null);
    setErrorMsg(null);
  };

  const handleSaveEdit = async (id: string) => {
    setErrorMsg(null);
    setIsSavingEdit(true);
    try {
      await axiosClient.patch(`/contacts/${id}`, {
        name: editName,
        phone: editPhone,
        pendingFee: Number(editFee) || 0,
      });
      setEditingId(null);
      await loadContacts();
    } catch (err) {
      setErrorMsg(extractApiError(err, 'Failed to update contact.'));
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleDelete = async (c: ContactItem) => {
    if (!window.confirm(`Delete contact "${c.name}" (${c.phone}) and their message history?`)) {
      return;
    }
    setErrorMsg(null);
    try {
      await axiosClient.delete(`/contacts/${c.id}`);
      await loadContacts();
    } catch (err) {
      setErrorMsg(extractApiError(err, 'Failed to delete contact.'));
    }
  };

  const handleOptIn = async (id: string) => {
    setErrorMsg(null);
    try {
      await axiosClient.patch(`/contacts/${id}/opt-in`);
      await loadContacts();
    } catch (err) {
      setErrorMsg(extractApiError(err, 'Failed to re-enable opt-in.'));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Contacts</h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Track opt-out flags (STOP) and pending fee balances (FEES)
          </p>
        </div>

        {isOwner ? (
          <button
            type="button"
            onClick={() => {
              setShowAddForm((prev) => !prev);
              setErrorMsg(null);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white self-start sm:self-auto transition-colors"
          >
            <Plus className="w-4 h-4" />
            {showAddForm ? 'Close Form' : 'Add Contact'}
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-slate-300 border border-slate-700 self-start sm:self-auto">
            <Lock className="w-3.5 h-3.5" />
            Manage contacts restricted to Owner
          </span>
        )}
      </div>

      {isOwner && showAddForm && (
        <form
          onSubmit={handleCreate}
          className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4"
        >
          <h2 className="text-sm font-semibold text-white">New Contact</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">Name</label>
              <input
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Rohan Verma"
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Phone (E.164)
              </label>
              <input
                type="text"
                required
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                placeholder="+919876543210"
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm font-mono text-white focus:outline-none focus:border-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1">
                Pending Fee (₹)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={newFee}
                onChange={(e) => setNewFee(e.target.value)}
                className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
              />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={isCreating}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              {isCreating ? 'Saving...' : 'Save Contact'}
            </button>
            <button
              type="button"
              onClick={() => setShowAddForm(false)}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search contacts by name or phone..."
          className="w-full rounded-lg bg-slate-900 border border-slate-800 pl-9 pr-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
        />
      </div>

      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-950/70 text-xs uppercase text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">Pending Fee</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {contacts.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500 text-sm">
                    {isLoading ? 'Loading contacts...' : 'No contacts found.'}
                  </td>
                </tr>
              ) : (
                contacts.map((c) => {
                  const isEditing = editingId === c.id;

                  return (
                    <tr key={c.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="px-4 py-3 font-medium text-white">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="w-full rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1 text-sm text-white focus:outline-none focus:border-emerald-500"
                          />
                        ) : (
                          c.name
                        )}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-slate-300">
                        {isEditing ? (
                          <input
                            type="text"
                            value={editPhone}
                            onChange={(e) => setEditPhone(e.target.value)}
                            className="w-full rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1 text-xs font-mono text-white focus:outline-none focus:border-emerald-500"
                          />
                        ) : (
                          c.phone
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-200">
                        {isEditing ? (
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={editFee}
                            onChange={(e) => setEditFee(e.target.value)}
                            className="w-28 rounded-md bg-slate-950 border border-slate-700 px-2.5 py-1 text-sm text-white focus:outline-none focus:border-emerald-500"
                          />
                        ) : (
                          `₹${Number(c.pendingFee).toFixed(2)}`
                        )}
                      </td>
                      <td className="px-4 py-3">
                        {c.optedOut ? (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-rose-500/15 text-rose-300 border border-rose-500/30">
                            OPTED OUT
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            ACTIVE
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {isOwner && (
                          <div className="inline-flex items-center justify-end gap-2">
                            {isEditing ? (
                              <>
                                <button
                                  type="button"
                                  disabled={isSavingEdit}
                                  onClick={() => handleSaveEdit(c.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  Save
                                </button>
                                <button
                                  type="button"
                                  onClick={cancelEdit}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  Cancel
                                </button>
                              </>
                            ) : (
                              <>
                                {c.optedOut && (
                                  <button
                                    type="button"
                                    onClick={() => handleOptIn(c.id)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    Opt-In
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => startEdit(c)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
                                  title="Edit contact"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDelete(c)}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                                  title="Delete contact"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
