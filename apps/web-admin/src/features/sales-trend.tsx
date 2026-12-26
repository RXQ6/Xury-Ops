import { useEffect, useRef } from 'react';
import { init, use } from 'echarts/core';
import { LineChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { SalesDay, SalesMetric } from '../api/client';
import { dayValue } from './sales-values';

use([LineChart, GridComponent, TooltipComponent, CanvasRenderer]);

function esc(value: string) {
  return value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
}

export default function SalesTrend({
  current,
  previous,
  metric,
  dark,
  onDay,
}: {
  current: SalesDay[];
  previous: SalesDay[];
  metric: SalesMetric;
  dark: boolean;
  onDay: (date: string) => void;
}) {
  const instance = useRef<ReturnType<typeof init> | null>(null);
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = container.current;
    if (!node) return;
    const chart = init(node);
    instance.current = chart;
    const resize = new ResizeObserver(() => chart.resize());
    resize.observe(node);
    return () => {
      resize.disconnect();
      chart.dispose();
      instance.current = null;
    };
  }, []);

  useEffect(() => {
    const node = container.current;
    const chart = instance.current;
    if (!node || !chart) return;
    const style = getComputedStyle(node);
    const color = (token: string) => style.getPropertyValue(token).trim();
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const formatValue = (amount: number) =>
      metric.unit === 'percent' ? amount.toFixed(1) + '%' : '¥' + Math.round(amount).toLocaleString('zh-CN');

    const trendColor = color('--trend');
    const compColor = color('--comparison');
    const posColor = color('--positive');
    const negColor = color('--negative');
    const fgColor = color('--foreground');
    const mutedColor = color('--muted-foreground');
    const borderColor = color('--border');

    // Horizontal ribbon gradient gives the primary wave vivid sculptural depth
    const lineGradient = {
      type: 'linear' as const,
      x: 0,
      y: 0,
      x2: 1,
      y2: 0,
      colorStops: dark
        ? [
            { offset: 0, color: '#6366f1' },
            { offset: 0.55, color: '#818cf8' },
            { offset: 1, color: '#60a5fa' },
          ]
        : [
            { offset: 0, color: '#4338ca' },
            { offset: 0.55, color: '#4f46e5' },
            { offset: 1, color: '#2563eb' },
          ],
    };

    const areaGradient = {
      type: 'linear' as const,
      x: 0,
      y: 0,
      x2: 0,
      y2: 1,
      colorStops: dark
        ? [
            { offset: 0, color: 'rgba(129, 140, 248, 0.34)' },
            { offset: 0.55, color: 'rgba(99, 102, 241, 0.12)' },
            { offset: 1, color: 'rgba(17, 17, 20, 0)' },
          ]
        : [
            { offset: 0, color: 'rgba(79, 70, 229, 0.24)' },
            { offset: 0.55, color: 'rgba(99, 102, 241, 0.08)' },
            { offset: 1, color: 'rgba(255, 255, 255, 0)' },
          ],
    };

    const compAreaGradient = {
      type: 'linear' as const,
      x: 0,
      y: 0,
      x2: 0,
      y2: 1,
      colorStops: dark
        ? [
            { offset: 0, color: 'rgba(148, 163, 184, 0.10)' },
            { offset: 1, color: 'rgba(148, 163, 184, 0)' },
          ]
        : [
            { offset: 0, color: 'rgba(148, 163, 184, 0.12)' },
            { offset: 1, color: 'rgba(255, 255, 255, 0)' },
          ],
    };

    chart.setOption(
      {
        animation: !reduceMotion,
        animationDuration: 680,
        animationEasing: 'cubicOut',
        animationDurationUpdate: 480,
        animationEasingUpdate: 'cubicInOut',
        grid: { left: 60, right: 16, top: 20, bottom: 26 },
        tooltip: {
          trigger: 'axis',
          confine: true,
          transitionDuration: reduceMotion ? 0 : 0.16,
          backgroundColor: dark ? 'rgba(20, 20, 25, 0.88)' : 'rgba(255, 255, 255, 0.92)',
          borderColor: dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(15, 23, 42, 0.08)',
          borderWidth: 1,
          padding: [10, 13],
          extraCssText:
            'border-radius:12px;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);box-shadow:' +
            (dark
              ? '0 16px 36px -6px rgba(0,0,0,0.65), inset 0 1px 0 rgba(255,255,255,0.08)'
              : '0 14px 32px -8px rgba(15,23,42,0.18), 0 2px 6px rgba(15,23,42,0.06)'),
          axisPointer: {
            type: 'line',
            animation: !reduceMotion,
            animationDurationUpdate: 160,
            lineStyle: {
              color: dark ? 'rgba(129, 140, 248, 0.45)' : 'rgba(79, 70, 229, 0.32)',
              width: 1.5,
              type: 'solid',
            },
          },
          formatter: (params: Array<{ dataIndex: number; seriesName: string; value: number | null }>) => {
            const idx = params[0]?.dataIndex ?? 0;
            const cur = params.find((p) => p.seriesName === '本期')?.value;
            const prev = params.find((p) => p.seriesName === '对比期')?.value;
            const curDate = current[idx]?.date?.slice(5).replace('-', '/') ?? '';
            const prevDate = previous[idx]?.date?.slice(5).replace('-', '/') ?? '';
            const diff =
              typeof cur === 'number' && typeof prev === 'number' ? cur - prev : null;
            const pct =
              diff !== null && typeof prev === 'number' && prev !== 0 && metric.unit !== 'percent'
                ? ` (${diff > 0 ? '+' : '−'}${Math.abs((diff / prev) * 100).toFixed(1)}%)`
                : '';
            const diffColor = diff === null || diff === 0 ? mutedColor : diff > 0 ? posColor : negColor;
            const diffText =
              diff === null
                ? '—'
                : (diff > 0 ? '+' : diff < 0 ? '−' : '') +
                  (metric.unit === 'percent'
                    ? Math.abs(diff).toFixed(2) + ' pp'
                    : '¥' + Math.abs(Math.round(diff)).toLocaleString('zh-CN')) +
                  pct;
            return `<div style="min-width:152px;font-variant-numeric:tabular-nums;color:${fgColor}">
              <div style="font-size:11.5px;font-weight:650;margin-bottom:7px;display:flex;justify-content:space-between;gap:12px">
                <span>${esc(curDate)}</span>
                <span style="color:${mutedColor};font-weight:450">对比 ${esc(prevDate)}</span>
              </div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;font-size:12.5px;margin-bottom:4px">
                <span style="display:inline-flex;align-items:center;gap:6px;color:${mutedColor}">
                  <i style="width:7px;height:7px;border-radius:99px;background:${trendColor};box-shadow:0 0 6px ${trendColor};display:inline-block"></i>本期
                </span>
                <strong style="font-weight:680">${typeof cur === 'number' ? esc(formatValue(cur)) : '—'}</strong>
              </div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:16px;font-size:12px;margin-bottom:7px">
                <span style="display:inline-flex;align-items:center;gap:6px;color:${mutedColor}">
                  <i style="width:7px;height:7px;border-radius:99px;background:${compColor};display:inline-block"></i>对比
                </span>
                <span style="color:${mutedColor};font-weight:560">${typeof prev === 'number' ? esc(formatValue(prev)) : '—'}</span>
              </div>
              <div style="border-top:1px solid ${borderColor};padding-top:6px;display:flex;justify-content:space-between;align-items:center;gap:12px;font-size:11.5px">
                <span style="color:${mutedColor}">较上期</span>
                <strong style="color:${diffColor};font-weight:650">${esc(diffText)}</strong>
              </div>
            </div>`;
          },
        },
        xAxis: {
          type: 'category',
          boundaryGap: false,
          data: current.map((day) => day.date.slice(5).replace('-', '/')),
          axisLine: { lineStyle: { color: borderColor } },
          axisTick: { show: false },
          axisLabel: { color: mutedColor, fontSize: 11, hideOverlap: true, margin: 11 },
        },
        yAxis: {
          type: 'value',
          splitNumber: 4,
          axisLabel: { color: mutedColor, fontSize: 11, formatter: formatValue },
          splitLine: { lineStyle: { type: 'dashed', color: borderColor, opacity: 0.85 } },
        },
        series: [
          {
            name: '对比期',
            type: 'line',
            z: 2,
            data: previous.map((day) => dayValue(day, metric)),
            smooth: 0.44,
            symbol: 'circle',
            symbolSize: 6,
            showSymbol: false,
            lineStyle: {
              width: 1.85,
              type: [4, 4],
              color: compColor,
              shadowColor: dark ? 'rgba(0,0,0,0.4)' : 'rgba(100,116,139,0.2)',
              shadowBlur: 4,
              shadowOffsetY: 2,
            },
            itemStyle: { color: compColor, borderColor: color('--card'), borderWidth: 2 },
            emphasis: { scale: 1.5 },
            areaStyle: { color: compAreaGradient },
          },
          {
            name: '本期',
            type: 'line',
            z: 4,
            data: current.map((day) => dayValue(day, metric)),
            smooth: 0.44,
            symbol: 'circle',
            symbolSize: 7.5,
            showSymbol: current.length <= 7,
            lineStyle: {
              width: 3,
              cap: 'round',
              join: 'round',
              color: lineGradient,
              shadowColor: dark ? 'rgba(129, 140, 248, 0.48)' : 'rgba(79, 70, 229, 0.30)',
              shadowBlur: 12,
              shadowOffsetY: 6,
            },
            itemStyle: {
              color: trendColor,
              borderColor: color('--card'),
              borderWidth: 2.25,
              shadowColor: dark ? 'rgba(129, 140, 248, 0.55)' : 'rgba(79, 70, 229, 0.32)',
              shadowBlur: 6,
            },
            emphasis: {
              scale: 1.6,
              itemStyle: {
                shadowBlur: 14,
                shadowColor: dark ? 'rgba(129, 140, 248, 0.78)' : 'rgba(79, 70, 229, 0.5)',
              },
            },
            areaStyle: { color: areaGradient },
          },
        ],
      },
      true,
    );
    chart.on('click', (event) => {
      const day = current[event.dataIndex];
      if (day) onDay(day.date);
    });
    return () => {
      chart.off('click');
    };
  }, [current, previous, metric, dark, onDay]);

  return <div className="absolute inset-0" ref={container} aria-hidden="true" />;
}
