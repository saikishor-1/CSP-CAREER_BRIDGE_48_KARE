import { useState, useEffect } from 'react';
import { motion } from 'framer-motion';
import { ShieldAlert, RefreshCw, AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

const REASON_LABELS = {
  MOBILE_PHONE: 'Mobile Phone Detected',
  MULTIPLE_PERSON: 'Multiple Person Detected',
  FACE_NOT_DETECTED: 'Candidate Not Visible',
  LOOKING_AWAY: 'Excessive Looking Away',
  CAMERA_OBSTRUCTION: 'Camera Obstructed',
  SUSPICIOUS_OBJECT: 'Suspicious Object',
  ABNORMAL_ACTIVITY: 'Abnormal Activity',
  TAB_SWITCH: 'Tab Switch Detected',
  WINDOW_BLUR: 'Window Lost Focus',
};

export default function AdminViolations() {
  const navigate = useNavigate();
  const [rows, setRows]       = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetch_ = async () => {
      const token = localStorage.getItem('adminToken');
      const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
      const res   = await fetch(`${apiBase}/api/admin/violations`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      try {
        const data = await res.json();
        setRows(Array.isArray(data) ? data : []);
      } catch {
        setRows([]);
      }
      setLoading(false);
    };
    fetch_();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-black text-white">Security Violations</h1>
        <p className="text-slate-400 text-sm mt-1">{rows.length} total confirmed violations</p>
      </div>

      <div className="bg-slate-900/60 border border-white/5 rounded-2xl overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-48 text-slate-500">
            <RefreshCw className="w-6 h-6 animate-spin mr-2" /> Loading…
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-48 text-slate-500">
            <CheckCircle2 className="w-10 h-10 mb-3 opacity-30" />
            <p className="text-sm">No violations recorded</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left min-w-[700px]">
              <thead>
                <tr className="border-b border-white/5">
                  {['Candidate', 'Violation Type', 'Timestamp', 'Confidence', 'Warning #', 'Status', 'Action'].map(h => (
                    <th key={h} className="px-4 py-3 text-xs font-black text-slate-500 uppercase tracking-wider">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {rows.map((v, i) => (
                  <motion.tr key={i} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="hover:bg-white/3 transition-colors">
                    <td className="px-4 py-3 text-sm font-bold text-slate-300 truncate max-w-[150px]">{v.userId}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0" />
                        <span className="text-sm text-white font-medium">{REASON_LABELS[v.type] || v.type}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-400">
                      {v.timestamp ? new Date(v.timestamp).toLocaleString('en-IN', { hour12: false }) : '—'}
                    </td>
                    <td className="px-4 py-3 text-sm text-slate-400">
                      {v.confidence ? `${Math.round(v.confidence * 100)}%` : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`text-xs font-black px-2 py-0.5 rounded-full border ${
                        v.warningNumber >= 2 ? 'bg-red-500/15 text-red-400 border-red-500/30' : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                      }`}>
                        {v.warningNumber} / 2
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {v.terminated
                        ? <span className="flex items-center gap-1 text-xs text-red-400 font-bold"><XCircle className="w-3.5 h-3.5" /> Terminated</span>
                        : <span className="flex items-center gap-1 text-xs text-emerald-400 font-bold"><CheckCircle2 className="w-3.5 h-3.5" /> Confirmed</span>
                      }
                    </td>
                    <td className="px-4 py-3">
                      <button
                        onClick={() => navigate(`/admin/candidates/${v.examId}`)}
                        className="text-xs font-bold text-indigo-400 hover:text-indigo-300 transition"
                      >
                        View Exam →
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
