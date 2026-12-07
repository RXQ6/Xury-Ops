import { useEffect, useRef } from 'react';
import { init, use } from 'echarts/core';
import { LineChart } from 'echarts/charts';
import { GridComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { SalesDay, SalesMetric } from '../api/client';
import { dayValue } from './sales-values';

use([LineChart, GridComponent, TooltipComponent, CanvasRenderer]);

export default function SalesTrend({ current, previous, metric, dark, onDay }: {
  current: SalesDay[];
  previous: SalesDay[];
  metric: SalesMetric;
  dark: boolean;
  onDay: (date: string) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = container.current;
    if (!node) return;
    {
      const style = getComputedStyle(node);
      const color = (token: string) => style.getPropertyValue(token).trim();
      const chart = init(node);
      const formatValue = (amount: number) => metric.unit === 'percent' ? amount + '%' : '¥' + amount.toLocaleString('zh-CN');
      chart.setOption({
        animation: false,
        grid: { left: 56, right: 18, top: 18, bottom: 28 },
        tooltip: {
          trigger: 'axis', backgroundColor: color('--card'), borderColor: color('--border'),
          textStyle: { color: color('--foreground') }, valueFormatter: formatValue,
        },
        xAxis: {
          type: 'category', boundaryGap: false, data: current.map(day => day.date.slice(5).replace('-', '/')),
          axisLine: { lineStyle: { color: color('--border') } },
          axisTick: { show: false }, axisLabel: { color: color('--muted-foreground'), fontSize: 11, hideOverlap: true },
        },
        yAxis: {
          type: 'value', splitNumber: 4, axisLabel: { color: color('--muted-foreground'), fontSize: 11, formatter: formatValue },
          splitLine: { lineStyle: { color: color('--border') } },
        },
        series: [
          { name: '本期', type: 'line', data: current.map(day => dayValue(day, metric)), symbolSize: 6, showSymbol: current.length <= 7,
            lineStyle: { width: 2.5, color: color('--trend') }, itemStyle: { color: color('--trend') }, areaStyle: { color: color('--trend-fill') } },
          { name: '对比期', type: 'line', data: previous.map(day => dayValue(day, metric)), symbolSize: 7, showSymbol: false,
            lineStyle: { width: 2, type: 'dashed', color: color('--comparison') }, itemStyle: { color: color('--comparison') } },
        ],
      });
      chart.on('click', event => {
        const day = current[event.dataIndex];
        if (day) onDay(day.date);
      });
      const resize = new ResizeObserver(() => chart.resize());
      resize.observe(node);
      return () => { resize.disconnect(); chart.dispose(); };
    }
  }, [current, previous, metric, dark, onDay]);

  return <div className="h-[244px] w-full" ref={container} aria-hidden="true" />;
}
