import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  ArrowLeft, User, Shield, Clock, CheckCircle2, XCircle,
  Smartphone, Users, Eye, EyeOff, Video, Activity,
  AlertTriangle, ChevronDown, ChevronUp, Download, RefreshCw
} from 'lucide-react';
import jsPDF from 'jspdf';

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

const SEVERITY_STYLES = {
  info:     { dot: 'bg-blue-400',    line: 'border-blue-500/30',    text: 'text-blue-300' },
  success:  { dot: 'bg-emerald-400', line: 'border-emerald-500/30', text: 'text-emerald-300' },
  warning:  { dot: 'bg-amber-400',   line: 'border-amber-500/30',   text: 'text-amber-300' },
  critical: { dot: 'bg-red-500',     line: 'border-red-500/30',     text: 'text-red-300' },
};

const TYPE_ICONS = {
  EXAM_STARTED:   Clock,
  EXAM_COMPLETED: CheckCircle2,
  EXAM_TERMINATED: XCircle,
  VIOLATION:      AlertTriangle,
  WARNING_ISSUED: Shield,
};

function TimelineItem({ item }) {
  const sev = SEVERITY_STYLES[item.severity] || SEVERITY_STYLES.info;
  const Icon = TYPE_ICONS[item.type] || Activity;
  return (
    <div className="flex gap-4">
      <div className="flex flex-col items-center">
        <div className={`w-3 h-3 rounded-full shrink-0 mt-1 ${sev.dot}`} />
        <div className="w-px flex-1 bg-white/5 mt-1" />
      </div>
      <div className="pb-5 flex-1 min-w-0">
        <div className="flex items-start gap-2 flex-wrap">
          <span className="text-xs font-mono text-slate-500 shrink-0 mt-0.5">
            {item.timestamp ? new Date(item.timestamp).toLocaleTimeString('en-IN', { hour12: false }) : '—'}
          </span>
          <div>
            <span className={`text-sm font-bold ${sev.text}`}>{item.description}</span>
            {item.warningNumber && (
              <span className="ml-2 text-[10px] bg-amber-500/10 text-amber-400 border border-amber-500/20 px-2 py-0.5 rounded-full font-bold">
                Warning {item.warningNumber}/2
              </span>
            )}
            {item.confidence && (
              <span className="ml-2 text-[10px] text-slate-500">Conf: {Math.round(item.confidence * 100)}%</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AdminCandidateDetail() {
  const { examId } = useParams();
  const navigate   = useNavigate();
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [showViol, setShowViol] = useState(true);

  useEffect(() => {
    const fetch_ = async () => {
      setLoading(true);
      try {
        const token = localStorage.getItem('adminToken');
        const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
        const res   = await fetch(`${apiBase}/api/admin/candidates/${examId}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        setData(await res.json());
      } catch { /* no-op */ } finally { setLoading(false); }
    };
    fetch_();
  }, [examId]);

  const generatePDF = () => {
    if (!data) return;
    const doc = new jsPDF();
    doc.setFontSize(18); doc.text('CareerBridge – Security Report', 14, 18);
    doc.setFontSize(11);
    doc.text(`Candidate: ${data.userId}`, 14, 30);
    doc.text(`Exam ID:   ${data.id}`, 14, 38);
    doc.text(`Date:      ${new Date(data.date).toLocaleString()}`, 14, 46);
    doc.text(`Status:    ${data.isTerminated ? 'TERMINATED' : 'Completed'}`, 14, 54);
    doc.text(`Score:     ${data.isTerminated ? 0 : data.percentage}%`, 14, 62);
    doc.text(`Warnings:  ${data.warningCount}/2`, 14, 70);
    doc.text(`Violations:${(data.warnings||[]).length}/3`, 14, 78);
    if (data.isTerminated) {
      doc.text(`Terminated Reason: ${REASON_LABELS[data.terminationReason] || data.terminationReason}`, 14, 86);
    }
    let y = 98;
    doc.setFontSize(13); doc.text('Violation History', 14, y); y += 8;
    doc.setFontSize(10);
    (data.warnings || []).forEach((w, i) => {
      const label = w.label || REASON_LABELS[w.type || w] || w.type || String(w);
      doc.text(`${i+1}. ${label} — Warning ${i+1}/2`, 14, y); y += 7;
    });
    doc.save(`security_report_${data.id}.pdf`);
  };

  if (loading) return (
    <div className="flex items-center justify-center h-64"><RefreshCw className="w-8 h-8 text-indigo-400 animate-spin" /></div>
  );
  if (!data) return (
    <div className="text-red-400 p-6">Exam session not found.</div>
  );

  const warningCount = data.warningCount || 0;
  const violations   = (data.warnings || []).length;
  const secStatus    = data.securityStatus;

  const secColors = {
    clear:         'text-emerald-400',
    warning:       'text-amber-400',
    final_warning: 'text-orange-400',
    terminated:    'text-red-400',
  };

  return (
    <div className="space-y-6 max-w-5xl">
      {/* Top bar */}
      <div className="flex items-center justify-between">
        <button onClick={() => navigate(-1)}
          className="flex items-center gap-2 text-sm text-slate-400 hover:text-white transition">
          <ArrowLeft className="w-4 h-4" /> Back to Candidates
        </button>
        <button onClick={generatePDF}
          className="flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm rounded-xl transition shadow-lg">
          <Download className="w-4 h-4" /> Download PDF Report
        </button>
      </div>

      {/* Candidate Info Card */}
      <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-6 grid md:grid-cols-3 gap-6">
        <div className="md:col-span-2 grid grid-cols-2 gap-5">
          {[
            { label: 'Candidate Email', value: data.userId, icon: User },
            { label: 'Exam / Session ID', value: data.id, icon: Shield },
            { label: 'Exam Date', value: new Date(data.date).toLocaleString('en-IN', { hour12: true }), icon: Clock },
            { label: 'Skills Assessed', value: (data.skills || []).join(', ') || '—', icon: Activity },
            { label: 'Total Questions', value: data.totalQuestions, icon: CheckCircle2 },
            { label: 'Final Score', value: data.isTerminated ? '0% (Terminated)' : `${data.percentage}%`, icon: CheckCircle2 },
          ].map(f => (
            <div key={f.label}>
              <div className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">{f.label}</div>
              <div className="text-sm font-bold text-white break-all">{String(f.value)}</div>
            </div>
          ))}
        </div>

        {/* Status Card */}
        <div className="flex flex-col gap-4">
          <div className={`rounded-xl border p-4 text-center ${data.isTerminated ? 'bg-red-500/10 border-red-500/20' : 'bg-emerald-500/10 border-emerald-500/20'}`}>
            {data.isTerminated
              ? <XCircle className="w-8 h-8 text-red-400 mx-auto mb-2" />
              : <CheckCircle2 className="w-8 h-8 text-emerald-400 mx-auto mb-2" />}
            <div className={`font-black text-lg ${data.isTerminated ? 'text-red-400' : 'text-emerald-400'}`}>
              {data.isTerminated ? 'TERMINATED' : 'COMPLETED'}
            </div>
            {data.isTerminated && (
              <div className="text-xs text-slate-400 mt-1">{REASON_LABELS[data.terminationReason] || data.terminationReason}</div>
            )}
          </div>
          <div className="bg-white/5 border border-white/5 rounded-xl p-4">
            <div className="text-xs font-bold text-slate-500 uppercase tracking-widest mb-3">Security Status</div>
            <div className={`font-black text-xl ${secColors[secStatus] || 'text-slate-300'}`}>
              {secStatus === 'clear' ? 'Clear' : secStatus === 'warning' ? 'Warning' : secStatus === 'final_warning' ? 'Final Warning' : 'Terminated'}
            </div>
            <div className="flex gap-2 mt-2">
              <span className={`w-6 h-2 rounded-full ${warningCount >= 1 ? 'bg-amber-400' : 'bg-slate-700'}`} />
              <span className={`w-6 h-2 rounded-full ${warningCount >= 2 ? 'bg-red-500' : 'bg-slate-700'}`} />
              <span className={`w-6 h-2 rounded-full ${data.isTerminated ? 'bg-red-700' : 'bg-slate-800'}`} />
            </div>
            <div className="text-xs text-slate-500 mt-1">{warningCount}/2 Warnings · {violations}/3 Violations</div>
          </div>
        </div>
      </div>

      {/* Violations Panel */}
      {violations > 0 && (
        <div className="bg-slate-900/60 border border-white/5 rounded-2xl overflow-hidden">
          <button
            onClick={() => setShowViol(p => !p)}
            className="w-full flex justify-between items-center px-6 py-4 hover:bg-white/3 transition"
          >
            <h2 className="text-sm font-black text-slate-200 uppercase tracking-widest flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400" /> Security Violations ({violations})
            </h2>
            {showViol ? <ChevronUp className="w-4 h-4 text-slate-500" /> : <ChevronDown className="w-4 h-4 text-slate-500" />}
          </button>
          {showViol && (
            <div className="divide-y divide-white/5 px-6 pb-4">
              {(data.warnings || []).map((w, i) => {
                const label = w.label || REASON_LABELS[w.type || w] || String(w.type || w);
                const isLast = data.isTerminated && i === (data.warnings||[]).length - 1;
                return (
                  <div key={i} className="py-4 flex items-start justify-between gap-4">
                    <div>
                      <div className="font-bold text-white text-sm">{label}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {w.timestamp ? new Date(w.timestamp).toLocaleTimeString('en-IN', { hour12: false }) : '—'}
                        {w.confidence ? ` · Confidence: ${Math.round(w.confidence * 100)}%` : ''}
                      </div>
                      {isLast && <div className="text-xs text-red-400 font-bold mt-1">⛔ Caused Termination</div>}
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <span className={`text-xs font-bold px-2 py-0.5 rounded-full border ${i >= 1 ? 'bg-red-500/15 text-red-400 border-red-500/30' : 'bg-amber-500/15 text-amber-400 border-amber-500/30'}`}>
                        Warning {i+1}/2
                      </span>
                      <span className="text-[10px] text-emerald-400 font-bold">✓ Confirmed</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Timeline */}
      <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-6">
        <h2 className="text-sm font-black text-slate-200 uppercase tracking-widest mb-6 flex items-center gap-2">
          <Clock className="w-4 h-4 text-indigo-400" /> Security Activity Timeline
        </h2>
        {(data.timeline || []).length === 0 ? (
          <p className="text-slate-500 text-sm text-center py-6">No timeline data available.</p>
        ) : (
          <div>
            {(data.timeline || []).map((item, i) => (
              <TimelineItem key={i} item={item} />
            ))}
          </div>
        )}
      </div>

      {/* Skill Performance */}
      {data.skillBreakdown && Object.keys(data.skillBreakdown).length > 0 && (
        <div className="bg-slate-900/60 border border-white/5 rounded-2xl p-6">
          <h2 className="text-sm font-black text-slate-200 uppercase tracking-widest mb-5">Skill Breakdown</h2>
          <div className="space-y-3">
            {Object.entries(data.skillBreakdown).map(([skill, stats]) => (
              <div key={skill}>
                <div className="flex justify-between text-sm mb-1">
                  <span className="text-slate-300 font-medium">{skill}</span>
                  <span className={`font-black ${stats.percentage >= 70 ? 'text-emerald-400' : stats.percentage >= 40 ? 'text-amber-400' : 'text-red-400'}`}>
                    {data.isTerminated ? 0 : stats.percentage}%
                  </span>
                </div>
                <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${stats.percentage >= 70 ? 'bg-emerald-500' : stats.percentage >= 40 ? 'bg-amber-500' : 'bg-red-500'}`}
                    style={{ width: `${data.isTerminated ? 0 : stats.percentage}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
