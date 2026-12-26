/**
 * AdminLayout – persistent sidebar + header wrapper for all admin pages.
 */
import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LayoutDashboard, Users, ShieldAlert, BarChart2,
  FileText, Settings, LogOut, Menu, X, ShieldCheck, Bell,
  ChevronRight
} from 'lucide-react';

const NAV = [
  { label: 'Dashboard',    icon: LayoutDashboard, to: '/admin/dashboard' },
  { label: 'Candidates',   icon: Users,           to: '/admin/candidates' },
  { label: 'Violations',   icon: ShieldAlert,     to: '/admin/violations' },
  { label: 'Exam Results', icon: BarChart2,       to: '/admin/results' },
  { label: 'Reports',      icon: FileText,        to: '/admin/reports' },
  { label: 'Settings',     icon: Settings,        to: '/admin/settings' },
];

export default function AdminLayout({ children, setAdminToken }) {
  const location = useLocation();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const adminUser = (() => {
    try { return JSON.parse(localStorage.getItem('adminUser') || '{}'); } catch { return {}; }
  })();

  const handleLogout = () => {
    localStorage.removeItem('adminToken');
    localStorage.removeItem('adminUser');
    setAdminToken('');
    navigate('/admin/login');
  };

  return (
    <div className="flex min-h-screen">
      {/* Sidebar */}
      <AnimatePresence initial={false}>
        {sidebarOpen && (
          <motion.aside
            key="sidebar"
            initial={{ x: -280 }}
            animate={{ x: 0 }}
            exit={{ x: -280 }}
            transition={{ type: 'spring', damping: 28, stiffness: 200 }}
            className="w-64 shrink-0 flex flex-col bg-slate-900/90 backdrop-blur-2xl border-r border-white/5 z-20 fixed md:relative h-full md:h-auto min-h-screen"
          >
            {/* Logo */}
            <div className="flex items-center gap-3 px-6 py-5 border-b border-white/5">
              <img src="/logo.png" alt="Logo" className="h-8 w-auto object-contain" onError={e => e.target.style.display='none'} />
              <div>
                <div className="font-black text-white text-base leading-tight">CareerBridge</div>
                <div className="text-[10px] text-indigo-400 font-bold uppercase tracking-widest">Admin Panel</div>
              </div>
            </div>

            {/* Navigation */}
            <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
              {NAV.map(item => {
                const active = location.pathname === item.to || location.pathname.startsWith(item.to + '/');
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition-all group ${
                      active
                        ? 'bg-indigo-600/20 text-indigo-400 border border-indigo-500/20'
                        : 'text-slate-400 hover:text-white hover:bg-white/5'
                    }`}
                  >
                    <item.icon className={`w-4 h-4 shrink-0 ${active ? 'text-indigo-400' : 'text-slate-500 group-hover:text-slate-300'}`} />
                    {item.label}
                    {active && <ChevronRight className="w-3 h-3 ml-auto text-indigo-400" />}
                  </Link>
                );
              })}
            </nav>

            {/* Admin info + logout */}
            <div className="border-t border-white/5 p-4">
              <div className="flex items-center gap-3 mb-3 px-2">
                <div className="w-8 h-8 rounded-full bg-indigo-600/30 border border-indigo-500/40 flex items-center justify-center shrink-0">
                  <ShieldCheck className="w-4 h-4 text-indigo-400" />
                </div>
                <div className="overflow-hidden">
                  <div className="text-sm font-bold text-white truncate">{adminUser.name || 'Admin'}</div>
                  <div className="text-xs text-slate-500 truncate">{adminUser.email || ''}</div>
                </div>
              </div>
              <button
                onClick={handleLogout}
                className="w-full flex items-center gap-2 px-3 py-2 text-slate-400 hover:text-white hover:bg-white/5 rounded-xl text-sm transition-colors"
              >
                <LogOut className="w-4 h-4" /> Logout
              </button>
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar */}
        <header className="h-14 shrink-0 flex items-center justify-between px-4 md:px-6 bg-slate-900/60 backdrop-blur-xl border-b border-white/5 z-10">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(p => !p)}
              className="p-2 text-slate-400 hover:text-white hover:bg-white/5 rounded-lg transition"
            >
              {sidebarOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
            <span className="text-sm font-bold text-slate-300 hidden md:block">
              {NAV.find(n => location.pathname.startsWith(n.to))?.label || 'Admin'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button className="p-2 text-slate-400 hover:text-white hover:bg-white/5 rounded-lg transition relative">
              <Bell className="w-5 h-5" />
            </button>
            <div className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-indigo-600/10 border border-indigo-500/20 rounded-lg">
              <ShieldCheck className="w-3.5 h-3.5 text-indigo-400" />
              <span className="text-xs font-bold text-indigo-400">Admin</span>
            </div>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 overflow-auto p-4 md:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
