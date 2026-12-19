import type { ReactElement } from 'react'
import type { ToolName } from '../types'
import {
  IconBox,
  IconBucket,
  IconCircle,
  IconDropper,
  IconEraser,
  IconHand,
  IconLasso,
  IconLine,
  IconMarker,
  IconPencil,
  IconText,
} from './Icons'
import { tip } from './tip'

const TOOLS: { id: ToolName; label: string; hint: string; shortcut: string; icon: ReactElement }[] = [
  { id: 'pencil', label: 'Pencil', hint: 'Draw a thin line.', shortcut: 'B', icon: <IconPencil /> },
  { id: 'marker', label: 'Marker', hint: 'Color with a soft wide stroke.', shortcut: 'M', icon: <IconMarker /> },
  { id: 'eraser', label: 'Eraser', hint: 'Rub out part of this layer.', shortcut: 'E', icon: <IconEraser /> },
  { id: 'fill', label: 'Fill', hint: 'Pour color inside the lines.', shortcut: 'G', icon: <IconBucket /> },
  { id: 'eyedropper', label: 'Pick color', hint: 'Grab a color from the page.', shortcut: 'I', icon: <IconDropper /> },
  { id: 'line', label: 'Line', hint: 'Hold Shift for a straight angle.', shortcut: 'L', icon: <IconLine /> },
  { id: 'circle', label: 'Circle', hint: 'Drag outward from the middle.', shortcut: 'O', icon: <IconCircle /> },
  { id: 'rect', label: 'Box', hint: 'Hold Shift to make a square.', shortcut: 'R', icon: <IconBox /> },
  { id: 'lasso', label: 'Lasso', hint: 'Circle a piece, then move it.', shortcut: 'Q', icon: <IconLasso /> },
  { id: 'hand', label: 'Hand', hint: 'Drag the page around. Space does this too.', shortcut: 'H', icon: <IconHand /> },
  { id: 'text', label: 'Text', hint: 'Tap the page to add cartoon words.', shortcut: 'T', icon: <IconText /> },
]

export const PALETTE = [
  { name: 'Ink', value: '#1a1a1a' },
  { name: 'White', value: '#ffffff' },
  { name: 'Red', value: '#e23d3d' },
  { name: 'Orange', value: '#ff8a2a' },
  { name: 'Yellow', value: '#ffd23a' },
  { name: 'Green', value: '#3cbf5a' },
  { name: 'Blue', value: '#2f7cf6' },
  { name: 'Purple', value: '#7a5cff' },
  { name: 'Pink', value: '#ff6aa8' },
  { name: 'Brown', value: '#8a5a32' },
  { name: 'Sky', value: '#7fd3ff' },
  { name: 'Lime', value: '#b6e84e' },
]

const SIZES = [4, 8, 16, 28, 48, 72]

export function Toolbar({
  tool,
  color,
  size,
  canUndo,
  canRedo,
  onTool,
  onColor,
  onSize,
  onUndo,
  onRedo,
  onClear,
}: {
  tool: ToolName
  color: string
  size: number
  canUndo: boolean
  canRedo: boolean
  onTool: (tool: ToolName) => void
  onColor: (color: string) => void
  onSize: (size: number) => void
  onUndo: () => void
  onRedo: () => void
  onClear: () => void
}) {
  return (
    <div className="toolbar" data-testid="tools">
      <div className="tool-row" role="toolbar" aria-label="Drawing tools">
        {TOOLS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={tool === item.id ? 'tool active' : 'tool'}
            aria-pressed={tool === item.id}
            data-testid={`tool-${item.id}`}
            data-tip={tip(item.label, item.hint, item.shortcut)}
            onClick={() => onTool(item.id)}
          >
            {item.icon}
          </button>
        ))}
      </div>
      <div className="swatches">
        {PALETTE.map((swatch) => (
          <button
            key={swatch.name}
            type="button"
            className={color.toLowerCase() === swatch.value ? 'swatch on' : 'swatch'}
            style={{ background: swatch.value }}
            aria-label={swatch.name}
            data-testid={`color-${swatch.name.toLowerCase()}`}
            data-tip={tip(swatch.name, 'Use this color.')}
            onClick={() => onColor(swatch.value)}
          />
        ))}
        <label className="custom-color" data-tip={tip('Custom color', 'Pick any color you like.')}>
          <input type="color" value={color} aria-label="Custom color" onChange={(event) => onColor(event.target.value)} />
        </label>
      </div>
      <div className="sizes">
        <span className="size-label">Size {size}</span>
        {SIZES.map((value) => (
          <button
            key={value}
            type="button"
            className={size === value ? 'size-pick on' : 'size-pick'}
            data-testid={`size-${value}`}
            data-tip={tip(`Size ${value}`, 'How thick the pencil is. [ and ] change it.')}
            onClick={() => onSize(value)}
          >
            <i style={{ width: Math.max(4, value / 6), height: Math.max(4, value / 6) }} />
          </button>
        ))}
      </div>
      <div className="tool-actions">
        <button type="button" data-testid="undo" disabled={!canUndo} data-tip={tip('Undo', 'Take back the last change.', 'Ctrl+Z')} onClick={onUndo}>
          Undo
        </button>
        <button type="button" data-testid="redo" disabled={!canRedo} data-tip={tip('Redo', 'Put that change back.', 'Ctrl+Y')} onClick={onRedo}>
          Redo
        </button>
        <button type="button" className="danger" data-testid="clear-frame" data-tip={tip('Clear layer', 'Erase this layer on the current frame.')} onClick={onClear}>
          Clear
        </button>
      </div>
    </div>
  )
}
