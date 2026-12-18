export type Point = { x: number; y: number; pressure: number };

export type StrokeStyle = {
  tool: 'pencil' | 'marker' | 'eraser';
  color: string;
  size: number;
  pressure: boolean;
};

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.trim().replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = Number.parseInt(full.slice(0, 6), 16);
  if (!Number.isFinite(n)) return [26, 26, 26];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function canvasPoint(
  canvas: HTMLCanvasElement,
  clientX: number,
  clientY: number,
): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  const width = rect.width || canvas.width;
  const height = rect.height || canvas.height;
  return {
    x: ((clientX - rect.left) / width) * canvas.width,
    y: ((clientY - rect.top) / height) * canvas.height,
  };
}

function widthFor(style: StrokeStyle, pressure: number): number {
  const base = style.tool === 'marker' ? style.size * 2.15 : style.tool === 'eraser' ? style.size * 2.5 : style.size;
  if (!style.pressure || style.tool === 'eraser') return base;
  const p = pressure > 0 ? pressure : 0.5;
  return Math.max(0.8, base * (0.35 + 0.9 * p));
}

function applyStroke(ctx: CanvasRenderingContext2D, style: StrokeStyle): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (style.tool === 'eraser') {
    ctx.globalCompositeOperation = 'destination-out';
    ctx.strokeStyle = 'rgba(0,0,0,1)';
    ctx.fillStyle = 'rgba(0,0,0,1)';
    ctx.globalAlpha = 1;
    return;
  }
  ctx.globalCompositeOperation = 'source-over';
  ctx.strokeStyle = style.color;
  ctx.fillStyle = style.color;
  ctx.globalAlpha = style.tool === 'marker' ? 0.45 : 1;
}

export function strokePoints(ctx: CanvasRenderingContext2D, points: Point[], style: StrokeStyle): void {
  if (points.length === 0) return;
  ctx.save();
  applyStroke(ctx, style);
  const first = points[0];
  const last = points[points.length - 1];
  let travel = 0;
  for (let i = 1; i < points.length; i += 1) {
    travel += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  const width = widthFor(style, first.pressure);
  if (travel < 1.2) {
    ctx.beginPath();
    ctx.arc(first.x, first.y, Math.max(0.8, width / 2), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (style.pressure && style.tool === 'pencil') {
    for (let i = 1; i < points.length; i += 1) {
      ctx.lineWidth = widthFor(style, points[i].pressure);
      ctx.beginPath();
      ctx.moveTo(points[i - 1].x, points[i - 1].y);
      ctx.lineTo(points[i].x, points[i].y);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  if (points.length === 2) {
    ctx.lineTo(last.x, last.y);
  } else {
    for (let i = 1; i < points.length - 1; i += 1) {
      const mx = (points[i].x + points[i + 1].x) / 2;
      const my = (points[i].y + points[i + 1].y) / 2;
      ctx.quadraticCurveTo(points[i].x, points[i].y, mx, my);
    }
    ctx.lineTo(last.x, last.y);
  }
  ctx.stroke();
  ctx.restore();
}

export type ShapeKind = 'line' | 'circle' | 'rect';

export function strokeShape(
  ctx: CanvasRenderingContext2D,
  kind: ShapeKind,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string,
  size: number,
  shift: boolean,
): void {
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, size);
  ctx.beginPath();

  if (kind === 'line') {
    let ex = x1;
    let ey = y1;
    if (shift) {
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy);
      const snapped = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4);
      ex = x0 + Math.cos(snapped) * len;
      ey = y0 + Math.sin(snapped) * len;
    }
    ctx.moveTo(x0, y0);
    ctx.lineTo(ex, ey);
    ctx.stroke();
  } else if (kind === 'circle') {
    const r = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0));
    if (r >= 2) {
      ctx.arc(x0, y0, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  } else {
    let w = x1 - x0;
    let h = y1 - y0;
    if (shift) {
      const side = Math.max(Math.abs(w), Math.abs(h));
      w = Math.sign(w || 1) * side;
      h = Math.sign(h || 1) * side;
    }
    const x = w < 0 ? x0 + w : x0;
    const y = h < 0 ? y0 + h : y0;
    if (Math.abs(w) >= 2 && Math.abs(h) >= 2) ctx.strokeRect(x, y, Math.abs(w), Math.abs(h));
  }
  ctx.restore();
}
