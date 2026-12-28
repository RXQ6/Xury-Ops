import { useEffect, useRef } from 'react';
import { init } from 'echarts/core';

export function useChart() {
  const ref = useRef<HTMLDivElement>(null);
  const inst = useRef<ReturnType<typeof init> | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const chart = init(node);
    inst.current = chart;
    const ro = new ResizeObserver(() => chart.resize());
    ro.observe(node);
    return () => {
      ro.disconnect();
      chart.dispose();
      inst.current = null;
    };
  }, []);
  return { ref, inst };
}

export function glassTooltip(dark: boolean, reduceMotion: boolean) {
  return {
    confine: true,
    transitionDuration: reduceMotion ? 0 : 0.16,
    backgroundColor: dark ? 'rgba(20, 20, 25, 0.90)' : 'rgba(255, 255, 255, 0.93)',
    borderColor: dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(15, 23, 42, 0.09)',
    borderWidth: 1,
    padding: [10, 13],
    extraCssText:
      'border-radius:12px;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);box-shadow:' +
      (dark
        ? '0 16px 36px -6px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.08)'
        : '0 14px 32px -8px rgba(15,23,42,0.18), 0 2px 6px rgba(15,23,42,0.06)'),
  };
}

export function vGrad(top: string, bottom: string) {
  return {
    type: 'linear' as const,
    x: 0,
    y: 0,
    x2: 0,
    y2: 1,
    colorStops: [
      { offset: 0, color: top },
      { offset: 1, color: bottom },
    ],
  };
}

export function hGrad(left: string, right: string) {
  return {
    type: 'linear' as const,
    x: 0,
    y: 0,
    x2: 1,
    y2: 0,
    colorStops: [
      { offset: 0, color: left },
      { offset: 1, color: right },
    ],
  };
}

export function readTheme(node: HTMLElement) {
  const s = getComputedStyle(node);
  const c = (t: string) => s.getPropertyValue(t).trim();
  return {
    fg: c('--foreground'),
    muted: c('--muted-foreground'),
    border: c('--border'),
    card: c('--card'),
    pos: c('--positive'),
    neg: c('--negative'),
    emphasis: c('--emphasis'),
    reduce: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  };
}

export const formatYuanInt = (n: number) => '¥' + Math.round(n).toLocaleString('zh-CN');
