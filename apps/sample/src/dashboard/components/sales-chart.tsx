"use client";

import { LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import * as echarts from "echarts/core";
import { SVGRenderer } from "echarts/renderers";
import { useEffect, useRef } from "react";
import { chartColours } from "@/dashboard/lib/chart-colours";

echarts.use([LineChart, GridComponent, TooltipComponent, SVGRenderer]);

// A line chart drawn in SVG (ECharts, as many real apps draw theirs).
export function SalesChart({ months, values, name, format }: { months: string[]; values: number[]; name: string; format: (value: number) => string }) {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const chart = echarts.init(el, undefined, { renderer: "svg" });
    const [first, , , , light] = chartColours(el);
    chart.setOption({
      animation: false,
      textStyle: { fontFamily: "inherit", fontSize: 12 },
      grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
      tooltip: { trigger: "axis", valueFormatter: (v: number) => format(v) },
      xAxis: { type: "category", data: months, axisTick: { show: false }, axisLine: { lineStyle: { color: light } } },
      yAxis: { type: "value", splitLine: { lineStyle: { color: light } }, axisLabel: { formatter: (v: number) => format(v) } },
      series: [{ name, type: "line", data: values, smooth: true, symbol: "none", itemStyle: { color: first }, areaStyle: { color: first, opacity: 0.08 } }],
    });
    const resize = new ResizeObserver(() => chart.resize());
    resize.observe(el);
    return () => { resize.disconnect(); chart.dispose(); };
  }, [months, values, name, format]);

  return <div ref={box} role="img" aria-label={`${name} by month`} className="h-72 w-full" />;
}
