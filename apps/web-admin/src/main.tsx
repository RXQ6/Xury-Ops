import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';

import './design/theme.css';

const root = createRoot(document.getElementById('root')!);
const storedTheme = localStorage.getItem('commerce-theme');
document.documentElement.classList.toggle(
  'dark',
  storedTheme === 'dark' || (!storedTheme && matchMedia('(prefers-color-scheme: dark)').matches),
);

async function start() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } });
  if (import.meta.env.MODE === 'live') {
    const { Live } = await import('./live/Live');
    root.render(
      <QueryClientProvider client={client}>
        <Live />
      </QueryClientProvider>,
    );
    return;
  }
  const { App } = await import('./app/app');
  const { worker } = await import('./mocks/browser');
  const base = import.meta.env.BASE_URL;
  await worker.start({
    serviceWorker: { url: base + 'mockServiceWorker.js' },
    onUnhandledRequest(request, print) {
      if (new URL(request.url).pathname.startsWith('/api/')) print.error();
    },
  });
  // Static hosting serves index.html at the project root, including when a deep link is refreshed.
  const Router = base === '/' ? BrowserRouter : HashRouter;
  root.render(
    <QueryClientProvider client={client}>
      <Router>
        <App />
      </Router>
    </QueryClientProvider>,
  );
}

void start().catch(() =>
  root.render(
    <main className="p-8">
      <h1>工作区未能启动</h1>
      <p>请检查网络与服务状态。</p>
    </main>,
  ),
);
