import { useEffect, useRef, useState } from 'react';

const FOCUSABLE = 'button, input, select, textarea, a[href], [tabindex]:not([tabindex="-1"])';

/**
 * Keyboard behaviour for a dialog: focus moves in when it opens, Tab stays inside, Escape closes it, and
 * focus goes back to where it was. Put the ref on the element with role="dialog", with tabIndex -1.
 */
export function useDialog(onClose: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  // read while rendering: an autoFocus field inside would have taken focus by the time effects run
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    const box = ref.current!;
    const usable = (from: ParentNode) => [...from.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => !el.matches(':disabled') && el.getClientRects().length > 0);
    if (!box.contains(document.activeElement)) {
      const current = box.querySelector<HTMLElement>('[aria-current="true"]');
      const body = box.querySelector('.modal-body');
      (current ?? (body ? usable(body)[0] : undefined) ?? box.querySelector<HTMLElement>('.btn.primary') ?? box).focus();
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation(); // the score underneath must not act on it too
        close.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const all = usable(box);
      const first = all[0];
      const last = all[all.length - 1];
      const at = document.activeElement;
      const outside = !box.contains(at) || at === box;
      if (e.shiftKey ? outside || at === first : outside || at === last) {
        e.preventDefault();
        (e.shiftKey ? last : first)?.focus();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (opener?.isConnected) opener.focus();
    };
  }, [opener]);

  return ref;
}
