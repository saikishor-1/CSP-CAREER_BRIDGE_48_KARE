import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Search, Filter, Eye, RefreshCw, ChevronDown, CheckCircle2,
  XCircle, Award, BarChart2, Calendar, Clock, AlertTriangle,
  ArrowUpDown, User, BookOpen
} from 'lucide-react';

export default function AdminResults() {
  const navigate = useNavigate();
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortBy, setSortBy] = useState('date_desc');

  const fetchResults = async () => {
    setLoading(true);
    setError('');
    try {
      const token = localStorage.getItem('adminToken');
      const params = new URLSearchParams();
      if (search) params.set('search', search);
      if (statusFilter !== 'All') params.set('status', statusFilter);
      if (sortBy) params.set('sort', sortBy);

      const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
      const res = await fetch(`${apiBase}/api/admin/results?${params}`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.message || 'Failed to fetch exam results');
      }

      const data = await res.json();
      setResults(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Fetch results error:', err);
      setError(err.message || 'Unable to connect to server. Please try again.');
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchResults();
  }, [statusFilter, sortBy]);

  // Debounced search trigger on Enter or clear
  const handleSearchSubmit = (e) => {
    e.preventDefault();
    fetchResults();
  };

  // Quick stats calculation
  const total = results.length;
  const completed = results.filter(r => !r.isTerminated).length;
  const passed = results.filter(r => !r.isTerminated && r.percentage >= 60).length;
  const validScores = results.filter(r => !r.isTerminated).map(r => r.percentage);
  const avgScore = validScores.length ? Math.round(validScores.reduce((a, b) => a + b, 0) / validScores.length) : 0;
  const passRate = completed ? Math.round((passed / completed) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white flex items-center gap-2.5">
            <BarChart2 className="w-7 h-7 text-indigo-400" />
            Exam Results
          </h1>
          <p className="text-slate-400 text-sm mt-1">
            Complete assessment records and performance scores from Neon Database
          </p>
        </div>
        <button
          onClick={fetchResults}
          disabled={loading}
          className="flex items-center gap-2 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-sm text-slate-300 transition shrink-0 self-start sm:self-auto disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {/* Stats Summary Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">Total Submissions</div>
          <div className="text-2xl font-black text-white mt-1">{total}</div>
          <div className="text-xs text-slate-500 mt-0.5">{completed} completed, {total - completed} terminated</div>
        </div>
        <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">Average Score</div>
          <div className="text-2xl font-black text-indigo-400 mt-1">{avgScore}%</div>
          <div className="text-xs text-slate-500 mt-0.5">Across completed tests</div>
        </div>
        <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">Pass Rate (≥60%)</div>
          <div className="text-2xl font-black text-emerald-400 mt-1">{passRate}%</div>
          <div className="text-xs text-slate-500 mt-0.5">{passed} candidate(s) passed</div>
        </div>
        <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-4">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider">Filtered Count</div>
          <div className="text-2xl font-black text-slate-200 mt-1">{results.length}</div>
          <div className="text-xs text-slate-500 mt-0.5">Current view matches</div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <form onSubmit={handleSearchSubmit} className="relative flex-1">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search candidate name, email, exam ID, or skill..."
            className="w-full bg-slate-800/60 border border-white/10 rounded-xl pl-10 pr-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500/60 transition"
          />
        </form>

        <div className="flex items-center gap-2">
          {/* Status Filter */}
          <div className="flex items-center gap-1.5 bg-slate-800/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-300">
            <Filter className="w-3.5 h-3.5 text-slate-500" />
            <span className="text-slate-500">Status:</span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="bg-transparent text-white font-medium focus:outline-none cursor-pointer"
            >
              <option value="All" className="bg-slate-900 text-white">All</option>
              <option value="Passed" className="bg-slate-900 text-white">Passed (≥60%)</option>
              <option value="Completed" className="bg-slate-900 text-white">Completed</option>
              <option value="Failed" className="bg-slate-900 text-white">Failed (&lt;60%)</option>
              <option value="Terminated" className="bg-slate-900 text-white">Terminated</option>
            </select>
          </div>

          {/* Sort Order */}
          <div className="flex items-center gap-1.5 bg-slate-800/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-300">
            <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
            <span className="text-slate-500">Sort:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="bg-transparent text-white font-medium focus:outline-none cursor-pointer"
            >
              <option value="date_desc" className="bg-slate-900 text-white">Newest First</option>
              <option value="date_asc" className="bg-slate-900 text-white">Oldest First</option>
              <option value="score_desc" className="bg-slate-900 text-white">Highest Score</option>
              <option value="score_asc" className="bg-slate-900 text-white">Lowest Score</option>
            </select>
          </div>

          {(search || statusFilter !== 'All') && (
            <button
              onClick={() => { setSearch(''); setStatusFilter('All'); fetchResults(); }}
              className="px-3 py-2 text-xs font-semibold text-rose-400 hover:text-rose-300 hover:bg-rose-500/10 rounded-xl border border-rose-500/20 transition"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Main Table or State */}
      <div className="bg-slate-900/60 border border-white/5 rounded-2xl overflow-hidden shadow-xl">
        {loading ? (
          <div className="flex flex-col items-center justify-center py-20 text-slate-400">
            <RefreshCw className="w-8 h-8 text-indigo-400 animate-spin mb-3" />
            <p className="text-sm font-medium">Loading exam results from database...</p>
          </div>
        ) : error ? (
          <div className="p-8 text-center">
            <AlertTriangle className="w-10 h-10 text-rose-400 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-white mb-1">Failed to load exam results</h3>
            <p className="text-sm text-slate-400 mb-4">{error}</p>
            <button
              onClick={fetchResults}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-sm font-semibold transition"
            >
              Retry
            </button>
          </div>
        ) : results.length === 0 ? (
          <div className="py-20 text-center text-slate-500">
            <BookOpen className="w-12 h-12 mx-auto mb-3 opacity-30" />
            <h3 className="text-base font-bold text-slate-300">No exam results found</h3>
            <p className="text-sm text-slate-500 mt-1 max-w-sm mx-auto">
              {search || statusFilter !== 'All'
                ? 'Try adjusting your search query or filters to find what you are looking for.'
                : 'No examination records exist in the database yet.'}
            </p>
            {(search || statusFilter !== 'All') && (
              <button
                onClick={() => { setSearch(''); setStatusFilter('All'); fetchResults(); }}
                className="mt-4 px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl text-xs font-bold text-slate-300 transition"
              >
                Clear all filters
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[950px]">
              <thead>
                <tr className="border-b border-white/5 bg-white/[0.02]">
                  {['Candidate', 'Exam ID & Date', 'Skills Tested', 'Score', 'Questions', 'Status', 'Security', 'Actions'].map((h) => (
                    <th key={h} className="px-4 py-3.5 text-xs font-black text-slate-500 uppercase tracking-wider">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {results.map((row) => {
                  const score = row.percentage;
                  const isTerminated = row.isTerminated;
                  const scoreColor = isTerminated
                    ? 'text-red-400'
                    : score >= 70
                    ? 'text-emerald-400'
                    : score >= 50
                    ? 'text-amber-400'
                    : 'text-red-400';

                  return (
                    <motion.tr
                      key={row.id}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      className="hover:bg-white/[0.02] transition-colors"
                    >
                      {/* Candidate */}
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-2.5">
                          <div className="w-8 h-8 rounded-full bg-indigo-600/20 border border-indigo-500/30 flex items-center justify-center text-xs font-bold text-indigo-400 shrink-0">
                            {row.candidateName ? row.candidateName.charAt(0).toUpperCase() : 'C'}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-white text-sm truncate max-w-[160px]">
                              {row.candidateName}
                            </div>
                            <div className="text-xs text-slate-400 truncate max-w-[180px]">
                              {row.candidateEmail}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Exam ID & Date */}
                      <td className="px-4 py-3.5">
                        <div className="font-mono text-xs text-indigo-300 font-semibold truncate max-w-[140px]">
                          {row.id}
                        </div>
                        <div className="text-xs text-slate-400 mt-0.5 flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-slate-500" />
                          {row.date
                            ? new Date(row.date).toLocaleString('en-IN', {
                                day: '2-digit',
                                month: 'short',
                                year: 'numeric',
                                hour: '2-digit',
                                minute: '2-digit'
                              })
                            : '—'}
                        </div>
                      </td>

                      {/* Skills Tested */}
                      <td className="px-4 py-3.5">
                        <div className="flex flex-wrap gap-1 max-w-[200px]">
                          {(row.skills || []).slice(0, 3).map((s) => (
                            <span
                              key={s}
                              className="text-[10px] bg-indigo-500/10 text-indigo-400 border border-indigo-500/20 px-2 py-0.5 rounded-full font-semibold"
                            >
                              {s}
                            </span>
                          ))}
                          {(row.skills || []).length > 3 && (
                            <span className="text-[10px] text-slate-400 px-1 py-0.5">
                              +{row.skills.length - 3} more
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Score */}
                      <td className="px-4 py-3.5">
                        <div className="flex items-baseline gap-1.5">
                          <span className={`text-lg font-black ${scoreColor}`}>
                            {isTerminated ? '0%' : `${score}%`}
                          </span>
                          {!isTerminated && score >= 60 && (
                            <Award className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.correct} / {row.totalQuestions} correct
                        </div>
                      </td>

                      {/* Questions / Attempted */}
                      <td className="px-4 py-3.5">
                        <div className="text-xs text-slate-300 font-medium">
                          {row.attempted} / {row.totalQuestions} attempted
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {row.unanswered || 0} unanswered
                        </div>
                      </td>

                      {/* Status */}
                      <td className="px-4 py-3.5">
                        {isTerminated ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full border bg-red-500/15 text-red-400 border-red-500/30">
                            <XCircle className="w-3 h-3" /> Terminated
                          </span>
                        ) : score >= 60 ? (
                          <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full border bg-emerald-500/15 text-emerald-400 border-emerald-500/30">
                            <CheckCircle2 className="w-3 h-3" /> Passed
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-bold px-2.5 py-0.5 rounded-full border bg-slate-500/15 text-slate-300 border-slate-500/30">
                            Completed
                          </span>
                        )}
                      </td>

                      {/* Security Warnings */}
                      <td className="px-4 py-3.5">
                        <span
                          className={`text-xs font-bold px-2 py-0.5 rounded-full border ${
                            row.warningsCount >= 2
                              ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                              : row.warningsCount === 1
                              ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                              : 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                          }`}
                        >
                          {row.warningsCount} warning{row.warningsCount === 1 ? '' : 's'}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-3.5">
                        <button
                          onClick={() => navigate(`/admin/candidates/${row.id}`)}
                          className="flex items-center gap-1.5 text-xs font-bold text-indigo-400 hover:text-indigo-300 bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/20 px-3 py-1.5 rounded-lg transition"
                        >
                          <Eye className="w-3.5 h-3.5" /> View
                        </button>
                      </td>
                    </motion.tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
