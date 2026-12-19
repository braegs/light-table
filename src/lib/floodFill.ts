export type RGBA = [number, number, number, number];

/**
 * Scanline-free 4-connected flood fill on RGBA bytes.
 * `tolerance` is the maximum per-channel difference that still counts as the same color.
 * Near-transparent pencil edges stay walls when the clicked pixel is empty paper,
 * so a closed outline does not leak.
 */
export function floodFill(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
  fill: RGBA,
  tolerance: number,
  smartPaper = false,
): boolean {
  const px = Math.floor(x);
  const py = Math.floor(y);
  if (px < 0 || py < 0 || px >= width || py >= height) return false;

  const start = (py * width + px) * 4;
  const tr = data[start];
  const tg = data[start + 1];
  const tb = data[start + 2];
  const ta = data[start + 3];
  const [fr, fg, fb, fa] = fill;

  if (
    Math.abs(tr - fr) <= tolerance &&
    Math.abs(tg - fg) <= tolerance &&
    Math.abs(tb - fb) <= tolerance &&
    Math.abs(ta - fa) <= tolerance
  ) {
    return false;
  }

  const paperClick = smartPaper && ta < 20;
  const matches = (nx: number, ny: number): boolean => {
    const o = (ny * width + nx) * 4;
    if (paperClick && data[o + 3] < 56) return true;
    return (
      Math.abs(data[o] - tr) <= tolerance &&
      Math.abs(data[o + 1] - tg) <= tolerance &&
      Math.abs(data[o + 2] - tb) <= tolerance &&
      Math.abs(data[o + 3] - ta) <= tolerance
    );
  };

  const visited = new Uint8Array(width * height);
  const qx = new Int32Array(width * height);
  const qy = new Int32Array(width * height);
  let qs = 0;
  let qe = 0;
  qx[qe] = px;
  qy[qe] = py;
  qe += 1;
  visited[py * width + px] = 1;

  while (qs < qe) {
    const cx = qx[qs];
    const cy = qy[qs];
    qs += 1;
    const o = (cy * width + cx) * 4;
    data[o] = fr;
    data[o + 1] = fg;
    data[o + 2] = fb;
    data[o + 3] = fa;

    if (cx > 0 && !visited[cy * width + (cx - 1)] && matches(cx - 1, cy)) {
      visited[cy * width + (cx - 1)] = 1;
      qx[qe] = cx - 1;
      qy[qe] = cy;
      qe += 1;
    }
    if (cx + 1 < width && !visited[cy * width + (cx + 1)] && matches(cx + 1, cy)) {
      visited[cy * width + (cx + 1)] = 1;
      qx[qe] = cx + 1;
      qy[qe] = cy;
      qe += 1;
    }
    if (cy > 0 && !visited[(cy - 1) * width + cx] && matches(cx, cy - 1)) {
      visited[(cy - 1) * width + cx] = 1;
      qx[qe] = cx;
      qy[qe] = cy - 1;
      qe += 1;
    }
    if (cy + 1 < height && !visited[(cy + 1) * width + cx] && matches(cx, cy + 1)) {
      visited[(cy + 1) * width + cx] = 1;
      qx[qe] = cx;
      qy[qe] = cy + 1;
      qe += 1;
    }
  }

  return true;
}
