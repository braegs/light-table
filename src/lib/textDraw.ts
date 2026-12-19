import { fontById } from '../fonts'
import type { TextItem } from '../types'

export type TextBox = { x: number; y: number; w: number; h: number }

export function textFont(item: TextItem): string {
  const family = fontById(item.fontId).family
  const size = Math.max(12, Math.round(item.size))
  return `${size}px "${family}", "Comic Sans MS", "Chalkboard SE", cursive`
}

export function textBox(ctx: CanvasRenderingContext2D, item: TextItem): TextBox {
  ctx.save()
  ctx.font = textFont(item)
  const width = ctx.measureText(item.text || ' ').width
  ctx.restore()
  return {
    x: item.x,
    y: item.y,
    w: Math.max(24, width),
    h: Math.max(18, item.size * 1.25),
  }
}

/** Cartoon letters: offset shadow, thick outline, then the fill. No shadowBlur, so CPU machines stay quick. */
export function drawTextItem(ctx: CanvasRenderingContext2D, item: TextItem): void {
  const text = item.text || ''
  if (!text) return
  ctx.save()
  ctx.font = textFont(item)
  ctx.textBaseline = 'top'
  ctx.lineJoin = 'round'
  ctx.miterLimit = 2
  if (item.shadow && item.shadowOffset > 0) {
    ctx.fillStyle = item.shadowColor || '#000000'
    ctx.fillText(text, item.x + item.shadowOffset, item.y + item.shadowOffset)
  }
  const outline = Math.max(0, item.outlineWidth)
  if (outline > 0) {
    ctx.lineWidth = outline * 2
    ctx.strokeStyle = item.outline || '#000000'
    ctx.strokeText(text, item.x, item.y)
  }
  ctx.fillStyle = item.fill || '#1a1a1a'
  ctx.fillText(text, item.x, item.y)
  ctx.restore()
}

export function hitText(ctx: CanvasRenderingContext2D, item: TextItem, x: number, y: number): boolean {
  const box = textBox(ctx, item)
  return x >= box.x - 8 && y >= box.y - 8 && x <= box.x + box.w + 8 && y <= box.y + box.h + 8
}
