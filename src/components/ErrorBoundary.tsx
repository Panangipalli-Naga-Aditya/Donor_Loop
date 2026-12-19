import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { ShieldAlert } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): State {
    let message = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(message) as { error?: string; operationType?: string; path?: string };
      if (parsed.error && parsed.operationType) {
        message = `Permission or data error during ${parsed.operationType} on ${parsed.path || 'database'}: ${parsed.error}`;
      }
    } catch {
      // plain text error message
    }
    return { hasError: true, message };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <div className="dl-hero-canvas flex min-h-screen items-center justify-center p-6 text-[#FFF8F4]">
          <div className="dl-glass-panel max-w-lg rounded-3xl p-8 text-center">
            <ShieldAlert className="mx-auto h-10 w-10 text-[#FF8298]" />
            <h1 className="mt-4 font-[Outfit] text-2xl font-bold">Something went wrong</h1>
            <p className="mt-2 text-sm text-[#D8C7F2]/85">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="dl-btn-primary mt-6 cursor-pointer rounded-xl px-5 py-2.5 text-sm font-semibold text-white"
            >
              Reload Page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
