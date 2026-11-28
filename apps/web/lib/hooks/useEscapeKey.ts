'use client';

import { useEffect, useRef } from 'react';

/**
 * Calls `onEscape` when Escape is pressed while `active` is true. For the
 * hand-rolled overlays (PaybillDashboard, homework/quiz roll-up previews, the
 * super-admin drawer) whose only way to close was a mouse click on the
 * backdrop. New confirmations should use useConfirm() from components/ui/Feedback.
 */
export function useEscapeKey(active: boolean, onEscape: () => void) {
  const handler = useRef(onEscape);
  handler.current = onEscape;

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handler.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [active]);
}
