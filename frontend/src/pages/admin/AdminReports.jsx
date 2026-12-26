import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import {
  FileText, RefreshCw, AlertTriangle, TrendingUp, Users,
  CheckCircle2, XCircle, Award, ShieldAlert, BarChart3,
  Calendar, Download
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip,
  PieChart, Pie, Cell, AreaChart, Area, Legend
} from 'recharts';

const PIE_COLORS = ['#10b981', '#ef4444'];
const DISTRIBUTION_COLORS = ['#ef4444', '#f97316', '#f59e0b', '#3b82f6', '#10b981'];

export default function AdminReports() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const fetchReports = async () => {
    setLoading(true);
    setError('');
    try {
      const token = localStorage.getItem('adminToken');
      const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
      const res = await fetch(`${apiBase}/api/admin/reports`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || 'Failed to fetch examination reports');
      }

      const json = await res.json();
      setData(json);
    } catch (err) {
      console.error('Fetch reports error:', err);
      setError(err.message || 'Unable to load reports. Please try again.');
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReports();
  }, []);

  const exportSummaryCSV = () => {
    if (!data) return;
    const s = data.summary || {};
    const rows = [
      ['Metric', 'Value'],
      ['Total Assessments', s.totalExams || 0],
      ['Unique Candidates', s.totalCandidates || 0],
      ['Completed Exams', s.completedExams || 0],
      ['Terminated Exams', s.terminatedExams || 0],
      ['Average Score (%)', `${s.avgScore || 0}%`],
      ['Pass Rate (>=60%)', `${s.passRate || 0}%`],
      ['Highest Score (%)', `${s.maxScore || 0}%`],
      ['Lowest Score (%)', `${s.minScore || 0}%`],
      ['Total Violations Logged', s.totalViolations || 0],
      [],
      ['Skill', 'Tested Count', 'Avg Accuracy (%)', 'Total Questions'],
      ...(data.skillPerformance || []).map(sk => [sk.skill, sk.testedCount, `${sk.avgAccuracy}%`, sk.totalQuestions])
    ];

    const csvContent = 'data:text/csv;charset=utf-8,' + rows.map(e => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `careerbridge_report_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center py-24 text-slate-400">
        <RefreshCw className="w-8 h-8 text-indigo-400 animate-spin mb-3" />
        <p className="text-sm font-medium">Aggregating real assessment data from Neon Database...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-8 text-center max-w-lg mx-auto mt-12">
        <AlertTriangle className="w-10 h-10 text-rose-400 mx-auto mb-3" />
        <h3 className="text-lg font-bold text-white mb-1">Failed to load reports</h3>
        <p className="text-sm text-slate-400 mb-5">{error}</p>
        <button
          onClick={fetchReports}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-semibold transition"
        >
          Try Again
        </button>
      </div>
    );
  }

  if (!data || !data.summary || data.summary.totalExams === 0) {
    return (
      <div className="bg-slate-900/60 border border-white/5 rounded-2xl py-20 text-center text-slate-500">
        <FileText className="w-12 h-12 mx-auto mb-3 opacity-30" />
        <h3 className="text-base font-bold text-slate-300">No Assessment Data Available</h3>
        <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
          No exams have been recorded yet. Reports will automatically appear here once candidates take tests.
        </p>
      </div>
    );
  }

  const { summary, scoreDistribution, activityOverTime, skillPerformance, statusBreakdown } = data;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white flex items-center gap-2.5">
            <FileText className="w-7 h-7 text-indigo-400" />
            Reports & Analytics
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Real aggregated performance metrics, score distributions, and skill statistics
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={exportSummaryCSV}
            className="flex items-center gap-2 px-3.5 py-2 bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-indigo-300 rounded-xl text-sm font-semibold transition"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
          <button
            onClick={fetchReports}
            className="p-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-slate-300 transition"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="bg-gradient-to-br from-indigo-600/20 to-indigo-800/10 border border-indigo-500/20 rounded-2xl p-4">
          <div className="flex items-center justify-between text-indigo-400 mb-2">
            <BarChart3 className="w-5 h-5" />
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400">Total</span>
          </div>
          <div className="text-2xl font-black text-white">{summary.totalExams}</div>
          <div className="text-xs text-slate-400 mt-0.5">Assessments</div>
        </div>

        <div className="bg-gradient-to-br from-blue-600/20 to-blue-800/10 border border-blue-500/20 rounded-2xl p-4">
          <div className="flex items-center justify-between text-blue-400 mb-2">
            <Users className="w-5 h-5" />
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400">Candidates</span>
          </div>
          <div className="text-2xl font-black text-white">{summary.totalCandidates}</div>
          <div className="text-xs text-slate-400 mt-0.5">Unique Users</div>
        </div>

        <div className="bg-gradient-to-br from-emerald-600/20 to-emerald-800/10 border border-emerald-500/20 rounded-2xl p-4">
          <div className="flex items-center justify-between text-emerald-400 mb-2">
            <CheckCircle2 className="w-5 h-5" />
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400">Submitted</span>
          </div>
          <div className="text-2xl font-black text-emerald-400">{summary.completedExams}</div>
          <div className="text-xs text-slate-400 mt-0.5">Completed Exams</div>
        </div>

        <div className="bg-gradient-to-br from-rose-600/20 to-rose-800/10 border border-rose-500/20 rounded-2xl p-4">
          <div className="flex items-center justify-between text-rose-400 mb-2">
            <XCircle className="w-5 h-5" />
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400">Violations</span>
          </div>
          <div className="text-2xl font-black text-rose-400">{summary.terminatedExams}</div>
          <div className="text-xs text-slate-400 mt-0.5">Terminated Exams</div>
        </div>

        <div className="bg-gradient-to-br from-amber-600/20 to-amber-800/10 border border-amber-500/20 rounded-2xl p-4">
          <div className="flex items-center justify-between text-amber-400 mb-2">
            <TrendingUp className="w-5 h-5" />
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400">Score</span>
          </div>
          <div className="text-2xl font-black text-amber-400">{summary.avgScore}%</div>
          <div className="text-xs text-slate-400 mt-0.5">Avg Score (Completed)</div>
        </div>

        <div className="bg-gradient-to-br from-violet-600/20 to-violet-800/10 border border-violet-500/20 rounded-2xl p-4">
          <div className="flex items-center justify-between text-violet-400 mb-2">
            <Award className="w-5 h-5" />
            <span className="text-[10px] uppercase font-bold tracking-wider text-slate-400">Success</span>
          </div>
          <div className="text-2xl font-black text-violet-400">{summary.passRate}%</div>
          <div className="text-xs text-slate-400 mt-0.5">Pass Rate (≥60%)</div>
        </div>
      </div>

      {/* Main Charts Row */}
      <div className="grid md:grid-cols-2 gap-6">
        {/* Score Distribution */}
        <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-5">
          <h2 className="text-sm font-black text-slate-300 uppercase tracking-widest mb-4 flex items-center justify-between">
            <span>Score Distribution Breakdown</span>
            <span className="text-xs font-medium text-slate-500 lowercase">All exams</span>
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={scoreDistribution} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <XAxis dataKey="range" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 12 }}
                  labelStyle={{ color: '#cbd5e1' }}
                  itemStyle={{ color: '#818cf8' }}
                />
                <Bar dataKey="count" fill="#6366f1" radius={[6, 6, 0, 0]}>
                  {scoreDistribution.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={DISTRIBUTION_COLORS[index % DISTRIBUTION_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Completion vs Termination Pie */}
        <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-5">
          <h2 className="text-sm font-black text-slate-300 uppercase tracking-widest mb-4 flex items-center justify-between">
            <span>Assessment Integrity & Completion</span>
            <span className="text-xs font-medium text-slate-500 lowercase">{summary.totalViolations} violations</span>
          </h2>
          <div className="h-64 flex items-center justify-center">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusBreakdown}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={85}
                  paddingAngle={5}
                  dataKey="value"
                  label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`}
                  labelLine={false}
                >
                  {statusBreakdown.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={PIE_COLORS[index % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 12 }}
                  itemStyle={{ color: '#cbd5e1' }}
                />
                <Legend
                  verticalAlign="bottom"
                  height={36}
                  formatter={(val) => <span className="text-xs text-slate-400 font-medium">{val}</span>}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Activity Over Time */}
      {activityOverTime && activityOverTime.length > 0 && (
        <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-5">
          <h2 className="text-sm font-black text-slate-300 uppercase tracking-widest mb-4 flex items-center justify-between">
            <span>Assessment Activity Over Time</span>
            <span className="text-xs font-medium text-slate-500 lowercase">Recent activity</span>
          </h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={activityOverTime} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorExams" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="date" tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fill: '#94a3b8', fontSize: 11 }} />
                <Tooltip
                  contentStyle={{ background: '#0f172a', border: '1px solid #1e293b', borderRadius: 12 }}
                  labelStyle={{ color: '#cbd5e1' }}
                />
                <Area type="monotone" dataKey="exams" stroke="#6366f1" strokeWidth={2} fillOpacity={1} fill="url(#colorExams)" name="Exams Taken" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Top Skills Performance Table */}
      <div className="bg-slate-900/60 border border-white/5 rounded-2xl overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-white/5 flex items-center justify-between">
          <h2 className="text-sm font-black text-slate-300 uppercase tracking-widest">
            Skill Testing & Accuracy Analysis
          </h2>
          <span className="text-xs text-slate-500">Top tested skills across all exams</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left min-w-[650px]">
            <thead>
              <tr className="border-b border-white/5 bg-white/[0.02]">
                <th className="px-4 py-3 text-xs font-black text-slate-500 uppercase tracking-wider">Skill Name</th>
                <th className="px-4 py-3 text-xs font-black text-slate-500 uppercase tracking-wider">Times Tested</th>
                <th className="px-4 py-3 text-xs font-black text-slate-500 uppercase tracking-wider">Total Questions</th>
                <th className="px-4 py-3 text-xs font-black text-slate-500 uppercase tracking-wider">Avg Accuracy</th>
                <th className="px-4 py-3 text-xs font-black text-slate-500 uppercase tracking-wider">Performance Rating</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {skillPerformance.map((item, idx) => (
                <tr key={item.skill} className="hover:bg-white/[0.02] transition-colors">
                  <td className="px-4 py-3 text-sm font-bold text-white flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-indigo-600/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center text-[10px]">
                      {idx + 1}
                    </span>
                    {item.skill}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-300 font-semibold">
                    {item.testedCount} exam{item.testedCount === 1 ? '' : 's'}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-400">
                    {item.totalQuestions > 0 ? item.totalQuestions : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <div className="w-20 bg-slate-800 rounded-full h-2 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            item.avgAccuracy >= 65 ? 'bg-emerald-400' : item.avgAccuracy >= 40 ? 'bg-amber-400' : 'bg-rose-400'
                          }`}
                          style={{ width: `${Math.min(100, item.avgAccuracy)}%` }}
                        />
                      </div>
                      <span className="text-xs font-bold text-slate-200">{item.avgAccuracy}%</span>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded-full border ${
                        item.avgAccuracy >= 65
                          ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                          : item.avgAccuracy >= 40
                          ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                          : 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                      }`}
                    >
                      {item.avgAccuracy >= 65 ? 'Proficient' : item.avgAccuracy >= 40 ? 'Moderate' : 'Needs Focus'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
