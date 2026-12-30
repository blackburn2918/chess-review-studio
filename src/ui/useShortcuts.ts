import { useEffect } from 'react';

const TYPING = 'input:not([type=radio]):not([type=checkbox]):not([type=range]), textarea, select, [contenteditable=true]';

/**
 * Keyboard shortcuts for the page. They stay out of the way of text fields, open dialogs and browser
 * shortcuts. Keys are names as in `KeyboardEvent.key`, letters in lower case.
 */
export function useShortcuts(actions: Record<string, (() => void) | undefined>): void {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest(TYPING) || document.querySelector('dialog[open]')) return;
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      // The space bar presses the focused button. Arrow keys inside a group of options move between them.
      if (key === ' ' && target?.closest('button, a, summary, [role=switch]')) return;
      if (key.startsWith('Arrow') && target?.closest('[role=radiogroup], [role=slider], input[type=range]')) return;
      const action = actions[key];
      if (!action) return;
      event.preventDefault();
      action();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
}
