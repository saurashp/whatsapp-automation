import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import { LogOut, MessageSquare, Send, FileText, Users, Webhook, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

interface NavbarProps {
  onOpenSimulator: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ onOpenSimulator }) => {
  const { user, isOwner, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
      isActive
        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
        : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
    }`;

  return (
    <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/90 backdrop-blur">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400 font-bold text-sm">
              WA
            </div>
            <div>
              <span className="font-semibold text-white tracking-tight">WhatsApp CRM</span>
              <span className="hidden sm:inline-block ml-2 text-xs text-slate-400">
                WhatsApp Automation
              </span>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-1">
            <NavLink to="/" end className={navLinkClass}>
              <MessageSquare className="w-4 h-4" />
              Message Logs
            </NavLink>
            <NavLink to="/send" className={navLinkClass}>
              <Send className="w-4 h-4" />
              Send / Schedule
            </NavLink>
            <NavLink to="/templates" className={navLinkClass}>
              <FileText className="w-4 h-4" />
              Templates
            </NavLink>
            <NavLink to="/contacts" className={navLinkClass}>
              <Users className="w-4 h-4" />
              Contacts
            </NavLink>
            {isOwner && (
              <NavLink to="/team" className={navLinkClass}>
                <Shield className="w-4 h-4" />
                Team
              </NavLink>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenSimulator}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-500/15 text-indigo-300 border border-indigo-500/30 hover:bg-indigo-500/25 transition-colors"
          >
            <Webhook className="w-3.5 h-3.5" />
            Simulator
          </button>

          {user && (
            <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-800">
              <span className="text-xs text-slate-300">{user.name}</span>
              <span
                className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                  isOwner
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-sky-500/20 text-sky-300'
                }`}
              >
                {user.role}
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 transition-colors"
            title="Sign out"
          >
            <LogOut className="w-4 h-4" />
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </div>
    </header>
  );
};
