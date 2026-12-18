import type { ReactElement } from 'react';
import type { ToolName } from '../types';
import { IconBox, IconBucket, IconCircle, IconEraser, IconLine, IconMarker, IconPencil } from './Icons';

const TOOLS: { id: ToolName; label: string; title: string; icon: ReactElement }[] = [
  { id: 'pencil', label: 'Pencil', title: 'Pencil', icon: <IconPencil /> },
  { id: 'marker', label: 'Marker', title: 'Marker', icon: <IconMarker /> },
  { id: 'eraser', label: 'Eraser', title: 'Eraser', icon: <IconEraser /> },
  { id: 'fill', label: 'Fill', title: 'Paint bucket', icon: <IconBucket /> },
  { id: 'line', label: 'Line', title: 'Line. Hold Shift to snap the angle.', icon: <IconLine /> },
  { id: 'circle', label: 'Circle', title: 'Circle. Drag outward from the center.', icon: <IconCircle /> },
  { id: 'rect', label: 'Box', title: 'Box. Hold Shift to make a square.', icon: <IconBox /> },
];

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
];

const SIZES = [4, 8, 16, 28, 48, 72];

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
  tool: ToolName;
  color: string;
  size: number;
  canUndo: boolean;
  canRedo: boolean;
  onTool: (tool: ToolName) => void;
  onColor: (color: string) => void;
  onSize: (size: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
}) {
  return (
    <div className="toolbar">
      <div className="tool-row" role="toolbar" aria-label="Drawing tools">
        {TOOLS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={tool === item.id ? 'tool active' : 'tool'}
            aria-pressed={tool === item.id}
            aria-label={item.title}
            title={item.title}
            data-testid={`tool-${item.id}`}
            onClick={() => onTool(item.id)}
          >
            {item.icon}
            <span>{item.label}</span>
          </button>
        ))}
        <span className="tool-gap" />
        <button type="button" onClick={onUndo} disabled={!canUndo} data-testid="undo">
          Undo
        </button>
        <button type="button" onClick={onRedo} disabled={!canRedo} data-testid="redo">
          Redo
        </button>
        <button type="button" className="danger" onClick={onClear} data-testid="clear-frame">
          Clear
        </button>
      </div>
      <div className="color-row">
        <div className="swatches" role="listbox" aria-label="Colors">
          {PALETTE.map((swatch) => (
            <button
              key={swatch.value}
              type="button"
              className={color.toLowerCase() === swatch.value ? 'swatch on' : 'swatch'}
              style={{ background: swatch.value }}
              aria-label={swatch.name}
              title={swatch.name}
              data-testid={`color-${swatch.name.toLowerCase()}`}
              onClick={() => onColor(swatch.value)}
            />
          ))}
        </div>
        <label className="custom-color">
          Custom
          <input
            type="color"
            value={toColorInput(color)}
            aria-label="Custom color"
            data-testid="custom-color"
            onChange={(event) => onColor(event.target.value)}
          />
        </label>
        <div className="sizes">
          <span className="size-label">Size {size}</span>
          <input
            type="range"
            min={2}
            max={80}
            value={size}
            aria-label="Brush size"
            data-testid="brush-size"
            onChange={(event) => onSize(Number(event.target.value))}
          />
          <div className="size-picks">
            {SIZES.map((value) => (
              <button
                key={value}
                type="button"
                className={size === value ? 'size-pick on' : 'size-pick'}
                data-testid={`size-${value}`}
                onClick={() => onSize(value)}
                aria-label={`Brush size ${value}`}
              >
                <i style={{ width: Math.max(4, value / 4), height: Math.max(4, value / 4) }} />
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function toColorInput(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#1a1a1a';
}
