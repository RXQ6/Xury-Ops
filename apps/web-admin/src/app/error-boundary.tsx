import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button } from '../design/ui/button';

type Props = {
  children: ReactNode;
  scope?: string;
  resetKey?: string;
};

type State = {
  error: Error | null;
};

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[ErrorBoundary${this.props.scope ? ':' + this.props.scope : ''}]`, error, info.componentStack);
  }

  componentDidUpdate(prevProps: Props) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ error: null });
    }
  }

  render() {
    if (!this.state.error) return this.props.children;
    const chunkError = /Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i.test(
      this.state.error.message,
    );
    return (
      <main
        role="alert"
        className="mx-auto my-10 grid max-w-lg gap-4 rounded-2xl border border-border bg-card p-6 shadow-sm"
      >
        <div className="grid gap-1.5">
          <h1 className="text-lg font-semibold text-foreground">
            {chunkError ? '页面资源已更新' : '页面渲染遇到异常'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {chunkError
              ? '检测到应用版本已更新或模块加载中断，刷新页面即可恢复最新界面。'
              : '当前模块发生意外错误，你可以重试渲染或刷新整个页面。'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => this.setState({ error: null })}>
            重试加载
          </Button>
          <Button variant="outline" onClick={() => window.location.reload()}>
            刷新页面
          </Button>
        </div>
      </main>
    );
  }
}
