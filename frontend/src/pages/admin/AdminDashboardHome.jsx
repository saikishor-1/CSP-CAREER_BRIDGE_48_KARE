import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  Users, CheckCircle2, XCircle, ShieldAlert, AlertTriangle, TrendingUp,
  RefreshCw
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend
} from 'recharts';

const COLORS = ['#6366f1', '#10b981', '#ef4444', '#f59e0b', '#3b82f6', '#8b5cf6'];

function StatCard({ icon: Icon, label, value, sub, color = 'indigo' }) {
  const colors = {
    indigo: 'from-indigo-600/20 to-indigo-800/10 border-indigo-500/20 text-indigo-400',
    green:  'from-emerald-600/20 to-emerald-800/10 border-emerald-500/20 text-emerald-400',
    red:    'from-red-600/20 to-red-800/10 border-red-500/20 text-red-400',
    amber:  'from-amber-600/20 to-amber-800/10 border-amber-500/20 text-amber-400',
    blue:   'from-blue-600/20 to-blue-800/10 border-blue-500/20 text-blue-400',
    violet: 'from-violet-600/20 to-violet-800/10 border-violet-500/20 text-violet-400',
  };
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      className={`bg-gradient-to-br ${colors[color]} border rounded-2xl p-5 flex items-start gap-4`}
    >
      <div className={`p-2.5 rounded-xl bg-white/5 ${colors[color]}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div>
        <div className="text-2xl font-black text-white">{value ?? '—'}</div>
        <div className="text-sm font-medium text-slate-300">{label}</div>
        {sub && <div className="text-xs text-slate-500 mt-0.5">{sub}</div>}
      </div>
    </motion.div>
  );
}

const VIOLATION_LABELS = {
  MOBILE_PHONE:       'Mobile Phone',
  MULTIPLE_PERSON:    'Multiple Person',
  FACE_NOT_DETECTED:  'Face Missing',
  LOOKING_AWAY:       'Looking Away',
  CAMERA_OBSTRUCTION: 'Camera Obstruction',
  SUSPICIOUS_OBJECT:  'Suspicious Object',
  ABNORMAL_ACTIVITY:  'Abnormal Activity',
  TAB_SWITCH:         'Tab Switch',
  WINDOW_BLUR:        'Window Blur',
};

export default function AdminDashboardHome() {
  const [stats, setStats]     = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState('');

  const fetchStats = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('adminToken');
      const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
      const res   = await fetch(`${apiBase}/api/admin/stats`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.message || 'Unauthorized or failed to load data');
        setStats(null);
      } else {
        setStats(data);
      }
    } catch {
      setError('Failed to load dashboard data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchStats(); }, []);

  const violationChartData = stats
    ? Object.entries(stats.violationBreakdown || {}).map(([k, v]) => ({
        name: VIOLATION_LABELS[k] || k,
        count: v,
      }))
    : [];

  const statusPieData = stats
    ? [
        { name: 'Completed',  value: stats.completedExams  },
        { name: 'Terminated', value: stats.terminatedExams },
      ]
    : [];

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <RefreshCw className="w-8 h-8 text-indigo-400 animate-spin" />
    </div>
  );

  if (error) return (
    <div className="text-red-400 p-6">{error}</div>
  );

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black text-white">Dashboard</h1>
          <p className="text-slate-400 text-sm mt-1">Overview of all examination activity</p>
        </div>
        <button
          onClick={fetchStats}
          className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-sm text-slate-300 transition"
        >
          <RefreshCw className="w-4 h-4" /> Refresh
        </button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <StatCard icon={Users}         label="Total Candidates" value={stats.totalCandidates} color="indigo" />
        <StatCard icon={TrendingUp}    label="Average Score"    value={`${stats.performance?.avgScore ?? 0}%`} color="blue" sub="Across completed" />
        <StatCard icon={CheckCircle2}  label="Completed Exams"  value={stats.completedExams}  color="green"  />
        <StatCard icon={XCircle}       label="Terminated Exams" value={stats.terminatedExams} color="red"    />
        <StatCard icon={AlertTriangle} label="With Warnings"    value={stats.withWarnings}    color="amber"  />
        <StatCard icon={ShieldAlert}   label="Total Violations" value={stats.totalViolations} color="violet" />
      </div>

      {/* Charts Row */}
      <div className="grid md:grid-cols-2 gap-6">

        {/* Violation Breakdown */}
        <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-6">
          <h2 className="text-sm font-black text-slate-300 uppercase tracking-widest mb-5">Security Violations</h2>
          {violationChartData.length === 0 ? (
            <div className="h-48 flex items-center justify-center text-slate-600 text-sm">No violations recorded</div>
          ) : (
            <ResponsiveContainer width="100%" height={220}>
              <BarChart data={violationChartData} margin={{ top: 4, right: 8, bottom: 40, left: 0 }}>
                <XAxis dataKey="name" tick={{ fontSize: 10, fill: '#64748b' }} angle={-30} textAnchor="end" interval={0} />
                <YAxis allowDecimals={false} tick={{ fontSize: 10, fill: '#64748b' }} />
                <Tooltip
                  contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 12 }}
                  labelStyle={{ color: '#cbd5e1' }}
                  itemStyle={{ color: '#818cf8' }}
                />
                <Bar dataKey="count" fill="#6366f1" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        {/* Exam Status Pie */}
        <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-6">
          <h2 className="text-sm font-black text-slate-300 uppercase tracking-widest mb-5">Exam Status</h2>
          <ResponsiveContainer width="100%" height={220}>
            <PieChart>
              <Pie
                data={statusPieData}
                cx="50%" cy="50%"
                innerRadius={55} outerRadius={85}
                paddingAngle={4}
                dataKey="value"
                label={({ name, value }) => `${name}: ${value}`}
                labelLine={false}
              >
                {statusPieData.map((_, i) => (
                  <Cell key={i} fill={[COLORS[0], COLORS[2]][i]} />
                ))}
              </Pie>
              <Legend />
              <Tooltip
                contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 12 }}
              />
            </PieChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Performance Summary */}
      <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-6">
        <h2 className="text-sm font-black text-slate-300 uppercase tracking-widest mb-5">Candidate Performance</h2>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { label: 'Average Score', value: `${stats.performance?.avgScore ?? 0}%`, color: 'text-indigo-400' },
            { label: 'Highest Score', value: `${stats.performance?.maxScore ?? 0}%`, color: 'text-emerald-400' },
            { label: 'Lowest Score',  value: `${stats.performance?.minScore ?? 0}%`, color: 'text-red-400' },
            { label: 'Total Exams',   value: stats.performance?.total ?? 0,          color: 'text-slate-300' },
          ].map(m => (
            <div key={m.label} className="bg-white/5 rounded-xl p-4 text-center border border-white/5">
              <div className={`text-3xl font-black ${m.color}`}>{m.value}</div>
              <div className="text-xs text-slate-500 mt-1">{m.label}</div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
