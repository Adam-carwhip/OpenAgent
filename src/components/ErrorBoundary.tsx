import React from 'react';
import { ErrorBanner } from './ErrorBanner';

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error) {
    console.error('OpenAgent UI ErrorBoundary caught:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh flex items-center justify-center bg-neutral-50 dark:bg-neutral-950 p-6">
          <div className="max-w-2xl w-full space-y-4">
            <h1 className="text-lg font-semibold text-neutral-950 dark:text-white">
              OpenAgent Recovery · استعادة التطبيق
            </h1>
            <ErrorBanner
              error={this.state.error ?? new Error('Unexpected interface error')}
              onRetry={() => {
                this.setState({ hasError: false, error: null });
              }}
            />
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-medium text-neutral-900 dark:text-neutral-100 hover:bg-neutral-100 dark:hover:bg-neutral-800"
            >
              Reload App / إعادة تحميل التطبيق
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
