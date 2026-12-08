import { useCallback, useEffect, useRef, useState } from 'react';

export function useActionFeedback() {
  const [feedback, setFeedback] = useState({ key: null, status: 'idle' });
  const busy = useRef(false);
  const timer = useRef(null);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; clearTimeout(timer.current); }; }, []);
  const run = useCallback(async (key, action) => {
    if (busy.current) return { ok: false };
    busy.current = true; clearTimeout(timer.current); setFeedback({ key, status: 'pending' });
    try {
      const result = await action();
      if (mounted.current) {
        setFeedback({ key, status: result?.ok ? 'success' : 'error' });
        timer.current = setTimeout(() => { if (mounted.current) setFeedback({ key: null, status: 'idle' }); }, 2000);
      }
      return result;
    } finally { busy.current = false; }
  }, []);
  return { feedback, run, pending: feedback.status === 'pending' };
}
