import { useRef, useState } from 'react'
import { CARTOON_FONTS } from '../fonts'
import type { LayerRecord, Stamp, TextItem } from '../types'
import { tip } from './tip'

export function LayersPanel({
  layers,
  activeId,
  text,
  stamps,
  onSelect,
  onPatch,
  onArm,
  onCommit,
  onAdd,
  onDuplicate,
  onDelete,
  onMove,
  onText,
  onStamp,
  onDeleteStamp,
}: {
  layers: LayerRecord[]
  activeId: string
  text: TextItem | null
  stamps: Stamp[]
  onSelect: (id: string) => void
  onPatch: (id: string, patch: Partial<LayerRecord>, record?: boolean) => void
  onArm: () => void
  onCommit: () => void
  onAdd: (kind: 'draw' | 'text') => void
  onDuplicate: (id: string) => void
  onDelete: (id: string) => void
  onMove: (from: number, to: number) => void
  onText: (patch: Partial<TextItem>, record?: boolean) => void
  onStamp: (stamp: Stamp, x: number, y: number) => void
  onDeleteStamp: (id: string) => void
}) {
  const shown = [...layers].reverse()
  const [drag, setDrag] = useState<number | null>(null)
  const listRef = useRef<HTMLDivElement>(null)

  function stackFromDisplay(display: number): number {
    return layers.length - 1 - display
  }

  return (
    <aside className="side" data-testid="layers">
      <div className="side-head">
        <strong>Layers</strong>
        <button type="button" data-testid="add-layer" data-tip={tip('Add layer', 'Add another sheet, up to 8.')} onClick={() => onAdd('draw')}>
          + Layer
        </button>
        <button type="button" data-testid="add-text-layer" data-tip={tip('Add text layer', 'A layer just for words.')} onClick={() => onAdd('text')}>
          + Text
        </button>
      </div>
      <div className="layer-list" ref={listRef}>
        {shown.map((layer, display) => (
          <div
            key={layer.id}
            className={layer.id === activeId ? 'layer on' : 'layer'}
            data-testid={`layer-${layer.name}`}
            onPointerDown={(event) => {
              if ((event.target as HTMLElement).closest('button')) return
              onSelect(layer.id)
              const startY = event.clientY
              const from = stackFromDisplay(display)
              let moved = false
              const move = (ev: PointerEvent) => {
                if (Math.abs(ev.clientY - startY) > 6) moved = true
                setDrag(display)
              }
              const up = (ev: PointerEvent) => {
                window.removeEventListener('pointermove', move)
                window.removeEventListener('pointerup', up)
                setDrag(null)
                if (!moved || !listRef.current) return
                const rows = [...listRef.current.querySelectorAll('.layer')]
                let target = rows.length - 1
                rows.forEach((row, index) => {
                  const rect = row.getBoundingClientRect()
                  if (ev.clientY > rect.top + rect.height / 2) target = index
                })
                onMove(from, stackFromDisplay(Math.max(0, Math.min(rows.length - 1, target))))
              }
              window.addEventListener('pointermove', move)
              window.addEventListener('pointerup', up)
            }}
          >
            <button
              type="button"
              className={layer.visible ? 'icon-btn' : 'icon-btn off'}
              data-tip={tip(layer.visible ? 'Hide' : 'Show', 'Show or hide this layer.')}
              onClick={() => onPatch(layer.id, { visible: !layer.visible })}
            >
              {layer.visible ? 'Eye' : 'Off'}
            </button>
            <button
              type="button"
              className={layer.locked ? 'icon-btn on' : 'icon-btn'}
              data-tip={tip(layer.locked ? 'Unlock' : 'Lock', 'Lock a layer so you do not draw on it by mistake.')}
              onClick={() => onPatch(layer.id, { locked: !layer.locked })}
            >
              {layer.locked ? 'Locked' : 'Lock'}
            </button>
            <input
              className="layer-name"
              value={layer.name}
              aria-label={`${layer.name} name`}
              data-tip={tip('Rename', 'Type a new name for this layer.')}
              onFocus={onArm}
              onChange={(event) => onPatch(layer.id, { name: event.target.value }, false)}
              onBlur={onCommit}
            />
            <button
              type="button"
              className={layer.hold ? 'icon-btn on' : 'icon-btn'}
              data-tip={tip('Hold across frames', 'Draw it once and it stays on every frame. Great for a background.')}
              onClick={() => onPatch(layer.id, { hold: !layer.hold })}
            >
              Hold
            </button>
            <input
              type="range"
              min={10}
              max={100}
              value={Math.round(layer.opacity * 100)}
              aria-label={`${layer.name} opacity`}
              data-tip={tip('Opacity', 'Make this layer lighter or stronger.')}
              onPointerDown={onArm}
              onChange={(event) => onPatch(layer.id, { opacity: Number(event.target.value) / 100 }, false)}
              onPointerUp={onCommit}
            />
            <button type="button" data-tip={tip('Duplicate layer', 'Make a copy of this layer.')} onClick={() => onDuplicate(layer.id)}>
              Copy
            </button>
            <button type="button" className="danger" data-tip={tip('Delete layer', 'Remove this layer.')} onClick={() => onDelete(layer.id)}>
              Del
            </button>
          </div>
        ))}
        {drag !== null ? <div className="sr-only">Dragging layer</div> : null}
      </div>
      {text ? (
        <div className="text-box" data-testid="text-controls">
          <label>
            Words
            <input
              data-testid="text-input"
              value={text.text}
              onFocus={onArm}
              onChange={(event) => onText({ text: event.target.value }, false)}
              onBlur={onCommit}
            />
          </label>
          <label>
            Font
            <select data-testid="text-font" value={text.fontId} onChange={(event) => onText({ fontId: event.target.value })}>
              {CARTOON_FONTS.map((font) => (
                <option key={font.id} value={font.id}>
                  {font.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Size
            <input type="range" min={24} max={280} value={text.size} data-testid="text-size" onPointerDown={onArm} onPointerUp={onCommit} onChange={(event) => onText({ size: Number(event.target.value) }, false)} />
          </label>
          <label>
            Fill
            <input type="color" value={text.fill} data-testid="text-fill" onChange={(event) => onText({ fill: event.target.value })} />
          </label>
          <label>
            Outline
            <input type="color" value={text.outline} data-testid="text-outline" onChange={(event) => onText({ outline: event.target.value })} />
          </label>
          <label>
            Outline thickness
            <input type="range" min={0} max={28} value={text.outlineWidth} data-testid="text-outline-width" onPointerDown={onArm} onPointerUp={onCommit} onChange={(event) => onText({ outlineWidth: Number(event.target.value) }, false)} />
          </label>
          <button type="button" className={text.shadow ? 'active' : ''} data-testid="text-shadow" data-tip={tip('Drop shadow', 'A dark copy behind the letters.')} onClick={() => onText({ shadow: !text.shadow })}>
            Shadow
          </button>
          <label>
            Shadow color
            <input type="color" value={text.shadowColor} onChange={(event) => onText({ shadowColor: event.target.value })} />
          </label>
          <label>
            Shadow offset
            <input type="range" min={0} max={40} value={text.shadowOffset} data-testid="text-shadow-offset" onPointerDown={onArm} onPointerUp={onCommit} onChange={(event) => onText({ shadowOffset: Number(event.target.value) }, false)} />
          </label>
        </div>
      ) : null}
      <div className="stamps" data-testid="stamps">
        <strong>Stamps</strong>
        <div className="stamp-row">
          {stamps.length === 0 ? <p className="hint-line">Lasso a drawing, then Save as stamp.</p> : null}
          {stamps.map((stamp) => (
            <button
              key={stamp.id}
              type="button"
              className="stamp"
              data-testid={`stamp-${stamp.id}`}
              data-tip={tip(stamp.name, 'Drag this stamp onto the page.')}
              onPointerDown={(event) => {
                event.preventDefault()
                const move = (ev: PointerEvent) => ev.preventDefault()
                const up = (ev: PointerEvent) => {
                  window.removeEventListener('pointermove', move)
                  window.removeEventListener('pointerup', up)
                  onStamp(stamp, ev.clientX, ev.clientY)
                }
                window.addEventListener('pointermove', move)
                window.addEventListener('pointerup', up)
              }}
            >
              <img src={stamp.thumb} alt="" />
              <span>{stamp.name}</span>
            </button>
          ))}
        </div>
        {stamps[0] ? (
          <button type="button" data-tip={tip('Delete stamp', 'Remove the newest stamp from your box.')} onClick={() => onDeleteStamp(stamps[0].id)}>
            Remove newest stamp
          </button>
        ) : null}
      </div>
    </aside>
  )
}
