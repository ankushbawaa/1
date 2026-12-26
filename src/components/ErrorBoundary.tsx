import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  fallback?: (reset: () => void, message?: string) => React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Bawa & Co. Application Error:', error, info);
  }

  resetError = (): void => {
    try {
      if (typeof window !== 'undefined' && window.location.hash.toLowerCase().startsWith('#product/')) {
        window.history.replaceState(null, '', '#home');
      }
    } catch {
      // ignore
    }
    this.setState({ hasError: false, message: '' });
  };

  handleReload = (): void => {
    try {
      if (typeof window !== 'undefined' && window.location.hash.toLowerCase().startsWith('#product/')) {
        window.location.hash = '#home';
      }
    } catch {
      // ignore
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback(this.resetError, this.state.message);
      }

      return (
        <div className="min-h-screen flex items-center justify-center bg-[#F8F6F1] px-6 py-16">
          <div className="max-w-md w-full bg-[#FFFFFF] border border-[#DDD8CF] p-8 text-center space-y-4 shadow-sm">
            <p className="text-[10px] uppercase tracking-[0.2em] text-[#8A6D3B]">
              Bawa &amp; Co. · Maison Aurelle
            </p>
            <h1 className="font-serif text-3xl text-[#141311]">
              Something went wrong
            </h1>
            <p className="text-sm text-[#5A554E] leading-relaxed">
              We encountered an issue loading this view. You can return to our handcrafted jewellery collection or reload the page.
            </p>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={this.resetError}
                className="w-full sm:w-auto px-6 py-2.5 bg-[#141311] text-[#F8F6F1] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#8A6D3B] transition-colors cursor-pointer"
              >
                Return to Collection
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                className="w-full sm:w-auto px-6 py-2.5 border border-[#DDD8CF] bg-[#F8F6F1] text-[#141311] text-xs tracking-[0.08em] uppercase font-medium hover:bg-[#EFEDE7] transition-colors cursor-pointer"
              >
                Reload Page
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
