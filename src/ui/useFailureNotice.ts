import { useEffect } from 'react';
import { describeError, isCancelled } from '@/state/errors';
import { showToast } from './toasts';

/**
 * Shows errors that nothing else has dealt with. Above all, nobody should believe that a change is saved
 * when the browser could not store it.
 */
export function useFailureNotice(): void {
  useEffect(() => {
    const report = ({ reason }: PromiseRejectionEvent) => {
      if (!isCancelled(reason)) showToast(describeError(reason), 10_000);
    };
    window.addEventListener('unhandledrejection', report);
    return () => window.removeEventListener('unhandledrejection', report);
  }, []);
}
