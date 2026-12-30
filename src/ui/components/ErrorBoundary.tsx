import { Component, type ReactNode } from 'react';
import { describeError } from '@/state/errors';
import { Button } from './controls';

interface State {
  failed: boolean;
  message: string;
}

/** Takes the place of a page that cannot be drawn. Without it the window would just be empty. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { failed: false, message: '' };

  static getDerivedStateFromError(error: unknown): State {
    return { failed: true, message: describeError(error) };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert" className="mx-auto max-w-[600px] px-6 py-24">
        <h1 className="font-serif text-3xl font-semibold">This page could not be shown</h1>
        <p className="mt-3 text-ink-2">
          The games in your library are still there. Reloading usually helps, for example after an update of the app. If its server was
          stopped, start it again first.
        </p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Button look="primary" onClick={() => location.reload()}>Reload</Button>
          <Button
            onClick={() => {
              location.hash = '#/library';
              location.reload();
            }}
          >
            Open the library
          </Button>
        </div>
        <p className="mt-8 font-mono text-[13px] break-words text-ink-3">{this.state.message}</p>
      </div>
    );
  }
}
