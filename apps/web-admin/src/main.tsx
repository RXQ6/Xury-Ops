import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import { App } from './app/app';
import './design/theme.css';

const root = createRoot(document.getElementById('root')!);
const storedTheme = localStorage.getItem('commerce-theme');
document.documentElement.classList.toggle('dark', storedTheme === 'dark' || (!storedTheme && matchMedia('(prefers-color-scheme: dark)').matches));

async function start() {
  const { worker } = await import('./mocks/browser');
  const base = import.meta.env.BASE_URL;
  await worker.start({ serviceWorker: { url: base + 'mockServiceWorker.js' }, onUnhandledRequest(request, print) {
    if (new URL(request.url).pathname.startsWith('/api/')) print.error();
  } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } });
  // Static hosting serves index.html at the project root, including when a deep link is refreshed.
  const Router = base === '/' ? BrowserRouter : HashRouter;
  root.render(<QueryClientProvider client={client}><Router><App /></Router></QueryClientProvider>);
}

void start().catch(() => root.render(<main className="p-8"><h1>演示接口未能启动</h1><p>请刷新页面，或检查 Service Worker 是否可用。</p></main>));
