import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorId: string | null;
}

/**
 * Top-level error boundary trapping unexpected UI exceptions without exposing
 * sensitive request text, tokens, or raw internal stack traces.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    errorId: null,
  };

  static getDerivedStateFromError(): ErrorBoundaryState {
    const errorId = `ERR-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
    return { hasError: true, errorId };
  }

  override componentDidCatch(_error: Error, _info: ErrorInfo): void {
    // Log opaque correlation ID only — never log raw client state
    if (this.state.errorId) {
      console.error(JSON.stringify({ event: 'ui_error_boundary', errorId: this.state.errorId }));
    }
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="mx-auto my-12 max-w-lg rounded-[4px] border border-[var(--status-danger-border)] bg-[var(--bg-surface)] p-6 text-center"
        >
          <AlertTriangle
            className="mx-auto h-6 w-6 text-[var(--status-danger-fg)]"
            aria-hidden="true"
          />
          <h2 className="font-display mt-2 text-lg font-medium text-[var(--ink-primary)]">
            Something went wrong in this workspace view
          </h2>
          <p className="mt-1 font-mono-meta text-xs text-[var(--ink-tertiary)]">
            Reference ID: {this.state.errorId}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={() => this.setState({ hasError: false, errorId: null })}
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Recover workspace view</span>
          </Button>
        </div>
      );
    }
    return this.props.children;
  }
}
