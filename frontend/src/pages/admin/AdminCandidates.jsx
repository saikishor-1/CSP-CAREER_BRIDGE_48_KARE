import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Search, Filter, Eye, RefreshCw, ChevronDown, X,
  ShieldAlert, AlertTriangle, CheckCircle2, XCircle, Users
} from 'lucide-react';

const STATUSES = ['All', 'Completed', 'Terminated'];
const SEC_STATUSES = ['All', 'clear', 'warning', 'final_warning', 'terminated'];
const VIOLATION_TYPES = [
  'All', 'MOBILE_PHONE', 'MULTIPLE_PERSON', 'FACE_NOT_DETECTED',
  'LOOKING_AWAY', 'CAMERA_OBSTRUCTION', 'SUSPICIOUS_OBJECT', 'ABNORMAL_ACTIVITY',
];

const VIOLATION_LABELS = {
  MOBILE_PHONE: 'Mobile Phone', MULTIPLE_PERSON: 'Multiple Person',
  FACE_NOT_DETECTED: 'Face Missing', LOOKING_AWAY: 'Looking Away',
  CAMERA_OBSTRUCTION: 'Camera Obstruction', SUSPICIOUS_OBJECT: 'Suspicious Object',
  ABNORMAL_ACTIVITY: 'Abnormal Activity',
};

function SecurityBadge({ status }) {
  const cfg = {
    clear:         'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
    warning:       'bg-amber-500/15 text-amber-400 border-amber-500/30',
    final_warning: 'bg-orange-500/15 text-orange-400 border-orange-500/30',
    terminated:    'bg-red-500/15 text-red-400 border-red-500/30',
  }[status] || 'bg-slate-500/15 text-slate-400 border-slate-500/30';
  const labels = {
    clear: 'Clear', warning: 'Warning', final_warning: 'Final Warning', terminated: 'Terminated',
  };
  return (
    <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${cfg}`}>
      {labels[status] || status}
    </span>
  );
}

function StatusBadge({ status }) {
  const cfg = status === 'Terminated'
    ? 'bg-red-500/15 text-red-400 border-red-500/30'
    : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
  return <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${cfg}`}>{status}</span>;
}

export default function AdminCandidates() {
  const navigate  = useNavigate();
  const [rows, setRows]         = useState([]);
  const [loading, setLoading]   = useState(true);
  const [search, setSearch]     = useState('');
  const [status, setStatus]     = useState('All');
  const [secStatus, setSecStatus] = useState('All');
  const [violType, setViolType] = useState('All');
  const [showFilters, setShowFilters] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('adminToken');
      const params = new URLSearchParams();
      if (search)  params.set('search', search);
      if (status !== 'All') params.set('status', status);
      if (secStatus !== 'All') params.set('securityStatus', secStatus);
      if (violType !== 'All') params.set('violationType', violType);
      const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
      const res  = await fetch(`${apiBase}/api/admin/candidates?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      setRows(Array.isArray(data) ? data : []);
    } catch { setRows([]); } finally { setLoading(false); }
  };

  useEffect(() => { fetchData(); }, [search, status, secStatus, violType]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
        <div>
          <h1 className="text-2xl font-black text-white">Candidates</h1>
          <p className="text-slate-400 text-sm mt-1">{rows.length} exam records found</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={() => setShowFilters(p => !p)}
            className="flex items-center gap-2 px-3 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-sm text-slate-300 transition">
            <Filter className="w-4 h-4" /> Filters
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showFilters ? 'rotate-180' : ''}`} />
          </button>
          <button onClick={fetchData}
            className="p-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-slate-300 transition">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search by email, exam ID, or skills…"
          className="w-full bg-slate-900/60 border border-white/10 rounded-xl pl-11 pr-4 py-3 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-indigo-500/40 transition"
        />
        {search && (
          <button onClick={() => setSearch('')} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Filters */}
      {showFilters && (
        <motion.div
          initial={{ opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          exit={{ opacity: 0, height: 0 }}
          className="bg-slate-900/60 border border-white/5 rounded-2xl p-5 grid grid-cols-1 sm:grid-cols-3 gap-4"
        >
          {/* Status */}
          <div>
            <label className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-2 block">Status</label>
            <div className="flex flex-wrap gap-2">
              {STATUSES.map(s => (
                <button key={s} onClick={() => setStatus(s)}
                  className={`text-xs px-3 py-1.5 rounded-full border font-bold transition ${status === s ? 'bg-indigo-600/30 border-indigo-500/50 text-indigo-300' : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'}`}>
                  {s}
                </button>
              ))}
            </div>
          </div>
          {/* Security Status */}
          <div>
            <label className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-2 block">Security Status</label>
            <div className="flex flex-wrap gap-2">
              {SEC_STATUSES.map(s => (
                <button key={s} onClick={() => setSecStatus(s)}
                  className={`text-xs px-3 py-1.5 rounded-full border font-bold transition ${secStatus === s ? 'bg-indigo-600/30 border-indigo-500/50 text-indigo-300' : 'bg-white/5 border-white/10 text-slate-400 hover:text-white'}`}>
                  {s === 'All' ? 'All' : s === 'clear' ? 'Clear' : s === 'warning' ? 'Warning' : s === 'final_warning' ? 'Final Warning' : 'Terminated'}
                </button>
              ))}
            </div>
          </div>
          {/* Violation Type */}
          <div>
            <label className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-2 block">Violation Type</label>
            <select
              value={violType}
              onChange={e => setViolType(e.target.value)}
              className="w-full bg-slate-800 border border-white/10 rounded-xl px-3 py-2 text-sm text-slate-300 focus:outline-none focus:border-indigo-500/40"
            >
              {VIOLATION_TYPES.map(t => <option key={t} value={t}>{t === 'All' ? 'All Types' : VIOLATION_LABELS[t] || t}</option>)}
            </select>
          </div>
        </motion.div>
      )}

      {/* Table */}
      <div className="bg-slate-900/60 border border-white/5 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-48 text-slate-500">
            <RefreshCw className="w-6 h-6 animate-spin mr-2" /> Loading…
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-slate-500">
            <Users className="w-10 h-10 mb-3 opacity-30" />
            <p className="text-sm">No candidate records found</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[900px]">
              <thead>
                <tr className="border-b border-white/5 bg-white/3">
                  {['Candidate', 'Exam / Skills', 'Status', 'Date', 'Score', 'Warnings', 'Violations', 'Security', 'Actions'].map(h => (
                    <th key={h} className="px-4 py-3 text-xs font-black text-slate-500 uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {rows.map(row => (
                  <motion.tr
                    key={row.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    className="hover:bg-white/3 transition-colors"
                  >
                    <td className="px-4 py-3">
                      <div className="font-bold text-white text-sm truncate max-w-[140px]">{row.userId}</div>
                      <div className="text-xs text-slate-500 font-mono truncate">{row.id?.slice(-8)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1 max-w-[160px]">
                        {(row.skills || []).slice(0, 3).map(s => (
                          <span key={s} className="text-[10px] bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 px-1.5 py-0.5 rounded-full font-bold">{s}</span>
                        ))}
                        {(row.skills || []).length > 3 && (
                          <span className="text-[10px] text-slate-500">+{row.skills.length - 3}</span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={row.status} /></td>
                    <td className="px-4 py-3 text-xs text-slate-400">
                      {row.date ? new Date(row.date).toLocaleString('en-IN', { day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' }) : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`font-black text-sm ${row.score >= 70 ? 'text-emerald-400' : row.score >= 40 ? 'text-amber-400' : 'text-red-400'}`}>
                        {row.isTerminated ? '0%' : `${row.score}%`}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <div className="flex gap-1">
                          <span className={`w-2.5 h-2.5 rounded-full ${row.warnings >= 1 ? 'bg-amber-400' : 'bg-slate-700'}`} />
                          <span className={`w-2.5 h-2.5 rounded-full ${row.warnings >= 2 ? 'bg-red-500' : 'bg-slate-700'}`} />
                        </div>
                        <span className="text-xs text-slate-400">{row.warnings}/2</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs font-bold ${row.violations >= 3 ? 'text-red-400' : row.violations >= 1 ? 'text-amber-400' : 'text-emerald-400'}`}>
                        {row.violations} / 3
                      </span>
                    </td>
                    <td className="px-4 py-3"><SecurityBadge status={row.securityStatus} /></td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => navigate(`/admin/candidates/${row.id}`)}
                        className="flex items-center gap-1.5 text-xs font-bold text-indigo-400 hover:text-indigo-300 bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 px-3 py-1.5 rounded-lg transition"
                      >
                        <Eye className="w-3.5 h-3.5" /> View
                      </button>
                    </td>
                  </motion.tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
