import { useState, useEffect, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertTriangle, Video, Smartphone, ScanFace, ShieldAlert,
  Eye, Users, EyeOff, ChevronDown, ChevronUp, Clock, Activity,
  Maximize, Play, ShieldCheck, CheckCircle2, Lock, Sparkles
} from 'lucide-react';

import useProctoringEngine from '../hooks/useProctoringEngine';
import useAdvancedFaceMonitor from '../hooks/useAdvancedFaceMonitor';
import useObjectMonitor from '../hooks/useObjectMonitor';
import useBrowserMonitor from '../hooks/useBrowserMonitor';
import useExamTimer from '../hooks/useExamTimer';

// Icon mapping for violation types
const VIOLATION_ICONS = {
  MOBILE_PHONE:       Smartphone,
  MULTIPLE_PERSON:    Users,
  FACE_NOT_DETECTED:  EyeOff,
  LOOKING_AWAY:       Eye,
  CAMERA_OBSTRUCTION: Video,
  SUSPICIOUS_OBJECT:  AlertTriangle,
  ABNORMAL_ACTIVITY:  ShieldAlert,
  TAB_SWITCH:         Activity,
  WINDOW_BLUR:        Activity,
};

function StatusBadge({ status, labels = { ok: 'Clear', warning: 'Warning', alert: 'Alert' } }) {
  const cfg = {
    ok:      'bg-emerald-500/20 text-emerald-400 border-emerald-500/30',
    warning: 'bg-amber-500/20 text-amber-400 border-amber-500/30',
    alert:   'bg-red-500/20 text-red-400 border-red-500/30',
  }[status] || 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30';

  const dot = {
    ok:      'bg-emerald-400',
    warning: 'bg-amber-400 animate-pulse',
    alert:   'bg-red-500 animate-pulse',
  }[status] || 'bg-emerald-400';

  return (
    <span className={`text-xs font-bold px-2 py-1 rounded border flex items-center gap-1.5 transition-all ${cfg}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      {labels[status] || labels.ok}
    </span>
  );
}

export default function ExamRoom() {
  const location  = useLocation();
  const navigate  = useNavigate();

  const currentUser = localStorage.getItem('currentUser') || 'default';
  const activeSessionRaw = localStorage.getItem(`activeExamSession_${currentUser}`);
  const activeSession = activeSessionRaw ? JSON.parse(activeSessionRaw) : null;

  const examReferenceId = location.state?.examReferenceId || activeSession?.examReferenceId || null;
  const questions = location.state?.questions || activeSession?.questions || [];
  const skills    = location.state?.skills    || activeSession?.skills    || [];
  const evaluatedSkills = location.state?.evaluatedSkills || activeSession?.evaluatedSkills || skills;

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers]           = useState({});
  const [showLog, setShowLog]           = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(!!document.fullscreenElement);
  const [isExamStarted, setIsExamStarted] = useState(false);
  const [fullscreenError, setFullscreenError] = useState('');
  const hasSubmitted = useRef(false);

  useEffect(() => {
    if (questions.length === 0) navigate('/dashboard');
  }, [questions, navigate]);

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  // ── Handle Enter Exam & Request Fullscreen ─────────────────────────────
  const handleEnterExam = async () => {
    setFullscreenError('');
    try {
      const token = localStorage.getItem('token');
      if (examReferenceId && token) {
        const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
        const startRes = await fetch(`${apiBase}/api/exam/start`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ examReferenceId })
        });
        if (!startRes.ok) {
          const errData = await startRes.json();
          setFullscreenError(errData.message || "Failed to start active exam session.");
          return;
        }
      }

      if (document.documentElement.requestFullscreen) {
        await document.documentElement.requestFullscreen();
      }
      setIsExamStarted(true);
    } catch (err) {
      console.error("Fullscreen or start permission error:", err);
      setFullscreenError("Unable to enter exam. Please verify browser permissions and try again.");
    }
  };

  // ── Submit exam ────────────────────────────────────────────────────────────
  const submitExam = async (isTerminated = false, reason = '') => {
    if (hasSubmitted.current) return;
    hasSubmitted.current = true;
    localStorage.removeItem(`activeExamSession_${currentUser}`);
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }
    try {
      const token = localStorage.getItem('token');
      const apiBase = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
      const res   = await fetch(`${apiBase}/api/exam/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          examReferenceId,
          answers, questions, isTerminated, reason, skills: evaluatedSkills,
          warnings: violationLog,
        }),
      });
      const data = await res.json();
      localStorage.setItem(`examResult_${currentUser}`, JSON.stringify(data.result));
      // also persist security report for ExamTerminated page
      localStorage.setItem(`securityReport_${currentUser}`, JSON.stringify({
        violationLog, totalWarnings, totalViolations, reason,
        terminatedAt: new Date().toISOString(),
      }));
      navigate(isTerminated ? '/terminated' : '/result', {
        state: { reason, result: data.result },
      });
    } catch (err) {
      console.error(err);
      navigate(isTerminated ? '/terminated' : '/result', { state: { reason } });
    }
  };

  // ── Proctoring Engine ──────────────────────────────────────────────────────
  const {
    totalWarnings, totalViolations, violationLog,
    activeWarning, terminationData, panelStatus,
    reportViolation, dismissWarning,
  } = useProctoringEngine((reason) => submitExam(true, reason));

  // ── Sensor hooks ───────────────────────────────────────────────────────────
  const { videoRef, faceStatus } = useAdvancedFaceMonitor(reportViolation);
  useObjectMonitor(videoRef, reportViolation);
  useBrowserMonitor(reportViolation, isExamStarted);

  // ── Exam timer (paused until isExamStarted === true) ───────────────────────
  const handleTimeUp = () => {
    if (terminationData) return;
    if (currentIndex < questions.length - 1) {
      setCurrentIndex(prev => prev + 1);
      resetTimer(60);
    } else {
      submitExam(false);
    }
  };
  const { timeLeft, resetTimer } = useExamTimer(60, handleTimeUp, isExamStarted);

  const handleNext = () => {
    if (currentIndex < questions.length - 1) {
      setCurrentIndex(prev => prev + 1);
      resetTimer(60);
    } else {
      submitExam(false);
    }
  };

  if (questions.length === 0) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-slate-900/90 backdrop-blur-2xl border border-red-500/30 rounded-3xl p-8 text-center shadow-[0_0_60px_rgba(239,68,68,0.2)]">
          <div className="w-16 h-16 bg-red-500/20 rounded-2xl flex items-center justify-center mx-auto mb-4 border border-red-500/40">
            <AlertTriangle className="w-8 h-8 text-red-400" />
          </div>
          <h2 className="text-2xl font-black text-white mb-2">Assessment Data Unavailable</h2>
          <p className="text-sm text-slate-300 mb-6 leading-relaxed">
            We were unable to load valid question data for your assessment. Please return to Dashboard or confirm your skills and try again.
          </p>
          <div className="flex flex-col gap-3">
            <button
              onClick={() => navigate('/dashboard')}
              className="w-full py-3.5 bg-indigo-600 hover:bg-indigo-500 text-white font-bold rounded-xl shadow-lg transition-all"
            >
              Return to Dashboard
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Pre-Exam Fullscreen Screen ─────────────────────────────────────────────
  if (!isExamStarted) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4 md:p-8">
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="max-w-4xl w-full bg-slate-900/80 backdrop-blur-2xl border border-indigo-500/30 rounded-3xl p-6 md:p-10 shadow-[0_0_80px_rgba(99,102,241,0.2)] relative overflow-hidden"
        >
          {/* Header */}
          <div className="flex items-center gap-4 mb-8 pb-6 border-b border-white/10">
            <div className="p-3 bg-cyan-500/20 rounded-2xl border border-cyan-500/30">
              <ShieldCheck className="w-8 h-8 text-cyan-400" />
            </div>
            <div>
              <h1 className="text-3xl font-black text-white tracking-tight">Pre-Exam Security Check & System Setup</h1>
              <p className="text-slate-400 text-sm">Verify your environment and enter Fullscreen Exam Mode to begin.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-8">
            {/* Camera Preview */}
            <div className="flex flex-col gap-4">
              <div className="relative w-full aspect-video bg-black rounded-2xl overflow-hidden border-2 border-indigo-500/30 shadow-inner">
                <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
                <div className="absolute top-3 left-3 px-3 py-1 bg-black/60 backdrop-blur-md rounded-full border border-white/10 text-xs font-bold text-slate-300 flex items-center gap-2">
                  <Video className="w-3.5 h-3.5 text-cyan-400" /> Camera Live Stream
                </div>
                {faceStatus !== 'ok' && faceStatus !== 'initializing' && (
                  <div className="absolute bottom-0 inset-x-0 bg-red-900/90 text-red-200 text-xs font-bold text-center py-1.5 uppercase tracking-wider">
                    ⚠ Adjust Position: {faceStatus === 'no_face' ? 'Face Not Visible' : faceStatus === 'multiple' ? 'Multiple Faces Found' : 'Camera Obstructed'}
                  </div>
                )}
              </div>
              <div className="p-4 bg-white/5 rounded-2xl border border-white/5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 flex items-center gap-2"><ScanFace className="w-4 h-4 text-cyan-400" /> Face Detection</span>
                  <span className={`font-bold px-2.5 py-0.5 rounded ${faceStatus === 'ok' ? 'bg-emerald-500/20 text-emerald-400' : 'bg-amber-500/20 text-amber-400'}`}>
                    {faceStatus === 'ok' ? 'Verified' : 'Checking...'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 flex items-center gap-2"><Video className="w-4 h-4 text-indigo-400" /> Camera Device</span>
                  <span className="font-bold px-2.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400">Connected</span>
                </div>
              </div>
            </div>

            {/* Checklist & Security Rules */}
            <div className="flex flex-col justify-between space-y-4">
              <div>
                <h3 className="text-xs font-black uppercase tracking-widest text-indigo-400 mb-4 flex items-center gap-2">
                  <Lock className="w-4 h-4" /> Security Protocol & Rules
                </h3>
                <ul className="space-y-3 text-xs text-slate-300">
                  <li className="flex items-start gap-2.5 p-3 rounded-xl bg-white/5 border border-white/5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span><strong>Fullscreen Required:</strong> Must remain in Fullscreen mode. Exiting fullscreen issues security warnings.</span>
                  </li>
                  <li className="flex items-start gap-2.5 p-3 rounded-xl bg-white/5 border border-white/5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span><strong>AI Proctoring Active:</strong> Camera monitors for presence, multiple people, mobile phones, and object detection.</span>
                  </li>
                  <li className="flex items-start gap-2.5 p-3 rounded-xl bg-white/5 border border-white/5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span><strong>Zero Tab Switch:</strong> Switching tabs or blurring browser registers immediate security violations.</span>
                  </li>
                  <li className="flex items-start gap-2.5 p-3 rounded-xl bg-white/5 border border-white/5">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
                    <span><strong>Timed Assessment:</strong> Timer starts only after clicking Enter Exam. 60s per question.</span>
                  </li>
                </ul>
              </div>
            </div>
          </div>

          {/* Graceful Error Notice */}
          {fullscreenError && (
            <div className="bg-red-500/20 border border-red-500/50 text-red-200 p-4 rounded-2xl text-xs font-semibold text-center mb-6 flex items-center justify-center gap-2">
              <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
              {fullscreenError}
            </div>
          )}

          {/* Action Button */}
          <div className="flex flex-col sm:flex-row gap-4 items-center justify-between pt-6 border-t border-white/10">
            <div className="text-xs text-slate-400 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" /> Total Questions: {questions.length} | Evaluated Domains: {evaluatedSkills.join(", ")}
            </div>
            <button
              onClick={handleEnterExam}
              className="w-full sm:w-auto px-8 py-4 bg-gradient-to-r from-cyan-500 via-indigo-600 to-cyan-500 hover:from-cyan-400 hover:to-indigo-500 text-slate-950 font-black text-sm rounded-2xl shadow-[0_0_30px_rgba(6,182,212,0.4)] transition-all flex items-center justify-center gap-3 uppercase tracking-wider hover:scale-[1.02]"
            >
              <Maximize className="w-5 h-5" /> Enter Fullscreen & Start Exam <Play className="w-5 h-5 fill-current" />
            </button>
          </div>
        </motion.div>
      </div>
    );
  }

  const currentQ = questions[currentIndex];

  // Map faceStatus → panel key status
  const faceStatusForPanel = faceStatus === 'ok' ? 'ok' : faceStatus === 'multiple' ? 'alert' : 'warning';
  const multiPersonStatus  = faceStatus === 'multiple' ? 'alert' : 'ok';
  const obstructionStatus  = panelStatus.obstruction;
  const mobileStatus       = panelStatus.mobile;
  const attentionStatus    = panelStatus.attention;
  const cameraStatus       = panelStatus.camera === 'ok' && faceStatus !== 'obstructed' ? 'ok' : 'warning';

  return (
    <div className="min-h-screen p-4 md:p-8 flex flex-col md:flex-row gap-8 max-w-7xl mx-auto">

      {/* ── Main Exam Area ── */}
      <div className="flex-1 flex flex-col">
        <div className="flex justify-between items-center mb-8 bg-white/5 border border-white/10 p-4 rounded-2xl backdrop-blur-md">
          <div className="text-xl font-black bg-clip-text text-transparent bg-gradient-to-r from-cyan-400 to-indigo-400">
            Question {currentIndex + 1} / {questions.length}
          </div>
          <button
            onClick={() => submitExam(false)}
            className="px-6 py-2 bg-indigo-500/20 hover:bg-indigo-500/40 text-indigo-300 rounded-full border border-indigo-500/30 transition-colors font-bold text-sm tracking-wider"
          >
            SUBMIT EXAM
          </button>
        </div>

        <motion.div
          key={currentIndex}
          initial={{ opacity: 0, x: 20 }}
          animate={{ opacity: 1, x: 0 }}
          className="flex-1 bg-white/5 backdrop-blur-xl border border-white/10 p-8 md:p-12 rounded-3xl shadow-[0_0_50px_rgba(0,0,0,0.3)] flex flex-col"
        >
          <h2 className="text-2xl md:text-3xl font-medium mb-10 leading-relaxed text-slate-100">{currentQ.question}</h2>
          <div className="grid grid-cols-1 gap-4 mt-auto">
            {currentQ.options && Object.entries(currentQ.options).map(([key, val]) => (
              <button
                key={key}
                onClick={() => setAnswers(prev => ({ ...prev, [currentIndex]: key }))}
                className={`p-5 text-left rounded-xl border transition-all ${
                  answers[currentIndex] === key
                    ? 'bg-cyan-500/20 border-cyan-500/50 text-white shadow-[0_0_20px_rgba(6,182,212,0.2)]'
                    : 'bg-slate-900/50 border-slate-700 hover:border-slate-500 text-slate-300'
                }`}
              >
                <span className="font-black mr-4 text-cyan-400">{key}.</span> {val}
              </button>
            ))}
          </div>
        </motion.div>

        <div className="flex justify-between mt-8">
          <button
            onClick={() => setCurrentIndex(prev => Math.max(0, prev - 1))}
            disabled={currentIndex === 0}
            className="px-8 py-3 rounded-xl font-bold text-slate-400 hover:text-white disabled:opacity-30 transition-colors"
          >
            Previous
          </button>
          <button
            onClick={handleNext}
            className="bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 px-10 py-3 rounded-xl font-bold shadow-[0_0_20px_rgba(99,102,241,0.3)] transition-all"
          >
            {currentIndex === questions.length - 1 ? 'Finish Exam' : 'Next Question'}
          </button>
        </div>
      </div>

      {/* ── Security Panel ── */}
      <div className="w-full md:w-80 flex flex-col gap-4">
        <div className="bg-slate-900/80 backdrop-blur-2xl border border-indigo-500/30 p-6 rounded-3xl shadow-[0_0_30px_rgba(99,102,241,0.15)]">
          <h3 className="text-sm font-black text-indigo-400 mb-5 tracking-widest uppercase flex items-center gap-2">
            <ShieldAlert className="w-4 h-4" /> Security Panel
          </h3>

          <div className="space-y-3 mb-5">
            <div className="flex items-center justify-between">
              <span className="text-slate-400 flex items-center gap-2 text-xs"><Video className="w-3.5 h-3.5"/> Camera</span>
              <StatusBadge status={cameraStatus} labels={{ ok: 'Active', warning: 'Issue', alert: 'Error' }} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400 flex items-center gap-2 text-xs"><ScanFace className="w-3.5 h-3.5"/> Face Detection</span>
              <StatusBadge status={faceStatusForPanel} labels={{ ok: 'Detected', warning: 'Not Visible', alert: 'Error' }} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400 flex items-center gap-2 text-xs"><Smartphone className="w-3.5 h-3.5"/> Mobile Phone</span>
              <StatusBadge status={mobileStatus} labels={{ ok: 'Clear', warning: 'Warning', alert: 'Detected' }} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400 flex items-center gap-2 text-xs"><Users className="w-3.5 h-3.5"/> Person Detection</span>
              <StatusBadge status={multiPersonStatus} labels={{ ok: 'Single Person', warning: 'Warning', alert: 'Multiple Found' }} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400 flex items-center gap-2 text-xs"><Eye className="w-3.5 h-3.5"/> Attention</span>
              <StatusBadge status={attentionStatus} labels={{ ok: 'Normal', warning: 'Looking Away', alert: 'Alert' }} />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-400 flex items-center gap-2 text-xs"><EyeOff className="w-3.5 h-3.5"/> Camera Obstruction</span>
              <StatusBadge status={obstructionStatus} labels={{ ok: 'Unobstructed', warning: 'Partially Blocked', alert: 'Blocked' }} />
            </div>

            <div className="border-t border-white/5 pt-3 mt-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-slate-400 flex items-center gap-2 text-xs"><AlertTriangle className="w-3.5 h-3.5"/> Warnings</span>
                <span className={`text-xs font-bold px-2 py-1 rounded border ${
                  totalWarnings === 0 ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' :
                  totalWarnings === 1 ? 'bg-amber-500/20 text-amber-400 border-amber-500/30' :
                  'bg-red-500/20 text-red-400 border-red-500/30'
                }`}>
                  {totalWarnings} / 2
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-400 flex items-center gap-2 text-xs"><ShieldAlert className="w-3.5 h-3.5"/> Total Violations</span>
                <span className={`text-xs font-bold px-2 py-1 rounded border ${
                  totalViolations === 0 ? 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' :
                  totalViolations <= 2 ? 'bg-amber-500/20 text-amber-400 border-amber-500/30' :
                  'bg-red-500/20 text-red-400 border-red-500/30'
                }`}>
                  {totalViolations} / 3 Max
                </span>
              </div>
            </div>
          </div>

          {/* Camera Feed */}
          <div className="mb-4 relative w-full aspect-video bg-black rounded-xl overflow-hidden border-2 border-indigo-500/20">
            <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover" />
            <div className="absolute inset-0 pointer-events-none border border-cyan-500/30 animate-pulse" />
            <div className="absolute top-0 left-0 w-full h-[1px] bg-cyan-400/50 blur-[2px]" style={{ animation: 'scan 3s linear infinite', willChange: 'transform', transform: 'translateZ(0)' }} />
            {faceStatus !== 'ok' && faceStatus !== 'initializing' && (
              <div className="absolute bottom-0 left-0 right-0 bg-red-900/80 text-red-300 text-[10px] font-bold text-center py-1 uppercase tracking-wider">
                {faceStatus === 'no_face' ? '⚠ Face Not Detected' :
                 faceStatus === 'multiple' ? '⚠ Multiple Faces' :
                 faceStatus === 'obstructed' ? '⚠ Camera Blocked' : ''}
              </div>
            )}
          </div>

          {/* Timer */}
          <div className="text-center p-3 bg-white/5 rounded-xl border border-white/10 mb-4">
            <div className="text-xs text-slate-400 mb-1">Time Remaining</div>
            <div className="text-3xl font-mono font-bold text-white">
              {Math.floor(timeLeft / 60)}:{(timeLeft % 60).toString().padStart(2, '0')}
            </div>
          </div>

          {/* Security Activity Log */}
          <div className="rounded-xl border border-white/5 overflow-hidden">
            <button
              onClick={() => setShowLog(p => !p)}
              className="w-full flex justify-between items-center px-4 py-2.5 bg-white/5 hover:bg-white/10 text-xs font-bold text-slate-300 transition-colors"
            >
              <span className="flex items-center gap-2"><Clock className="w-3.5 h-3.5 text-indigo-400" /> Security Log</span>
              {showLog ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
            <AnimatePresence>
              {showLog && (
                <motion.div
                  initial={{ height: 0 }}
                  animate={{ height: 'auto' }}
                  exit={{ height: 0 }}
                  className="overflow-hidden"
                >
                  <div className="bg-black/30 px-4 py-3 max-h-40 overflow-y-auto space-y-2">
                    {violationLog.length === 0 ? (
                      <p className="text-slate-600 text-xs text-center py-2">No violations recorded.</p>
                    ) : (
                      violationLog.map((v, i) => (
                        <div key={i} className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-2">
                            <span className="text-slate-500 text-[10px] font-mono">{v.ts}</span>
                            <span className={`text-[10px] font-bold ${v.terminated ? 'text-red-400' : v.warningNumber >= 2 ? 'text-red-400' : 'text-amber-400'}`}>
                              {v.label}
                            </span>
                          </div>
                          <span className="text-slate-600 text-[10px] pl-12">
                            {v.terminated ? '⛔ Exam Terminated' : `Warning ${v.warningNumber} issued`}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>

      {/* ── Warning Modal (1st & 2nd) ── */}
      <AnimatePresence>
        {activeWarning && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4"
          >
            <motion.div
              initial={{ scale: 0.85, y: 30 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.85, opacity: 0 }}
              className={`max-w-lg w-full border-2 p-8 rounded-3xl text-center relative overflow-hidden backdrop-blur-2xl ${
                activeWarning.isFinal
                  ? 'bg-red-950/90 border-red-500/70 shadow-[0_0_90px_rgba(239,68,68,0.45)]'
                  : 'bg-amber-950/90 border-amber-500/70 shadow-[0_0_90px_rgba(245,158,11,0.35)]'
              }`}
            >
              {/* Icon */}
              <div className="flex justify-center mb-4">
                {(() => {
                  const Icon = VIOLATION_ICONS[activeWarning.violationType] || ShieldAlert;
                  return (
                    <div className={`p-4 rounded-2xl border ${activeWarning.isFinal ? 'bg-red-500/20 text-red-400 border-red-500/40' : 'bg-amber-500/20 text-amber-400 border-amber-500/40'}`}>
                      <Icon className="w-12 h-12 animate-bounce" />
                    </div>
                  );
                })()}
              </div>

              {/* Title badge */}
              <span className={`inline-block text-xs font-black uppercase tracking-widest px-3.5 py-1 rounded-full mb-3 border ${
                activeWarning.isFinal
                  ? 'bg-red-500/20 border-red-500/40 text-red-300'
                  : 'bg-amber-500/20 border-amber-500/40 text-amber-300'
              }`}>
                {activeWarning.title}
              </span>

              <h3 className="text-2xl font-black text-white mb-2">{activeWarning.subtitle}</h3>
              <p className="text-sm text-slate-300 leading-relaxed mb-6">{activeWarning.message}</p>

              {/* Warning dots indicator */}
              <div className="flex items-center justify-center gap-3 mb-6 bg-black/40 py-3 px-4 rounded-xl border border-white/5">
                <div className="flex gap-2">
                  <span className={`w-8 h-2.5 rounded-full transition-all ${totalWarnings >= 1 ? 'bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.6)]' : 'bg-slate-700'}`} />
                  <span className={`w-8 h-2.5 rounded-full transition-all ${totalWarnings >= 2 ? 'bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.6)]' : 'bg-slate-700'}`} />
                  <span className="w-8 h-2.5 rounded-full bg-slate-800" title="Termination threshold" />
                </div>
                <span className="text-xs font-bold text-slate-300 ml-1">{totalWarnings} of 2 Warnings Issued</span>
              </div>

              <button
                onClick={dismissWarning}
                className={`w-full py-3.5 px-6 rounded-xl font-bold text-white text-sm transition-all shadow-lg active:scale-95 ${
                  activeWarning.isFinal
                    ? 'bg-red-600 hover:bg-red-500 shadow-red-600/30'
                    : 'bg-amber-600 hover:bg-amber-500 shadow-amber-600/30'
                }`}
              >
                {activeWarning.buttonText}
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Termination Countdown Overlay ── */}
      <AnimatePresence>
        {terminationData && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/95 backdrop-blur-md p-4"
          >
            <motion.div
              initial={{ scale: 0.8, y: 50 }}
              animate={{ scale: 1, y: 0 }}
              className="max-w-2xl w-full bg-red-950/50 border border-red-500/60 p-10 rounded-3xl text-center shadow-[0_0_100px_rgba(239,68,68,0.4)] relative overflow-hidden"
            >
              <div className="absolute inset-0 pointer-events-none opacity-20" style={{ backgroundImage: 'repeating-linear-gradient(0deg, transparent, transparent 2px, #ef4444 2px, #ef4444 4px)' }} />

              <ShieldAlert className="w-24 h-24 text-red-500 mx-auto mb-6 animate-pulse" />
              <h2 className="text-4xl font-black text-red-500 mb-2 tracking-widest uppercase">⚠ Exam Terminating</h2>
              <p className="text-red-300 font-bold mb-2 text-lg">{terminationData.humanReason}</p>
              <p className="text-slate-500 text-sm mb-8">Your exam is being terminated due to repeated security violations.</p>

              <div className="text-base text-slate-300 mb-2 uppercase tracking-widest">Terminating in</div>
              <motion.div
                key={terminationData.countdown}
                initial={{ scale: 1.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                className="text-7xl font-black text-white font-mono"
              >
                {terminationData.countdown}
              </motion.div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── Full Screen Enforcer Overlay ── */}
      <AnimatePresence>
        {!isFullscreen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/95 backdrop-blur-xl p-4"
          >
            <motion.div
              initial={{ scale: 0.9, y: 20 }}
              animate={{ scale: 1, y: 0 }}
              className="max-w-md w-full bg-slate-900 border border-cyan-500/40 p-8 rounded-3xl text-center shadow-[0_0_60px_rgba(6,182,212,0.3)] relative overflow-hidden"
            >
              <div className="w-16 h-16 bg-cyan-500/20 rounded-2xl flex items-center justify-center mx-auto mb-5 border border-cyan-500/40">
                <ShieldAlert className="w-8 h-8 text-cyan-400" />
              </div>
              <h3 className="text-2xl font-black text-white mb-2">Full Screen Mode Required</h3>
              <p className="text-sm text-slate-300 mb-6 leading-relaxed">
                To ensure examination security and proctoring integrity, this exam must be taken in Full Screen mode.
              </p>
              <button
                onClick={() => {
                  if (document.documentElement.requestFullscreen) {
                    document.documentElement.requestFullscreen().catch(() => {});
                  }
                }}
                className="w-full py-3.5 bg-gradient-to-r from-cyan-500 to-indigo-600 hover:from-cyan-400 hover:to-indigo-500 text-white font-bold rounded-xl shadow-lg shadow-cyan-500/25 transition-all"
              >
                Enter Full Screen Mode
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <style>{`@keyframes scan { 0% { top: 0%; } 100% { top: 100%; } }`}</style>
    </div>
  );
}
