/**
 * useBrowserMonitor
 *
 * Detects keyboard/browser-level violations (tab switch, window blur, etc.)
 * These are instant-confidence events so they only need a short debounce.
 *
 * Fires onViolation(type) for: TAB_SWITCH, WINDOW_BLUR, COPY_PASTE, KEYBOARD_SHORTCUT
 */

import { useEffect, useRef } from 'react';

const DEBOUNCE_MS = 500; // ignore repeated rapid-fire events within 0.5 s

export default function useBrowserMonitor(onViolation, isActive = true) {
  const onViolationRef = useRef(onViolation);
  const lastFiredRef   = useRef({});

  useEffect(() => { onViolationRef.current = onViolation; }, [onViolation]);

  const fire = (type) => {
    if (!isActive) return;
    const now = Date.now();
    if (now - (lastFiredRef.current[type] || 0) < DEBOUNCE_MS) return;
    lastFiredRef.current[type] = now;
    onViolationRef.current?.(type);
  };

  useEffect(() => {
    if (!isActive) return;

    const onVisibility = () => { if (document.hidden) fire('TAB_SWITCH'); };
    const onBlur       = () => fire('WINDOW_BLUR');
    const onCopyPaste  = (e) => { e.preventDefault(); fire('ABNORMAL_ACTIVITY'); };
    const onContext    = (e) => { e.preventDefault(); };
    const onKeyDown    = (e) => {
      if (
        (e.ctrlKey && ['c','v','u'].includes(e.key.toLowerCase())) ||
        e.key === 'F12' ||
        (e.ctrlKey && e.shiftKey && e.key === 'I')
      ) {
        e.preventDefault();
        fire('ABNORMAL_ACTIVITY');
      }
    };

    const onFullscreen = () => {
      if (!document.fullscreenElement) {
        fire('ABNORMAL_ACTIVITY');
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    document.addEventListener('copy', onCopyPaste);
    document.addEventListener('paste', onCopyPaste);
    document.addEventListener('contextmenu', onContext);
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('fullscreenchange', onFullscreen);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      document.removeEventListener('copy', onCopyPaste);
      document.removeEventListener('paste', onCopyPaste);
      document.removeEventListener('contextmenu', onContext);
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('fullscreenchange', onFullscreen);
    };
  }, [isActive]);
}
