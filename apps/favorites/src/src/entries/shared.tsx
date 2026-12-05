import '../platform/navigation';
import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { AppHostProvider } from '../host/HostProvider';
import { useHostAppearance } from '../platform/appearance';

class Boundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[favorites] render error', error, info.componentStack);
  }
  render() {
    return this.state.error ? <div role="alert" className="favorites-error">{this.state.error.message}</div> : this.props.children;
  }
}

function Appearance({ children }: { children: ReactNode }) {
  useHostAppearance();
  return children;
}

export function mount(children: ReactNode) {
  const root = document.getElementById('root');
  if (!root) return;
  createRoot(root).render(
    <Boundary>
      <AppHostProvider>
        <Appearance>{children}</Appearance>
      </AppHostProvider>
    </Boundary>,
  );
}
