// Keyboard behaviour for the things that are not modal dialogs: menus, small pop-up panels and rows of tabs.
import { useEffect } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, RefObject } from 'react';

// The score's keys and a focused control both want Space, Enter, Tab and the arrows. A control the person reached with the keyboard gets them;
// one they merely clicked leaves them to the score. (:focus-visible cannot tell us: it turns on as soon as a key is pressed.)
let lastInput: 'key' | 'pointer' = 'pointer';
const reachedByKey = new WeakMap<EventTarget, boolean>();
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', () => { lastInput = 'key'; }, true);
  window.addEventListener('pointerdown', () => { lastInput = 'pointer'; }, true);
  window.addEventListener('focusin', (e) => { if (e.target) reachedByKey.set(e.target, lastInput === 'key'); }, true);
}

/** Whether focus got to this element by way of the keyboard. */
export const byKeyboard = (el: EventTarget | null): boolean => !!el && reachedByKey.get(el) === true;

const step = (key: string, at: number, count: number, back: string, forward: string): number | undefined =>
  key === forward ? (at + 1) % count : key === back ? (at - 1 + count) % count : key === 'Home' ? 0 : key === 'End' ? count - 1 : undefined;

/**
 * While `open`, moves focus into the box, and puts it back where it was when the box closes. In a menu the arrow keys, Home and End move between items.
 * Closing on Escape or a click elsewhere is left to the component.
 */
export function usePopup(open: unknown, box: RefObject<HTMLElement | null>): void {
  useEffect(() => {
    const el = box.current;
    if (!open || !el) return;
    const opener = document.activeElement as HTMLElement | null;
    const keyed = byKeyboard(opener);
    const items = () => [...el.querySelectorAll<HTMLElement>('button, input, select')].filter((i) => !i.matches(':disabled') && i.getClientRects().length > 0);
    items()[0]?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (el.getAttribute('role') !== 'menu') return;
      const all = items();
      const next = step(e.key, all.indexOf(document.activeElement as HTMLElement), all.length, 'ArrowUp', 'ArrowDown');
      if (next === undefined && e.key !== 'Tab') return;
      e.preventDefault();
      e.stopPropagation(); // the arrows would otherwise move about the score
      if (next !== undefined) all[next]?.focus();
    };
    el.addEventListener('keydown', onKey);
    return () => {
      el.removeEventListener('keydown', onKey);
      // only if nothing else has taken the focus meanwhile
      const active = document.activeElement as HTMLElement | null;
      if (!el.contains(active) && active !== document.body) return;
      if (keyed && opener?.isConnected) opener.focus({ preventScroll: true });
      else active?.blur(); // opened with the mouse: the keys go back to the score
    };
  }, [open, box]);
}

/** Left and Right move along a row of tabs and show the one moved to. Put on the element with role="tablist". */
export function tabKeys(e: ReactKeyboardEvent<HTMLElement>): void {
  const tabs = [...e.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')];
  const next = step(e.key, tabs.indexOf(e.target as HTMLElement), tabs.length, 'ArrowLeft', 'ArrowRight');
  if (next === undefined || !tabs.includes(e.target as HTMLElement) || !byKeyboard(e.target)) return;
  e.preventDefault();
  e.stopPropagation();
  tabs[next]!.focus();
  tabs[next]!.click();
}
