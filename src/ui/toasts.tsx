import { useLayoutEffect, useRef } from 'react';
import { create } from 'zustand';

interface Toast {
  id: number;
  text: string;
}

const useToasts = create<{ toasts: Toast[] }>()(() => ({ toasts: [] }));
let nextId = 1;

/** A short message at the bottom of the page. It goes away by itself, and is not repeated while it is there. */
export function showToast(text: string, ms = 4500): void {
  if (useToasts.getState().toasts.some((toast) => toast.text === text)) return;
  const id = nextId++;
  useToasts.setState((state) => ({ toasts: [...state.toasts.slice(-2), { id, text }] }));
  setTimeout(() => useToasts.setState((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })), ms);
}

export function Toasts() {
  const toasts = useToasts((state) => state.toasts);
  const list = useRef<HTMLDivElement>(null);

  // An open dialog covers the whole page. Only a popover that was opened after it is drawn above it.
  useLayoutEffect(() => {
    const element = list.current;
    if (!element?.showPopover) return;
    if (element.matches(':popover-open')) element.hidePopover();
    if (toasts.length > 0) element.showPopover();
  }, [toasts]);

  return (
    <div
      ref={list}
      popover="manual"
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-auto bottom-6 z-50 m-0 flex h-auto w-full max-w-none flex-col items-center gap-2 overflow-visible border-0 bg-transparent px-4 py-0 max-[960px]:bottom-20"
    >
      {toasts.map((toast) => (
        <p key={toast.id} className="toast max-w-[560px] rounded-lg border border-line-strong bg-raised px-4 py-2.5 font-medium text-ink shadow-pop">{toast.text}</p>
      ))}
    </div>
  );
}
