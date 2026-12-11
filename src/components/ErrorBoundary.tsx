import React from 'react';
import { Icons } from './Icons';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error?.message || 'Something went wrong.' };
  }

  componentDidCatch(error: Error) {
    console.error('[ErrorBoundary]', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-[60vh] flex flex-col items-center justify-center p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-error-container text-error flex items-center justify-center">
            <Icons.AlertTriangle className="w-7 h-7" />
          </div>
          <h2 className="font-headline font-bold text-2xl text-on-surface">Unexpected UI Error</h2>
          <p className="text-sm text-secondary max-w-md">{this.state.message}</p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false, message: '' });
              window.location.href = '/';
            }}
            className="px-5 py-2.5 rounded-xl bg-primary text-on-primary font-bold text-sm"
          >
            Return to Home
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}
