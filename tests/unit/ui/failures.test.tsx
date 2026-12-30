// @vitest-environment happy-dom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '@/ui/components/ErrorBoundary';
import { Toasts } from '@/ui/toasts';
import { useFailureNotice } from '@/ui/useFailureNotice';

function Page() {
  useFailureNotice();
  return <Toasts />;
}

const fail = (reason: unknown) => act(() => void window.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason })));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('errors that nothing has caught', () => {
  it('says once that a change could not be saved, however often it is tried', () => {
    render(<Page />);
    for (let attempt = 0; attempt < 3; attempt++) fail(new DOMException('The quota has been exceeded.', 'QuotaExceededError'));
    expect(screen.getAllByText(/no room left, so this could not be saved/)).toHaveLength(1);
  });

  it('passes on what any other error says, but not that something was cancelled', () => {
    render(<Page />);
    fail(new DOMException('The operation was aborted.', 'AbortError'));
    expect(screen.queryByText(/aborted/)).toBeNull();
    fail(new Error('Connection to the library was lost'));
    expect(screen.getByText('Connection to the library was lost')).toBeTruthy();
  });

  it('shows a way back instead of an empty page', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const Broken = (): never => {
      throw new Error('Failed to fetch dynamically imported module');
    };
    render(<ErrorBoundary><Broken /></ErrorBoundary>);
    expect(screen.getByRole('alert').textContent).toContain('Failed to fetch dynamically imported module');
    expect(screen.getByText('Reload')).toBeTruthy();
    expect(screen.getByText('Open the library')).toBeTruthy();
  });
});
