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
  const instance = useRef<ReturnType<typeof init>|null>(null);
  const container = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = container.current;
    if (!node) return;
    const chart=init(node);
    instance.current=chart;
    const resize = new ResizeObserver(()=>chart.resize());
    resize.observe(node);
    return ()=>{ resize.disconnect(); chart.dispose(); instance.current=null; };
  },[]);
  useEffect(()=>{
      const node=container.current;
      const chart=instance.current;
      if(!node||!chart)return;
      const style = getComputedStyle(node);
      const color = (token: string) => style.getPropertyValue(token).trim();

      const formatValue = (amount: number) => metric.unit === 'percent' ? amount + '%' : '¥' + amount.toLocaleString('zh-CN');
      chart.setOption({
        animation: false,
        grid: { left: 60, right: 18, top: 20, bottom: 25 },
        tooltip: {
          trigger: 'axis', confine:true, backgroundColor: color('--card'), borderColor: color('--border'),
          textStyle: { color: color('--foreground') }, valueFormatter: formatValue,
        },
        xAxis: {
          type: 'category', boundaryGap: false, data: current.map(day => day.date.slice(5).replace('-', '/')),
          axisLine: { lineStyle: { color: color('--border') } },
          axisTick: { show: false }, axisLabel: { color: color('--muted-foreground'), fontSize: 11, hideOverlap: true },
        },
        yAxis: {
          type: 'value', splitNumber: 4, axisLabel: { color: color('--muted-foreground'), fontSize: 11, formatter: formatValue },
          splitLine: { lineStyle: { type:'dashed',color: color('--border') } },
        },
        series: [
          { name: '本期', type: 'line', data: current.map(day => dayValue(day, metric)), smooth:0.22,symbolSize: 7, showSymbol: current.length <= 7,
            lineStyle: { width: 2.5, color: color('--trend') }, itemStyle: { color: color('--trend') }, areaStyle: { color:{type:'linear',x:0,y:0,x2:0,y2:1,colorStops:[{offset:0,color:color('--trend-fill')},{offset:1,color:'transparent'}]} } },
          { name: '对比期', type: 'line', data: previous.map(day => dayValue(day, metric)), smooth:0.22, symbolSize: 7, showSymbol: false,
            lineStyle: { width: 2, type: 'dashed', color: color('--comparison') }, itemStyle: { color: color('--comparison') } },
        ],
      });
      chart.on('click', event => {
        const day = current[event.dataIndex];
        if (day) onDay(day.date);
      });
      return ()=>{chart.off('click');};
  }, [current, previous, metric, dark, onDay]);

  return <div className="absolute inset-0" ref={container} aria-hidden="true" />;
}
