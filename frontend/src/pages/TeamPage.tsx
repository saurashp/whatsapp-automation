import React, { useCallback, useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Shield, Trash2, UserPlus, UserCheck } from 'lucide-react';
import { axiosClient } from '../api/axiosClient';
import { useAuth, UserRole } from '../context/AuthContext';

interface TeamMember {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

export const TeamPage: React.FC = () => {
  const { user: currentUser, isOwner } = useAuth();
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('STAFF');
  const [isCreating, setIsCreating] = useState(false);

  const loadMembers = useCallback(async () => {
    setIsLoading(true);
    try {
      const { data } = await axiosClient.get<{ users: TeamMember[] }>('/users');
      setMembers(data.users);
    } catch {
      setErrorMsg('Failed to load team members.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isOwner) {
      loadMembers();
    }
  }, [isOwner, loadMembers]);

  if (!isOwner) {
    return <Navigate to="/" replace />;
  }

  const extractApiError = (err: unknown, fallback: string) => {
    const resp = (err as { response?: { data?: { error?: string; details?: Record<string, string[]> } } })
      ?.response?.data;
    if (resp?.details) {
      const first = Object.values(resp.details).flat()[0];
      if (first) return first;
    }
    return resp?.error || fallback;
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsCreating(true);
    try {
      await axiosClient.post('/users', { name, email, password, role });
      setName('');
      setEmail('');
      setPassword('');
      setRole('STAFF');
      await loadMembers();
    } catch (err) {
      setErrorMsg(extractApiError(err, 'Failed to create team account.'));
    } finally {
      setIsCreating(false);
    }
  };

  const handleRoleChange = async (member: TeamMember, nextRole: UserRole) => {
    setErrorMsg(null);
    try {
      await axiosClient.patch(`/users/${member.id}/role`, { role: nextRole });
      await loadMembers();
    } catch (err) {
      setErrorMsg(extractApiError(err, 'Failed to update role.'));
    }
  };

  const handleRevoke = async (member: TeamMember) => {
    if (!window.confirm(`Revoke access and delete account for ${member.name} (${member.email})?`)) {
      return;
    }
    setErrorMsg(null);
    try {
      await axiosClient.delete(`/users/${member.id}`);
      await loadMembers();
    } catch (err) {
      setErrorMsg(extractApiError(err, 'Failed to revoke access.'));
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Team &amp; Access Control</h1>
        <p className="text-xs text-slate-400 mt-0.5">
          Create new Staff or Owner IDs and manage or revoke existing access
        </p>
      </div>

      {/* Create Staff / Owner Form */}
      <form
        onSubmit={handleCreate}
        className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4"
      >
        <h2 className="text-sm font-semibold text-white">Create New Account</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Riya Verma"
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="riya@demo.com"
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Password (min 6 chars)
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Role</label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="w-full rounded-lg bg-slate-950 border border-slate-700 px-3 py-2 text-sm text-white focus:outline-none focus:border-emerald-500"
            >
              <option value="STAFF">STAFF</option>
              <option value="OWNER">OWNER</option>
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={isCreating}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-50"
        >
          <UserPlus className="w-4 h-4" />
          {isCreating ? 'Creating...' : 'Create Account'}
        </button>
      </form>

      {errorMsg && (
        <div className="p-3 rounded-lg bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Team List */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-950/70 text-xs uppercase text-slate-400 border-b border-slate-800">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Email</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Created</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {members.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-10 text-center text-slate-500 text-sm">
                    {isLoading ? 'Loading team...' : 'No team members found.'}
                  </td>
                </tr>
              ) : (
                members.map((m) => {
                  const isSelf = m.id === currentUser?.id;

                  return (
                    <tr key={m.id} className="hover:bg-slate-800/30 transition-colors">
                      <td className="px-4 py-3 font-medium text-white">
                        {m.name}
                        {isSelf && (
                          <span className="ml-2 text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                            You
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs font-mono text-slate-300">{m.email}</td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                            m.role === 'OWNER'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                          }`}
                        >
                          {m.role === 'OWNER' ? (
                            <Shield className="w-3 h-3" />
                          ) : (
                            <UserCheck className="w-3 h-3" />
                          )}
                          {m.role}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-400">
                        {new Date(m.createdAt).toLocaleDateString()}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        {!isSelf && (
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                handleRoleChange(m, m.role === 'OWNER' ? 'STAFF' : 'OWNER')
                              }
                              className="px-2.5 py-1 rounded-md text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 transition-colors"
                            >
                              {m.role === 'OWNER' ? 'Demote to Staff' : 'Promote to Owner'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRevoke(m)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/25 transition-colors"
                              title="Revoke access & delete account"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Revoke
                            </button>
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
