import { useEffect, useRef } from 'react';
import { init, use } from 'echarts/core';
import { BarChart, LineChart } from 'echarts/charts';
import { GridComponent, MarkLineComponent, TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import type { SalesDay } from '../api/client';

use([BarChart, LineChart, GridComponent, MarkLineComponent, TooltipComponent, CanvasRenderer]);

function esc(value: string) {
  return value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]!));
}

function useChart() {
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

function glassTooltip(dark: boolean, reduceMotion: boolean) {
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

function vGrad(top: string, bottom: string) {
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

function hGrad(left: string, right: string) {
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

function readTheme(node: HTMLElement) {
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

const yuan = (n: number) => '¥' + Math.round(n).toLocaleString('zh-CN');

/** Sales Tab: 3D dual gradient bars (GMV vs Net Revenue) + Gross Margin % glowing wave. */
export function SalesComboChart({ days, dark }: { days: SalesDay[]; dark: boolean }) {
  const { ref, inst } = useChart();
  useEffect(() => {
    const node = ref.current;
    const chart = inst.current;
    if (!node || !chart) return;
    const t = readTheme(node);
    const labels = days.map((d) => d.date.slice(5).replace('-', '/'));
    const gmv = days.map((d) => Number(d.gmv));
    const revenue = days.map((d) => Number(d.revenue));
    const grossRate = days.map((d) => (Number(d.revenue) > 0 ? Number(((Number(d.gross) / Number(d.revenue)) * 100).toFixed(1)) : 0));

    chart.setOption(
      {
        animation: !t.reduce,
        animationDuration: 680,
        animationEasing: 'cubicOut',
        grid: { left: 60, right: 48, top: 20, bottom: 26 },
        tooltip: {
          trigger: 'axis',
          ...glassTooltip(dark, t.reduce),
          axisPointer: { type: 'shadow', shadowStyle: { color: dark ? 'rgba(129,140,248,0.08)' : 'rgba(79,70,229,0.05)' } },
          formatter: (params: Array<{ dataIndex: number }>) => {
            const i = params[0]?.dataIndex ?? 0;
            const d = days[i];
            if (!d) return '';
            const disc = Number(d.gmv) - Number(d.revenue);
            return `<div style="min-width:166px;color:${t.fg};font-variant-numeric:tabular-nums">
              <div style="font-size:11.5px;font-weight:650;margin-bottom:7px">${esc(d.date)}</div>
              <div style="display:flex;justify-content:space-between;gap:14px;font-size:12px;margin-bottom:3px">
                <span style="color:${t.muted}"><i style="display:inline-block;width:7px;height:7px;border-radius:2px;background:#60a5fa;margin-right:6px"></i>GMV</span>
                <strong>${yuan(gmv[i])}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;gap:14px;font-size:12px;margin-bottom:3px">
                <span style="color:${t.muted}"><i style="display:inline-block;width:7px;height:7px;border-radius:2px;background:#4f46e5;margin-right:6px"></i>净销售收入</span>
                <strong>${yuan(revenue[i])}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;gap:14px;font-size:12px;margin-bottom:6px">
                <span style="color:${t.muted}"><i style="display:inline-block;width:7px;height:7px;border-radius:99px;background:#10b981;margin-right:6px"></i>毛利率</span>
                <strong style="color:${t.pos}">${grossRate[i].toFixed(1)}%</strong>
              </div>
              <div style="border-top:1px solid ${t.border};padding-top:5px;display:flex;justify-content:space-between;font-size:11.5px">
                <span style="color:${t.muted}">折让与退款差额</span>
                <span style="font-weight:600">${yuan(disc)}</span>
              </div>
            </div>`;
          },
        },
        xAxis: {
          type: 'category',
          data: labels,
          axisLine: { lineStyle: { color: t.border } },
          axisTick: { show: false },
          axisLabel: { color: t.muted, fontSize: 11, hideOverlap: true },
        },
        yAxis: [
          {
            type: 'value',
            splitNumber: 4,
            axisLabel: { color: t.muted, fontSize: 11, formatter: (v: number) => '¥' + Math.round(v / 1000) + 'k' },
            splitLine: { lineStyle: { type: 'dashed', color: t.border } },
          },
          {
            type: 'value',
            min: 0,
            max: 100,
            splitNumber: 4,
            axisLabel: { color: t.muted, fontSize: 11, formatter: '{value}%' },
            splitLine: { show: false },
          },
        ],
        series: [
          {
            name: 'GMV',
            type: 'bar',
            barMaxWidth: 18,
            data: gmv,
            itemStyle: {
              borderRadius: [6, 6, 2, 2],
              color: dark ? vGrad('#60a5fa', 'rgba(37, 99, 235, 0.55)') : vGrad('#93c5fd', '#3b82f6'),
              shadowColor: dark ? 'rgba(96, 165, 250, 0.28)' : 'rgba(59, 130, 246, 0.25)',
              shadowBlur: 8,
              shadowOffsetY: 3,
            },
          },
          {
            name: '净销售收入',
            type: 'bar',
            barMaxWidth: 18,
            barGap: '18%',
            data: revenue,
            itemStyle: {
              borderRadius: [6, 6, 2, 2],
              color: dark ? vGrad('#a5b4fc', '#6366f1') : vGrad('#6366f1', '#4338ca'),
              shadowColor: dark ? 'rgba(129, 140, 248, 0.36)' : 'rgba(79, 70, 229, 0.28)',
              shadowBlur: 10,
              shadowOffsetY: 4,
            },
          },
          {
            name: '毛利率',
            type: 'line',
            yAxisIndex: 1,
            smooth: 0.44,
            symbol: 'circle',
            symbolSize: 6.5,
            showSymbol: days.length <= 7,
            data: grossRate,
            lineStyle: {
              width: 2.6,
              color: '#10b981',
              shadowColor: 'rgba(16, 185, 129, 0.40)',
              shadowBlur: 10,
              shadowOffsetY: 4,
            },
            itemStyle: { color: '#10b981', borderColor: t.card, borderWidth: 2 },
          },
        ],
      },
      true,
    );
  }, [days, dark]);
  return <div className="absolute inset-0" ref={ref} aria-label="GMV 与净销售收入柱线复合图" />;
}

/** Profit Tab: Full-width 3D floating waterfall bridge from Previous Profit -> Current Profit. */
export function ProfitWaterfallChart({
  prevProfit,
  revDelta,
  costImpact,
  opexImpact,
  curProfit,
  dark,
}: {
  prevProfit: number;
  revDelta: number;
  costImpact: number;
  opexImpact: number;
  curProfit: number;
  dark: boolean;
}) {
  const { ref, inst } = useChart();
  useEffect(() => {
    const node = ref.current;
    const chart = inst.current;
    if (!node || !chart) return;
    const t = readTheme(node);

    const step1 = prevProfit + revDelta;
    const step2 = step1 + costImpact;
    const cats = ['上期贡献利润', '净收入变动', '商品成本变动', '广告及其他', '本期贡献利润'];
    const baseData = [
      0,
      Math.min(prevProfit, step1),
      Math.min(step1, step2),
      Math.min(step2, curProfit),
      0,
    ];
    const bars = [
      {
        value: prevProfit,
        delta: prevProfit,
        itemStyle: {
          color: dark ? vGrad('#94a3b8', '#475569') : vGrad('#cbd5e1', '#64748b'),
          borderRadius: [7, 7, 3, 3],
          shadowColor: 'rgba(71, 85, 105, 0.25)',
          shadowBlur: 10,
          shadowOffsetY: 4,
        },
      },
      {
        value: Math.abs(revDelta),
        delta: revDelta,
        itemStyle: {
          color: revDelta >= 0 ? vGrad('#34d399', '#059669') : vGrad('#fb7185', '#e11d48'),
          borderRadius: 6,
          shadowColor: revDelta >= 0 ? 'rgba(5, 150, 105, 0.34)' : 'rgba(225, 29, 72, 0.34)',
          shadowBlur: 12,
          shadowOffsetY: 4,
        },
      },
      {
        value: Math.abs(costImpact),
        delta: costImpact,
        itemStyle: {
          color: costImpact >= 0 ? vGrad('#34d399', '#059669') : vGrad('#fb7185', '#e11d48'),
          borderRadius: 6,
          shadowColor: costImpact >= 0 ? 'rgba(5, 150, 105, 0.34)' : 'rgba(225, 29, 72, 0.34)',
          shadowBlur: 12,
          shadowOffsetY: 4,
        },
      },
      {
        value: Math.abs(opexImpact),
        delta: opexImpact,
        itemStyle: {
          color: opexImpact >= 0 ? vGrad('#34d399', '#059669') : vGrad('#fbbf24', '#d97706'),
          borderRadius: 6,
          shadowColor: opexImpact >= 0 ? 'rgba(5, 150, 105, 0.34)' : 'rgba(217, 119, 6, 0.32)',
          shadowBlur: 12,
          shadowOffsetY: 4,
        },
      },
      {
        value: curProfit,
        delta: curProfit,
        itemStyle: {
          color: dark ? vGrad('#a5b4fc', '#6366f1') : vGrad('#6366f1', '#4338ca'),
          borderRadius: [7, 7, 3, 3],
          shadowColor: dark ? 'rgba(129, 140, 248, 0.42)' : 'rgba(79, 70, 229, 0.34)',
          shadowBlur: 14,
          shadowOffsetY: 5,
        },
      },
    ];

    chart.setOption(
      {
        animation: !t.reduce,
        animationDuration: 720,
        animationEasing: 'cubicOut',
        grid: { left: 60, right: 20, top: 32, bottom: 28 },
        tooltip: {
          trigger: 'axis',
          ...glassTooltip(dark, t.reduce),
          axisPointer: { type: 'shadow', shadowStyle: { color: dark ? 'rgba(129,140,248,0.08)' : 'rgba(79,70,229,0.05)' } },
          formatter: (params: Array<{ dataIndex: number }>) => {
            const i = params[0]?.dataIndex ?? 0;
            const d = bars[i]?.delta ?? 0;
            const isTotal = i === 0 || i === 4;
            const text = isTotal ? yuan(d) : (d >= 0 ? '+' : '−') + yuan(Math.abs(d));
            const color = isTotal ? t.emphasis : d >= 0 ? t.pos : t.neg;
            return `<div style="min-width:150px;color:${t.fg};font-variant-numeric:tabular-nums">
              <div style="font-size:11.5px;color:${t.muted};margin-bottom:5px">${esc(cats[i])}</div>
              <strong style="font-size:15px;color:${color}">${esc(text)}</strong>
              ${!isTotal && prevProfit ? `<div style="margin-top:4px;font-size:11px;color:${t.muted}">占上期利润 ${((d / prevProfit) * 100).toFixed(1)}%</div>` : ''}
            </div>`;
          },
        },
        xAxis: {
          type: 'category',
          data: cats,
          axisLine: { lineStyle: { color: t.border } },
          axisTick: { show: false },
          axisLabel: { color: t.fg, fontSize: 11.5, fontWeight: 520, interval: 0 },
        },
        yAxis: {
          type: 'value',
          splitNumber: 4,
          axisLabel: { color: t.muted, fontSize: 11, formatter: (v: number) => '¥' + Math.round(v / 1000) + 'k' },
          splitLine: { lineStyle: { type: 'dashed', color: t.border } },
        },
        series: [
          {
            name: 'base',
            type: 'bar',
            stack: 'bridge',
            silent: true,
            itemStyle: { color: 'transparent' },
            emphasis: { itemStyle: { color: 'transparent' } },
            data: baseData,
          },
          {
            name: 'amount',
            type: 'bar',
            stack: 'bridge',
            barMaxWidth: 58,
            data: bars.map((b, i) => ({
              value: b.value,
              itemStyle: b.itemStyle,
              label: {
                show: true,
                position: 'top',
                distance: 7,
                fontSize: 11.5,
                fontWeight: 650,
                color: i === 0 || i === 4 ? t.fg : b.delta >= 0 ? t.pos : t.neg,
                formatter: () => (i === 0 || i === 4 ? yuan(b.delta) : (b.delta >= 0 ? '+' : '−') + yuan(Math.abs(b.delta))),
              },
            })),
          },
        ],
      },
      true,
    );
  }, [prevProfit, revDelta, costImpact, opexImpact, curProfit, dark]);
  return <div className="absolute inset-0" ref={ref} aria-label="两期利润桥接瀑布图" />;
}

/** Profit Tab: Daily Gross Profit vs Contribution Profit 3D bars + Margin % wave. */
export function ProfitDailyChart({ days, dark }: { days: SalesDay[]; dark: boolean }) {
  const { ref, inst } = useChart();
  useEffect(() => {
    const node = ref.current;
    const chart = inst.current;
    if (!node || !chart) return;
    const t = readTheme(node);
    const labels = days.map((d) => d.date.slice(5).replace('-', '/'));
    const gross = days.map((d) => Number(d.gross));
    const profit = days.map((d) => Number(d.profit));
    const margin = days.map((d) => (Number(d.revenue) > 0 ? Number(((Number(d.profit) / Number(d.revenue)) * 100).toFixed(1)) : 0));

    chart.setOption(
      {
        animation: !t.reduce,
        animationDuration: 680,
        animationEasing: 'cubicOut',
        grid: { left: 56, right: 44, top: 20, bottom: 26 },
        tooltip: {
          trigger: 'axis',
          ...glassTooltip(dark, t.reduce),
          axisPointer: { type: 'shadow', shadowStyle: { color: dark ? 'rgba(129,140,248,0.08)' : 'rgba(79,70,229,0.05)' } },
          formatter: (params: Array<{ dataIndex: number }>) => {
            const i = params[0]?.dataIndex ?? 0;
            const d = days[i];
            if (!d) return '';
            const opex = gross[i] - profit[i];
            return `<div style="min-width:166px;color:${t.fg};font-variant-numeric:tabular-nums">
              <div style="font-size:11.5px;font-weight:650;margin-bottom:7px">${esc(d.date)}</div>
              <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px">
                <span style="color:${t.muted}"><i style="display:inline-block;width:7px;height:7px;border-radius:2px;background:#10b981;margin-right:6px"></i>毛利</span>
                <strong>${yuan(gross[i])}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px">
                <span style="color:${t.muted}"><i style="display:inline-block;width:7px;height:7px;border-radius:2px;background:#4f46e5;margin-right:6px"></i>贡献利润</span>
                <strong>${yuan(profit[i])}</strong>
              </div>
              <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px">
                <span style="color:${t.muted}"><i style="display:inline-block;width:7px;height:7px;border-radius:99px;background:#e11d48;margin-right:6px"></i>利润率</span>
                <strong style="color:${t.neg}">${margin[i].toFixed(1)}%</strong>
              </div>
              <div style="border-top:1px solid ${t.border};padding-top:5px;display:flex;justify-content:space-between;font-size:11.5px">
                <span style="color:${t.muted}">广告及其他费用</span>
                <span style="font-weight:600">${yuan(opex)}</span>
              </div>
            </div>`;
          },
        },
        xAxis: {
          type: 'category',
          data: labels,
          axisLine: { lineStyle: { color: t.border } },
          axisTick: { show: false },
          axisLabel: { color: t.muted, fontSize: 11, hideOverlap: true },
        },
        yAxis: [
          {
            type: 'value',
            splitNumber: 4,
            axisLabel: { color: t.muted, fontSize: 11, formatter: (v: number) => '¥' + Math.round(v).toLocaleString('zh-CN') },
            splitLine: { lineStyle: { type: 'dashed', color: t.border } },
          },
          {
            type: 'value',
            min: 0,
            max: 40,
            splitNumber: 4,
            axisLabel: { color: t.muted, fontSize: 11, formatter: '{value}%' },
            splitLine: { show: false },
          },
        ],
        series: [
          {
            name: '毛利',
            type: 'bar',
            barMaxWidth: 18,
            data: gross,
            itemStyle: {
              borderRadius: [6, 6, 2, 2],
              color: dark ? vGrad('#6ee7b7', 'rgba(16,185,129,0.55)') : vGrad('#34d399', '#059669'),
              shadowColor: 'rgba(5, 150, 105, 0.28)',
              shadowBlur: 8,
              shadowOffsetY: 3,
            },
          },
          {
            name: '贡献利润',
            type: 'bar',
            barMaxWidth: 18,
            barGap: '18%',
            data: profit,
            itemStyle: {
              borderRadius: [6, 6, 2, 2],
              color: dark ? vGrad('#a5b4fc', '#6366f1') : vGrad('#6366f1', '#4338ca'),
              shadowColor: 'rgba(79, 70, 229, 0.30)',
              shadowBlur: 10,
              shadowOffsetY: 4,
            },
          },
          {
            name: '利润率',
            type: 'line',
            yAxisIndex: 1,
            smooth: 0.44,
            symbol: 'circle',
            symbolSize: 6.5,
            showSymbol: days.length <= 7,
            data: margin,
            lineStyle: {
              width: 2.6,
              color: '#e11d48',
              shadowColor: 'rgba(225, 29, 72, 0.36)',
              shadowBlur: 10,
              shadowOffsetY: 4,
            },
            itemStyle: { color: '#e11d48', borderColor: t.card, borderWidth: 2 },
          },
        ],
      },
      true,
    );
  }, [days, dark]);
  return <div className="absolute inset-0" ref={ref} aria-label="逐日毛利与贡献利润图表" />;
}

/** Inventory Tab: 3D status breakdown bars + stacked available/reserved SKU chart. */
export function InventoryStatusChart({
  groups,
  dark,
}: {
  groups: { label: string; count: number; tone: 'negative' | 'positive' | 'warning' }[];
  dark: boolean;
}) {
  const { ref, inst } = useChart();
  useEffect(() => {
    const node = ref.current;
    const chart = inst.current;
    if (!node || !chart) return;
    const t = readTheme(node);
    const total = Math.max(1, groups.reduce((s, g) => s + g.count, 0));
    const colorOf = (tone: string) =>
      tone === 'negative'
        ? hGrad('#fb7185', '#e11d48')
        : tone === 'positive'
          ? hGrad('#34d399', '#059669')
          : hGrad('#fbbf24', '#d97706');

    chart.setOption(
      {
        animation: !t.reduce,
        animationDuration: 620,
        grid: { left: 78, right: 48, top: 14, bottom: 20 },
        tooltip: {
          trigger: 'axis',
          ...glassTooltip(dark, t.reduce),
          axisPointer: { type: 'shadow' },
          formatter: (params: Array<{ dataIndex: number }>) => {
            const g = groups[params[0]?.dataIndex ?? 0];
            if (!g) return '';
            return `<div style="min-width:136px;color:${t.fg};font-variant-numeric:tabular-nums">
              <div style="font-size:12px;font-weight:650;margin-bottom:4px">${esc(g.label)}</div>
              <div><strong>${g.count}</strong> 个 SKU · ${((g.count / total) * 100).toFixed(1)}%</div>
            </div>`;
          },
        },
        xAxis: {
          type: 'value',
          minInterval: 1,
          axisLabel: { color: t.muted, fontSize: 11 },
          splitLine: { lineStyle: { type: 'dashed', color: t.border } },
        },
        yAxis: {
          type: 'category',
          inverse: true,
          data: groups.map((g) => g.label),
          axisLine: { show: false },
          axisTick: { show: false },
          axisLabel: { color: t.fg, fontSize: 12, fontWeight: 540 },
        },
        series: [
          {
            type: 'bar',
            barMaxWidth: 24,
            data: groups.map((g) => ({
              value: g.count,
              itemStyle: {
                color: colorOf(g.tone),
                borderRadius: [3, 8, 8, 3],
                shadowColor: g.tone === 'negative' ? 'rgba(225,29,72,0.32)' : g.tone === 'positive' ? 'rgba(5,150,105,0.30)' : 'rgba(217,119,6,0.28)',
                shadowBlur: 10,
                shadowOffsetY: 3,
              },
              label: { show: true, position: 'right', color: t.fg, fontSize: 12, fontWeight: 620, formatter: `${g.count} 个` },
            })),
          },
        ],
      },
      true,
    );
  }, [groups, dark]);
  return <div className="absolute inset-0" ref={ref} aria-label="库存风险分布图" />;
}

export function InventorySkuChart({
  items,
  dark,
}: {
  items: { name: string; available: number; reserved: number; dailySales: number }[];
  dark: boolean;
}) {
  const { ref, inst } = useChart();
  useEffect(() => {
    const node = ref.current;
    const chart = inst.current;
    if (!node || !chart) return;
    const t = readTheme(node);
    const top = items.slice(0, 6);
    chart.setOption(
      {
        animation: !t.reduce,
        animationDuration: 680,
        grid: { left: 46, right: 16, top: 20, bottom: 32 },
        tooltip: {
          trigger: 'axis',
          ...glassTooltip(dark, t.reduce),
          axisPointer: { type: 'shadow' },
          formatter: (params: Array<{ dataIndex: number }>) => {
            const it = top[params[0]?.dataIndex ?? 0];
            if (!it) return '';
            const cover = it.dailySales > 0 ? (it.available / it.dailySales).toFixed(1) + ' 天' : '—';
            return `<div style="min-width:158px;color:${t.fg};font-variant-numeric:tabular-nums">
              <div style="font-size:12px;font-weight:650;margin-bottom:6px">${esc(it.name)}</div>
              <div style="display:flex;justify-content:space-between;font-size:12px"><span style="color:${t.muted}">可售</span><strong>${it.available} 件</strong></div>
              <div style="display:flex;justify-content:space-between;font-size:12px"><span style="color:${t.muted}">预占</span><strong>${it.reserved} 件</strong></div>
              <div style="border-top:1px solid ${t.border};margin-top:5px;padding-top:5px;display:flex;justify-content:space-between;font-size:11.5px">
                <span style="color:${t.muted}">预计覆盖</span><strong>${cover}</strong>
              </div>
            </div>`;
          },
        },
        xAxis: {
          type: 'category',
          data: top.map((i) => (i.name.length > 5 ? i.name.slice(0, 5) + '…' : i.name)),
          axisLine: { lineStyle: { color: t.border } },
          axisTick: { show: false },
          axisLabel: { color: t.muted, fontSize: 11, interval: 0 },
        },
        yAxis: {
          type: 'value',
          splitNumber: 4,
          axisLabel: { color: t.muted, fontSize: 11 },
          splitLine: { lineStyle: { type: 'dashed', color: t.border } },
        },
        series: [
          {
            name: '可售',
            type: 'bar',
            stack: 'inv',
            barMaxWidth: 26,
            data: top.map((i) => i.available),
            itemStyle: {
              color: dark ? vGrad('#818cf8', '#4f46e5') : vGrad('#6366f1', '#4338ca'),
              borderRadius: [0, 0, 4, 4],
              shadowColor: 'rgba(79,70,229,0.28)',
              shadowBlur: 8,
            },
          },
          {
            name: '预占',
            type: 'bar',
            stack: 'inv',
            barMaxWidth: 26,
            data: top.map((i) => i.reserved),
            itemStyle: {
              color: vGrad('#fbbf24', '#d97706'),
              borderRadius: [6, 6, 0, 0],
              shadowColor: 'rgba(217,119,6,0.26)',
              shadowBlur: 8,
            },
          },
        ],
      },
      true,
    );
  }, [items, dark]);
  return <div className="absolute inset-0" ref={ref} aria-label="SKU 可售与预占堆叠柱图" />;
}

/** Ads Tab: Campaign spend vs attributed revenue 3D bars + ROAS wave line (with 2.0 target). */
export function AdsCampaignChart({
  items,
  dark,
}: {
  items: { name: string; spend: number; revenue: number }[];
  dark: boolean;
}) {
  const { ref, inst } = useChart();
  useEffect(() => {
    const node = ref.current;
    const chart = inst.current;
    if (!node || !chart) return;
    const t = readTheme(node);
    const roas = items.map((i) => (i.spend > 0 ? Number((i.revenue / i.spend).toFixed(2)) : 0));

    chart.setOption(
      {
        animation: !t.reduce,
        animationDuration: 680,
        grid: { left: 54, right: 44, top: 22, bottom: 28 },
        tooltip: {
          trigger: 'axis',
          ...glassTooltip(dark, t.reduce),
          axisPointer: { type: 'shadow' },
          formatter: (params: Array<{ dataIndex: number }>) => {
            const idx = params[0]?.dataIndex ?? 0;
            const it = items[idx];
            if (!it) return '';
            const r = it.spend > 0 ? (it.revenue / it.spend).toFixed(2) : '—';
            return `<div style="min-width:162px;color:${t.fg};font-variant-numeric:tabular-nums">
              <div style="font-size:12px;font-weight:650;margin-bottom:6px">${esc(it.name)}</div>
              <div style="display:flex;justify-content:space-between;font-size:12px"><span style="color:${t.muted}">消耗</span><strong>${yuan(it.spend)}</strong></div>
              <div style="display:flex;justify-content:space-between;font-size:12px"><span style="color:${t.muted}">归因收入</span><strong>${yuan(it.revenue)}</strong></div>
              <div style="border-top:1px solid ${t.border};margin-top:5px;padding-top:5px;display:flex;justify-content:space-between;font-size:12px">
                <span style="color:${t.muted}">ROAS</span>
                <strong style="color:${Number(r) >= 2 ? t.pos : t.neg}">${r}</strong>
              </div>
            </div>`;
          },
        },
        xAxis: {
          type: 'category',
          data: items.map((i) => (i.name.length > 6 ? i.name.slice(0, 6) + '…' : i.name)),
          axisLine: { lineStyle: { color: t.border } },
          axisTick: { show: false },
          axisLabel: { color: t.fg, fontSize: 11, interval: 0 },
        },
        yAxis: [
          {
            type: 'value',
            splitNumber: 4,
            axisLabel: { color: t.muted, fontSize: 11, formatter: (v: number) => '¥' + Math.round(v).toLocaleString('zh-CN') },
            splitLine: { lineStyle: { type: 'dashed', color: t.border } },
          },
          {
            type: 'value',
            min: 0,
            splitNumber: 4,
            axisLabel: { color: t.muted, fontSize: 11, formatter: (v: number) => v.toFixed(1) + 'x' },
            splitLine: { show: false },
          },
        ],
        series: [
          {
            name: '消耗',
            type: 'bar',
            barMaxWidth: 22,
            data: items.map((i) => i.spend),
            itemStyle: {
              borderRadius: [6, 6, 2, 2],
              color: dark ? vGrad('#818cf8', '#4f46e5') : vGrad('#6366f1', '#4338ca'),
              shadowColor: 'rgba(79,70,229,0.28)',
              shadowBlur: 10,
              shadowOffsetY: 4,
            },
          },
          {
            name: '归因收入',
            type: 'bar',
            barMaxWidth: 22,
            barGap: '18%',
            data: items.map((i) => i.revenue),
            itemStyle: {
              borderRadius: [6, 6, 2, 2],
              color: vGrad('#34d399', '#059669'),
              shadowColor: 'rgba(5,150,105,0.28)',
              shadowBlur: 10,
              shadowOffsetY: 4,
            },
          },
          {
            name: 'ROAS',
            type: 'line',
            yAxisIndex: 1,
            smooth: 0.42,
            symbol: 'circle',
            symbolSize: 8,
            data: roas,
            lineStyle: {
              width: 2.6,
              color: '#f59e0b',
              shadowColor: 'rgba(245, 158, 11, 0.4)',
              shadowBlur: 10,
              shadowOffsetY: 4,
            },
            itemStyle: { color: '#f59e0b', borderColor: t.card, borderWidth: 2 },
            markLine: {
              silent: true,
              symbol: 'none',
              lineStyle: { type: 'dashed', color: '#f59e0b', width: 1.2 },
              label: { show: true, position: 'insideEndTop', formatter: '目标 2.0x', color: '#d97706', fontSize: 10.5 },
              data: [{ yAxis: 2 }],
            },
          },
        ],
      },
      true,
    );
  }, [items, dark]);
  return <div className="absolute inset-0" ref={ref} aria-label="广告计划消耗与归因收入图" />;
}

export function AdsDailyWaveChart({
  series,
  dark,
}: {
  series: { date: string; spend: number | null; revenue: number | null }[];
  dark: boolean;
}) {
  const { ref, inst } = useChart();
  useEffect(() => {
    const node = ref.current;
    const chart = inst.current;
    if (!node || !chart) return;
    const t = readTheme(node);
    chart.setOption(
      {
        animation: !t.reduce,
        animationDuration: 680,
        grid: { left: 52, right: 16, top: 20, bottom: 26 },
        tooltip: {
          trigger: 'axis',
          ...glassTooltip(dark, t.reduce),
          formatter: (params: Array<{ dataIndex: number }>) => {
            const d = series[params[0]?.dataIndex ?? 0];
            if (!d) return '';
            if (d.spend === null && d.revenue === null) {
              return `<div style="color:${t.muted};font-size:12px"><strong style="color:${t.fg}">${esc(d.date)}</strong><br/>当日无广告记录</div>`;
            }
            const r = d.spend ? ((d.revenue ?? 0) / d.spend).toFixed(2) : '—';
            return `<div style="min-width:154px;color:${t.fg};font-variant-numeric:tabular-nums">
              <div style="font-size:11.5px;font-weight:650;margin-bottom:6px">${esc(d.date)}</div>
              <div style="display:flex;justify-content:space-between;font-size:12px"><span style="color:${t.muted}">消耗</span><strong>${yuan(d.spend ?? 0)}</strong></div>
              <div style="display:flex;justify-content:space-between;font-size:12px"><span style="color:${t.muted}">归因收入</span><strong>${yuan(d.revenue ?? 0)}</strong></div>
              <div style="border-top:1px solid ${t.border};margin-top:5px;padding-top:4px;display:flex;justify-content:space-between;font-size:11.5px"><span style="color:${t.muted}">当日 ROAS</span><strong>${r}</strong></div>
            </div>`;
          },
        },
        xAxis: {
          type: 'category',
          boundaryGap: false,
          data: series.map((d) => d.date.slice(5).replace('-', '/')),
          axisLine: { lineStyle: { color: t.border } },
          axisTick: { show: false },
          axisLabel: { color: t.muted, fontSize: 11, hideOverlap: true },
        },
        yAxis: {
          type: 'value',
          splitNumber: 4,
          axisLabel: { color: t.muted, fontSize: 11, formatter: (v: number) => '¥' + Math.round(v).toLocaleString('zh-CN') },
          splitLine: { lineStyle: { type: 'dashed', color: t.border } },
        },
        series: [
          {
            name: '归因收入',
            type: 'line',
            smooth: 0.44,
            connectNulls: false,
            symbol: 'circle',
            symbolSize: 7,
            data: series.map((d) => d.revenue),
            lineStyle: { width: 2.8, color: '#10b981', shadowColor: 'rgba(16,185,129,0.38)', shadowBlur: 10, shadowOffsetY: 5 },
            itemStyle: { color: '#10b981', borderColor: t.card, borderWidth: 2 },
            areaStyle: { color: vGrad('rgba(16,185,129,0.22)', 'rgba(16,185,129,0)') },
          },
          {
            name: '消耗',
            type: 'line',
            smooth: 0.44,
            connectNulls: false,
            symbol: 'circle',
            symbolSize: 6.5,
            data: series.map((d) => d.spend),
            lineStyle: { width: 2.4, color: t.emphasis, shadowColor: 'rgba(79,70,229,0.34)', shadowBlur: 10, shadowOffsetY: 5 },
            itemStyle: { color: t.emphasis, borderColor: t.card, borderWidth: 2 },
            areaStyle: { color: vGrad('rgba(79,70,229,0.16)', 'rgba(79,70,229,0)') },
          },
        ],
      },
      true,
    );
  }, [series, dark]);
  return <div className="absolute inset-0" ref={ref} aria-label="每日广告消耗与归因收入波浪图" />;
}
