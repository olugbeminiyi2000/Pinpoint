"use client";

import { useEffect, useRef } from "react";
import { chartColours } from "@/dashboard/lib/chart-colours";

// A small trend line drawn on a 2D canvas, sharp on any screen.
export function VisitorsTrend({ points }: { points: number[] }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const draw = () => {
      const ratio = window.devicePixelRatio || 1;
      const { width, height } = el.getBoundingClientRect();
      el.width = Math.round(width * ratio);
      el.height = Math.round(height * ratio);
      const ctx = el.getContext("2d");
      if (!ctx) return;
      ctx.scale(ratio, ratio);
      ctx.clearRect(0, 0, width, height);
      const [line, , , , fill] = chartColours(el);
      const low = Math.min(...points) * 0.9;
      const high = Math.max(...points) * 1.05;
      const x = (i: number) => (i / (points.length - 1)) * (width - 8) + 4;
      const y = (v: number) => height - 4 - ((v - low) / (high - low)) * (height - 8);
      ctx.beginPath();
      points.forEach((v, i) => (i === 0 ? ctx.moveTo(x(i), y(v)) : ctx.lineTo(x(i), y(v))));
      ctx.lineTo(x(points.length - 1), height);
      ctx.lineTo(x(0), height);
      ctx.closePath();
      ctx.fillStyle = fill ?? "";
      ctx.fill();
      ctx.beginPath();
      points.forEach((v, i) => (i === 0 ? ctx.moveTo(x(i), y(v)) : ctx.lineTo(x(i), y(v))));
      ctx.strokeStyle = line ?? "";
      ctx.lineWidth = 2;
      ctx.stroke();
    };
    draw();
    const resize = new ResizeObserver(draw);
    resize.observe(el);
    return () => resize.disconnect();
  }, [points]);

  return <canvas ref={canvas} role="img" aria-label="Visitors per day over the last 30 days" className="h-40 w-full" />;
}
