import { X } from 'lucide-react';
import { useEffect, useId, useRef, type ReactNode } from 'react';
import { IconButton } from './controls';

interface Props {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  width?: number;
}

/**
 * A modal on the browser's own dialog element, which keeps the focus inside and handles the Escape key.
 * It starts on the element marked with `data-autofocus`; without one the browser would pick the close button.
 */
export function Dialog({ title, onClose, children, footer, width = 560 }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      (dialog.querySelector<HTMLElement>('[data-autofocus]') ?? dialog.querySelector<HTMLElement>('footer button:last-of-type') ?? dialog).focus();
    }
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        // Closing the file chooser without a choice sends the same event from the file field, and it bubbles.
        if (event.target !== ref.current) return;
        event.preventDefault();
        onClose();
      }}
      onPointerDown={(event) => event.target === ref.current && onClose()}
      className="m-auto max-h-[min(860px,92dvh)] w-full rounded-xl border border-line bg-surface p-0 text-ink shadow-pop backdrop:bg-black/60"
      style={{ maxWidth: `min(${width}px, calc(100vw - 24px))` }}
    >
      <div className="flex max-h-[min(858px,92dvh)] flex-col">
        <header className="flex items-center justify-between border-b border-line py-2.5 pr-2.5 pl-5">
          <h2 id={titleId} className="font-serif text-xl font-semibold">{title}</h2>
          <IconButton label="Close" onClick={onClose}><X size={18} /></IconButton>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line px-5 py-3">{footer}</footer>}
      </div>
    </dialog>
  );
}
