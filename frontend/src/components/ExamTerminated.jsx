import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { AlertOctagon, ShieldAlert, XCircle, ArrowLeft, ChevronDown, ChevronUp, Clock } from 'lucide-react';
import { useNavigate, useLocation } from 'react-router-dom';

// Human-readable mapping for raw violation codes
const REASON_LABELS = {
  MOBILE_PHONE:       'Mobile Phone Usage',
  MULTIPLE_PERSON:    'Multiple Person Detected',
  FACE_NOT_DETECTED:  'Candidate Not Visible',
  LOOKING_AWAY:       'Excessive Looking Away',
  CAMERA_OBSTRUCTION: 'Repeated Camera Obstruction',
  SUSPICIOUS_OBJECT:  'Suspicious Object Detected',
  ABNORMAL_ACTIVITY:  'Repeated Suspicious Activity',
  TAB_SWITCH:         'Prohibited Tab Switching',
  WINDOW_BLUR:        'Window Lost Focus',
};

function formatReason(code) {
  const label = REASON_LABELS[code] || code;
  return `${label} (Exceeded 2 Warnings)`;
}

export default function ExamTerminated() {
  const navigate  = useNavigate();
  const location  = useLocation();
  const [showLog, setShowLog] = useState(false);

  const reason = location.state?.reason || 'ABNORMAL_ACTIVITY';
  const currentUser = localStorage.getItem('currentUser') || 'default';

  // Read full security report saved by ExamRoom
  let report = null;
  try {
    report = JSON.parse(localStorage.getItem(`securityReport_${currentUser}`) || 'null');
  } catch (_) {}

  const totalWarnings   = report?.totalWarnings   ?? 2;
  const totalViolations = report?.totalViolations ?? 3;
  const violationLog    = report?.violationLog    ?? [];
  const terminatedAt    = report?.terminatedAt
    ? new Date(report.terminatedAt).toLocaleString('en-IN', { hour12: true })
    : new Date().toLocaleString('en-IN', { hour12: true });

  return (
    <div className="min-h-screen flex items-center justify-center p-4">
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="max-w-2xl w-full bg-red-950/40 backdrop-blur-2xl border border-red-500/50 rounded-3xl p-8 md:p-12 shadow-[0_0_100px_rgba(239,68,68,0.2)]"
      >
        {/* Header */}
        <div className="text-center mb-8">
          <motion.div
            animate={{ scale: [1, 1.1, 1] }}
            transition={{ repeat: Infinity, duration: 2 }}
            className="inline-block p-6 rounded-full bg-red-500/10 border border-red-500/30 mb-6"
          >
            <ShieldAlert className="w-20 h-20 text-red-500" />
          </motion.div>
          <h1 className="text-4xl font-black text-red-400 mb-2 tracking-wider">EXAM TERMINATED</h1>
          <p className="text-slate-400 text-sm">Your examination was ended due to repeated security violations.</p>
        </div>

        {/* Reason Card */}
        <div className="bg-black/40 border border-red-500/20 rounded-xl p-6 text-left mb-6 space-y-4">
          <div className="flex items-start gap-3 text-red-200">
            <AlertOctagon className="w-5 h-5 text-red-500 mt-0.5 shrink-0" />
            <div>
              <span className="font-bold text-white block mb-1">Reason</span>
              <span className="text-red-200">{formatReason(reason)}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 text-slate-300">
            <XCircle className="w-5 h-5 text-slate-500 shrink-0" />
            <div className="flex gap-6">
              <div>
                <span className="text-slate-500 text-xs block">Status</span>
                <span className="text-white font-bold text-sm">Failed (Violation)</span>
              </div>
              <div>
                <span className="text-slate-500 text-xs block">Warnings Issued</span>
                <span className="text-amber-400 font-bold text-sm">{totalWarnings} / 2</span>
              </div>
              <div>
                <span className="text-slate-500 text-xs block">Total Violations</span>
                <span className="text-red-400 font-bold text-sm">{totalViolations}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 text-slate-300">
            <Clock className="w-5 h-5 text-slate-500 shrink-0" />
            <div>
              <span className="text-slate-500 text-xs block">Terminated At</span>
              <span className="text-white font-bold text-sm">{terminatedAt}</span>
            </div>
          </div>
        </div>

        {/* Violation Log */}
        {violationLog.length > 0 && (
          <div className="mb-6 rounded-xl border border-red-500/10 overflow-hidden">
            <button
              onClick={() => setShowLog(p => !p)}
              className="w-full flex justify-between items-center px-5 py-3 bg-black/30 hover:bg-black/50 text-sm font-bold text-slate-300 transition-colors"
            >
              <span className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-red-400" /> Security Activity Log ({violationLog.length} events)
              </span>
              {showLog ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            <AnimatePresence>
              {showLog && (
                <motion.div
                  initial={{ height: 0 }}
                  animate={{ height: 'auto' }}
                  exit={{ height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="px-5 py-4 bg-black/20 space-y-3 max-h-56 overflow-y-auto">
                    {violationLog.map((v, i) => (
                      <div key={i} className="flex flex-col gap-0.5 border-l-2 border-red-500/20 pl-3">
                        <div className="flex items-center gap-2">
                          <span className="text-slate-500 text-xs font-mono">{v.ts}</span>
                          <span className={`text-xs font-bold ${v.terminated ? 'text-red-400' : v.warningNumber >= 2 ? 'text-orange-400' : 'text-amber-400'}`}>
                            {v.label}
                          </span>
                        </div>
                        <span className="text-slate-600 text-xs pl-0">
                          {v.terminated
                            ? '⛔ Exam Terminated'
                            : `Warning ${v.warningNumber} of 2 issued`}
                        </span>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        )}

        {/* Final status bar */}
        <div className="flex items-center gap-3 p-4 bg-red-900/20 border border-red-500/20 rounded-xl mb-6">
          <div className="flex gap-2">
            <span className="w-8 h-2 rounded-full bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.5)]" />
            <span className="w-8 h-2 rounded-full bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)]" />
            <span className="w-8 h-2 rounded-full bg-red-600 shadow-[0_0_8px_rgba(239,68,68,0.7)]" />
          </div>
          <span className="text-xs font-bold text-red-300 uppercase tracking-wider">Maximum Violations Reached — Exam Terminated</span>
        </div>

        <button
          onClick={() => navigate('/dashboard')}
          className="w-full bg-white/5 hover:bg-white/10 border border-white/20 text-white font-bold py-3 px-8 rounded-full inline-flex items-center justify-center gap-2 transition-colors"
        >
          <ArrowLeft className="w-5 h-5" /> Back to Dashboard
        </button>
      </motion.div>
    </div>
  );
}
