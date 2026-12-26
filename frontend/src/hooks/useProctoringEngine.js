/**
 * Centralized Violation Engine
 * Manages: detection → confidence → persistence → violation → warning → termination
 * 
 * VIOLATION_TYPES:
 *  MOBILE_PHONE, MULTIPLE_PERSON, FACE_NOT_DETECTED,
 *  LOOKING_AWAY, CAMERA_OBSTRUCTION, SUSPICIOUS_OBJECT, ABNORMAL_ACTIVITY, TAB_SWITCH, WINDOW_BLUR
 */

// Human-readable labels for each violation category
export const VIOLATION_LABELS = {
  MOBILE_PHONE:       'Mobile Phone Detected',
  MULTIPLE_PERSON:    'Multiple Person Detected',
  FACE_NOT_DETECTED:  'Candidate Not Visible',
  LOOKING_AWAY:       'Excessive Looking Away',
  CAMERA_OBSTRUCTION: 'Camera Obstructed',
  SUSPICIOUS_OBJECT:  'Suspicious Object Detected',
  ABNORMAL_ACTIVITY:  'Abnormal Activity Detected',
  TAB_SWITCH:         'Prohibited Tab Switch',
  WINDOW_BLUR:        'Window Lost Focus',
};

/**
 * useProctoringEngine – master hook for all proctoring state.
 * 
 * Returns:
 *  { 
 *    totalWarnings,       – 0|1|2
 *    totalViolations,     – running count of confirmed violations
 *    violationLog,        – [{type, label, ts, warningNumber}]
 *    activeWarning,       – null | { title, subtitle, message, count, isFinal, violationType }
 *    terminationData,     – null | { reason, humanReason, countdown }
 *    panelStatus,         – per-category status strings ('ok'|'warning'|'alert')
 *    reportViolation,     – (type, context?) → void   – call to register a confirmed violation
 *    dismissWarning,      – () → void
 *    isInCooldown,        – () → bool
 *  }
 *
 * Callers should call reportViolation() only after their own persistence/confidence check.
 */

import { useState, useRef, useEffect, useCallback } from 'react';

const COOLDOWN_MS = 3000;

export default function useProctoringEngine(onTerminate) {
  const [totalWarnings, setTotalWarnings]     = useState(0);
  const [totalViolations, setTotalViolations] = useState(0);
  const [violationLog, setViolationLog]       = useState([]);
  const [activeWarning, setActiveWarning]     = useState(null);
  const [terminationData, setTerminationData] = useState(null);
  const [panelStatus, setPanelStatus]         = useState({
    camera:       'ok',
    face:         'ok',
    mobile:       'ok',
    multiplePerson:'ok',
    attention:    'ok',
    obstruction:  'ok',
  });

  const totalWarningsRef   = useRef(0);
  const lastCooldownRef    = useRef(0);
  const hasTerminatedRef   = useRef(false);
  const activeWarningRef   = useRef(null);

  // Keep refs in sync with state
  useEffect(() => { totalWarningsRef.current = totalWarnings; }, [totalWarnings]);
  useEffect(() => { activeWarningRef.current = activeWarning; }, [activeWarning]);

  // Auto-dismiss warning after 8 s if not manually dismissed
  useEffect(() => {
    if (!activeWarning) return;
    const t = setTimeout(() => dismissWarning(), 8000);
    return () => clearTimeout(t);
  }, [activeWarning]);

  // Countdown → submit exam
  useEffect(() => {
    if (!terminationData) return;
    if (terminationData.countdown > 0) {
      const t = setTimeout(() =>
        setTerminationData(prev => ({ ...prev, countdown: prev.countdown - 1 }))
      , 1000);
      return () => clearTimeout(t);
    }
    // countdown hit 0 → trigger termination callback
    if (!hasTerminatedRef.current) {
      hasTerminatedRef.current = true;
      onTerminate?.(terminationData.reason);
    }
  }, [terminationData, onTerminate]);

  // Map violation category to panel key
  const categoryToPanel = {
    MOBILE_PHONE:       'mobile',
    SUSPICIOUS_OBJECT:  'mobile',
    MULTIPLE_PERSON:    'multiplePerson',
    FACE_NOT_DETECTED:  'face',
    LOOKING_AWAY:       'attention',
    CAMERA_OBSTRUCTION: 'obstruction',
    ABNORMAL_ACTIVITY:  'face',
    TAB_SWITCH:         'camera',
    WINDOW_BLUR:        'camera',
  };

  const dismissWarning = useCallback(() => {
    lastCooldownRef.current = Date.now();
    setActiveWarning(null);
  }, []);

  const isInCooldown = useCallback(() => {
    return Date.now() - lastCooldownRef.current < COOLDOWN_MS;
  }, []);

  /**
   * reportViolation – main entry point.
   * @param {string} type   – one of VIOLATION_LABELS keys
   * @param {object} ctx    – optional { confidence, notes }
   */
  const reportViolation = useCallback((type, ctx = {}) => {
    if (hasTerminatedRef.current) return;
    if (terminationData)          return;
    if (isInCooldown())           return;
    if (activeWarningRef.current) return;

    const humanReason = VIOLATION_LABELS[type] || type;
    const ts          = new Date().toLocaleTimeString('en-IN', { hour12: false });
    const warnNumber  = totalWarningsRef.current + 1;

    // Update panel status
    const panelKey = categoryToPanel[type];
    if (panelKey) {
      setPanelStatus(prev => ({ ...prev, [panelKey]: warnNumber >= 2 ? 'alert' : 'warning' }));
    }

    // Log it
    setViolationLog(prev => [
      ...prev,
      { type, label: humanReason, ts, warningNumber: warnNumber, ...ctx }
    ]);
    setTotalViolations(prev => prev + 1);

    if (warnNumber === 1) {
      // ── First Warning ──
      setTotalWarnings(1);
      setActiveWarning({
        title:         'SECURITY WARNING (1/2)',
        subtitle:      humanReason,
        message:       'An abnormal activity has been detected during your examination. Please correct the issue immediately. Further violations may result in exam termination.',
        count:         1,
        isFinal:       false,
        violationType: type,
        buttonText:    'I Understand — Continue Exam',
      });

    } else if (warnNumber === 2) {
      // ── Second / Final Warning ──
      setTotalWarnings(2);
      setActiveWarning({
        title:         'SECURITY WARNING (2/2) — FINAL WARNING',
        subtitle:      humanReason,
        message:       'This is your final warning. Any further confirmed violation will immediately terminate your examination with a failing grade.',
        count:         2,
        isFinal:       true,
        violationType: type,
        buttonText:    'I Acknowledge — Final Warning',
      });

    } else {
      // ── Third Violation → Terminate ──
      setViolationLog(prev => [
        ...prev,
        { type, label: humanReason, ts, warningNumber: 'TERMINATED', terminated: true }
      ]);
      setTerminationData({
        reason:      type,
        humanReason: `${humanReason} (Exceeded 2 Warnings)`,
        countdown:   5,
      });
    }
  }, [terminationData, isInCooldown]);

  return {
    totalWarnings,
    totalViolations,
    violationLog,
    activeWarning,
    terminationData,
    panelStatus,
    reportViolation,
    dismissWarning,
    isInCooldown,
  };
}
