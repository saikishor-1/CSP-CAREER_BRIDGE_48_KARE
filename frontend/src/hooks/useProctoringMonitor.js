import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';

export default function useProctoringMonitor(onTerminate) {
  const [warnings, setWarnings] = useState([]);
  const [violations, setViolations] = useState(0);
  const navigate = useNavigate();

  const addWarning = (type) => {
    const newWarning = { type, timestamp: new Date().toISOString() };
    setWarnings(prev => [...prev, newWarning]);
    setViolations(prev => prev + 1);
  };

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (onTerminate) onTerminate('TAB_SWITCH');
      }
    };

    const handleCopyPaste = (e) => {
      e.preventDefault();
      addWarning('COPY_PASTE');
    };

    const handleContextMenu = (e) => {
      e.preventDefault();
      addWarning('RIGHT_CLICK');
    };

    const handleKeyDown = (e) => {
      if (
        (e.ctrlKey && ['c', 'v', 'u'].includes(e.key.toLowerCase())) ||
        e.key === 'F12' ||
        (e.ctrlKey && e.shiftKey && e.key === 'I')
      ) {
        e.preventDefault();
        addWarning('KEYBOARD_SHORTCUT');
      }
    };

    const handleBlur = () => {
      if (onTerminate) onTerminate('WINDOW_BLUR');
    };

    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) addWarning('FULLSCREEN_EXIT');
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.addEventListener('copy', handleCopyPaste);
    document.addEventListener('paste', handleCopyPaste);
    document.addEventListener('contextmenu', handleContextMenu);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('blur', handleBlur);
    document.addEventListener('fullscreenchange', handleFullscreenChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.removeEventListener('copy', handleCopyPaste);
      document.removeEventListener('paste', handleCopyPaste);
      document.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('blur', handleBlur);
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, [onTerminate]);

  return { warnings, violations, addWarning };
}
